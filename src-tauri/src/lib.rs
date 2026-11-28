mod ass_generator;
mod ffmpeg_export;
mod font_manager;
mod native_overlay;

use ffmpeg_export::{
    check_ffmpeg, save_temp_file, start_native_export, stop_native_export, FfmpegExportState,
};
use font_manager::{inspect_font_family, list_system_fonts};

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(FfmpegExportState::default())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            check_ffmpeg,
            save_temp_file,
            start_native_export,
            stop_native_export,
            list_system_fonts,
            inspect_font_family,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
