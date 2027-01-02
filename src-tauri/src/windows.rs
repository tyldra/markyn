//! Document windows.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use tauri::window::Color;
use tauri::{
    AppHandle, Manager, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::customization::Customization;
use crate::documents::{Documents, Quitting};
use crate::folders::Folders;
use crate::menu;
use crate::recent::Recent;
use crate::settings::Appearance;
use crate::watcher::Watcher;

static NEXT: AtomicU32 = AtomicU32::new(1);

/// The windows not shown yet, by label. An empty page is white, whatever the theme, so each waits
/// until its page has the look and the text.
#[derive(Default)]
pub struct Waiting(Mutex<HashSet<String>>);

impl Waiting {
    fn add(&self, label: &str) {
        let mut labels = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        labels.insert(label.to_owned());
    }

    /// Whether it was still waiting. Only the first to ask gets a yes.
    fn end(&self, label: &str) -> bool {
        let mut labels = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        labels.remove(label)
    }
}

/// Longer than any page needs. One that failed to load is shown too, so it can be closed.
const LONGEST_WAIT: Duration = Duration::from_secs(3);

/// Where a debug build writes what its page shows, for `scripts/smoke.sh`.
pub fn smoke_report_path() -> Option<PathBuf> {
    if !cfg!(debug_assertions) {
        return None;
    }
    std::env::var_os("MARKYN_SMOKE_REPORT").map(PathBuf::from)
}

/// Shows a file in a window of its own, a folder beside an empty document, or only that
/// document. Says why when it cannot, and returns whether it is open now.
pub fn open(app: &AppHandle, path: Option<PathBuf>) -> bool {
    // The app would end without asking about what was typed in it.
    if app.state::<Quitting>().is_ending() {
        return false;
    }
    let documents = app.state::<Documents>();
    if let Some(window) = path
        .as_deref()
        .and_then(|path| documents.window_showing(path))
        .and_then(|label| app.get_webview_window(&label))
    {
        // Only brings an existing window forward; the document is open either way.
        let _ = window.set_focus();
        if let Some(path) = &path {
            remember(app, path);
        }
        return true;
    }
    let label = format!("document-{}", NEXT.fetch_add(1, Ordering::Relaxed));
    let result = match &path {
        Some(path) if path.is_dir() => app
            .state::<Folders>()
            .choose(&label, path)
            .map(|()| Documents::untitled().name),
        Some(path) => documents.read(&label, path).map(|opened| opened.name),
        None => Ok(Documents::untitled().name),
    };
    let result = result
        .map_err(|error| error.to_string())
        .and_then(|name| build(app, &label, &name).map_err(|error| error.to_string()));
    if let Err(error) = result {
        documents.close(&label);
        app.state::<Folders>().close(&label);
        let name = path.unwrap_or_default();
        app.dialog()
            .message(format!("{} could not be opened: {error}.", name.display()))
            .title("Markyn")
            .kind(MessageDialogKind::Error)
            .show(|_| {});
        return false;
    }
    if let Some(path) = &path {
        remember(app, path);
    }
    true
}

/// Notes a file or folder among the recent ones.
pub fn remember(app: &AppHandle, path: &Path) {
    // Nothing was lost but an entry in a list, so opening goes on without a word.
    let _ = app.state::<Recent>().add(path);
    let _ = menu::refresh(app);
}

/// Closes the windows one by one, so each can ask about unsaved changes.
pub fn close_all(app: &AppHandle) {
    for window in app.webview_windows().values() {
        // The page answers this by asking about unsaved changes and closing itself.
        let _ = window.close();
    }
}

fn build(app: &AppHandle, label: &str, name: &str) -> tauri::Result<()> {
    let hidden = smoke_report_path().is_some();
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::default())
        .title(name)
        .inner_size(1000.0, 760.0)
        .min_inner_size(380.0, 320.0)
        .visible(false)
        .focused(!hidden)
        // The page stores nothing itself, so the web view should leave nothing behind either.
        .incognito(true)
        // Dropped pictures arrive in the page, which knows where in the text they belong.
        .disable_drag_drop_handler()
        .theme(theme(app))
        // The page is the app; links in a document open elsewhere.
        .on_navigation(|url| {
            matches!(url.scheme(), "tauri")
                || matches!(url.host_str(), Some("tauri.localhost"))
                || (cfg!(debug_assertions) && url.host_str() == Some("127.0.0.1"))
        });
    // A page nobody sees is slowed down, which a smoke run would wait on.
    let builder = if hidden {
        builder.background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
    } else {
        builder
    };
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(18.0, 24.0));
    if !hidden {
        app.state::<Waiting>().add(label);
    }
    let window = builder.build()?;
    let late = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(LONGEST_WAIT);
        show(&late);
    });
    let app = app.clone();
    let label = label.to_owned();
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            app.state::<Documents>().close(&label);
            app.state::<Folders>().close(&label);
            app.state::<Waiting>().end(&label);
            follow_files(&app);
        }
    });
    Ok(())
}

/// Shows a window that was waiting for its page. One the user hid since stays hidden.
fn show(window: &WebviewWindow) {
    if window.state::<Waiting>().end(window.label()) {
        // It has no other way to appear, and one that is closing needs none.
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// The page has its look: what is behind it takes the same color, which shows for a moment before
/// the page is drawn and while the window grows.
pub fn page_ready(window: &WebviewWindow, [red, green, blue]: [u8; 3]) {
    let _ = window.set_background_color(Some(Color(red, green, blue, 255)));
    show(window);
}

/// Names a window in the window list and the Dock; the page draws the name itself.
pub fn set_title(window: &WebviewWindow, name: &str) {
    // A window that is closing needs no name.
    let _ = window.set_title(name);
    #[cfg(target_os = "macos")]
    let _ = window.run_on_main_thread(restore_window_buttons);
}

/// A new title makes macOS move the window buttons to their standard place. They go back to ours
/// when the window's view is drawn, which comes after that layout.
#[cfg(target_os = "macos")]
fn restore_window_buttons() {
    let Some(main_thread) = objc2::MainThreadMarker::new() else {
        return;
    };
    for window in objc2_app_kit::NSApplication::sharedApplication(main_thread).windows() {
        if let Some(view) = window.contentView() {
            view.setNeedsDisplay(true);
        }
    }
}

pub fn follow_files(app: &AppHandle) {
    if let Some(watcher) = app.try_state::<Watcher>() {
        watcher.follow(app.state::<Documents>().folders());
    }
}

fn theme(app: &AppHandle) -> Option<Theme> {
    match app.state::<Customization>().config().settings.appearance {
        Appearance::System => None,
        Appearance::Light => Some(Theme::Light),
        Appearance::Dark => Some(Theme::Dark),
    }
}

/// Makes windows light or dark, which also decides the picture a document's <picture> shows.
pub fn apply_appearance(app: &AppHandle) {
    app.set_theme(theme(app));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_is_shown_once() {
        let waiting = Waiting::default();
        waiting.add("document-1");
        assert!(!waiting.end("document-2"));
        assert!(waiting.end("document-1"));
        assert!(!waiting.end("document-1"));
    }
}
