//! Removes the app and everything it added to the computer. Documents and pictures stay.
//!
//! README.md lists the same places. Change both together.

use std::env;
use std::path::{Path, PathBuf};
use std::{fs, io};

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::customization::{self, Customization};
use crate::installation::{Installation, Kind};
use crate::{recent, updates};

/// As in tauri.conf.json.
const IDENTIFIER: &str = "com.tyldra.markyn";

/// Who removes the program.
#[derive(Serialize)]
struct Program {
    /// "app" goes to the Trash, "installer" has its own uninstaller, "manager" is a package manager,
    /// and "other" stays.
    kind: &'static str,
    path: PathBuf,
    manager: Option<&'static str>,
}

#[derive(Serialize)]
pub struct Plan {
    program: Program,
    folder: PathBuf,
    /// What the system keeps for the app.
    kept: &'static str,
}

pub fn plan(folder: &Path) -> io::Result<Plan> {
    let copy = Installation::find()?;
    Ok(Plan {
        program: Program {
            kind: match copy.kind {
                Kind::App | Kind::AppImage => "app",
                Kind::Installer => "installer",
                Kind::Homebrew | Kind::Apt | Kind::Dnf => "manager",
                Kind::Other => "other",
            },
            manager: match copy.kind {
                Kind::Homebrew => Some("Homebrew"),
                Kind::Apt => Some("apt, which asks for your password"),
                Kind::Dnf => Some("dnf, which asks for your password"),
                _ => None,
            },
            path: copy.path,
        },
        folder: folder.to_owned(),
        kept: if cfg!(target_os = "macos") {
            "Caches, preferences and its place in the Dock"
        } else if cfg!(windows) {
            "Caches, shortcuts and its place on the taskbar"
        } else {
            "Caches, and its place in the dock and among the default apps"
        },
    })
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
    let failures = remove(app.state::<Customization>().folder(), false);
    if !failures.is_empty() {
        app.dialog()
            .message(failures.join("\n"))
            .title("Markyn could not remove everything")
            .kind(MessageDialogKind::Warning)
            .blocking_show();
    }
    app.exit(0);
}

/// `markyn --uninstall`, which opens no window. Returns the exit code.
pub fn from_terminal(confirmed: bool) -> i32 {
    let folder = customization::folder();
    if !confirmed {
        match plan(&folder) {
            Ok(plan) => {
                let program = plan.program.path.display();
                match (plan.program.kind, plan.program.manager) {
                    ("other", _) => println!("This stays, as a build put it there: {program}"),
                    (_, Some(manager)) => println!("Removes {program} with {manager}"),
                    _ => println!("Removes {program}"),
                }
                println!("Removes {}", plan.folder.display());
                println!("Removes what the system keeps for it: {}", plan.kept);
                println!("Your documents stay. Quit Markyn, then run: markyn --uninstall --yes");
            }
            Err(error) => eprintln!("{error}"),
        }
        return 1;
    }
    let failures = remove(&folder, true);
    for failure in &failures {
        eprintln!("{failure}");
    }
    i32::from(!failures.is_empty())
}

