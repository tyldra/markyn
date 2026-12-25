//! The files and folders opened last, for opening them again.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::{fs, io};

use serde::{Deserialize, Serialize};

/// Kept in the customization folder. Not a choice of the user's, so a change to it reloads nothing.
pub const FILE: &str = "recent.json";

const MOST: usize = 20;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Item {
    pub path: PathBuf,
    pub folder: bool,
}

pub struct Recent {
    file: PathBuf,
    /// Held while the file changes, so two windows cannot lose each other's entry.
    lock: Mutex<()>,
}

impl Recent {
    pub fn new(folder: &Path) -> Self {
        Self {
            file: folder.join(FILE),
            lock: Mutex::new(()),
        }
    }

    /// The latest first. What is gone, or on a disk that is not connected, is left out.
    pub fn list(&self) -> Vec<Item> {
        let mut items = self.read();
        items.retain(|item| item.path.exists());
        items
    }

    pub fn add(&self, path: &Path) -> io::Result<()> {
        let path = fs::canonicalize(path)?;
        let _held = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
        let mut items = self.read();
        items.retain(|item| item.path != path);
        let folder = path.is_dir();
        items.insert(0, Item { path, folder });
        items.truncate(MOST);
        self.write(&items)
    }

    pub fn clear(&self) -> io::Result<()> {
        let _held = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
        self.write(&[])
    }

    /// A list that cannot be read is worth no message; the next file opened starts a new one.
    fn read(&self) -> Vec<Item> {
        fs::read(&self.file)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    fn write(&self, items: &[Item]) -> io::Result<()> {
        if let Some(folder) = self.file.parent() {
            fs::create_dir_all(folder)?;
        }
        fs::write(&self.file, serde_json::to_vec_pretty(items)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_latest_comes_first_and_only_once() {
        let folder = tempfile::tempdir().unwrap();
        let recent = Recent::new(&folder.path().join("settings"));
        let [one, two] = ["one.md", "two.md"].map(|name| folder.path().join(name));
        for path in [&one, &two] {
            fs::write(path, "").unwrap();
        }
        for path in [&one, &two, &one] {
            recent.add(path).unwrap();
        }
        recent.add(folder.path()).unwrap();
        let names = |items: Vec<Item>| -> Vec<(String, bool)> {
            items
                .into_iter()
                .map(|item| {
                    let name = item.path.file_name().unwrap().to_string_lossy();
                    (name.into_owned(), item.folder)
                })
                .collect()
        };
        let listed = names(recent.list());
        assert_eq!(listed.len(), 3);
        assert!(listed[0].1, "folders are kept too");
        assert_eq!(listed[1].0, "one.md");
        fs::remove_file(&one).unwrap();
        assert_eq!(names(recent.list())[1].0, "two.md");
        recent.clear().unwrap();
        assert!(recent.list().is_empty());
    }

    #[test]
    fn a_broken_list_starts_again() {
        let folder = tempfile::tempdir().unwrap();
        fs::write(folder.path().join(FILE), "{ nonsense").unwrap();
        let recent = Recent::new(folder.path());
        assert!(recent.list().is_empty());
        recent.add(folder.path()).unwrap();
        assert_eq!(recent.list().len(), 1);
    }
}
