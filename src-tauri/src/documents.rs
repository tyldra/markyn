//! The file behind each window, and saving it safely.

use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::{fs, io, io::Write};

use serde::Serialize;

use crate::text_file::{self, Encoding};

/// What the page shows of a document.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Opened {
    pub text: String,
    pub name: String,
    /// The folder with forward slashes, for resolving images; none before the first save.
    pub dir: Option<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum SaveResult {
    Saved {
        document: Opened,
    },
    Conflict,
    /// The file is gone, and only the user may decide to put it back.
    Missing,
    Cancelled,
}

/// Where a document's file is now.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Place {
    pub name: String,
    pub dir: Option<String>,
}

#[derive(Clone, Debug)]
struct Document {
    path: PathBuf,
    encoding: Encoding,
    /// Identifies the bytes last read or written, to notice another program's change.
    digest: u64,
}

/// Set while the user quits, so the app exits once its last window has closed.
#[derive(Default)]
pub struct Quitting {
    on: AtomicBool,
    uninstall: AtomicBool,
    restart: AtomicBool,
    ending: AtomicBool,
}

impl Quitting {
    /// The app is about to end, maybe after putting a new version in place, which takes a moment.
    /// True once, so nothing is installed twice or cut short.
    pub fn end(&self) -> bool {
        !self.ending.swap(true, Ordering::Relaxed)
    }

    pub fn is_ending(&self) -> bool {
        self.ending.load(Ordering::Relaxed)
    }

    #[cfg(target_os = "macos")]
    pub fn begin(&self) {
        self.on.store(true, Ordering::Relaxed);
    }

    /// Quits to remove the app.
    pub fn begin_uninstall(&self) {
        self.uninstall.store(true, Ordering::Relaxed);
        self.on.store(true, Ordering::Relaxed);
    }

    /// Quits to start again as the version that was downloaded.
    pub fn begin_restart(&self) {
        self.restart.store(true, Ordering::Relaxed);
        self.on.store(true, Ordering::Relaxed);
    }

    /// The user kept a window open.
    pub fn cancel(&self) {
        self.on.store(false, Ordering::Relaxed);
        self.uninstall.store(false, Ordering::Relaxed);
        self.restart.store(false, Ordering::Relaxed);
    }

    pub fn is_on(&self) -> bool {
        self.on.load(Ordering::Relaxed)
    }

    /// True once, so nothing is removed twice.
    pub fn take_uninstall(&self) -> bool {
        self.uninstall.swap(false, Ordering::Relaxed)
    }

    pub fn take_restart(&self) -> bool {
        self.restart.swap(false, Ordering::Relaxed)
    }
}

/// Documents by window label. A window without an entry is untitled.
#[derive(Default)]
pub struct Documents(Mutex<HashMap<String, Document>>);

impl Documents {
    pub fn read(&self, window: &str, path: &Path) -> io::Result<Opened> {
        // The real file, so saving goes through a link instead of replacing it.
        let path = fs::canonicalize(path)?;
        let bytes = fs::read(&path)?;
        let (text, encoding) = text_file::decode(&bytes).map_err(io::Error::other)?;
        let opened = describe(&path, text);
        let digest = digest(&bytes);
        self.lock().insert(
            window.to_owned(),
            Document {
                path,
                encoding,
                digest,
            },
        );
        Ok(opened)
    }

    pub fn untitled() -> Opened {
        Opened {
            text: String::new(),
            name: "Untitled".to_owned(),
            dir: None,
        }
    }

    pub fn path(&self, window: &str) -> Option<PathBuf> {
        self.lock()
            .get(window)
            .map(|document| document.path.clone())
    }

    /// Every file that is open.
    pub fn paths(&self) -> Vec<PathBuf> {
        self.lock()
            .values()
            .map(|document| document.path.clone())
            .collect()
    }

    pub fn window_showing(&self, path: &Path) -> Option<String> {
        let path = fs::canonicalize(path).ok()?;
        self.lock()
            .iter()
            .find(|(_, document)| document.path == path)
            .map(|(window, _)| window.clone())
    }

    pub fn close(&self, window: &str) {
        self.lock().remove(window);
    }

    /// Windows whose file no longer holds what this app last read or wrote.
    pub fn changed_on_disk(&self, touched: &[PathBuf]) -> Vec<String> {
        let documents = self.lock().clone();
        documents
            .into_iter()
            .filter(|(_, document)| touched.contains(&document.path))
            .filter(|(_, document)| {
                fs::read(&document.path).is_ok_and(|bytes| digest(&bytes) != document.digest)
            })
            .map(|(window, _)| window)
            .collect()
    }

