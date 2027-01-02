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
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

use crate::customization::Customization;
use crate::documents::{Documents, Quitting};
use crate::installation::{Installation, Outcome};
use crate::windows;

/// Kept in the customization folder. Not a choice of the user's, so a change to it reloads nothing.
pub const FILE: &str = "updates.json";

const HOUR: u64 = 60 * 60;
const DAY: u64 = 24 * HOUR;

/// What puts a new version in place of this one.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Way {
    /// The app itself.
    Itself,
    /// The system's package manager, which asks for the password.
    Package,
    /// The user, from the release's page.
    Page,
}

impl Way {
    pub fn of(copy: Option<&Installation>) -> Self {
        match copy {
            Some(copy) if copy.replaces_itself() => Self::Itself,
            Some(copy) if copy.update_command().is_some() => Self::Package,
            _ => Self::Page,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum State {
    Idle,
    Checking,
    Current,
    Available {
        version: String,
        notes: Vec<String>,
        way: Way,
    },
    Downloading {
        version: String,
        percent: Option<u64>,
    },
    /// The package manager is at work.
    Installing {
        version: String,
    },
    /// Takes over when the app restarts or quits.
    Ready {
        version: String,
        notes: Vec<String>,
    },
    Failed {
        /// None when the list of versions could not be read.
        version: Option<String>,
        reason: String,
    },
}

/// What is remembered between runs.
#[derive(Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Memory {
    checked_at: u64,
    skipped: Option<String>,
    /// The version put off last, and when.
    postponed: Option<(String, u64)>,
    /// The documents that were open when the app restarted into a new version.
    reopen: Vec<PathBuf>,
    /// The version that ran last.
    ran: Option<String>,
}

impl Memory {
    /// Whether the user put this version off within the last day.
    fn is_put_off(&self, version: &str, now: u64) -> bool {
        self.postponed
            .as_ref()
            .is_some_and(|(put_off, when)| put_off == version && !has_passed(DAY, *when, now))
    }
}

struct Inner {
    state: State,
    found: Option<Update>,
    download: Option<Vec<u8>>,
    /// The package manager has put the new version in place already.
    installed: bool,
    /// The user chose the update, so the app restarts once it is ready.
    wanted: bool,
    /// The download, for stopping it.
    task: Option<JoinHandle<()>>,
    /// There was no window to tell about the new version.
    untold: bool,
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
                installed: false,
                wanted: false,
                task: None,
                untold: false,
                open: Vec::new(),
            }),
        }
    }

    pub fn state(&self) -> State {
        self.lock().state.clone()
    }

    pub fn is_ready(&self) -> bool {
        let inner = self.lock();
        inner.download.is_some() || inner.installed
    }

    /// Whether a new version was found while no window was open, once.
    pub fn take_untold(&self) -> bool {
        std::mem::take(&mut self.lock().untold)
    }

    /// The version before this one, the first time this one runs.
    pub fn take_replaced(&self, current: &str) -> Option<String> {
        let ran = self.read().ran.filter(|ran| ran != current)?;
        // At worst it is told again next time.
        let _ = self.change(|memory| memory.ran = Some(current.to_owned()));
        Some(ran)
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

fn has_passed(seconds: u64, since: u64, now: u64) -> bool {
    now < since || now - since >= seconds
}

/// A clock that went back does not put the next look off.
fn is_due(checked_at: u64, now: u64) -> bool {
    has_passed(HOUR, checked_at, now)
}

/// What the list says is new, as plain lines for the page.
fn notes(update: &Update) -> Vec<String> {
    short_notes(update.body.as_deref().unwrap_or_default())
}

fn short_notes(text: &str) -> Vec<String> {
    text.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .take(3)
        .map(|line| {
            if line.chars().count() <= 200 {
                return line.to_owned();
            }
            line.chars().take(199).chain(['…']).collect()
        })
        .collect()
}

/// Whether this Mac's system can open the version. Other systems have no such limit.
fn runs_here(update: &Update) -> bool {
    #[cfg(target_os = "macos")]
    {
        let system = objc2_foundation::NSProcessInfo::processInfo().operatingSystemVersion();
        let system = (system.majorVersion as i64, system.minorVersion as i64);
        minimum_macos(&update.raw_json).is_none_or(|minimum| system >= minimum)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = update;
        true
    }
}

/// The oldest macOS that opens the version, as the list of versions says it.
#[cfg(any(target_os = "macos", test))]
fn minimum_macos(list: &serde_json::Value) -> Option<(i64, i64)> {
    let mut parts = list.get("minimumMacos")?.as_str()?.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next().and_then(|minor| minor.parse().ok());
    Some((major, minor.unwrap_or(0)))
}

fn installs_by_itself(app: &AppHandle) -> bool {
    app.state::<Customization>()
        .config()
        .settings
        .update_automatically
}

fn set(app: &AppHandle, state: State) {
    app.state::<Updates>().lock().state = state.clone();
    // A window that is closing needs no news.
    let _ = app.emit("update", state);
}

/// Looks when the app opens and once an hour while it runs, unless the user turned that off.
pub fn watch(app: &AppHandle) {
    let Ok(installation) = Installation::find() else {
        return;
    };
    if Way::of(Some(&installation)) == Way::Page || windows::smoke_report_path().is_some() {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        let mut opening = true;
        loop {
            thread::sleep(Duration::from_secs(10));
            let wanted = app
                .state::<Customization>()
                .config()
                .settings
                .check_for_updates;
            let due = opening || is_due(app.state::<Updates>().read().checked_at, now());
            opening = false;
            if wanted && due {
                tauri::async_runtime::block_on(check(&app, false));
            }
            // Shorter than an hour, as a sleeping computer stops this clock too.
            thread::sleep(Duration::from_secs(5 * 60));
        }
    });
}