/// Goes on after a failure, and returns what is left.
fn remove(folder: &Path, in_terminal: bool) -> Vec<String> {
    let copy = match Installation::find() {
        Ok(copy) => copy,
        Err(error) => return vec![error.to_string()],
    };
    let mut failures = Vec::new();
    let mut note = |path: &Path, result: io::Result<()>| {
        if let Err(error) = result {
            failures.push(format!("{}: {error}", path.display()));
        }
    };
    // Homebrew and the Windows installer remove the program once it has ended.
    #[cfg(target_os = "linux")]
    {
        note(&copy.path, linux::remove_package(&copy, in_terminal));
        linux::forget();
    }
    #[cfg(not(target_os = "linux"))]
    let _ = in_terminal;
    // Named by the user, so it may hold other things than Markyn's.
    let result = if env::var_os("MARKYN_CONFIG_DIR").is_some() {
        remove_own_files(folder)
    } else if folder.exists() {
        // Themes and styles are the user's work, so they can still be taken back.
        trash(folder)
    } else {
        Ok(())
    };
    note(folder, result);

    let mut names = vec![IDENTIFIER];
    match copy.kind {
        Kind::App | Kind::AppImage => note(&copy.path, trash(&copy.path)),
        Kind::Other => names.push(env!("CARGO_PKG_NAME")),
        _ => {}
    }
    let places = leftovers(&names);
    // Windows does not delete what a running program holds open.
    if cfg!(unix) {
        for place in &places {
            note(place, delete(place));
        }
    }
    // The system writes some of them again while the app quits. It guards the folder it gives the
    // Quick Look preview, which is empty, so whether that one goes is not reported.
    let mut places = places;
    if cfg!(target_os = "macos")
        && let Some(home) = dirs::home_dir()
    {
        places.push(home.join(format!("Library/Containers/{IDENTIFIER}.preview")));
    }
    note(&copy.path, delete_after_exit(&names, &places, &copy));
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
        updates::FILE,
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
fn delete_after_exit(names: &[&str], places: &[PathBuf], copy: &Installation) -> io::Result<()> {
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};

    // A Dock gets a quitting app back among its recent ones, so it goes last.
    const SCRIPT: &str = r#"
pid=$1 names=$2 app=$3 unpin=$4 brew=$5 command=$6
shift 6
tries=0
while kill -0 "$pid" 2>/dev/null && [ "$tries" -lt 300 ]; do
  sleep 0.2
  tries=$((tries + 1))
done
if command -v defaults >/dev/null; then
  for name in $names; do defaults delete "$name"; done
fi
rm -rf -- "$@"
if [ -n "$brew" ]; then
  export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_ENV_HINTS=1
  if "$brew" uninstall --cask --force markyn; then
    "$brew" cleanup --prune=all markyn
    if installed=$("$brew" list --full-name) &&
      ! printf '%s\n' "$installed" | grep -q '^tyldra/tools/' &&
      "$brew" tap | grep -qx tyldra/tools; then
      "$brew" untap tyldra/tools
    fi
  else
    osascript -e "display alert \"Homebrew could not remove Markyn\" message \"Run this in Terminal: $command\""
  fi
fi
if [ -n "$app" ]; then
  sleep 1
  sh -c "$unpin" unpin "$app"
fi
"#;
    let brew = match copy.kind {
        Kind::Homebrew => crate::installation::brew().unwrap_or_default(),
        _ => PathBuf::new(),
    };
    Command::new("/bin/sh")
        .args(["-c", SCRIPT, "markyn-uninstall"])
        .arg(std::process::id().to_string())
        .arg(names.join(" "))
        .arg(match copy.kind {
            Kind::App | Kind::Homebrew => IDENTIFIER,
            _ => "",
        })
        .arg(include_str!("../../scripts/unpin.sh"))
        .arg(brew)
        .arg(copy.uninstall_command().unwrap_or_default())
        .args(places)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
        .map(drop)
}

/// Leaves a hidden shell that waits for this process to end, deletes the places and then runs the
/// uninstaller of the program, which also takes its shortcuts and its entries in the registry. The
/// values travel as variables, so no path is read as a command.
#[cfg(windows)]
fn delete_after_exit(_names: &[&str], places: &[PathBuf], copy: &Installation) -> io::Result<()> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    // The uninstaller copies itself elsewhere and returns at once. If the program is still there
    // after a minute, it opens with its window, which says why.
    const SCRIPT: &str = r"
