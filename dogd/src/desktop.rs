//! The person at this computer, not a terminal user: dogd started with a
//! double-click (or `dogd` alone) opens its interface in the browser, and
//! on Windows its window stays open when something went wrong, so that
//! the reason can be read before it closes.

/// Open `url` in the person's browser: `start` on Windows, `open` on macOS,
/// `xdg-open` elsewhere. Nothing is waited for. HWDOG_NO_BROWSER set: not
/// opened (tests, machines without a screen).
pub fn open_browser(url: &str) -> Result<(), String> {
    if std::env::var_os("HWDOG_NO_BROWSER").is_some() {
        return Err("HWDOG_NO_BROWSER is set".into());
    }
    let mut cmd = if cfg!(target_os = "windows") {
        // `start` is cmd's; the empty "" is the window title it expects
        // before a quoted argument. The URL holds no character cmd reads.
        let mut c = std::process::Command::new("cmd");
        c.args(["/C", "start", "", url]);
        c
    } else if cfg!(target_os = "macos") {
        let mut c = std::process::Command::new("open");
        c.arg(url);
        c
    } else {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(url);
        c
    };
    cmd.stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    // Reaped when it ends, without holding dogd.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

/// Windows: is this window dogd's alone (started from Explorer, a
/// shortcut, a download bar), so that it closes when dogd ends? Elsewhere,
/// and in a terminal, false.
#[cfg(target_os = "windows")]
pub fn own_window() -> bool {
    let mut ids = [0u32; 2];
    // SAFETY: the buffer and its length match; the call only fills it.
    let n =
        unsafe { windows_sys::Win32::System::Console::GetConsoleProcessList(ids.as_mut_ptr(), 2) };
    n == 1
}

#[cfg(not(target_os = "windows"))]
pub fn own_window() -> bool {
    false
}

/// Name the window, where the system has one to name.
pub fn title(text: &str) {
    #[cfg(target_os = "windows")]
    {
        let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        // SAFETY: a NUL-terminated UTF-16 string that outlives the call.
        unsafe {
            windows_sys::Win32::System::Console::SetConsoleTitleW(wide.as_ptr());
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = text;
}

/// Keep a window that is dogd's alone open until the person presses Enter.
pub fn hold() {
    if own_window() {
        println!();
        println!("Press Enter to close this window.");
        let mut line = String::new();
        let _ = std::io::stdin().read_line(&mut line);
    }
}
