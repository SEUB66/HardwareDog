//! A phone on the same network: the address it opens and the code to scan.
//!
//! With --listen-lan, dogd serves its interface (ui.rs) to other machines,
//! which show the token printed at start. A phone gets both from one link,
//! `http://ADDRESS:PORT/#pair=TOKEN`, shown as a QR code at start and by
//! `dogd phone`. The token rides in the part after `#`: a browser never
//! sends it in a request, so it is in no log; the page keeps it and shows
//! it to the API itself (web/src/core/dogd.ts).

use std::net::{Ipv4Addr, UdpSocket};

use qrcode::render::svg;
use qrcode::render::unicode::Dense1x2;
use qrcode::QrCode;

/// The link a phone opens: the interface, and the token after `#`.
pub fn link(address: Ipv4Addr, port: u16, token: &str) -> String {
    format!("http://{address}:{port}/#pair={token}")
}

/// This computer's addresses a phone on the same network can reach: the up,
/// private IPv4 addresses (RFC 1918 or link-local), the address of the
/// default route first. With no list from the system, the default route's
/// address alone.
pub async fn addresses() -> Vec<(String, Ipv4Addr)> {
    let default = default_route_address();
    let mut found: Vec<(String, Ipv4Addr)> = crate::lan::host_interfaces()
        .await
        .unwrap_or_default()
        .into_iter()
        .filter(|i| i.up && !i.loopback && i.private)
        .map(|i| (i.name, i.address))
        .collect();
    found.sort_by_key(|(_, a)| Some(*a) != default);
    if found.is_empty() {
        if let Some(a) = default {
            found.push(("default route".into(), a));
        }
    }
    found
}

/// The address the system would send from on the default route. A UDP
/// socket only chooses its route when "connected": nothing is sent, and
/// 192.0.2.1 (TEST-NET-1) is an address no network answers.
fn default_route_address() -> Option<Ipv4Addr> {
    let s = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    s.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).ok()?;
    match s.local_addr().ok()?.ip() {
        std::net::IpAddr::V4(a) if !a.is_unspecified() && !a.is_loopback() => Some(a),
        _ => None,
    }
}

/// The code for a terminal, one line per two rows of modules. Light modules
/// are drawn, dark ones left blank: on a dark terminal it reads as a plain
/// code, with its quiet zone.
pub fn qr_lines(text: &str) -> Vec<String> {
    let Ok(code) = QrCode::new(text.as_bytes()) else {
        return Vec::new();
    };
    code.render::<Dense1x2>()
        .dark_color(Dense1x2::Light)
        .light_color(Dense1x2::Dark)
        .quiet_zone(true)
        .build()
        .lines()
        .map(str::to_string)
        .collect()
}

/// The code as an SVG picture, dark on light, for a page.
pub fn qr_svg(text: &str) -> Option<String> {
    let code = QrCode::new(text.as_bytes()).ok()?;
    Some(
        code.render::<svg::Color<'_>>()
            .min_dimensions(240, 240)
            .dark_color(svg::Color("#0b0d10"))
            .light_color(svg::Color("#ffffff"))
            .quiet_zone(true)
            .build(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_link_holds_the_token_after_the_hash() {
        let l = link(Ipv4Addr::new(192, 168, 1, 20), 4782, "00ff");
        assert_eq!(l, "http://192.168.1.20:4782/#pair=00ff");
        // what a browser sends stops at '#': the token is in no request line
        assert!(!l.split('#').next().unwrap().contains("00ff"));
    }

    #[test]
    fn codes_are_drawn_for_a_terminal_and_a_page() {
        let l = link(
            Ipv4Addr::new(10, 0, 0, 7),
            4782,
            "0123456789abcdef0123456789abcdef",
        );
        let lines = qr_lines(&l);
        assert!(lines.len() > 10);
        // every line the same width, nothing but blocks and spaces
        assert!(lines
            .iter()
            .all(|x| x.chars().count() == lines[0].chars().count()));
        assert!(lines
            .iter()
            .flat_map(|x| x.chars())
            .all(|c| " ▀▄█".contains(c)));
        let svg = qr_svg(&l).unwrap();
        assert!(svg.starts_with("<?xml") && svg.contains("<svg"));
    }
}
