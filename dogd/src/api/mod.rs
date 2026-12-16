//! The local API. Small on purpose: HDP commands are not repeated as REST
//! endpoints, they go through the HDP socket like on every other transport.
//!
//!   GET  /v1/health                  alive, versions
//!   GET  /v1/link                    the first device link (D1): state, source, origin, device
//!   GET  /v1/links                   every device link, D1, D2...: a pack when several
//!   GET  /v1/devices                 attached devices and who they are, known identities
//!   GET  /v1/devices/events?since=N  plug / unplug / identified, in order
//!   PUT  /v1/devices/{id}/alias      a label for people (text body, empty clears)
//!   PUT  /v1/devices/{id}/bind       the device on the port in the body is {id}
//!   GET  /v1/sessions                stored sessions (the index)
//!   GET  /v1/sessions/{id}           one session
//!   GET  /v1/sessions/{id}/hdlog     the file, byte for byte
//!   PUT  /v1/sessions/{id}/hdlog     store a file the interface wrote
//!   WS   /v1/hdp                     raw HDP of D1: device bytes out, command lines in
//!   WS   /v1/hdp/{dog}               raw HDP of one link of a pack (D2...)
//!   GET  /v1/ble/status              the Bluetooth scanner: supported, adapter, state
//!   PUT  /v1/ble/scan                "start" or "stop" discovery (listening only)
//!   GET  /v1/ble/observations?since=N  advertisement reports after N, and how many were lost
//!   GET  /v1/lan/interfaces          this computer's IPv4 networks, and which may be scanned
//!   GET  /v1/lan/status              Camera Sniffer's network scan: state, step, progress
//!   PUT  /v1/lan/scan                {"action":"start","iface":..,"methods":[..]} or {"action":"stop"}
//!   GET  /v1/lan/observations?since=N  what devices said about themselves, after N
//!   GET  /v1/pair                    the link and code a phone scans (this machine only)
//!   GET  /, /assets/...              the interface itself, when built in (ui.rs)
//!
//! Trust boundary: this machine. Requests must name a loopback host (no DNS
//! rebinding), and a browser page must come from an allowed origin: a web
//! page on the Internet cannot drive a device on this desk. With
//! --listen-lan, another machine shows the token for the API; the files of
//! the interface are not secret and need none.

use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade};
use axum::extract::{ConnectInfo, DefaultBodyLimit, Path, Request, State};
use axum::http::{header, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use futures_util::{SinkExt, StreamExt};
use serde_json::json;

pub mod listen;
pub mod pair;
pub mod ui;

use crate::config::Config;
use crate::device;
use crate::discovery::Discovery;
use crate::protocol::{HDP_VERSION, MAX_LINE};
use crate::sessions::MAX_BYTES;
use crate::storage::{PutError, Store};
use crate::transport::{Link, LinkState};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// WebSocket close codes. The interface shows the reason as given.
pub const CLOSE_NO_DEVICE: u16 = 4404;
pub const CLOSE_LINK_LOST: u16 = 4001;
pub const CLOSE_TOO_SLOW: u16 = 4008;

#[derive(Clone)]
pub struct AppState {
    /// The Bluetooth Lab scanner: idle until the interface asks.
    pub ble: Arc<crate::ble::BleScanner>,
    /// Camera Sniffer's local network discovery: idle until the interface asks.
    pub lan: Arc<crate::lan::LanScanner>,
    /// D1, D2...: never empty (with no source, D1 is a link with no device).
    pub links: Arc<Vec<Arc<Link>>>,
    pub store: Arc<Store>,
    pub discovery: Arc<Discovery>,
    pub cfg: Arc<Config>,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/v1/health", get(health))
        .route("/v1/link", get(link))
        .route("/v1/links", get(links))
        .route("/v1/devices", get(devices))
        .route("/v1/usb", get(usb_devices))
        .route("/v1/devices/events", get(device_events))
        .route("/v1/devices/{id}/alias", axum::routing::put(put_alias))
        .route("/v1/devices/{id}/bind", axum::routing::put(put_bind))
        .route("/v1/sessions", get(sessions))
        .route("/v1/sessions/{id}", get(session))
        .route(
            "/v1/sessions/{id}/hdlog",
            get(get_hdlog)
                .put(put_hdlog)
                .layer(DefaultBodyLimit::max(MAX_BYTES)),
        )
        .route("/v1/ble/status", get(ble_status))
        .route("/v1/ble/scan", axum::routing::put(ble_scan))
        .route("/v1/ble/observations", get(ble_observations))
        .route("/v1/lan/interfaces", get(lan_interfaces))
        .route("/v1/lan/status", get(lan_status))
        .route("/v1/lan/scan", axum::routing::put(lan_scan))
        .route("/v1/lan/observations", get(lan_observations))
        .route("/v1/hdp", get(hdp))
        .route("/v1/hdp/{dog}", get(hdp_of))
        .route("/v1/pair", get(pair_info))
        // Anything else is a file of the interface, when it is built in.
        .fallback(ui::serve)
        .layer(middleware::from_fn_with_state(state.clone(), guard))
        .with_state(state)
}

// ------------------------------------------------------------------ guard

fn host_allowed(host: &str, cfg: &Config) -> bool {
    let name = host.rsplit_once(':').map_or(host, |(h, p)| {
        if p.chars().all(|c| c.is_ascii_digit()) {
            h
        } else {
            host
        }
    });
    if matches!(name, "127.0.0.1" | "localhost" | "[::1]") {
        return true;
    }
    // On the network, another machine names dogd by its address. A host
    // NAME (other than localhost) is what DNS rebinding needs: refused,
    // even with --listen-lan, where loopback peers show no token.
    cfg.lan
        && (name.parse::<std::net::Ipv4Addr>().is_ok()
            || name
                .strip_prefix('[')
                .and_then(|n| n.strip_suffix(']'))
                .is_some_and(|n| n.parse::<std::net::Ipv6Addr>().is_ok()))
}

pub fn origin_allowed(origin: &str, cfg: &Config) -> bool {
    let o = origin.trim_end_matches('/');
    if cfg.site_origin && o == crate::config::SITE_ORIGIN {
        return true;
    }
    for local in ["http://localhost", "http://127.0.0.1", "http://[::1]"] {
        if o == local
            || o.strip_prefix(local)
                .and_then(|rest| rest.strip_prefix(':'))
                .is_some_and(|port| !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()))
        {
            return true;
        }
    }
    cfg.allow_origins.iter().any(|a| a == o)
}