Wait-Process -Id $env:MARKYN_PID -Timeout 60 -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
$env:MARKYN_PLACES -split '\|' | Where-Object { $_ } | ForEach-Object {
  Remove-Item -LiteralPath $_ -Recurse -Force -ErrorAction SilentlyContinue
}
if ($env:MARKYN_UNINSTALLER) {
  $program = Join-Path (Split-Path -Parent $env:MARKYN_UNINSTALLER) 'markyn.exe'
  Start-Process -FilePath $env:MARKYN_UNINSTALLER -ArgumentList '/S', '/DELETEAPPDATA'
  for ($try = 0; $try -lt 60 -and (Test-Path -LiteralPath $program); $try++) { Start-Sleep -Seconds 1 }
  if (Test-Path -LiteralPath $program) {
    Start-Process -FilePath $env:MARKYN_UNINSTALLER
  } else {
    $shell = New-Object -ComObject WScript.Shell
    $pins = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned'
    Get-ChildItem -LiteralPath $pins -Filter *.lnk -Recurse -ErrorAction SilentlyContinue |
      Where-Object { $shell.CreateShortcut($_.FullName).TargetPath -eq $program } |
      Remove-Item -Force -ErrorAction SilentlyContinue
  }
}
";
    let places: Vec<_> = places.iter().map(|place| place.to_string_lossy()).collect();
    let uninstaller = match copy.kind {
        Kind::Installer => copy.path.as_path(),
        _ => Path::new(""),
    };
    std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", SCRIPT])
        .env("MARKYN_PID", std::process::id().to_string())
        // No path on Windows can hold this character.
        .env("MARKYN_PLACES", places.join("|"))
        .env("MARKYN_UNINSTALLER", uninstaller)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(drop)
}

