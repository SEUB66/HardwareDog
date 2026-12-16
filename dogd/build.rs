//! The interface dogd serves on the network, built in: a phone opens it from
//! dogd itself (dogd --listen-lan, src/api/ui.rs). DOGD_UI names the folder
//! web/scripts/dogd-ui.mjs made from a web build; every file in it becomes
//! part of the binary. Without DOGD_UI, dogd has no interface to serve and
//! says so: everything else works the same.

use std::path::{Path, PathBuf};
use std::{env, fs};

fn walk(root: &Path, dir: &Path, files: &mut Vec<(String, PathBuf)>) {
    for entry in fs::read_dir(dir).expect("DOGD_UI: unreadable folder") {
        let path = entry.expect("DOGD_UI: unreadable entry").path();
        if path.is_dir() {
            walk(root, &path, files);
        } else {
            let rel = path.strip_prefix(root).unwrap();
            let rel: Vec<String> = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect();
            files.push((rel.join("/"), path));
        }
    }
}

fn main() {
    println!("cargo:rerun-if-env-changed=DOGD_UI");
    let mut files = Vec::new();
    if let Some(dir) = env::var_os("DOGD_UI").filter(|d| !d.is_empty()) {
        let dir = fs::canonicalize(&dir).expect("DOGD_UI: no such folder");
        println!("cargo:rerun-if-changed={}", dir.display());
        walk(&dir, &dir, &mut files);
        assert!(
            files.iter().any(|(rel, _)| rel == "diagnostic.html"),
            "DOGD_UI: no diagnostic.html (node scripts/dogd-ui.mjs in web/ after npm run build)"
        );
    }
    // Sorted: the binary is the same for the same files, and a lookup is a binary search.
    files.sort();
    let mut code = String::from("pub static FILES: &[(&str, &[u8])] = &[\n");
    for (rel, path) in &files {
        println!("cargo:rerun-if-changed={}", path.display());
        code += &format!(
            "    ({rel:?}, include_bytes!({:?})),\n",
            path.display().to_string()
        );
    }
    code += "];\n";
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("ui_files.rs");
    fs::write(out, code).unwrap();
}
