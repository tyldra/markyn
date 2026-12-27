// No console window beside the app on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod convert;
mod customization;
mod documents;
mod folders;
mod fonts;
mod images;
mod installation;
mod menu;
mod protocol;
mod recent;
mod settings;
mod text_file;
mod uninstall;
mod updates;
mod watcher;
mod windows;

use std::path::PathBuf;

use customization::Customization;
use documents::{Documents, Quitting};
use tauri::Manager;
use watcher::Watcher;

fn main() {
    let mut arguments = std::env::args_os().skip(1);
    if arguments.next().is_some_and(|first| first == "--uninstall") {
        let confirmed = arguments.next().is_some_and(|second| second == "--yes");
        std::process::exit(uninstall::from_terminal(confirmed));
    }
    let customization = Customization::open(customization::folder());
    let recent = recent::Recent::new(customization.folder());
    let updates = updates::Updates::new(customization.folder());
    let builder = tauri::Builder::default();
    #[cfg(not(target_os = "macos"))]
    let builder = if windows::smoke_report_path().is_some() {
        // Several smoke runs open at the same time, each with a file of its own.
        builder
    } else {
        builder.plugin(tauri_plugin_single_instance::init(
            |app, arguments, folder| {
                let folder = PathBuf::from(folder);
                open_arguments(
                    app,
                    arguments.into_iter().skip(1).map(|path| folder.join(path)),
                );
            },
        ))
    };
    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(customization)
        .manage(recent)
        .manage(updates)
        .manage(Documents::default())
        .manage(folders::Folders::default())
        .manage(Quitting::default())
        .manage(windows::Waiting::default())
        .register_asynchronous_uri_scheme_protocol("markyn", protocol::respond)
        .invoke_handler(tauri::generate_handler![
            commands::start,
            commands::page_ready,
            commands::new_window,
            commands::open,
            commands::open_link,
            commands::list_recent,
            commands::open_recent,
            commands::clear_recent,
            commands::save,
            commands::save_all,
            commands::duplicate,
            commands::rename,
            commands::move_to,
            commands::move_to_trash,
            commands::reveal,
            commands::keep_open,
            commands::uninstall_plan,
            commands::uninstall,
            commands::check_for_update,
            commands::install_update,
            commands::postpone_update,
            commands::cancel_update,
            commands::skip_update,
            commands::reload,
            commands::confirm_close,
            commands::update_settings,
            commands::update_keymap,
            commands::open_config_folder,
            commands::list_fonts,
            commands::list_folder,
            commands::find_files,
            commands::create_file,
            commands::open_file,
            commands::open_folder,
            commands::add_image,
            commands::pick_images,
            commands::export_html,
            commands::export_document,
            commands::print,
            commands::smoke_report,
        ])
        .setup(|app| {
            // A smoke run must not appear in the Dock or take the keyboard.
            #[cfg(target_os = "macos")]
            if windows::smoke_report_path().is_some() {
                app.set_activation_policy(tauri::ActivationPolicy::Prohibited);
            }
            let handle = app.handle();
            menu::install(handle)?;
            app.manage(Watcher::start(handle.clone())?);
            windows::apply_appearance(handle);
            let folder = std::env::current_dir().unwrap_or_default();
            open_arguments(
                handle,
                std::env::args_os()
                    .skip(1)
                    .map(|path| folder.join(path))
                    .chain(app.state::<updates::Updates>().take_reopen()),
            );
            updates::watch(handle);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("the app's own configuration is valid");
    app.run(on_event);
}

fn on_event(app: &tauri::AppHandle, event: tauri::RunEvent) {
    match event {
        // The last window has closed.
        tauri::RunEvent::ExitRequested {
            code: None, api, ..
        } if app.state::<Quitting>().take_uninstall() => {
            api.prevent_exit();
            let app = app.clone();
            tauri::async_runtime::spawn_blocking(move || uninstall::finish(&app));
        }
        tauri::RunEvent::ExitRequested {
            code: None, api, ..
        } if app.state::<updates::Updates>().is_ready()
            && (cfg!(not(target_os = "macos")) || app.state::<Quitting>().is_on()) =>
        {
            api.prevent_exit();
            let restart = app.state::<Quitting>().take_restart();
            let app = app.clone();
            tauri::async_runtime::spawn_blocking(move || updates::finish(&app, restart));
        }
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Opened { urls } => {
            open_arguments(app, urls.iter().filter_map(|url| url.to_file_path().ok()));
        }
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen {
            has_visible_windows: false,
            ..
        } => {
            windows::open(app, None);
        }
        // A Mac app stays open without windows, as its menu bar still works.
        #[cfg(target_os = "macos")]
        tauri::RunEvent::ExitRequested {
            code: None, api, ..
        } if !app.state::<Quitting>().is_on() => {
            api.prevent_exit();
        }
        _ => {}
    }
}

/// Opens each file, or an empty document when there is none and no window yet.
fn open_arguments(app: &tauri::AppHandle, paths: impl Iterator<Item = PathBuf>) {
    let mut opened = false;
    for path in paths {
        windows::open(app, Some(path));
        opened = true;
    }
    if !opened && app.webview_windows().is_empty() {
        windows::open(app, None);
    }
}