/// Looks for a newer version. One nobody asked for says nothing unless it finds something.
pub async fn check(app: &AppHandle, asked: bool) {
    let updates = app.state::<Updates>();
    match updates.state() {
        State::Checking | State::Downloading { .. } | State::Installing { .. } => return,
        State::Ready { .. } => {
            if asked {
                announce(app);
            }
            return;
        }
        _ => {}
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
        let _ = updates.change(|memory| {
            memory.checked_at = now();
            memory.ran = Some(app.package_info().version.to_string());
        });
    }
    match found {
        Ok(Some(update)) if !runs_here(&update) => {
            if asked {
                let reason = format!(
                    "Markyn {} needs a newer macOS than this Mac has.",
                    update.version
                );
                set(
                    app,
                    State::Failed {
                        version: None,
                        reason,
                    },
                );
            }
        }
        Ok(Some(update)) => {
            let version = update.version.clone();
            let way = Way::of(Installation::find().ok().as_ref());
            let state = State::Available {
                version: version.clone(),
                notes: notes(&update),
                way,
            };
            updates.lock().found = Some(update);
            set(app, state);
            if asked {
                announce(app);
            } else if updates.read().skipped.as_ref() == Some(&version) {
                // The user does not want to hear of it.
            } else if way == Way::Itself && installs_by_itself(app) {
                begin_download(app);
            } else if !updates.read().is_put_off(&version, now()) {
                announce(app);
            }
        }
        Ok(None) => set(app, State::Current),
        Err(_) if !asked => {}
        Err(error) => set(
            app,
            State::Failed {
                version: None,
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
    } else {
        app.state::<Updates>().lock().untold = true;
    }
}

/// The user chose the update: gets it if it is not here yet, then restarts into it.
pub fn install(app: &AppHandle) {
    let updates = app.state::<Updates>();
    match updates.state() {
        State::Ready { .. } => {
            updates.lock().wanted = true;
            restart(app);
        }
        State::Downloading { .. } => updates.lock().wanted = true,
        State::Available { version, .. }
        | State::Failed {
            version: Some(version),
            ..
        } => match Way::of(Installation::find().ok().as_ref()) {
            Way::Itself => {
                updates.lock().wanted = true;
                begin_download(app);
            }
            Way::Package => {
                let state = State::Installing {
                    version: version.clone(),
                };
                set(app, state);
                let app = app.clone();
                tauri::async_runtime::spawn_blocking(move || install_package(&app, version));
            }
            Way::Page => {}
        },
        _ => {}
    }
}

/// The user put the update off. With automatic updates it goes in when the app quits.
pub fn postpone(app: &AppHandle) {
    let updates = app.state::<Updates>();
    updates.lock().wanted = false;
    if let State::Available { version, .. } | State::Ready { version, .. } = updates.state() {
        // At worst it is offered again sooner.
        let _ = updates.change(|memory| memory.postponed = Some((version, now())));
    }
    let waits = matches!(
        updates.state(),
        State::Available {
            way: Way::Itself,
            ..
        }
    );
    if waits && installs_by_itself(app) {
        begin_download(app);
    }
}

/// Stops a download the user is watching.
pub fn cancel(app: &AppHandle) {
    let updates = app.state::<Updates>();
    if !matches!(updates.state(), State::Downloading { .. }) {
        return;
    }
    let state = {
        let mut inner = updates.lock();
        if let Some(task) = inner.task.take() {
            task.abort();
        }
        inner.wanted = false;
        inner.found.as_ref().map(available)
    };
    set(app, state.unwrap_or(State::Idle));
}

/// Never offers this version again without being asked, and forgets its download.
pub fn skip(app: &AppHandle, version: String) -> io::Result<()> {
    let updates = app.state::<Updates>();
    updates.change(|memory| memory.skipped = Some(version))?;
    let mut inner = updates.lock();
    inner.download = None;
    inner.found = None;
    drop(inner);
    set(app, State::Idle);
    Ok(())
}

/// Only a copy that replaces itself downloads anything.
fn available(update: &Update) -> State {
    State::Available {
        version: update.version.clone(),
        notes: notes(update),
        way: Way::Itself,
    }
}

fn begin_download(app: &AppHandle) {
    let updates = app.state::<Updates>();
    let Some(update) = updates.lock().found.clone() else {
        return;
    };
    set(
        app,
        State::Downloading {
            version: update.version.clone(),
            percent: None,
        },
    );
    let handle = app.clone();
    let task = tauri::async_runtime::spawn(async move { download(&handle, update).await });
    updates.lock().task = Some(task);
}

/// Fetches the version that was found and checks its signature.
async fn download(app: &AppHandle, update: Update) {
    let updates = app.state::<Updates>();
    let version = update.version.clone();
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
                    let version = version.clone();
                    set(app, State::Downloading { version, percent });
                }
            },
            || {},
        )
        .await;
    let wanted = updates.lock().wanted;
    match result {
        Ok(bytes) => {
            updates.lock().download = Some(bytes);
            let notes = notes(&update);
            let ready = State::Ready {
                version: version.clone(),
                notes,
            };
            set(app, ready);
            if wanted {
                restart(app);
            } else if !updates.read().is_put_off(&version, now()) {
                announce(app);
            }
        }
        Err(error) if wanted => {
            updates.lock().wanted = false;
            let reason = format!("The download did not work: {error}.");
            let version = Some(version);
            set(app, State::Failed { version, reason });
        }
        // Nobody was waiting for it, so the version is only offered.
        Err(_) => {
            set(app, available(&update));
            if !updates.read().is_put_off(&version, now()) {
                announce(app);
            }
        }
    }
}

