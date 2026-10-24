fn main() {
    #[cfg(feature = "desktop-template")]
    tauri_build::build()
}