/// The token a request shows: `Authorization: Bearer <t>`, or `?token=<t>`
/// (a browser cannot set headers on a WebSocket).
fn shown_token(req: &Request) -> Option<String> {
    if let Some(t) = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|h| h.to_str().ok())
        .and_then(|h| h.strip_prefix("Bearer "))
    {
        return Some(t.trim().to_string());
    }
    req.uri().query().and_then(|q| {
        q.split('&')
            .find_map(|kv| kv.strip_prefix("token="))
            .map(str::to_string)
    })
}

/// Compared in constant time: how much of a guess matched never shows.
fn same_token(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

/// A peer on this machine. Unknown is not local.
fn from_this_machine(req: &Request) -> bool {
    req.extensions()
        .get::<ConnectInfo<std::net::SocketAddr>>()
        // ::ffff:127.0.0.1 on a dual-stack socket is this machine too
        .is_some_and(|c| c.0.ip().to_canonical().is_loopback())
}

/// A refusal closes its connection: a refused peer holds nothing open.
fn refuse(code: StatusCode, why: impl Into<String>) -> Response {
    (code, [(header::CONNECTION, "close")], why.into()).into_response()
}

/// Every answer, refusals included: never sniffed as another type (a page
/// that embeds a dogd URL cannot have JSON taken for a script or a style),
/// never kept in a cache (sessions and the network inventory stay off disk).
/// Only the interface's own files say how long they may be kept (ui.rs).
async fn guard(state: State<AppState>, req: Request, next: Next) -> Response {
    let mut res = check(state, req, next).await;
    let h = res.headers_mut();
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    if !h.contains_key(header::CACHE_CONTROL) {
        h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    }
    res
}

/// The API, as opposed to the files of the interface.
fn is_api(req: &Request) -> bool {
    let p = req.uri().path();
    p == "/v1" || p.starts_with("/v1/")
}

/// The page dogd served itself, as a browser names it: `http://` and the
/// host the request named (already a loopback name or, on the network, an
/// address: never a name a rebinding page could hold).
fn own_origin(origin: &str, host: &str) -> bool {
    origin.trim_end_matches('/') == format!("http://{host}")
}

async fn check(State(s): State<AppState>, req: Request, next: Next) -> Response {
    // On the network (--listen-lan), another machine shows the token printed at start:
    // without it, anyone on the LAN could read sessions and drive the device.
    // The interface's files are the public ones of hardwaredog.org: a phone loads
    // them first, then shows the token to the API.
    if s.cfg.lan && is_api(&req) && !from_this_machine(&req) {
        let ok = match (&s.cfg.lan_token, shown_token(&req)) {
            (Some(want), Some(got)) => same_token(want, &got),
            _ => false,
        };
        if !ok {
            return refuse(
                StatusCode::UNAUTHORIZED,
                "dogd on the network: show the token it printed at start (Authorization: Bearer, or ?token=)",
            );
        }
    }
    let headers = req.headers();
    let host = headers
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .unwrap_or("");
    if !host_allowed(host, &s.cfg) {
        return refuse(
            StatusCode::FORBIDDEN,
            "dogd is local: requests must name a loopback host",
        );
    }
    // An Origin that cannot be read, or two of them, is refused: never
    // taken for "no Origin" (not a browser), which would let it through.
    let mut origins = headers.get_all(header::ORIGIN).iter();
    let origin = match (origins.next(), origins.next()) {
        (None, _) => None,
        (Some(o), None) => match o.to_str() {
            Ok(o) => Some(o.to_string()),
            Err(_) => return refuse(StatusCode::FORBIDDEN, "unreadable Origin header"),
        },
        (Some(_), Some(_)) => return refuse(StatusCode::FORBIDDEN, "more than one Origin header"),
    };
    if let Some(o) = &origin {
        if !origin_allowed(o, &s.cfg) && !own_origin(o, host) {
            return refuse(
                StatusCode::FORBIDDEN,
                format!("origin {o} is not allowed (dogd --allow-origin)"),
            );
        }
    }
    let preflight = req.method() == Method::OPTIONS;
    let private_network = headers
        .get("access-control-request-private-network")
        .is_some();
    let mut res = if preflight {
        StatusCode::NO_CONTENT.into_response()
    } else {
        next.run(req).await
    };
    if let Some(o) = origin {
        let h = res.headers_mut();
        h.insert(
            header::ACCESS_CONTROL_ALLOW_ORIGIN,
            HeaderValue::from_str(&o).unwrap_or(HeaderValue::from_static("null")),
        );
        h.insert(header::VARY, HeaderValue::from_static("Origin"));
        if preflight {
            h.insert(
                header::ACCESS_CONTROL_ALLOW_METHODS,
                HeaderValue::from_static("GET, PUT, OPTIONS"),
            );
            h.insert(
                header::ACCESS_CONTROL_ALLOW_HEADERS,
                HeaderValue::from_static("content-type, authorization"),
            );
            if private_network {
                // An allowed page served from the network may reach this machine's dogd.
                h.insert(
                    "access-control-allow-private-network",
                    HeaderValue::from_static("true"),
                );
            }
        }
    }
    res
}

// ------------------------------------------------------------------ handlers

async fn health() -> Json<serde_json::Value> {
    Json(json!({ "status": "ok", "dogd": VERSION, "hdp": HDP_VERSION }))
}

/// What a phone needs: the link to open, with the token after `#`, and its
/// code. Asked on this machine only, by a terminal (`dogd phone`) or by the
/// page dogd serves: not by another site, even an allowed one (an allowed
/// site drives this machine's dogd; the token would let it in from others).
async fn pair_info(
    State(s): State<AppState>,
    ConnectInfo(peer): ConnectInfo<std::net::SocketAddr>,
    headers: axum::http::HeaderMap,
) -> Response {
    let host = headers
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .unwrap_or("");
    let page_ok = match headers.get(header::ORIGIN).and_then(|o| o.to_str().ok()) {
        None => true,
        Some(o) => own_origin(o, host),
    };
    // A picture or a frame of another site says so; a terminal says nothing.
    let fetch_ok = headers
        .get("sec-fetch-site")
        .and_then(|v| v.to_str().ok())
        .is_none_or(|v| v == "same-origin" || v == "none");
    if !peer.ip().to_canonical().is_loopback() || !page_ok || !fetch_ok {
        return refuse(
            StatusCode::FORBIDDEN,
            "the phone code is given on this computer only: dogd phone, or the interface dogd serves",
        );
    }
    let port = s.cfg.listen.port();
    let Some(token) = &s.cfg.lan_token else {
        return Json(json!({ "lan": false, "ui": ui::built_in(), "port": port })).into_response();
    };
    let phones: Vec<_> = pair::addresses()
        .await
        .into_iter()
        .map(|(iface, address)| {
            let link = pair::link(address, port, token);
            json!({ "iface": iface, "address": address, "link": link, "svg": pair::qr_svg(&link) })
        })
        .collect();
    Json(json!({ "lan": true, "ui": ui::built_in(), "port": port, "phones": phones }))
        .into_response()
}

async fn link(State(s): State<AppState>) -> Json<serde_json::Value> {
    Json(serde_json::to_value(s.links[0].status()).unwrap())
}

async fn links(State(s): State<AppState>) -> Json<serde_json::Value> {
    let all: Vec<_> = s.links.iter().map(|l| l.status()).collect();
    Json(json!({ "links": all }))
}

/// The USB devices plugged into this computer, read from the system:
/// nothing is opened or written. For the host source's USB screen.
async fn usb_devices() -> Json<serde_json::Value> {
    let found = tokio::task::spawn_blocking(crate::hostnet::usb::scan)
        .await
        .unwrap_or(None);
    Json(json!({ "supported": found.is_some(), "devices": found.unwrap_or_default() }))
}

async fn ble_status(State(s): State<AppState>) -> Json<serde_json::Value> {
    Json(serde_json::to_value(s.ble.status().await).unwrap())
}

async fn ble_scan(State(s): State<AppState>, body: String) -> Response {
    match body.trim() {
        "start" => Json(serde_json::to_value(s.ble.start().await).unwrap()).into_response(),
        "stop" => Json(serde_json::to_value(s.ble.stop().await).unwrap()).into_response(),
        _ => (StatusCode::BAD_REQUEST, "body: start or stop").into_response(),
    }
}

#[derive(serde::Deserialize)]
struct BleSince {
    since: Option<u64>,
}

async fn ble_observations(
    State(s): State<AppState>,
    axum::extract::Query(q): axum::extract::Query<BleSince>,
) -> Json<serde_json::Value> {
    let page = s.ble.since(q.since.unwrap_or(0));
    Json(json!({
        "now_mono_ms": s.ble.mono_ms(),
        "next": page.next,
        "lost": page.lost,
        "observations": page.observations,
    }))
}

async fn lan_interfaces(State(s): State<AppState>) -> Json<serde_json::Value> {
    match s.lan.interfaces().await {
        None => {
            Json(json!({ "supported": false, "interfaces": [], "detail": s.lan.status().detail }))
        }
        Some(list) => Json(json!({
            "supported": true,
            "interfaces": list.into_iter().map(|(i, refused)| {
                let mut v = serde_json::to_value(&i).unwrap();
                v["network"] = json!(format!("{}/{}", i.network(), i.prefix));
                v["refused"] = json!(refused);
                v
            }).collect::<Vec<_>>(),
        })),
    }
}

async fn lan_status(State(s): State<AppState>) -> Json<serde_json::Value> {
    Json(serde_json::to_value(s.lan.status()).unwrap())
}

async fn lan_scan(State(s): State<AppState>, body: Bytes) -> Response {
    let Ok(req) = serde_json::from_slice::<crate::lan::Request>(&body) else {
        return (StatusCode::BAD_REQUEST, r#"body: {"action":"start","iface":"wlan0","methods":["neighbors","mdns","ssdp","wsd","services"]} or {"action":"stop"}"#).into_response();
    };
    match req.action.as_str() {
        "start" => {
            let Some(iface) = req.iface.as_deref() else {
                return (StatusCode::BAD_REQUEST, "start: which interface (iface)").into_response();
            };
            let methods = req
                .methods
                .unwrap_or_else(|| crate::lan::METHODS.map(String::from).to_vec());
            match s.lan.start(iface, &methods).await {
                Ok(st) => Json(serde_json::to_value(st).unwrap()).into_response(),
                Err(e) => (StatusCode::CONFLICT, e).into_response(),
            }
        }
        "stop" => Json(serde_json::to_value(s.lan.stop()).unwrap()).into_response(),
        _ => (StatusCode::BAD_REQUEST, "action: start or stop").into_response(),
    }
}

async fn lan_observations(
    State(s): State<AppState>,
    axum::extract::Query(q): axum::extract::Query<BleSince>,
) -> Json<serde_json::Value> {
    let page = s.lan.since(q.since.unwrap_or(0));
    Json(json!({
        "now_mono_ms": s.lan.mono_ms(),
        "next": page.next,
        "lost": page.lost,
        "observations": page.observations,
    }))
}

async fn devices(State(s): State<AppState>) -> Json<serde_json::Value> {
    let ports = tokio::task::spawn_blocking(device::list_ports)
        .await
        .unwrap_or_default();
    Json(json!({
        "link": s.links[0].status(),
        "links": s.links.iter().map(|l| l.status()).collect::<Vec<_>>(),
        "ports": ports,
        "attached": s.discovery.present(),
        "known": s.store.hw_devices(),
        "seen": s.store.devices(),
    }))
}

#[derive(serde::Deserialize)]
struct Since {
    since: Option<i64>,
}

async fn device_events(
    State(s): State<AppState>,
    axum::extract::Query(q): axum::extract::Query<Since>,
) -> Json<serde_json::Value> {
    Json(json!({ "events": s.store.hw_events(q.since.unwrap_or(0), 500) }))
}

async fn put_alias(State(s): State<AppState>, Path(id): Path<String>, body: Bytes) -> Response {
    let Ok(name) = std::str::from_utf8(&body) else {
        return (StatusCode::UNPROCESSABLE_ENTITY, "an alias is text").into_response();
    };
    match s.store.set_alias(&id, name) {
        Ok(()) => Json(s.store.hw_device(&id)).into_response(),
        Err(e) => identity_error(e),
    }
}

async fn put_bind(State(s): State<AppState>, Path(id): Path<String>, body: Bytes) -> Response {
    let Ok(port) = std::str::from_utf8(&body) else {
        return (StatusCode::UNPROCESSABLE_ENTITY, "the body is a port name").into_response();
    };
    match s.discovery.bind(&s.store, port.trim(), &id) {
        Ok(o) => Json(o).into_response(),
        Err(e) => identity_error(e),
    }
}

/// Not found, not stored (the index failed: said, never hidden), or refused.
fn identity_error(e: String) -> Response {
    let code = if e.starts_with("no device") || e.starts_with("nothing attached") {
        StatusCode::NOT_FOUND
    } else if e.starts_with("index:") {
        StatusCode::INTERNAL_SERVER_ERROR
    } else if e.starts_with("refused")
        || e.contains("attached on another port")
        || e.contains("was bound to")
    {
        StatusCode::CONFLICT
    } else {
        StatusCode::UNPROCESSABLE_ENTITY
    };
    (code, e).into_response()
}

async fn sessions(State(s): State<AppState>) -> Json<serde_json::Value> {
    Json(json!({ "sessions": s.store.sessions() }))
}

async fn session(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    match s.store.session(&id) {
        Some(row) => Json(row).into_response(),
        None => (StatusCode::NOT_FOUND, "no such recording").into_response(),
    }
}

async fn get_hdlog(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    match s.store.hdlog(&id) {
        Some(bytes) => ([(header::CONTENT_TYPE, "application/x-ndjson")], bytes).into_response(),
        None => (StatusCode::NOT_FOUND, "no such recording").into_response(),
    }
}

async fn put_hdlog(State(s): State<AppState>, Path(id): Path<String>, body: Bytes) -> Response {
    let store = s.store.clone();
    let result = tokio::task::spawn_blocking(move || store.put(&id, &body)).await;
    match result {
        Ok(Ok((row, created))) => (
            if created {
                StatusCode::CREATED
            } else {
                StatusCode::OK
            },
            Json(row),
        )
            .into_response(),
        Ok(Err(PutError::Invalid(e))) => (StatusCode::UNPROCESSABLE_ENTITY, e).into_response(),
        Ok(Err(PutError::Conflict(e))) => (StatusCode::CONFLICT, e).into_response(),
        Ok(Err(PutError::Io(_))) | Err(_) => {
            (StatusCode::INTERNAL_SERVER_ERROR, "storage failed").into_response()
        }
    }
}

// ------------------------------------------------------------------ HDP socket

async fn hdp(ws: WebSocketUpgrade, State(s): State<AppState>) -> Response {
    let link = s.links[0].clone();
    ws.max_message_size(MAX_LINE + 1024)
        .on_upgrade(move |socket| client(socket, link))
}

async fn hdp_of(
    ws: WebSocketUpgrade,
    State(s): State<AppState>,
    Path(dog): Path<String>,
) -> Response {
    let Some(link) = s.links.iter().find(|l| l.status().dog == dog).cloned() else {
        return (StatusCode::NOT_FOUND, format!("no link {dog}")).into_response();
    };
    ws.max_message_size(MAX_LINE + 1024)
        .on_upgrade(move |socket| client(socket, link))
}

fn close(code: u16, reason: String) -> Message {
    let mut reason = reason;
    reason.truncate(120); // close reasons are limited to 123 bytes
    Message::Close(Some(CloseFrame {
        code,
        reason: reason.into(),
    }))
}

/// One interface client: device bytes out as binary messages, exactly as
/// received; command lines in, written to the device exactly as sent.
async fn client(socket: WebSocket, link: Arc<Link>) {
    let (mut tx, mut rx) = socket.split();
    let status = link.status();
    if status.state != LinkState::Online {
        let why = status
            .reason
            .unwrap_or_else(|| "no device connected".into());
        let _ = tx
            .send(close(CLOSE_NO_DEVICE, format!("no device: {why}")))
            .await;
        return;
    }
    let epoch = status.epoch;
    let mut bytes = link.subscribe();
    let mut state = link.watch();
    loop {
        tokio::select! {
            chunk = bytes.recv() => match chunk {
                Ok(c) => {
                    if tx.send(Message::Binary(c.into())).await.is_err() {
                        return;
                    }
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(n)) => {
                    // A gap would corrupt the stream: say so, never hide it.
                    let _ = tx.send(close(CLOSE_TOO_SLOW, format!("client too slow, {n} chunks lost"))).await;
                    return;
                }
                Err(_) => return,
            },
            changed = state.changed() => {
                let st = state.borrow().clone();
                if changed.is_err() || st.epoch != epoch || st.state != LinkState::Online {
                    // The device's last bytes arrived before the loss: deliver them first.
                    while let Ok(c) = bytes.try_recv() {
                        if tx.send(Message::Binary(c.into())).await.is_err() {
                            return;
                        }
                    }
                    let why = st.reason.unwrap_or_else(|| "link restarted".into());
                    let _ = tx.send(close(CLOSE_LINK_LOST, format!("device link lost: {why}"))).await;
                    return;
                }
            },
            msg = rx.next() => match msg {
                Some(Ok(Message::Text(t))) => link.send(t.as_bytes().to_vec()).await,
                Some(Ok(Message::Binary(b))) => link.send(b.to_vec()).await,
                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => return,
                Some(Ok(_)) => {}
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::parse_serve;

    #[test]
    fn hosts() {
        let local = parse_serve(&[]).unwrap();
        assert!(host_allowed("127.0.0.1:4782", &local));
        assert!(host_allowed("localhost:4782", &local));
        assert!(host_allowed("[::1]:4782", &local));
        assert!(!host_allowed("evil.example:4782", &local));
        assert!(!host_allowed("127.0.0.1.evil.example", &local));
        assert!(!host_allowed("", &local));
    }

    #[test]
    fn origins() {
        let cfg = parse_serve(&["--allow-origin".into(), "https://hw.example".into()]).unwrap();
        assert!(origin_allowed("http://localhost:5173", &cfg));
        assert!(origin_allowed("http://127.0.0.1:4173", &cfg));
        assert!(origin_allowed("https://hw.example", &cfg));
        assert!(!origin_allowed("https://evil.example", &cfg));
        assert!(!origin_allowed("http://localhost.evil.example", &cfg));
        assert!(!origin_allowed("http://localhost:80@evil.example", &cfg));
        assert!(!origin_allowed("null", &cfg));
    }

    #[test]
    fn the_interface_dogd_was_installed_from_is_allowed_unless_refused() {
        let cfg = parse_serve(&[]).unwrap();
        assert!(origin_allowed("https://hardwaredog.org", &cfg));
        assert!(origin_allowed("https://hardwaredog.org/", &cfg));
        assert!(!origin_allowed("http://hardwaredog.org", &cfg));
        assert!(!origin_allowed(
            "https://hardwaredog.org.evil.example",
            &cfg
        ));
        assert!(!origin_allowed(
            "https://www.hardwaredog.org.evil.example",
            &cfg
        ));
        let refused = parse_serve(&["--no-site-origin".into()]).unwrap();
        assert!(!origin_allowed("https://hardwaredog.org", &refused));
        assert!(origin_allowed("http://localhost:5173", &refused));
    }
}

#[cfg(test)]
mod http_tests {
    use super::*;
    use crate::config::{parse_serve, Source};
    use axum::body::Body;
    use axum::http::Request as HttpRequest;
    use tower::ServiceExt;

    fn app(args: &[&str]) -> Router {
        app_with(args, None)
    }

    fn app_with(args: &[&str], lan_token: Option<&str>) -> Router {
        let dir = std::env::temp_dir().join(format!(
            "dogd-api-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let mut a: Vec<String> = args.iter().map(|s| s.to_string()).collect();
        a.extend(["--data".into(), dir.to_string_lossy().into()]);
        let mut cfg = parse_serve(&a).unwrap();
        cfg.lan_token = lan_token.map(str::to_string);
        let store = Arc::new(Store::open(&cfg.data_dir).unwrap());
        let links: Vec<Arc<Link>> = if cfg.links.is_empty() {
            vec![Link::new(
                "D1",
                &Source::None,
                crate::config::Origin::Physical,
                |_, _| {},
            )]
        } else {
            // Links that never connect: a test has no device.
            cfg.links
                .iter()
                .enumerate()
                .map(|(n, l)| Link::new(&format!("D{}", n + 1), &l.source, l.origin, |_, _| {}))
                .collect()
        };
        router(AppState {
            ble: crate::ble::BleScanner::new(),
            lan: crate::lan::LanScanner::new(),
            links: Arc::new(links),
            store,
            discovery: Arc::new(crate::discovery::Discovery::default()),
            cfg: Arc::new(cfg),
        })
    }

    async fn call(
        app: Router,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
    ) -> (StatusCode, HeaderMapLite) {
        call_from(app, "127.0.0.1:50000", method, path, headers).await
    }

    /// A request from a peer at `peer` (this machine, or another one on the LAN).
    async fn call_from(
        app: Router,
        peer: &str,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
    ) -> (StatusCode, HeaderMapLite) {
        let mut req = HttpRequest::builder()
            .method(method)
            .uri(path)
            .extension(ConnectInfo(peer.parse::<std::net::SocketAddr>().unwrap()));
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        let res = app.oneshot(req.body(Body::empty()).unwrap()).await.unwrap();
        let h = res
            .headers()
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_str().unwrap_or("").to_string()))
            .collect();
        (res.status(), h)
    }

    type HeaderMapLite = Vec<(String, String)>;

    /// A local request with a body; the status and the body text.
    async fn call_body(
        app: Router,
        method: &str,
        path: &str,
        origin: &str,
        body: &str,
    ) -> (StatusCode, String) {
        let req = HttpRequest::builder()
            .method(method)
            .uri(path)
            .header("host", "127.0.0.1:4782")
            .header("origin", origin)
            .extension(ConnectInfo(
                "127.0.0.1:50000".parse::<std::net::SocketAddr>().unwrap(),
            ))
            .body(Body::from(body.to_string()))
            .unwrap();
        let res = app.oneshot(req).await.unwrap();
        let status = res.status();
        let bytes = axum::body::to_bytes(res.into_body(), 1 << 20)
            .await
            .unwrap();
        (status, String::from_utf8_lossy(&bytes).into_owned())
    }

    #[tokio::test]
    async fn the_lan_scan_says_what_it_needs_and_refuses_what_it_must() {
        let local = "http://localhost:5173";
        let (s, body) = call_body(app(&[]), "PUT", "/v1/lan/scan", local, "go").await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        assert!(body.contains("action"));
        let (s, _) = call_body(
            app(&[]),
            "PUT",
            "/v1/lan/scan",
            local,
            r#"{"action":"start"}"#,
        )
        .await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        // an interface this computer does not have (or a system dogd does not scan on)
        let (s, body) = call_body(
            app(&[]),
            "PUT",
            "/v1/lan/scan",
            local,
            r#"{"action":"start","iface":"nope0","methods":["mdns"]}"#,
        )
        .await;
        assert_eq!(s, StatusCode::CONFLICT, "{body}");
        let (s, _) = call_body(
            app(&[]),
            "PUT",
            "/v1/lan/scan",
            local,
            r#"{"action":"start","iface":"nope0","methods":["portscan"]}"#,
        )
        .await;
        assert_eq!(s, StatusCode::CONFLICT);
        // stopping when nothing runs is harmless
        let (s, body) = call_body(
            app(&[]),
            "PUT",
            "/v1/lan/scan",
            local,
            r#"{"action":"stop"}"#,
        )
        .await;
        assert_eq!(s, StatusCode::OK);
        assert!(body.contains("\"state\""));
        let (s, body) = call_body(app(&[]), "GET", "/v1/lan/observations?since=0", local, "").await;
        assert_eq!(s, StatusCode::OK);
        assert!(body.contains("\"observations\":[]"));
        // a page from elsewhere cannot start a scan of the network
        let (s, _) = call_body(
            app(&[]),
            "PUT",
            "/v1/lan/scan",
            "https://evil.example",
            r#"{"action":"start","iface":"eth0"}"#,
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn local_requests_are_served() {
        let (s, _) = call(app(&[]), "GET", "/v1/health", &[("host", "127.0.0.1:4782")]).await;
        assert_eq!(s, StatusCode::OK);
        let (s, h) = call(
            app(&[]),
            "GET",
            "/v1/sessions",
            &[
                ("host", "localhost:4782"),
                ("origin", "http://localhost:5173"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::OK);
        assert!(h.contains(&(
            "access-control-allow-origin".into(),
            "http://localhost:5173".into()
        )));
    }

    #[tokio::test]
    async fn a_web_page_from_elsewhere_cannot_drive_the_device() {
        let (s, _) = call(
            app(&[]),
            "GET",
            "/v1/hdp",
            &[
                ("host", "127.0.0.1:4782"),
                ("origin", "https://evil.example"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, _) = call(
            app(&[]),
            "PUT",
            "/v1/sessions/x/hdlog",
            &[
                ("host", "127.0.0.1:4782"),
                ("origin", "https://evil.example"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn every_answer_is_nosniff_and_never_cached() {
        let has = |h: &HeaderMapLite, k: &str, v: &str| h.iter().any(|(a, b)| a == k && b == v);
        for (host, origin, want) in [
            ("127.0.0.1:4782", "http://localhost:5173", StatusCode::OK),
            (
                "evil.example:4782",
                "http://localhost:5173",
                StatusCode::FORBIDDEN,
            ),
            (
                "127.0.0.1:4782",
                "https://evil.example",
                StatusCode::FORBIDDEN,
            ),
        ] {
            let (s, h) = call(
                app(&[]),
                "GET",
                "/v1/health",
                &[("host", host), ("origin", origin)],
            )
            .await;
            assert_eq!(s, want, "{host} {origin}");
            assert!(has(&h, "x-content-type-options", "nosniff"), "{h:?}");
            assert!(has(&h, "cache-control", "no-store"), "{h:?}");
        }
    }

    #[tokio::test]
    async fn the_guard_fails_closed_and_refusals_close_their_connection() {
        let host = [("host", "127.0.0.1:4782")];
        // an Origin that cannot be read, or two of them: never taken for no Origin
        let mut req = HttpRequest::builder()
            .uri("/v1/health")
            .header("host", "127.0.0.1:4782")
            .header(
                "origin",
                HeaderValue::from_bytes(b"http://localhost:5173\xff").unwrap(),
            )
            .extension(ConnectInfo(
                "127.0.0.1:5".parse::<std::net::SocketAddr>().unwrap(),
            ));
        let res = app(&[])
            .oneshot(req.body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::FORBIDDEN);
        assert_eq!(res.headers().get("connection").unwrap(), "close");
        req = HttpRequest::builder()
            .uri("/v1/health")
            .header("host", "127.0.0.1:4782")
            .header("origin", "http://localhost:5173")
            .header("origin", "https://evil.example")
            .extension(ConnectInfo(
                "127.0.0.1:5".parse::<std::net::SocketAddr>().unwrap(),
            ));
        let res = app(&[])
            .oneshot(req.body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::FORBIDDEN);
        // a local origin names its port
        let (st, h) = call(
            app(&[]),
            "GET",
            "/v1/health",
            &[host[0], ("origin", "http://localhost:")],
        )
        .await;
        assert_eq!(st, StatusCode::FORBIDDEN);
        assert_eq!(
            h.iter()
                .find(|(k, _)| k == "connection")
                .map(|(_, v)| v.as_str()),
            Some("close")
        );
        let (st, _) = call(
            app(&[]),
            "GET",
            "/v1/health",
            &[host[0], ("origin", "http://localhost:5173")],
        )
        .await;
        assert_eq!(st, StatusCode::OK);
    }

    /// On a dual-stack socket, 127.0.0.1 arrives as ::ffff:127.0.0.1: still this machine.
    #[tokio::test]
    async fn a_mapped_loopback_peer_is_this_machine() {
        let lan = app_with(&["--listen-lan", "--listen", "[::]:4782"], Some("t0k3n"));
        let (st, _) = call_from(
            lan,
            "[::ffff:127.0.0.1]:50000",
            "GET",
            "/v1/health",
            &[("host", "127.0.0.1:4782")],
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        let lan = app_with(&["--listen-lan", "--listen", "[::]:4782"], Some("t0k3n"));
        let (st, _) = call_from(
            lan,
            "[::ffff:192.168.1.9]:50000",
            "GET",
            "/v1/health",
            &[("host", "192.168.1.2:4782")],
        )
        .await;
        assert_eq!(st, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn dns_rebinding_is_refused() {
        let (s, _) = call(
            app(&[]),
            "GET",
            "/v1/health",
            &[("host", "attacker.example:4782")],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        // with --listen-lan, other machines name dogd by its address: accepted, origins still apply
        for host in ["192.168.1.20:4782", "[fe80::1]:4782", "192.168.1.20"] {
            let (s, _) = call(
                app(&["--listen-lan"]),
                "GET",
                "/v1/health",
                &[("host", host)],
            )
            .await;
            assert_eq!(s, StatusCode::OK, "{host}");
        }
        // ...but a host NAME is still rebinding, even from this machine, which shows no token
        for host in [
            "attacker.example:4782",
            "attacker.example",
            "192.168.1.20.evil.example",
        ] {
            let (s, _) = call(
                app(&["--listen-lan"]),
                "GET",
                "/v1/sessions",
                &[("host", host)],
            )
            .await;
            assert_eq!(s, StatusCode::FORBIDDEN, "{host}");
        }
        let (s, _) = call(
            app(&["--listen-lan"]),
            "GET",
            "/v1/health",
            &[
                ("host", "192.168.1.20:4782"),
                ("origin", "https://evil.example"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn an_allowed_site_gets_private_network_access() {
        let app = app(&["--allow-origin", "https://hardwaredog.example"]);
        let (s, h) = call(
            app,
            "OPTIONS",
            "/v1/link",
            &[
                ("host", "127.0.0.1:4782"),
                ("origin", "https://hardwaredog.example"),
                ("access-control-request-private-network", "true"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::NO_CONTENT);
        assert!(h.contains(&("access-control-allow-private-network".into(), "true".into())));
    }

    #[tokio::test]
    async fn the_hosted_interface_reaches_a_default_dogd() {
        let (s, h) = call(
            app(&[]),
            "OPTIONS",
            "/v1/link",
            &[
                ("host", "127.0.0.1:4782"),
                ("origin", "https://hardwaredog.org"),
                ("access-control-request-private-network", "true"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::NO_CONTENT);
        assert!(h.contains(&("access-control-allow-private-network".into(), "true".into())));
        let (s, _) = call(
            app(&["--no-site-origin"]),
            "GET",
            "/v1/health",
            &[
                ("host", "127.0.0.1:4782"),
                ("origin", "https://hardwaredog.org"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn every_source_is_a_link_of_its_own() {
        let res = app(&[
            "--source",
            "tcp:127.0.0.1:9",
            "--source-origin",
            "simulated",
            "--source",
            "tcp:127.0.0.1:10",
            "--source-origin",
            "simulated",
        ])
        .oneshot(
            HttpRequest::get("/v1/links")
                .header("host", "127.0.0.1:4782")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
        let body = axum::body::to_bytes(res.into_body(), 4096).await.unwrap();
        let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
        let links = v["links"].as_array().unwrap();
        let rows: Vec<_> = links
            .iter()
            .map(|l| (l["dog"].clone(), l["source"].clone(), l["origin"].clone()))
            .collect();
        assert_eq!(
            rows,
            vec![
                (json!("D1"), json!("tcp:127.0.0.1:9"), json!("SIMULATED")),
                (json!("D2"), json!("tcp:127.0.0.1:10"), json!("SIMULATED")),
            ]
        );
    }

    /// A WebSocket upgrade over a real socket: the status line of the answer.
    async fn upgrade(app: Router, path: &str) -> String {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await });
        let mut s = tokio::net::TcpStream::connect(addr).await.unwrap();
        let req = format!(
            "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n",
            addr.port()
        );
        s.write_all(req.as_bytes()).await.unwrap();
        let mut buf = vec![0u8; 512];
        let n = s.read(&mut buf).await.unwrap();
        let text = String::from_utf8_lossy(&buf[..n]).to_string();
        text.lines().next().unwrap_or("").to_string()
    }

    #[tokio::test]
    async fn each_dog_has_its_own_stream() {
        let two = || {
            app(&[
                "--source",
                "tcp:127.0.0.1:9",
                "--source",
                "tcp:127.0.0.1:10",
            ])
        };
        assert!(upgrade(two(), "/v1/hdp/D2").await.contains("101"));
        assert!(upgrade(two(), "/v1/hdp").await.contains("101")); // D1, as before packs
        assert!(upgrade(two(), "/v1/hdp/D3").await.contains("404"));
    }

    #[tokio::test]
    async fn a_phone_loads_the_interface_then_shows_the_token_to_the_api() {
        let lan = || app_with(&["--listen-lan"], Some("0123456789abcdef0123456789abcdef"));
        let host = [("host", "192.168.1.20:4782")];
        // the interface's files need no token (this build may have none: then it says so)
        let (s, h) = call_from(lan(), "192.168.1.31:40000", "GET", "/", &host).await;
        if ui::built_in() {
            assert_eq!(s, StatusCode::OK);
            assert!(h
                .iter()
                .any(|(k, v)| k == "content-type" && v.starts_with("text/html")));
            assert!(h.iter().any(
                |(k, v)| k == "content-security-policy" && v.contains("frame-ancestors 'none'")
            ));
        } else {
            assert_eq!(s, StatusCode::NOT_FOUND);
        }
        // only read: nothing is written through the interface's files
        let (s, _) = call_from(
            lan(),
            "192.168.1.31:40000",
            "PUT",
            "/diagnostic.html",
            &host,
        )
        .await;
        assert_eq!(s, StatusCode::METHOD_NOT_ALLOWED);
        // the API still wants the token, even from the page dogd served
        let page = [
            ("host", "192.168.1.20:4782"),
            ("origin", "http://192.168.1.20:4782"),
        ];
        let (s, _) = call_from(lan(), "192.168.1.31:40000", "GET", "/v1/links", &page).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        let with = [
            ("host", "192.168.1.20:4782"),
            ("origin", "http://192.168.1.20:4782"),
            ("authorization", "Bearer 0123456789abcdef0123456789abcdef"),
        ];
        let (s, h) = call_from(lan(), "192.168.1.31:40000", "GET", "/v1/links", &with).await;
        assert_eq!(s, StatusCode::OK);
        assert!(h
            .iter()
            .any(|(k, v)| k == "cache-control" && v == "no-store"));
        // that page's origin is dogd's own; another address on the same network is not
        let other = [
            ("host", "192.168.1.20:4782"),
            ("origin", "http://192.168.1.99:4782"),
            ("authorization", "Bearer 0123456789abcdef0123456789abcdef"),
        ];
        let (s, _) = call_from(lan(), "192.168.1.31:40000", "GET", "/v1/links", &other).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn the_phone_code_is_given_on_this_machine_only() {
        let lan = || app_with(&["--listen-lan"], Some("0123456789abcdef0123456789abcdef"));
        let token = "Bearer 0123456789abcdef0123456789abcdef";
        // a terminal on this machine (dogd phone)
        let (s, _) = call(lan(), "GET", "/v1/pair", &[("host", "127.0.0.1:4782")]).await;
        assert_eq!(s, StatusCode::OK);
        // the page dogd served, on this machine
        let own = [
            ("host", "127.0.0.1:4782"),
            ("origin", "http://127.0.0.1:4782"),
            ("sec-fetch-site", "same-origin"),
        ];
        let (s, _) = call(lan(), "GET", "/v1/pair", &own).await;
        assert_eq!(s, StatusCode::OK);
        // an allowed site drives this machine's dogd, but does not get the way in for others
        let site = [
            ("host", "127.0.0.1:4782"),
            ("origin", "https://hardwaredog.org"),
        ];
        let (s, _) = call(lan(), "GET", "/v1/pair", &site).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        // a picture of another site sends no Origin, but says it is cross-site
        let img = [("host", "127.0.0.1:4782"), ("sec-fetch-site", "cross-site")];
        let (s, _) = call(lan(), "GET", "/v1/pair", &img).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        // another machine, even with the token
        let (s, _) = call_from(
            lan(),
            "192.168.1.31:40000",
            "GET",
            "/v1/pair",
            &[("host", "192.168.1.20:4782"), ("authorization", token)],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn without_the_network_there_is_no_phone_code() {
        let req = HttpRequest::builder()
            .uri("/v1/pair")
            .header("host", "127.0.0.1:4782")
            .extension(ConnectInfo(
                "127.0.0.1:50000".parse::<std::net::SocketAddr>().unwrap(),
            ))
            .body(Body::empty())
            .unwrap();
        let res = app(&[]).oneshot(req).await.unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        let body = axum::body::to_bytes(res.into_body(), 1 << 20)
            .await
            .unwrap();
        let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(v["lan"], false);
        assert!(v.get("phones").is_none());
    }

    #[tokio::test]
    async fn on_the_network_another_machine_shows_the_token() {
        let lan = || app_with(&["--listen-lan"], Some("0123456789abcdef0123456789abcdef"));
        let host = ("host", "192.168.1.20:4782");
        let peer = "192.168.1.77:50123";
        // without it, nothing: no session, no device
        for path in ["/v1/sessions", "/v1/link", "/v1/hdp"] {
            let (s, _) = call_from(lan(), peer, "GET", path, &[host]).await;
            assert_eq!(s, StatusCode::UNAUTHORIZED, "{path}");
        }
        let (s, _) = call_from(lan(), peer, "PUT", "/v1/devices/HW-X/alias", &[host]).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        // a wrong one, or one of another length
        for bad in [
            "Bearer 0123456789abcdef0123456789abcdee",
            "Bearer 0123",
            "Basic xyz",
        ] {
            let (s, _) = call_from(
                lan(),
                peer,
                "GET",
                "/v1/sessions",
                &[host, ("authorization", bad)],
            )
            .await;
            assert_eq!(s, StatusCode::UNAUTHORIZED, "{bad}");
        }
        // the token, as a header or in the query (a browser WebSocket cannot set headers)
        let (s, _) = call_from(
            lan(),
            peer,
            "GET",
            "/v1/sessions",
            &[
                host,
                ("authorization", "Bearer 0123456789abcdef0123456789abcdef"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call_from(
            lan(),
            peer,
            "GET",
            "/v1/sessions?token=0123456789abcdef0123456789abcdef",
            &[host],
        )
        .await;
        assert_eq!(s, StatusCode::OK);
        // a browser on another machine still needs an allowed origin too
        let (s, _) = call_from(
            lan(),
            peer,
            "GET",
            "/v1/sessions?token=0123456789abcdef0123456789abcdef",
            &[host, ("origin", "https://evil.example")],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        // this machine needs no token, as before
        let (s, _) = call_from(lan(), "127.0.0.1:50000", "GET", "/v1/sessions", &[host]).await;
        assert_eq!(s, StatusCode::OK);
        // a peer that cannot be told apart is not this machine
        let res = lan()
            .oneshot(
                HttpRequest::get("/v1/sessions")
                    .header("host", "192.168.1.20:4782")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
    }

    #[test]
    fn tokens_are_new_each_time_and_long_enough() {
        let a = crate::config::new_token().unwrap();
        let b = crate::config::new_token().unwrap();
        assert_eq!(a.len(), 32);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    #[tokio::test]
    async fn health_is_exactly_what_was_promised() {
        let res = app(&[])
            .oneshot(
                HttpRequest::get("/v1/health")
                    .header("host", "127.0.0.1:4782")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let body = axum::body::to_bytes(res.into_body(), 1024).await.unwrap();
        let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(v, json!({ "status": "ok", "dogd": VERSION, "hdp": 1 }));
    }

    #[tokio::test]
    async fn device_identity_endpoints_answer_and_stay_guarded() {
        let host = [("host", "127.0.0.1:4782")];
        let (s, _) = call(app(&[]), "GET", "/v1/devices", &host).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(app(&[]), "GET", "/v1/devices/events?since=0", &host).await;
        assert_eq!(s, StatusCode::OK);
        // Naming a device that does not exist: not found, nothing created.
        let (s, _) = call(app(&[]), "PUT", "/v1/devices/HW-NOPE/alias", &host).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
        // A page from elsewhere cannot rename devices on this desk.
        let (s, _) = call(
            app(&[]),
            "PUT",
            "/v1/devices/HW-NOPE/alias",
            &[
                ("host", "127.0.0.1:4782"),
                ("origin", "https://evil.example"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        // Binding a port where nothing is attached: not found, nothing written.
        let (s, _) = call(app(&[]), "PUT", "/v1/devices/HW-NOPE/bind", &host).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
        let (s, _) = call(
            app(&[]),
            "PUT",
            "/v1/devices/HW-NOPE/bind",
            &[
                ("host", "127.0.0.1:4782"),
                ("origin", "https://evil.example"),
            ],
        )
        .await;
        assert_eq!(s, StatusCode::FORBIDDEN);
    }
}