/// Lets the package manager put the new version in place, which it does while this one runs.
fn install_package(app: &AppHandle, version: String) {
    let updates = app.state::<Updates>();
    let Ok(copy) = Installation::find() else {
        return;
    };
    let notes = updates.lock().found.as_ref().map(notes).unwrap_or_default();
    let command = copy.update_command().unwrap_or_default();
    match copy.update_package(&app.package_info().version.to_string()) {
        Outcome::Updated => {
            updates.lock().installed = true;
            set(app, State::Ready { version, notes });
            restart(app);
        }
        Outcome::Declined => set(
            app,
            State::Available {
                version,
                notes,
                way: Way::Package,
            },
        ),
        Outcome::NotListed => set(
            app,
            State::Failed {
                version: Some(version),
                reason: "Your package manager does not have this version yet. Try again later."
                    .to_owned(),
            },
        ),
        Outcome::Failed => set(
            app,
            State::Failed {
                version: Some(version),
                reason: format!("Your package manager could not do it. In a terminal: {command}"),
            },
        ),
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

/// Puts the new version in place of this one, once every window has closed, and ends the app. A second
/// call changes nothing, as ending the app halfway could leave it without its program.
pub fn finish(app: &AppHandle, restart: bool) {
    if app.state::<Quitting>().end() {
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || install_and_end(&app, restart));
    }
}

fn install_and_end(app: &AppHandle, restart: bool) {
    let updates = app.state::<Updates>();
    // Automatic updates may have been turned off after the download.
    let goes_in = restart || updates.lock().wanted || installs_by_itself(app);
    let (update, bytes, open) = {
        let mut inner = updates.lock();
        (
            inner.found.take(),
            inner.download.take().filter(|_| goes_in),
            std::mem::take(&mut inner.open),
        )
    };
    if restart {
        // At worst the new version starts with an empty document.
        let _ = updates.change(|memory| memory.reopen = open);
    }
    if let (Some(update), Some(bytes)) = (update, bytes) {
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
    fn looks_again_after_an_hour_or_when_the_clock_went_back() {
        assert!(is_due(0, 1_800_000_000));
        assert!(!is_due(1_800_000_000, 1_800_000_000 + HOUR - 1));
        assert!(is_due(1_800_000_000, 1_800_000_000 + HOUR));
        assert!(is_due(1_800_000_000, 1_700_000_000));
    }

    #[test]
    fn documents_open_again_only_once() {
        let folder = tempfile::tempdir().unwrap();
        let updates = Updates::new(&folder.path().join("settings"));
        assert!(updates.take_reopen().is_empty());
        updates
            .change(|memory| memory.skipped = Some("0.2.0".to_owned()))
            .unwrap();
        updates
            .change(|memory| memory.reopen = vec!["/a.md".into()])
            .unwrap();
        assert_eq!(updates.take_reopen(), [PathBuf::from("/a.md")]);
        assert!(updates.take_reopen().is_empty());
        assert_eq!(updates.read().skipped.as_deref(), Some("0.2.0"));
    }

    #[test]
    fn a_version_put_off_stays_quiet_for_a_day() {
        let memory = Memory {
            postponed: Some(("1.1.0".to_owned(), 1_800_000_000)),
            ..Memory::default()
        };
        assert!(memory.is_put_off("1.1.0", 1_800_000_000 + DAY - 1));
        assert!(!memory.is_put_off("1.1.0", 1_800_000_000 + DAY));
        assert!(!memory.is_put_off("1.2.0", 1_800_000_000));
    }

    #[test]
    fn the_list_says_which_macos_a_version_needs() {
        let minimum = |text: &str| minimum_macos(&serde_json::from_str(text).unwrap());
        assert_eq!(minimum(r#"{"minimumMacos": "26.0"}"#), Some((26, 0)));
        assert_eq!(minimum(r#"{"minimumMacos": "26.4.1"}"#), Some((26, 4)));
        assert_eq!(minimum(r#"{"minimumMacos": "27"}"#), Some((27, 0)));
        assert_eq!(minimum(r#"{"version": "1.1.0"}"#), None);
        assert!((15, 7) < (26, 0) && (26, 4) >= (26, 0));
    }

    #[test]
    fn a_new_version_is_told_once() {
        let folder = tempfile::tempdir().unwrap();
        let updates = Updates::new(folder.path());
        assert_eq!(updates.take_replaced("1.1.0"), None);
        updates
            .change(|memory| memory.ran = Some("1.0.2".to_owned()))
            .unwrap();
        assert_eq!(updates.take_replaced("1.0.2"), None);
        assert_eq!(updates.take_replaced("1.1.0").as_deref(), Some("1.0.2"));
        assert_eq!(updates.take_replaced("1.1.0"), None);
    }

    #[test]
    fn what_is_new_stays_short() {
        assert!(short_notes("").is_empty());
        let long = "x".repeat(500);
        let notes = short_notes(&format!("One\n\n{long}\nThree\nFour"));
        assert_eq!(notes.len(), 3);
        assert_eq!(notes[1].chars().count(), 200);
    }
}
