//! How this copy got onto the computer, which decides what may replace or remove it.

use std::path::{Path, PathBuf};
#[cfg(any(target_os = "linux", test))]
use std::process::{Command, ExitStatus, Stdio};
use std::{env, io};

/// Each kind is only built on the systems that have it.
#[allow(dead_code)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// A Mac app that no package manager installed.
    App,
    /// A Mac app that Homebrew installed.
    Homebrew,
    /// An AppImage, which is one file.
    AppImage,
    /// The Windows installer, also when winget ran it.
    Installer,
    Apt,
    Dnf,
    /// Built from source, or somewhere it cannot be replaced.
    Other,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Installation {
    pub kind: Kind,
    /// What to remove: the app, the AppImage, the uninstaller or else the program.
    pub path: PathBuf,
}

impl Installation {
    pub fn find() -> io::Result<Self> {
        let executable = env::current_exe()?;
        Ok(find(&executable).unwrap_or(Self {
            kind: Kind::Other,
            path: executable,
        }))
    }

    pub fn replaces_itself(&self) -> bool {
        matches!(
            self.kind,
            Kind::App | Kind::Homebrew | Kind::AppImage | Kind::Installer
        )
    }

    pub fn update_command(&self) -> Option<&'static str> {
        match self.kind {
            Kind::Apt => Some("sudo apt update && sudo apt install --only-upgrade markyn"),
            Kind::Dnf => Some("sudo dnf upgrade --refresh markyn"),
            _ => None,
        }
    }

    /// The package manager, when it alone replaces this copy.
    pub fn manager(&self) -> Option<&'static str> {
        match self.kind {
            Kind::Apt => Some("apt"),
            Kind::Dnf => Some("dnf"),
            _ => None,
        }
    }

    /// Updates this copy with its package manager, after the desktop asked for the password.
    #[cfg(not(target_os = "linux"))]
    pub fn update_package(&self, _current: &str) -> Outcome {
        Outcome::Failed
    }

    #[cfg(target_os = "linux")]
    pub fn update_package(&self, current: &str) -> Outcome {
        // Another repository that cannot be reached must not stop this.
        const APT: &str = "
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install --yes --only-upgrade markyn
";
        const DNF: &str = "
dnf=dnf
command -v dnf >/dev/null || dnf=dnf5
\"$dnf\" upgrade --refresh --assumeyes markyn
";
        let (script, query): (_, &[&str]) = match self.kind {
            Kind::Apt => (
                APT,
                &["dpkg-query", "--show", "--showformat=${Version}", "markyn"],
            ),
            Kind::Dnf => (
                DNF,
                &["rpm", "--query", "--queryformat=%{VERSION}", "markyn"],
            ),
            _ => return Outcome::Failed,
        };
        let status = match as_root(script, false) {
            Ok(status) => status,
            Err(_) => return Outcome::Failed,
        };
        // What pkexec answers when its window was closed.
        if status.code() == Some(126) {
            return Outcome::Declined;
        }
        // Both managers can succeed without installing anything.
        let installed = Command::new(query[0]).args(&query[1..]).output();
        match installed {
            Ok(output) if output.status.success() && output.stdout != current.as_bytes() => {
                Outcome::Updated
            }
            _ if status.success() => Outcome::NotListed,
            _ => Outcome::Failed,
        }
    }

    #[cfg_attr(windows, allow(dead_code))]
    pub fn uninstall_command(&self) -> Option<&'static str> {
        match self.kind {
            Kind::Homebrew => Some("brew uninstall --cask markyn"),
            Kind::Apt => Some("sudo apt purge markyn"),
            Kind::Dnf => Some("sudo dnf remove markyn"),
            _ => None,
        }
    }
}

/// How an update by the package manager went.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Updated,
    /// The user closed the window that asks for the password.
    Declined,
    /// Its repository has nothing newer.
    NotListed,
    Failed,
}

/// Runs a script as root. The password is asked for in the terminal, or else in a window of the
/// desktop.
#[cfg(any(target_os = "linux", test))]
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn as_root(script: &str, in_terminal: bool) -> io::Result<ExitStatus> {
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
    command.args(["-c", script]).stdout(Stdio::null()).status()
}

#[cfg(target_os = "macos")]
const PREFIXES: [&str; 2] = ["/opt/homebrew", "/usr/local"];
#[cfg(target_os = "macos")]
const RECEIPT: &str = "Caskroom/markyn/.metadata/INSTALL_RECEIPT.json";

