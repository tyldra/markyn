//! Notices changes other programs make to open files and to the customization folder.

use std::ffi::OsStr;
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, channel};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use std::{collections::HashSet, thread};

use notify::{RecommendedWatcher, RecursiveMode, Watcher as _};
use tauri::{AppHandle, Emitter, Manager};

use crate::customization::Customization;
use crate::documents::Documents;
use crate::{menu, recent, updates, windows};

/// Programs often save in several steps; wait for this much quiet before reading.
const QUIET: Duration = Duration::from_millis(120);

pub struct Watcher {
    inner: Mutex<(RecommendedWatcher, HashSet<PathBuf>)>,
}

impl Watcher {
    pub fn start(app: AppHandle) -> notify::Result<Self> {
        let (sender, receiver) = channel();
        let mut watcher =
            notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
                if let Ok(event) = event
                    && !event.kind.is_access()
                {
                    // The receiver lives as long as the app; after that, nobody needs the event.
                    let _ = sender.send(event.paths);
                }
            })?;
        let folder = app.state::<Customization>().folder().to_owned();
        // Made here, as following it can only begin once it exists.
        if std::fs::create_dir_all(&folder).is_ok() {
            watcher.watch(&folder, RecursiveMode::Recursive)?;
        }
        // Ends when the watcher, and with it the sender, is dropped at exit.
        thread::spawn(move || deliver(&app, &receiver));
        Ok(Self {
            inner: Mutex::new((watcher, HashSet::new())),
        })
    }

    /// Watches the folders of the open documents, and no others.
    pub fn follow(&self, folders: Vec<PathBuf>) {
        let mut inner = self.inner.lock().unwrap_or_else(PoisonError::into_inner);
        let (watcher, watched) = &mut *inner;
        let wanted: HashSet<PathBuf> = folders.into_iter().collect();
        for folder in watched.difference(&wanted) {
            // Already gone is as good as no longer watched.
            let _ = watcher.unwatch(folder);
        }
        let mut now = HashSet::new();
        for folder in wanted {
            // Where watching fails, saving still checks the file before writing.
            if watched.contains(&folder)
                || watcher.watch(&folder, RecursiveMode::NonRecursive).is_ok()
            {
                now.insert(folder);
            }
        }
        *watched = now;
    }

    pub fn follow_customization(&self, folder: &std::path::Path) -> notify::Result<()> {
        let mut inner = self.inner.lock().unwrap_or_else(PoisonError::into_inner);
        inner.0.watch(folder, RecursiveMode::Recursive)
    }
}

fn deliver(app: &AppHandle, receiver: &Receiver<Vec<PathBuf>>) {
    while let Ok(mut touched) = receiver.recv() {
        while let Ok(more) = receiver.recv_timeout(QUIET) {
            touched.extend(more);
        }
        for window in app.state::<Documents>().changed_on_disk(&touched) {
            // The window may close at the same moment.
            let _ = app.emit_to(window, "file-changed", ());
        }
        touched.retain(|path| {
            ![recent::FILE, updates::FILE]
                .iter()
                .any(|name| path.file_name() == Some(OsStr::new(name)))
        });
        let customization = app.state::<Customization>();
        let folder = std::fs::canonicalize(customization.folder());
        if folder.is_ok_and(|folder| touched.iter().any(|path| path.starts_with(&folder)))
            || touched
                .iter()
                .any(|path| path.starts_with(customization.folder()))
        {
            let config = customization.reload();
            windows::apply_appearance(app);
            // A menu that cannot be rebuilt keeps its old shortcuts; the page has the new ones.
            let _ = menu::refresh(app);
            let _ = app.emit("config", config);
        }
    }
}
