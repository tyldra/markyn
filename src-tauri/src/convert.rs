//! Exports to other document formats with Pandoc, when it is installed.

use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::{env, fs, thread};

pub struct Format {
    /// As the page and Pandoc name it.
    pub id: &'static str,
    pub title: &'static str,
    pub extension: &'static str,
    /// The file carries its pictures, instead of naming them. The page has the same list.
    package: bool,
}

const FORMATS: [Format; 8] = [
    format("docx", "Word document", "docx", true),
    format("odt", "OpenDocument text", "odt", true),
    format("rtf", "Rich text", "rtf", true),
    format("epub", "EPUB book", "epub", true),
    format("latex", "LaTeX", "tex", false),
    format("rst", "reStructuredText", "rst", false),
    format("mediawiki", "MediaWiki", "wiki", false),
    format("textile", "Textile", "textile", false),
];

const fn format(
    id: &'static str,
    title: &'static str,
    extension: &'static str,
    package: bool,
) -> Format {
    Format {
        id,
        title,
        extension,
        package,
    }
}

pub fn find_format(id: &str) -> Option<&'static Format> {
    FORMATS.iter().find(|format| format.id == id)
}

/// An app started from the Dock or the Start menu does not get the terminal's search path.
pub fn find_pandoc() -> Option<PathBuf> {
    let name = if cfg!(windows) {
        "pandoc.exe"
    } else {
        "pandoc"
    };
    let path = env::var_os("PATH").unwrap_or_default();
    let mut folders: Vec<PathBuf> = env::split_paths(&path)
        .filter(|folder| folder.is_absolute())
        .collect();
    if cfg!(windows) {
        folders.extend(dirs::data_local_dir().map(|folder| folder.join("Pandoc")));
        folders.extend(env::var_os("ProgramFiles").map(|folder| Path::new(&folder).join("Pandoc")));
    } else {
        folders.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"].map(PathBuf::from));
        folders.extend(dirs::home_dir().map(|home| home.join(".local/bin")));
    }
    folders
        .into_iter()
        .map(|folder| folder.join(name))
        .find(|path| path.is_file())
}

/// Converts the text, which is HTML for the formats that carry pictures and Markdown for the others.
/// Pandoc runs in its sandbox, where a document cannot make it read files or load addresses.
pub fn export(
    pandoc: &Path,
    text: String,
    format: &Format,
    title: &str,
    to: &Path,
) -> io::Result<()> {
    let reader = if format.package {
        "--from=html+tex_math_single_backslash+task_lists"
    } else {
        "--from=gfm"
    };
    let writer = format!("--to={}", format.id);
    let title = format!("--metadata=title={title}");
    let mut arguments = vec![reader, &writer, "--standalone", "--output=-"];
    // A book must have a title; other formats would print one the document does not have.
    if format.id == "epub" {
        arguments.push(&title);
    }
    fs::write(to, run(pandoc, &arguments, text.into_bytes())?)
}

fn run(pandoc: &Path, arguments: &[&str], input: Vec<u8>) -> io::Result<Vec<u8>> {
    let mut command = Command::new(pandoc);
    command
        .arg("--sandbox")
        .args(arguments)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command.spawn()?;
    let mut stdin = child.stdin.take().expect("it was asked for above");
    // Beside reading, as both pipes can fill up. When Pandoc stops early, its own message says why.
    let writer = thread::spawn(move || drop(stdin.write_all(&input)));
    let output = child.wait_with_output()?;
    let _ = writer.join();
    if output.status.success() {
        return Ok(output.stdout);
    }
    let message = String::from_utf8_lossy(&output.stderr);
    Err(io::Error::other(format!("Pandoc says: {}", message.trim())))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs where Pandoc is installed, as it is optional.
    #[test]
    fn pandoc_writes_every_format() {
        let Some(pandoc) = find_pandoc() else { return };
        let folder = tempfile::tempdir().unwrap();
        let text = "# Trip\n\nGo[^1] $x^2$\n\n- [x] Book\n\n[^1]: Early.\n";
        for format in &FORMATS {
            let to = folder.path().join(format.extension);
            export(&pandoc, text.to_owned(), format, "Trip", &to).unwrap();
            assert!(fs::metadata(to).unwrap().len() > 20, "{}", format.id);
        }
    }
}