/// The Homebrew that installed the app.
#[cfg(unix)]
pub fn brew() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    for prefix in PREFIXES.map(Path::new) {
        if prefix.join(RECEIPT).is_file() {
            return Some(prefix.join("bin/brew"));
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn find(executable: &Path) -> Option<Installation> {
    // Markyn.app/Contents/MacOS/markyn
    let bundle = executable
        .ancestors()
        .nth(3)
        .filter(|path| path.extension().is_some_and(|it| it == "app"))?;
    let brewed = PREFIXES.iter().any(|prefix| {
        std::fs::read_to_string(Path::new(prefix).join(RECEIPT))
            .is_ok_and(|receipt| names(&receipt, bundle))
    });
    // macOS runs a freshly downloaded app from a copy it cannot write to, and a disk image is one.
    let fixed = bundle.starts_with("/Volumes")
        || bundle
            .components()
            .any(|part| part.as_os_str() == "AppTranslocation");
    Some(Installation {
        kind: match (brewed, fixed) {
            (true, _) => Kind::Homebrew,
            (_, true) => Kind::Other,
            _ => Kind::App,
        },
        path: bundle.to_owned(),
    })
}

/// Whether Homebrew's receipt is for the app at this place, not for another copy of it.
#[cfg(any(target_os = "macos", all(test, unix)))]
fn names(receipt: &str, bundle: &Path) -> bool {
    let in_applications = bundle.parent().is_some_and(|folder| {
        folder == Path::new("/Applications")
            || dirs::home_dir().is_some_and(|home| folder == home.join("Applications"))
    });
    in_applications
        && bundle
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| receipt.contains(&format!("\"{name}\"")))
}

#[cfg(windows)]
fn find(executable: &Path) -> Option<Installation> {
    let uninstaller = executable.with_file_name("uninstall.exe");
    uninstaller.is_file().then_some(Installation {
        kind: Kind::Installer,
        path: uninstaller,
    })
}

#[cfg(target_os = "linux")]
fn find(executable: &Path) -> Option<Installation> {
    let image = env::var_os("APPIMAGE").map(PathBuf::from);
    if let Some(path) = image.filter(|path| path.is_file()) {
        return Some(Installation {
            kind: Kind::AppImage,
            path,
        });
    }
    let owns = |program: &str, arguments: &[&str]| {
        Command::new(program)
            .args(arguments)
            .arg(executable)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .is_ok_and(|status| status.success())
    };
    let kind = if owns("dpkg-query", &["--search"]) {
        Kind::Apt
    } else if owns("rpm", &["--query", "--file"]) {
        Kind::Dnf
    } else {
        return None;
    };
    Some(Installation {
        kind,
        path: executable.to_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(target_os = "macos")]
    fn only_an_app_that_can_be_replaced_replaces_itself() {
        let kind = |path: &str| find(Path::new(path)).map(|found| found.kind);
        let inside = "Markyn.app/Contents/MacOS/markyn";
        assert_eq!(
            kind(&format!("/Volumes/Markyn/{inside}")),
            Some(Kind::Other)
        );
        assert_eq!(
            kind(&format!(
                "/private/var/folders/x/AppTranslocation/y/d/{inside}"
            )),
            Some(Kind::Other)
        );
        assert_eq!(
            kind(&format!("/Users/me/Desktop/{inside}")),
            Some(Kind::App)
        );
        assert_eq!(kind("/src/markyn/target/debug/markyn"), None);
    }

    #[test]
    #[cfg(unix)]
    fn a_receipt_is_only_for_the_app_homebrew_put_there() {
        let receipt = r#"{"uninstall_artifacts":[{"app":["Markyn.app"]}]}"#;
        assert!(names(receipt, Path::new("/Applications/Markyn.app")));
        assert!(!names(receipt, Path::new("/Users/me/Desktop/Markyn.app")));
        assert!(!names("{}", Path::new("/Applications/Markyn.app")));
    }

    #[test]
    fn a_copy_updates_itself_or_names_a_command_but_never_both() {
        for kind in [
            Kind::App,
            Kind::Homebrew,
            Kind::AppImage,
            Kind::Installer,
            Kind::Apt,
            Kind::Dnf,
            Kind::Other,
        ] {
            let copy = Installation {
                kind,
                path: PathBuf::new(),
            };
            assert!(!(copy.replaces_itself() && copy.update_command().is_some()));
            assert_eq!(copy.update_command().is_some(), copy.manager().is_some());
        }
    }
}