    pub fn folders(&self) -> Vec<PathBuf> {
        self.lock()
            .values()
            .filter_map(|document| document.path.parent().map(Path::to_owned))
            .collect()
    }

    /// Writes to the window's own file, unless another program changed it since.
    pub fn save(&self, window: &str, text: String, overwrite: bool) -> io::Result<SaveResult> {
        let Some(document) = self.lock().get(window).cloned() else {
            return Err(no_file());
        };
        if !overwrite {
            match fs::read(&document.path) {
                Ok(bytes) if digest(&bytes) != document.digest => return Ok(SaveResult::Conflict),
                Ok(_) => {}
                // Deleted or moved meanwhile: saving puts it back.
                Err(error) if error.kind() == io::ErrorKind::NotFound => {}
                Err(error) => return Err(error),
            }
        }
        self.write(window, document.path, document.encoding, text)
    }

    /// Gives the window's file another name or folder. Never replaces a file.
    pub fn relocate(&self, window: &str, to: &Path) -> io::Result<Place> {
        let mut documents = self.lock();
        let document = documents.get_mut(window).ok_or_else(no_file)?;
        // On most Macs and PCs, a name that differs only in case is the same file.
        let same = fs::canonicalize(to).is_ok_and(|path| path == document.path);
        if !same {
            // Holds the name, as a rename would replace what is there.
            fs::File::create_new(to).map_err(|error| match error.kind() {
                io::ErrorKind::AlreadyExists => {
                    io::Error::other("a file with this name is already there")
                }
                _ => error,
            })?;
        }
        let moved = fs::rename(&document.path, to).or_else(|error| match error.kind() {
            io::ErrorKind::CrossesDevices => {
                fs::copy(&document.path, to)?;
                fs::remove_file(&document.path)
            }
            _ => Err(error),
        });
        if let Err(error) = moved {
            if !same && document.path.exists() {
                // Only the empty file that held the name, or an unfinished copy.
                let _ = fs::remove_file(to);
            }
            return Err(error);
        }
        document.path = fs::canonicalize(to)?;
        let Opened { name, dir, .. } = describe(&document.path, String::new());
        Ok(Place { name, dir })
    }

    /// Writes the text to a new file beside the window's own and returns its path.
    pub fn duplicate(&self, window: &str, text: &str) -> io::Result<PathBuf> {
        let document = self.lock().get(window).cloned().ok_or_else(no_file)?;
        let stem = document.path.file_stem().unwrap_or_default();
        let extension = document.path.extension();
        for number in 1.. {
            let mut name = stem.to_owned();
            name.push(" copy");
            if number > 1 {
                name.push(format!(" {number}"));
            }
            if let Some(extension) = extension {
                name.push(".");
                name.push(extension);
            }
            let path = document.path.with_file_name(name);
            match fs::File::create_new(&path) {
                Ok(mut file) => {
                    file.write_all(&text_file::encode(text, document.encoding))?;
                    return Ok(path);
                }
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
                Err(error) => return Err(error),
            }
        }
        unreachable!("the numbers do not run out")
    }

    pub fn save_as(&self, window: &str, path: PathBuf, text: String) -> io::Result<SaveResult> {
        let encoding = self
            .lock()
            .get(window)
            .map_or(Encoding::Utf8 { bom: false }, |document| document.encoding);
        self.write(window, path, encoding, text)
    }

    fn write(
        &self,
        window: &str,
        path: PathBuf,
        encoding: Encoding,
        text: String,
    ) -> io::Result<SaveResult> {
        let bytes = text_file::encode(&text, encoding);
        // Written in place: replacing the file would drop its tags, permissions and links.
        fs::write(&path, &bytes)?;
        let path = fs::canonicalize(path)?;
        let document = describe(&path, text);
        let digest = digest(&bytes);
        self.lock().insert(
            window.to_owned(),
            Document {
                path,
                encoding,
                digest,
            },
        );
        Ok(SaveResult::Saved { document })
    }

    fn lock(&self) -> MutexGuard<'_, HashMap<String, Document>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn no_file() -> io::Error {
    io::Error::other("this document has no file yet")
}

