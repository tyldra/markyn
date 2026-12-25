//! Finds a newer version, and replaces a copy that no package manager owns.
//!
//! The list of versions is `latest.json` on the repository's `feed` branch, which
//! `.github/workflows/release.yml` writes. Only a download signed for the version it claims to be
//! is installed.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

use crate::customization::Customization;
use crate::documents::{Documents, Quitting};
use crate::installation::Installation;
use crate::windows;

/// Kept in the customization folder. Not a choice of the user's, so a change to it reloads nothing.
pub const FILE: &str = "updates.json";

const DAY: u64 = 24 * 60 * 60;

/// Set only while building the old copy that `scripts/e2e-test.sh` updates: it installs what it
/// finds without being asked. A release has no way to turn this on.
const UNATTENDED: bool = option_env!("MARKYN_UPDATE_TEST").is_some();

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum State {
    Idle,
    Checking,
    Current,
    Available {
        version: String,
        /// Whether this copy can replace itself.
        itself: bool,
        /// What updates it otherwise, when a package manager does.
        command: Option<&'static str>,
    },
    Downloading {
        version: String,
        percent: Option<u64>,
    },
    /// Goes in when the app quits.
    Ready {
        version: String,
    },
    Failed {
        reason: String,
    },
}

/// What is remembered between runs.
#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Memory {
    checked_at: u64,
    skipped: Option<String>,
    /// The documents that were open when the app restarted into a new version.
    reopen: Vec<PathBuf>,
}

struct Inner {
    state: State,
    found: Option<Update>,
    download: Option<Vec<u8>>,
    /// The documents to open again after a restart.
    open: Vec<PathBuf>,
}

pub struct Updates {
    file: PathBuf,
    inner: Mutex<Inner>,
}

impl Updates {
    pub fn new(folder: &Path) -> Self {
        Self {
            file: folder.join(FILE),
            inner: Mutex::new(Inner {
                state: State::Idle,
                found: None,
                download: None,
                open: Vec::new(),
            }),
        }
    }

    pub fn state(&self) -> State {
        self.lock().state.clone()
    }

    pub fn is_ready(&self) -> bool {
        self.lock().download.is_some()
    }

    pub fn skip(&self, version: String) -> io::Result<()> {
        self.change(|memory| memory.skipped = Some(version))
    }

