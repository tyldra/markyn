//! Pictures added to a document are kept in a folder beside it and linked by a relative path.

use std::ffi::OsStr;
use std::io::Write;
use std::path::Path;
use std::{fs, io};

const LARGEST: usize = 50 * 1024 * 1024;

/// Saves a picture for a document and returns the path to link. Links a copy that is already
/// there instead of adding another.
pub fn add(document: &Path, folder: &str, name: &str, bytes: &[u8]) -> io::Result<String> {
    let name = safe_name(name);
    let path = Path::new(&name);
    if !is_image(path) {
        return Err(io::Error::other(format!("{name} is not a picture")));
    }
    if bytes.len() > LARGEST {
        return Err(io::Error::other(format!("{name} is larger than 50 MB")));
    }
    let beside = document
        .parent()
        .ok_or_else(|| io::Error::other("this document has no folder"))?;
    let same = |path: &Path| fs::read(path).is_ok_and(|existing| existing == bytes);
    if same(&beside.join(&name)) {
        return Ok(name);
    }
    let target = beside.join(folder);
    fs::create_dir_all(&target)?;
    let stem = path.file_stem().unwrap_or_default().to_string_lossy();
    let extension = path.extension().unwrap_or_default().to_string_lossy();
    for number in 1..10_000 {
        let candidate = match number {
            1 => name.clone(),
            _ => format!("{stem}-{number}.{extension}"),
        };
        let path = target.join(&candidate);
        match fs::File::create_new(&path) {
            Ok(mut file) => file.write_all(bytes)?,
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
                if !same(&path) {
                    continue;
                }
            }
            Err(error) => return Err(error),
        }
        return relative(beside, &path)
            .ok_or_else(|| io::Error::other("the picture is outside the document's folder"));
    }
    Err(io::Error::other(format!(
        "there are too many files named {name}"
    )))
}

/// Links a picture already under the document's folder; copies any other.
pub fn link(document: &Path, folder: &str, picture: &Path) -> io::Result<String> {
    let picture = fs::canonicalize(picture)?;
    if let Some(path) = document
        .parent()
        .and_then(|beside| relative(beside, &picture))
    {
        return Ok(path);
    }
    let name = picture.file_name().unwrap_or_default().to_string_lossy();
    add(document, folder, &name, &fs::read(&picture)?)
}

fn relative(beside: &Path, path: &Path) -> Option<String> {
    let parts = path
        .strip_prefix(beside)
        .ok()?
        .iter()
        .map(OsStr::to_string_lossy);
    Some(parts.collect::<Vec<_>>().join("/"))
}

fn is_image(path: &Path) -> bool {
    mime_guess::from_path(path)
        .first()
        .is_some_and(|mime| mime.type_() == "image")
}

/// The name without folders or letters that Windows refuses.
fn safe_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let name: String = last
        .chars()
        .map(|letter| match letter {
            ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            letter if letter.is_control() => '-',
            letter => letter,
        })
        .collect();
    name.trim_start_matches('.').trim().to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pictures_are_kept_beside_the_document() {
        let folder = tempfile::tempdir().unwrap();
        let folder = fs::canonicalize(folder.path()).unwrap();
        let document = folder.join("note.md");
        let add = |name, bytes: &[u8]| add(&document, "assets", name, bytes);
        assert_eq!(add("a.png", b"one").unwrap(), "assets/a.png");
        assert_eq!(add("a.png", b"one").unwrap(), "assets/a.png");
        assert_eq!(add("a.png", b"two").unwrap(), "assets/a-2.png");
        assert_eq!(add("../../b:c.png", b"x").unwrap(), "assets/b-c.png");
        assert_eq!(fs::read(folder.join("assets/a.png")).unwrap(), b"one");
        assert!(add("run.command", b"x").is_err());
        assert!(add("page.html", b"x").is_err());
    }

    #[test]
    fn a_picture_already_there_is_linked_and_not_copied() {
        let folder = tempfile::tempdir().unwrap();
        let folder = fs::canonicalize(folder.path()).unwrap();
        let document = folder.join("docs/note.md");
        fs::create_dir_all(folder.join("docs/img")).unwrap();
        fs::write(folder.join("docs/img/in.png"), "in").unwrap();
        fs::write(folder.join("out.png"), "out").unwrap();
        let link = |name: &str| link(&document, "assets", &folder.join(name)).unwrap();
        assert_eq!(link("docs/img/in.png"), "img/in.png");
        assert_eq!(link("out.png"), "assets/out.png");
        assert!(folder.join("docs/assets/out.png").is_file());
    }
}