fn describe(path: &Path, text: String) -> Opened {
    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let dir = path.parent().map(|dir| {
        let dir = dir.to_string_lossy();
        // Windows canonical paths start with \\?\, which no URL can carry.
        dir.strip_prefix(r"\\?\").unwrap_or(&dir).replace('\\', "/")
    });
    // A backslash is an ordinary character in names outside Windows.
    #[cfg(not(windows))]
    let dir = dir.and(path.parent().map(|dir| dir.to_string_lossy().into_owned()));
    Opened { text, name, dir }
}

fn digest(bytes: &[u8]) -> u64 {
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    hasher.finish()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn open(text: &[u8]) -> (tempfile::TempDir, PathBuf, Documents) {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("note.md");
        fs::write(&path, text).unwrap();
        let documents = Documents::default();
        documents.read("main", &path).unwrap();
        (folder, path, documents)
    }

    #[test]
    fn the_app_ends_once_and_nothing_stops_that() {
        let quitting = Quitting::default();
        assert!(!quitting.is_ending());
        assert!(quitting.end());
        quitting.cancel();
        assert!(quitting.is_ending());
        assert!(!quitting.end());
    }

    #[test]
    fn saving_keeps_the_encoding() {
        let (_folder, path, documents) = open(b"\xEF\xBB\xBFold\r\n");
        documents.save("main", "new\r\n".to_owned(), false).unwrap();
        assert_eq!(fs::read(path).unwrap(), b"\xEF\xBB\xBFnew\r\n");
    }

    #[test]
    fn another_programs_change_is_not_overwritten() {
        let (_folder, path, documents) = open(b"mine");
        fs::write(&path, "theirs").unwrap();
        let result = documents
            .save("main", "mine too".to_owned(), false)
            .unwrap();
        assert_eq!(result, SaveResult::Conflict);
        assert_eq!(fs::read(&path).unwrap(), b"theirs");
        documents.save("main", "mine too".to_owned(), true).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"mine too");
    }

    #[test]
    fn its_own_save_is_not_a_change_on_disk() {
        let (_folder, path, documents) = open(b"one");
        let touched = [fs::canonicalize(&path).unwrap()];
        documents.save("main", "two".to_owned(), false).unwrap();
        assert!(documents.changed_on_disk(&touched).is_empty());
        fs::write(&path, "three").unwrap();
        assert_eq!(documents.changed_on_disk(&touched), ["main"]);
    }

    #[test]
    #[cfg(unix)]
    fn saving_through_a_link_keeps_the_link() {
        let (folder, path, documents) = open(b"one");
        let link = folder.path().join("link.md");
        std::os::unix::fs::symlink(&path, &link).unwrap();
        documents.read("main", &link).unwrap();
        documents.save("main", "two".to_owned(), false).unwrap();
        assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
        assert_eq!(fs::read(&path).unwrap(), b"two");
    }

    #[test]
    fn renaming_keeps_the_document_and_never_replaces_a_file() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("a.md");
        fs::write(&path, "mine").unwrap();
        fs::write(folder.path().join("b.md"), "other").unwrap();
        let documents = Documents::default();
        documents.read("one", &path).unwrap();

        assert!(
            documents
                .relocate("one", &folder.path().join("b.md"))
                .is_err()
        );
        assert_eq!(fs::read_to_string(&path).unwrap(), "mine");
        assert_eq!(
            fs::read_to_string(folder.path().join("b.md")).unwrap(),
            "other"
        );
        assert!(
            documents
                .relocate("one", &folder.path().join("none/c.md"))
                .is_err()
        );

        let place = documents
            .relocate("one", &folder.path().join("c.md"))
            .unwrap();
        assert_eq!(place.name, "c.md");
        assert!(!path.exists());
        documents
            .relocate("one", &folder.path().join("C.md"))
            .unwrap();
        documents.save("one", "new".to_owned(), false).unwrap();
        assert_eq!(
            fs::read_to_string(folder.path().join("C.md")).unwrap(),
            "new"
        );
    }

    #[test]
    fn a_duplicate_takes_a_free_name() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("a.md");
        fs::write(&path, "text").unwrap();
        let documents = Documents::default();
        documents.read("one", &path).unwrap();
        for name in ["a copy.md", "a copy 2.md"] {
            let copy = documents.duplicate("one", "unsaved").unwrap();
            assert_eq!(copy.file_name().unwrap(), name);
            assert_eq!(fs::read_to_string(copy).unwrap(), "unsaved");
        }
        assert_eq!(fs::read_to_string(path).unwrap(), "text");
    }
}
