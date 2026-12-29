#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod media;
use tauri::{DragDropEvent, Emitter, Manager, WindowEvent};

fn main() {
    tauri::Builder::default()
        .manage(media::EditorState::default())
        .setup(|app| {
            let config = &app.config().app.windows[0];
            tauri::WebviewWindowBuilder::from_config(app, config)?
                .data_directory(media::environment::web_profile()?)
                .prevent_overflow()
                .build()?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                if !paths.is_empty() {
                    let state = window.state::<media::EditorState>();
                    let _ = window.emit("edits-drop", state.stage(paths.clone()));
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            media::open_clip,
            media::extras::speech_ranges,
            media::extras::validate_masks,
            media::extras::motion::suggest_motion,
            media::finish::store_art,
            media::finish::clear_temp_art,
            media::finish::open_art,
            media::finish::import_sound,
            media::finish::sound_path,
            media::finish::export_slides,
            media::finish::save_text_file,
            media::finish::export_subtitles,
            media::finish::trial_preview,
            media::finish::export_trials,
            media::environment::system_info,
            media::environment::open_location,
            media::desk::pick_files,
            media::shelf::list_media,
            media::shelf::read_frame,
            media::shelf::play_file,
            media::shelf::use_reference,
            media::shelf::save_meme,
            media::shelf::fit_faces,
            media::assistant::ask_provider,
            media::desk::load_desk,
            media::desk::save_desk,
            media::reference::list_styles,
            media::reference::analyze_reference,
            media::reference::refine_reference,
            media::reference::open_style,
            media::reference::save_style,
            media::close_clip,
            media::save_project,
            media::render,
            media::cancel
        ])
        .build(tauri::generate_context!())
        .expect("Could not start Hey Nerd Edits")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<media::EditorState>().clear();
            }
        });
}
