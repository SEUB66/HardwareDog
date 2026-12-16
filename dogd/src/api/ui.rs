//! The interface, served by dogd itself: what a phone opens on the network
//! (dogd --listen-lan, http://ADDRESS:4782/). A page from the Internet
//! cannot do it: an https page may not call plain http on the network, and
//! 127.0.0.1 on a phone is the phone. The files are the web build, put into
//! the binary when it was built (build.rs, DOGD_UI): the interface of this
//! dogd's version. Nothing here is secret; the API behind it still asks a
//! phone for the token.

use axum::body::Body;
use axum::extract::Request;
use axum::http::{header, HeaderValue, Method, StatusCode};
use axum::response::{IntoResponse, Response};

include!(concat!(env!("OUT_DIR"), "/ui_files.rs"));

/// The page the interface starts from.
pub const ENTRY: &str = "diagnostic.html";

/// Whether this dogd was built with the interface.
pub fn built_in() -> bool {
    !FILES.is_empty()
}

fn find(path: &str) -> Option<&'static [u8]> {
    FILES
        .binary_search_by(|(p, _)| p.cmp(&path))
        .ok()
        .map(|i| FILES[i].1)
}

pub(crate) fn content_type(path: &str) -> &'static str {
    match path.rsplit_once('.').map_or("", |(_, e)| e) {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "webmanifest" => "application/manifest+json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "webp" => "image/webp",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "txt" | "md" => "text/plain; charset=utf-8",
        "xml" => "application/xml",
        "pdf" => "application/pdf",
        _ => "application/octet-stream",
    }
}

/// The page names the dogd that served it: the interface then talks to
/// this address, not to 127.0.0.1 (web/src/core/dogd.ts).
pub(crate) fn mark(html: &[u8]) -> Vec<u8> {
    let text = String::from_utf8_lossy(html);
    let meta = format!(
        "<head><meta name=\"hwdog-dogd\" content=\"{}\">",
        super::VERSION
    );
    text.replacen("<head>", &meta, 1).into_bytes()
}

/// GET or HEAD of a file of the interface; `/` is the interface itself.
pub async fn serve(req: Request) -> Response {
    if req.method() != Method::GET && req.method() != Method::HEAD {
        return (
            StatusCode::METHOD_NOT_ALLOWED,
            "dogd serves its interface to read only",
        )
            .into_response();
    }
    if !built_in() {
        return (
            StatusCode::NOT_FOUND,
            "this dogd was built without its interface (DOGD_UI, docs/DOGD.md): on this computer, open https://hardwaredog.org",
        )
            .into_response();
    }
    let path = req.uri().path().trim_start_matches('/');
    let path = if path.is_empty() { ENTRY } else { path };
    let Some(bytes) = find(path) else {
        return (StatusCode::NOT_FOUND, "no such file in dogd's interface").into_response();
    };
    let html = path.ends_with(".html");
    let body = if html {
        Body::from(mark(bytes))
    } else {
        Body::from(bytes)
    };
    let mut res = Response::new(body);
    let h = res.headers_mut();
    h.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(content_type(path)),
    );
    // Built names carry their content's hash: kept a year. A page is asked again each time.
    h.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(if path.starts_with("assets/") {
            "public, max-age=31536000, immutable"
        } else {
            "no-cache"
        }),
    );
    if html {
        // Never inside another site's frame.
        h.insert(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static("frame-ancestors 'none'"),
        );
        h.insert(
            header::REFERRER_POLICY,
            HeaderValue::from_static("no-referrer"),
        );
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_get_their_type_and_the_page_names_dogd() {
        assert_eq!(
            content_type("assets/diagnostic-x.js"),
            "text/javascript; charset=utf-8"
        );
        assert_eq!(content_type("assets/hd-tv.webp"), "image/webp");
        assert_eq!(
            content_type("manifest.webmanifest"),
            "application/manifest+json"
        );
        assert_eq!(content_type("unknown"), "application/octet-stream");
        let page = mark(b"<!doctype html><html><head><title>x</title></head></html>");
        let page = String::from_utf8(page).unwrap();
        assert!(page.contains(&format!(
            "<head><meta name=\"hwdog-dogd\" content=\"{}\"><title>",
            crate::api::VERSION
        )));
    }

    #[test]
    fn the_files_are_sorted_for_the_lookup() {
        assert!(FILES.windows(2).all(|w| w[0].0 < w[1].0));
        if built_in() {
            assert!(find(ENTRY).is_some());
        }
    }
}