/// The parts only a Linux desktop has.
#[cfg(any(target_os = "linux", test))]
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod linux {
    use std::process::{Command, Stdio};
    use std::{fs, io};

    use crate::installation::{Installation, Kind};

    /// The menu entry the packages install.
    const ENTRY: &str = "Markyn.desktop";

    // Tyldra's repository goes too, once no other package of Tyldra's is installed. A list that
    // cannot be read counts as one that is.
    const APT: &str = r#"
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get purge --yes markyn
all=$(dpkg-query --show --showformat '${Package}\t${Maintainer}\n') || exit 0
if ! printf '%s\n' "$all" | grep -v "^markyn$(printf '\t')" | grep -q Tyldra; then
  rm -f /etc/apt/sources.list.d/tyldra.sources /etc/apt/keyrings/tyldra.asc
  rm -f /var/lib/apt/lists/tyldra.github.io_packages_*
fi
"#;
    // Without a repository, so that it works offline.
    const DNF: &str = r#"
set -e
dnf=dnf
command -v dnf >/dev/null || dnf=dnf5
"$dnf" remove --assumeyes --disablerepo='*' markyn
all=$(rpm --query --all --queryformat '%{NAME}\t%{VENDOR}\n') || exit 0
if ! printf '%s\n' "$all" | grep -v "^markyn$(printf '\t')" | grep -q Tyldra; then
  rm -rf /etc/yum.repos.d/tyldra.repo /var/cache/dnf/tyldra* /var/cache/libdnf5/tyldra*
  rpm --query gpg-pubkey --queryformat '%{NAME}-%{VERSION}-%{RELEASE}\t%{SUMMARY}\n' |
    grep Tyldra | cut -f 1 | while read -r key; do rpm --erase "$key"; done
fi
"#;

    /// Asks for the password in the terminal, or else in a window of the desktop.
    pub fn remove_package(copy: &Installation, in_terminal: bool) -> io::Result<()> {
        let script = match copy.kind {
            Kind::Apt => APT,
            Kind::Dnf => DNF,
            _ => return Ok(()),
        };
        let is_root = Command::new("id")
            .arg("-u")
            .output()
            .is_ok_and(|output| output.stdout.trim_ascii() == b"0");
        let mut command = if is_root {
            Command::new("sh")
        } else {
            let mut asking = Command::new(if in_terminal { "sudo" } else { "pkexec" });
            asking.arg("sh");
            asking
        };
        let removed = command
            .args(["-c", script])
            .stdout(Stdio::null())
            .status()
            .is_ok_and(|status| status.success());
        if removed {
            return Ok(());
        }
        let command = copy.uninstall_command().unwrap_or_default();
        Err(io::Error::other(format!(
            "still installed. Remove it with: {command}"
        )))
    }

    /// Takes the app out of GNOME's dock and the user's default apps. Neither matters enough to
    /// report when it cannot be read.
    pub fn forget() {
        const DOCK: [&str; 2] = ["org.gnome.shell", "favorite-apps"];
        let dock = Command::new("gsettings").arg("get").args(DOCK).output();
        if let Ok(dock) = dock
            && let Some(rest) = without_favorite(&String::from_utf8_lossy(&dock.stdout))
        {
            let _ = Command::new("gsettings")
                .arg("set")
                .args(DOCK)
                .arg(rest)
                .status();
        }
        let lists = [
            dirs::config_dir().map(|folder| folder.join("mimeapps.list")),
            dirs::data_dir().map(|folder| folder.join("applications/mimeapps.list")),
        ];
        for list in lists.into_iter().flatten() {
            if let Ok(text) = fs::read_to_string(&list)
                && let Some(rest) = without_default(&text)
            {
                let _ = fs::write(&list, rest);
            }
        }
    }

    /// From a list such as `['a.desktop', 'b.desktop']`. None when the app is not in it.
    fn without_favorite(list: &str) -> Option<String> {
        let entry = format!("'{ENTRY}'");
        let items = list.trim().strip_prefix('[')?.strip_suffix(']')?;
        let items: Vec<_> = items.split(',').map(str::trim).collect();
        let rest: Vec<_> = items.iter().copied().filter(|it| *it != entry).collect();
        (rest.len() < items.len()).then(|| match rest.as_slice() {
            // An empty list needs its type.
            [] => "@as []".to_owned(),
            rest => format!("[{}]", rest.join(", ")),
        })
    }

    /// From lines such as `text/markdown=a.desktop;b.desktop;`. None when the app is in none.
    fn without_default(text: &str) -> Option<String> {
        let mut changed = false;
        let mut rest = String::with_capacity(text.len());
        for line in text.split_inclusive('\n') {
            let Some((kind, apps)) = line.trim_end().split_once('=') else {
                rest.push_str(line);
                continue;
            };
            let apps: Vec<_> = apps.split(';').filter(|app| !app.is_empty()).collect();
            if !apps.contains(&ENTRY) {
                rest.push_str(line);
                continue;
            }
            changed = true;
            let others: Vec<_> = apps.into_iter().filter(|app| *app != ENTRY).collect();
            if !others.is_empty() {
                rest.push_str(&format!("{kind}={};\n", others.join(";")));
            }
        }
        changed.then_some(rest)
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn only_markyn_leaves_the_dock() {
            let after = |list: &str| without_favorite(list);
            assert_eq!(
                after("['a.desktop', 'Markyn.desktop', 'b.desktop']\n").as_deref(),
                Some("['a.desktop', 'b.desktop']")
            );
            assert_eq!(after("['Markyn.desktop']").as_deref(), Some("@as []"));
            assert_eq!(after("['a.desktop']"), None);
            assert_eq!(after("@as []"), None);
            assert_eq!(after(""), None);
        }

        #[test]
        fn only_markyn_leaves_the_default_apps() {
            let text = "[Default Applications]\ntext/markdown=Markyn.desktop\ntext/html=a.desktop\n\n[Added Associations]\ntext/markdown=b.desktop;Markyn.desktop;\n";
            assert_eq!(
                without_default(text).as_deref(),
                Some(
                    "[Default Applications]\ntext/html=a.desktop\n\n[Added Associations]\ntext/markdown=b.desktop;\n"
                )
            );
            assert_eq!(without_default("[Default Applications]\n"), None);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
    fn the_identifier_is_the_apps() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(config["identifier"], IDENTIFIER);
    }

    #[test]
    fn every_leftover_carries_the_apps_name() {
        let places = leftovers(&[IDENTIFIER]);
        assert!(!places.is_empty());
        for place in places {
            let name = place.file_name().unwrap().to_string_lossy();
            assert!(name.starts_with("com.tyldra.markyn"), "{name}");
            assert!(place.is_absolute());
        }
    }
}
