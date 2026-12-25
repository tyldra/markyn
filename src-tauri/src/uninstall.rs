//! Removes the app and everything it added to the computer. Documents and pictures stay.
//!
//! README.md lists the same places. Change both together.

use std::path::{Path, PathBuf};
use std::{env, fs, io};

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::customization::Customization;
use crate::recent;

/// How this copy got here, which decides who removes the program.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", content = "path", rename_all = "lowercase")]
pub enum Program {
    /// A Mac app or an AppImage, which is one thing to throw away.
    App(PathBuf),
    /// The uninstaller that the Windows installer left beside the program.
    Installer(PathBuf),
    /// Belongs to a package manager, or was built from source.
    Other(PathBuf),
}

#[derive(Serialize)]
pub struct Plan {
    program: Program,
    folder: PathBuf,
}

pub fn plan(app: &AppHandle) -> io::Result<Plan> {
    Ok(Plan {
        program: program(
            &env::current_exe()?,
            env::var_os("APPIMAGE").map(PathBuf::from),
        ),
        folder: app.state::<Customization>().folder().to_owned(),
    })
}

fn program(executable: &Path, app_image: Option<PathBuf>) -> Program {
    if cfg!(target_os = "macos") {
        // Markyn.app/Contents/MacOS/markyn
        let bundle = executable.ancestors().nth(3);
        if let Some(bundle) = bundle.filter(|path| path.extension().is_some_and(|it| it == "app")) {
            return Program::App(bundle.to_owned());
        }
    } else if cfg!(windows) {
        let uninstaller = executable.with_file_name("uninstall.exe");
        if uninstaller.is_file() {
            return Program::Installer(uninstaller);
        }
    } else if let Some(path) = app_image.filter(|path| path.is_file()) {
        return Program::App(path);
    }
    Program::Other(executable.to_owned())
}

/// What the system keeps for an app under its identifier, or for a copy that is not an installed
/// app, under the name of the program.
fn leftovers(names: &[&str]) -> Vec<PathBuf> {
    let mut places = Vec::new();
    for name in names {
        if cfg!(target_os = "macos") {
            let Some(library) = dirs::home_dir().map(|home| home.join("Library")) else {
                continue;
            };
            places.extend(
                [
                    format!("WebKit/{name}"),
                    format!("Caches/{name}"),
                    format!("HTTPStorages/{name}"),
                    format!("HTTPStorages/{name}.binarycookies"),
                    format!("Saved Application State/{name}.savedState"),
                    format!("Preferences/{name}.plist"),
                ]
                .map(|place| library.join(place)),
            );
        } else {
            let folders = [dirs::data_local_dir(), dirs::cache_dir()];
            places.extend(
                folders
                    .into_iter()
                    .flatten()
                    .map(|folder| folder.join(name)),
            );
        }
    }
    places
}

/// Runs once every window has closed, as each may still have saved something.
pub fn finish(app: &AppHandle) {
    let failures = remove(app);
    if !failures.is_empty() {
        app.dialog()
            .message(failures.join("\n"))
            .title("Markyn could not remove everything")
            .kind(MessageDialogKind::Warning)
            .blocking_show();
    }
    app.exit(0);
}

/// Goes on after a failure, and returns what is left.
fn remove(app: &AppHandle) -> Vec<String> {
    let plan = match plan(app) {
        Ok(plan) => plan,
        Err(error) => return vec![error.to_string()],
    };
    let mut failures = Vec::new();
    let mut note = |path: &Path, result: io::Result<()>| {
        if let Err(error) = result {
            failures.push(format!("{}: {error}", path.display()));
        }
    };
    // Named by the user, so it may hold other things than Markyn's.
    let folder = if env::var_os("MARKYN_CONFIG_DIR").is_some() {
        remove_own_files(&plan.folder)
    } else if plan.folder.exists() {
        // Themes and styles are the user's work, so they can still be taken back.
        trash(&plan.folder)
    } else {
        Ok(())
    };
    note(&plan.folder, folder);

    let identifier = app.config().identifier.as_str();
    let mut names = vec![identifier];
    let mut installer = None;
    match &plan.program {
        Program::App(path) => note(path, trash(path)),
        Program::Installer(path) => installer = Some(path.as_path()),
        Program::Other(_) => names.push(env!("CARGO_PKG_NAME")),
    }
    let places = leftovers(&names);
    // Windows does not delete what a running program holds open.
    if cfg!(unix) {
        for place in &places {
            note(place, delete(place));
        }
    }
    // The system writes some of them again while the app quits.
    note(&plan.folder, delete_after_exit(&names, &places, installer));
    failures
}

