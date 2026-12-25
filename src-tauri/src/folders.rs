//! The folder each window shows in its sidebar. The page names files relative to it and reaches
//! nothing outside it.

use std::collections::{HashMap, VecDeque};
use std::ffi::OsStr;
use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::{fs, io};

use serde::Serialize;

/// Enough for a large notes folder; a whole disk should not fill the memory.
const MOST_FILES: usize = 5_000;
const MOST_VISITS: usize = 50_000;
/// How far to look for a document before showing a folder anyway.
const MOST_PEEKS: usize = 2_000;

#[derive(Clone, Debug)]
struct Root {
    path: PathBuf,
    /// The user picked this folder, so it stays when a document lies elsewhere.
    chosen: bool,
}

/// Folders by window label.
#[derive(Default)]
pub struct Folders(Mutex<HashMap<String, Root>>);

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Entry {
    pub name: String,
    /// Relative to the window's folder, with forward slashes.
    pub path: String,
    pub folder: bool,
}

impl Folders {
    pub fn choose(&self, window: &str, path: &Path) -> io::Result<()> {
        let path = fs::canonicalize(path)?;
        self.lock()
            .insert(window.to_owned(), Root { path, chosen: true });
        Ok(())
    }

    pub fn is_chosen(&self, window: &str) -> bool {
        self.lock().get(window).is_some_and(|root| root.chosen)
    }

    /// The chosen folder, or else the one the document is in.
    pub fn root(&self, window: &str, document: Option<&Path>) -> Option<PathBuf> {
        let mut roots = self.lock();
        if let Some(root) = roots.get(window)
            && (root.chosen || document.is_none_or(|document| document.starts_with(&root.path)))
        {
            return Some(root.path.clone());
        }
        let path = document?.parent()?.to_owned();
        let root = Root {
            path: path.clone(),
            chosen: false,
        };
        roots.insert(window.to_owned(), root);
        Some(path)
    }

    pub fn close(&self, window: &str) {
        self.lock().remove(window);
    }

    fn lock(&self) -> MutexGuard<'_, HashMap<String, Root>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

pub const MARKDOWN: [&str; 5] = ["md", "markdown", "mdown", "mkd", "mdx"];

/// Whether folders and links lead to the file here; `.txt` only when the user wants those too.
pub fn is_document(path: &Path, text_files: bool) -> bool {
    path.extension().is_some_and(|extension| {
        MARKDOWN
            .iter()
            .chain(text_files.then_some(&"txt"))
            .any(|known| extension.eq_ignore_ascii_case(known))
    })
}

/// The real file or folder behind a relative path, which must lie inside the root.
pub fn resolve(root: &Path, relative: &str) -> io::Result<PathBuf> {
    let path = fs::canonicalize(root.join(relative))?;
    if path.starts_with(root) {
        Ok(path)
    } else {
        Err(io::Error::other("this is outside the open folder"))
    }
}

/// The Markdown files of a folder and its folders that hold some, folders first.
pub fn list(root: &Path, relative: &str, text_files: bool) -> io::Result<Vec<Entry>> {
    let mut entries: Vec<Entry> = children(root, &resolve(root, relative)?, relative, text_files)?
        .into_iter()
        .filter(|(path, entry)| !entry.folder || holds_documents(path, text_files))
        .map(|(_, entry)| entry)
        .collect();
    entries.sort_by_cached_key(|entry| (!entry.folder, entry.name.to_lowercase()));
    Ok(entries)
}

/// Every Markdown file under the root, nearest first.
pub fn find(root: &Path, text_files: bool) -> Vec<String> {
    let mut found = Vec::new();
    walk(root, MOST_VISITS, text_files, |entry| {
        if !entry.folder {
            found.push(entry.path);
        }
        found.len() < MOST_FILES
    });
    found
}

/// Creates an empty Markdown file and returns its relative path. Never replaces one.
pub fn create(root: &Path, relative: &str, text_files: bool) -> io::Result<String> {
    let mut path = PathBuf::from(relative.trim());
    let plain = path
        .components()
        .all(|part| matches!(part, Component::Normal(name) if !is_hidden(name)));
    if path.as_os_str().is_empty() || !plain {
        return Err(io::Error::other("this is not a name for a file here"));
    }
    if !is_document(&path, text_files) {
        path.as_mut_os_string().push(".md");
    }
    let parent = path.parent().map(Path::to_string_lossy).unwrap_or_default();
    let folder = resolve(root, &parent)?;
    let name = path.file_name().unwrap_or_default();
    fs::File::create_new(folder.join(name))?;
    Ok(path.to_string_lossy().replace('\\', "/"))
}

fn is_hidden(name: &OsStr) -> bool {
    name.to_string_lossy().starts_with('.')
}

fn children(
    root: &Path,
    folder: &Path,
    relative: &str,
    text_files: bool,
) -> io::Result<Vec<(PathBuf, Entry)>> {
    let mut found = Vec::new();
    // An entry that cannot be read is left out rather than hiding the others.
    for child in fs::read_dir(folder)?.flatten() {
        let name = child.file_name();
        if is_hidden(&name) || name == "node_modules" {
            continue;
        }
        let Ok(kind) = child.file_type() else {
            continue;
        };
        let path = child.path();
        // Linked folders could lead in circles; linked files must stay inside.
        let file = kind.is_file()
            || (kind.is_symlink()
                && fs::canonicalize(&path)
                    .is_ok_and(|real| real.starts_with(root) && real.is_file()));
        if !kind.is_dir() && !(file && is_document(&path, text_files)) {
            continue;
        }
        let name = name.to_string_lossy().into_owned();
        let entry = Entry {
            path: if relative.is_empty() {
                name.clone()
            } else {
                format!("{relative}/{name}")
            },
            name,
            folder: kind.is_dir(),
        };
        found.push((path, entry));
    }
    Ok(found)
}

/// Visits entries breadth first until the visitor returns false. False when it ran out of visits.
fn walk(root: &Path, most: usize, text_files: bool, mut visit: impl FnMut(Entry) -> bool) -> bool {
    let mut waiting = VecDeque::from([(root.to_owned(), String::new())]);
    let mut visits = 0;
    while let Some((folder, relative)) = waiting.pop_front() {
        for (path, entry) in children(root, &folder, &relative, text_files).unwrap_or_default() {
            visits += 1;
            if visits > most {
                return false;
            }
            if entry.folder {
                waiting.push_back((path, entry.path.clone()));
            }
            if !visit(entry) {
                return true;
            }
        }
    }
    true
}

fn holds_documents(folder: &Path, text_files: bool) -> bool {
    let mut found = false;
    let finished = walk(folder, MOST_PEEKS, text_files, |entry| {
        found = !entry.folder;
        !found
    });
    found || !finished
}

#[cfg(test)]
mod tests {
    use super::*;