    /// The documents of the version this one replaced, once.
    pub fn take_reopen(&self) -> Vec<PathBuf> {
        let paths = self.read().reopen;
        // At worst the same documents open again next time.
        if !paths.is_empty() {
            let _ = self.change(|memory| memory.reopen.clear());
        }
        paths
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// A file that cannot be read only means another look at the list of versions.
    fn read(&self) -> Memory {
        fs::read(&self.file)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    fn change(&self, edit: impl FnOnce(&mut Memory)) -> io::Result<()> {
        let _held = self.lock();
        let mut memory = self.read();
        edit(&mut memory);
        if let Some(folder) = self.file.parent() {
            fs::create_dir_all(folder)?;
        }
        fs::write(&self.file, serde_json::to_vec_pretty(&memory)?)
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_secs())
}

/// A clock that went back does not put the next look off.
fn is_due(checked_at: u64, now: u64) -> bool {
    now < checked_at || now - checked_at >= DAY
}

fn set(app: &AppHandle, state: State) {
    app.state::<Updates>().lock().state = state.clone();
    // A window that is closing needs no news.
    let _ = app.emit("update", state);
}

/// Looks once a day while the app runs, unless the user turned that off.
pub fn watch(app: &AppHandle) {
    let Ok(installation) = Installation::find() else {
        return;
    };
    let known = installation.replaces_itself() || installation.update_command().is_some();
    if !known || windows::smoke_report_path().is_some() {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        if UNATTENDED {
            tauri::async_runtime::block_on(async {
                check(&app, false).await;
                download(&app).await;
            });
            eprintln!("update test: {:?}", app.state::<Updates>().state());
            restart(&app);
            return;
        }
        loop {
            thread::sleep(Duration::from_secs(10));
            let wanted = app
                .state::<Customization>()
                .config()
                .settings
                .check_for_updates;
            if wanted && is_due(app.state::<Updates>().read().checked_at, now()) {
                tauri::async_runtime::block_on(check(&app, false));
            }
            thread::sleep(Duration::from_secs(60 * 60));
        }
    });
}

/// Looks for a newer version. One nobody asked for says nothing unless it finds something.
pub async fn check(app: &AppHandle, asked: bool) {
    let updates = app.state::<Updates>();
    if matches!(
        updates.state(),
        State::Checking | State::Downloading { .. } | State::Ready { .. }
    ) {
        return;
    }
    if asked {
        set(app, State::Checking);
    }
    let found = match app
        .updater_builder()
        .timeout(Duration::from_secs(20))
        .build()
    {
        Ok(updater) => updater.check().await,
        Err(error) => Err(error),
    };
    if found.is_ok() {
        // At worst the next look comes sooner.
        let _ = updates.change(|memory| memory.checked_at = now());
    }
    match found {
        Ok(Some(update)) => {
            let version = update.version.clone();
            let copy = Installation::find().ok();
            updates.lock().found = Some(update);
            set(
                app,
                State::Available {
                    version: version.clone(),
                    itself: copy.as_ref().is_some_and(Installation::replaces_itself),
                    command: copy.as_ref().and_then(Installation::update_command),
                },
            );
            if !asked && updates.read().skipped.as_ref() != Some(&version) {
                announce(app);
            }
        }
        Ok(None) => set(app, State::Current),
        Err(_) if !asked => {}
        Err(error) => set(
            app,
            State::Failed {
                reason: match error {
                    Error::ReleaseNotFound => {
                        "There is no list of versions yet, or GitHub could not give it.".to_owned()
                    }
                    Error::Reqwest(_) => "GitHub could not be reached.".to_owned(),
                    error => format!("The list of versions could not be read: {error}."),
                },
            },
        ),
    }
}

/// Tells one window, so that the same message is not in every one.
fn announce(app: &AppHandle) {
    let open = app.webview_windows();
    let window = open
        .values()
        .find(|window| window.is_focused().unwrap_or(false))
        .or_else(|| open.values().next());
    if let Some(window) = window {
        let _ = app.emit_to(window.label(), "update-found", ());
    }
}

/// Fetches the version that was found and checks its signature. It goes in when the app quits.
pub async fn download(app: &AppHandle) {
    let updates = app.state::<Updates>();
    if !matches!(updates.state(), State::Available { itself: true, .. }) {
        return;
    }
    let Some(update) = updates.lock().found.clone() else {
        return;
    };
    let version = update.version.clone();
    let progress = |percent| State::Downloading {
        version: version.clone(),
        percent,
    };
    set(app, progress(None));
    let (mut received, mut shown) = (0, None);
    let result = update
        .download(
            |length, total| {
                received += length as u64;
                let percent = total
                    .filter(|total| *total > 0)
                    .map(|total| (received * 100 / total).min(100));
                if percent != shown {
                    shown = percent;
                    set(app, progress(percent));
                }
            },
            || {},
        )
        .await;
    match result {
        Ok(bytes) => {
            updates.lock().download = Some(bytes);
            set(app, State::Ready { version });
        }
        Err(error) => {
            let reason = format!("Version {version} could not be downloaded: {error}.");
            set(app, State::Failed { reason });
        }
    }
}

/// Closes every window, which may ask about unsaved changes. The rest follows once all are gone.
pub fn restart(app: &AppHandle) {
    let updates = app.state::<Updates>();
    if !updates.is_ready() {
        return;
    }
    updates.lock().open = app.state::<Documents>().paths();
    app.state::<Quitting>().begin_restart();
    windows::close_all(app);
}

/// Puts the new version in place of this one, once every window has closed, and ends the app.
pub fn finish(app: &AppHandle, restart: bool) {
    let updates = app.state::<Updates>();
    let (update, bytes, open) = {
        let mut inner = updates.lock();
        (
            inner.found.take(),
            inner.download.take(),
            std::mem::take(&mut inner.open),
        )
    };
    if let (Some(update), Some(bytes)) = (update, bytes) {
        if restart {
            // At worst the new version starts with an empty document.
            let _ = updates.change(|memory| memory.reopen = open);
        }
        // On Windows this starts the installer and ends the app.
        if let Err(error) = update.restart_after_install(restart).install(bytes) {
            app.dialog()
                .message(format!(
                    "This version stays as it is. The new one could not be installed: {error}."
                ))
                .title("Markyn was not updated")
                .kind(MessageDialogKind::Warning)
                .blocking_show();
        }
    }
    if restart {
        app.restart();
    }
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn looks_again_after_a_day_or_when_the_clock_went_back() {
        assert!(is_due(0, 1_800_000_000));
        assert!(!is_due(1_800_000_000, 1_800_000_000 + DAY - 1));
        assert!(is_due(1_800_000_000, 1_800_000_000 + DAY));
        assert!(is_due(1_800_000_000, 1_700_000_000));
    }

    #[test]
    fn documents_open_again_only_once() {
        let folder = tempfile::tempdir().unwrap();
        let updates = Updates::new(&folder.path().join("settings"));
        assert!(updates.take_reopen().is_empty());
        updates.skip("0.2.0".to_owned()).unwrap();
        updates
            .change(|memory| memory.reopen = vec!["/a.md".into()])
            .unwrap();
        assert_eq!(updates.take_reopen(), [PathBuf::from("/a.md")]);
        assert!(updates.take_reopen().is_empty());
        assert_eq!(updates.read().skipped.as_deref(), Some("0.2.0"));
    }
}