pub fn trash(path: &Path) -> io::Result<()> {
    #[cfg_attr(not(target_os = "macos"), expect(unused_mut))]
    let mut context = trash::TrashContext::new();
    // Asking Finder instead would need the user's permission to control it.
    #[cfg(target_os = "macos")]
    {
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        context.set_delete_method(DeleteMethod::NsFileManager);
    }
    context.delete(path).map_err(io::Error::other)
}

fn delete(path: &Path) -> io::Result<()> {
    let result = match fs::symlink_metadata(path) {
        Ok(data) if data.is_dir() => fs::remove_dir_all(path),
        Ok(_) => fs::remove_file(path),
        Err(error) => Err(error),
    };
    match result {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

/// Only what Markyn puts in the customization folder, and the folder once nothing else is in it.
fn remove_own_files(folder: &Path) -> io::Result<()> {
    for name in [
        "settings.json",
        "keymap.json",
        recent::FILE,
        "user.css",
        "themes",
        "icons",
    ] {
        delete(&folder.join(name))?;
    }
    match fs::remove_dir(folder) {
        Err(error)
            if ![io::ErrorKind::NotFound, io::ErrorKind::DirectoryNotEmpty]
                .contains(&error.kind()) =>
        {
            Err(error)
        }
        _ => Ok(()),
    }
}

/// Leaves a shell that waits for this process to end, in a group of its own so that it outlives it.
#[cfg(unix)]
fn delete_after_exit(
    names: &[&str],
    places: &[PathBuf],
    _installer: Option<&Path>,
) -> io::Result<()> {
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};

    const SCRIPT: &str = r#"
pid=$1 names=$2
shift 2
tries=0
while kill -0 "$pid" 2>/dev/null && [ "$tries" -lt 300 ]; do
  sleep 0.2
  tries=$((tries + 1))
done
if command -v defaults >/dev/null; then
  for name in $names; do defaults delete "$name"; done
fi
rm -rf -- "$@"
"#;
    Command::new("/bin/sh")
        .args(["-c", SCRIPT, "markyn-uninstall"])
        .arg(std::process::id().to_string())
        .arg(names.join(" "))
        .args(places)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
        .map(drop)
}

/// Leaves a hidden shell that waits for this process to end, deletes the places and then starts
/// the uninstaller of the program. The values travel as variables, so no path is read as a command.
#[cfg(windows)]
fn delete_after_exit(
    _names: &[&str],
    places: &[PathBuf],
    installer: Option<&Path>,
) -> io::Result<()> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const SCRIPT: &str = "
Wait-Process -Id $env:MARKYN_PID -Timeout 60 -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
$env:MARKYN_PLACES -split '\\|' | Where-Object { $_ } | ForEach-Object {
  Remove-Item -LiteralPath $_ -Recurse -Force -ErrorAction SilentlyContinue
}
if ($env:MARKYN_UNINSTALLER) { Start-Process -FilePath $env:MARKYN_UNINSTALLER }
";
    let places: Vec<_> = places.iter().map(|place| place.to_string_lossy()).collect();
    std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", SCRIPT])
        .env("MARKYN_PID", std::process::id().to_string())
        // No path on Windows can hold this character.
        .env("MARKYN_PLACES", places.join("|"))
        .env("MARKYN_UNINSTALLER", installer.unwrap_or(Path::new("")))
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(target_os = "macos")]
    fn only_an_app_is_thrown_away() {
        let app = Path::new("/Applications/Markyn.app");
        assert_eq!(
            program(&app.join("Contents/MacOS/markyn"), None),
            Program::App(app.to_owned())
        );
        let built = Path::new("/src/markyn/target/debug/markyn");
        assert_eq!(program(built, None), Program::Other(built.to_owned()));
    }

    #[test]
    fn a_folder_of_the_users_keeps_what_is_not_markyns() {
        let folder = tempfile::tempdir().unwrap();
        let own = folder.path().join("own");
        fs::create_dir_all(own.join("themes")).unwrap();
        fs::write(own.join("themes/mine.css"), "").unwrap();
        fs::write(own.join("settings.json"), "").unwrap();
        fs::write(own.join("diary.md"), "").unwrap();
        remove_own_files(&own).unwrap();
        assert!(own.join("diary.md").exists());
        assert!(!own.join("themes").exists() && !own.join("settings.json").exists());

        fs::remove_file(own.join("diary.md")).unwrap();
        remove_own_files(&own).unwrap();
        assert!(!own.exists());
        remove_own_files(&own).unwrap();
    }

    #[test]
    fn every_leftover_carries_the_apps_name() {
        let places = leftovers(&["com.tyldra.markyn"]);
        assert!(!places.is_empty());
        for place in places {
            let name = place.file_name().unwrap().to_string_lossy();
            assert!(name.starts_with("com.tyldra.markyn"), "{name}");
            assert!(place.is_absolute());
        }
    }
}