    fn notes() -> (tempfile::TempDir, PathBuf) {
        let folder = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(folder.path()).unwrap().join("notes");
        for dir in ["Journal/2026", "empty", "node_modules/pkg", ".git"] {
            fs::create_dir_all(root.join(dir)).unwrap();
        }
        for name in [
            "b.md",
            "A.markdown",
            "photo.png",
            "Journal/2026/may.md",
            "node_modules/pkg/README.md",
            ".git/x.md",
            "../secret.md",
        ] {
            fs::write(root.join(name), "").unwrap();
        }
        (folder, root)
    }

    #[test]
    fn a_folder_shows_its_markdown_only() {
        let (_keep, root) = notes();
        let names = |relative| -> Vec<String> {
            let entries = list(&root, relative, false).unwrap();
            entries.into_iter().map(|entry| entry.path).collect()
        };
        assert_eq!(names(""), ["Journal", "A.markdown", "b.md"]);
        assert_eq!(names("Journal/2026"), ["Journal/2026/may.md"]);
        let mut found = find(&root, false);
        found.sort();
        assert_eq!(found, ["A.markdown", "Journal/2026/may.md", "b.md"]);
    }

    #[test]
    fn text_files_show_only_when_wanted() {
        let (_keep, root) = notes();
        fs::write(root.join("empty/todo.txt"), "").unwrap();
        fs::write(root.join("page.MDX"), "").unwrap();
        let mut found = find(&root, true);
        found.sort();
        let markdown = ["A.markdown", "Journal/2026/may.md", "b.md"];
        assert_eq!(found[..3], markdown);
        assert_eq!(found[3..], ["empty/todo.txt", "page.MDX"]);
        assert!(!find(&root, false).contains(&"empty/todo.txt".to_owned()));
        let names = |text_files| -> Vec<String> {
            let entries = list(&root, "", text_files).unwrap();
            entries.into_iter().map(|entry| entry.name).collect()
        };
        assert!(names(true).contains(&"empty".to_owned()));
        assert!(!names(false).contains(&"empty".to_owned()));
        assert_eq!(create(&root, "a.txt", true).unwrap(), "a.txt");
        assert_eq!(create(&root, "a.txt", false).unwrap(), "a.txt.md");
    }

    #[test]
    fn nothing_outside_the_folder_is_reached() {
        let (_keep, root) = notes();
        assert!(resolve(&root, "../secret.md").is_err());
        assert!(list(&root, "..", false).is_err());
        assert!(create(&root, "../new", false).is_err());
        assert!(create(&root, "/tmp/new", false).is_err());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(root.join("../secret.md"), root.join("link.md")).unwrap();
            assert!(resolve(&root, "link.md").is_err());
            assert!(!find(&root, false).contains(&"link.md".to_owned()));
        }
    }

    #[test]
    fn a_new_file_never_replaces_one() {
        let (_keep, root) = notes();
        assert_eq!(
            create(&root, "Journal/june", false).unwrap(),
            "Journal/june.md"
        );
        fs::write(root.join("Journal/june.md"), "text").unwrap();
        assert!(create(&root, "Journal/june.md", false).is_err());
        assert_eq!(fs::read(root.join("Journal/june.md")).unwrap(), b"text");
    }

    #[test]
    fn a_chosen_folder_stays_when_the_document_is_elsewhere() {
        let (_keep, root) = notes();
        let folders = Folders::default();
        let inside = root.join("Journal/2026/may.md");
        assert_eq!(
            folders.root("w", Some(&root.join("b.md"))),
            Some(root.clone())
        );
        assert_eq!(folders.root("w", Some(&inside)), Some(root.clone()));
        folders.choose("w", &root.join("Journal")).unwrap();
        assert_eq!(
            folders.root("w", Some(&root.join("b.md"))),
            Some(root.join("Journal"))
        );
    }
}
