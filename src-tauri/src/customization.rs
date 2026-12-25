//! The folder where users change how Markyn looks and works.

use std::collections::BTreeMap;
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::{env, fs};

use serde::Serialize;
use serde_json::{Map, Value};

use crate::settings::Settings;

const EXAMPLE_STYLES: &str = include_str!("../../examples/user.css");
const EXAMPLE_THEME: &str = include_str!("../../examples/themes/blueprint.css");

/// `Markyn` in the user's configuration folder, or the folder a test or demo names.
pub fn folder() -> PathBuf {
    env::var_os("MARKYN_CONFIG_DIR").map_or_else(
        || dirs::config_dir().unwrap_or_default().join("Markyn"),
        PathBuf::from,
    )
}

/// Everything the page needs from the folder.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub settings: Settings,
    pub user_themes: Vec<String>,
    /// Names of the pictures that replace icons.
    pub icon_files: Vec<String>,
    #[serde(rename = "hasUserCSS")]
    pub has_user_css: bool,
    pub keymap: BTreeMap<String, String>,
    pub revision: u32,
    pub problems: Vec<String>,
}

pub struct Customization {
    folder: PathBuf,
    config: Mutex<Config>,
}

impl Customization {
    pub fn open(folder: PathBuf) -> Self {
        let config = Mutex::new(load(&folder, 0));
        Self { folder, config }
    }

    pub fn folder(&self) -> &Path {
        &self.folder
    }

    pub fn config(&self) -> Config {
        self.lock().clone()
    }

    pub fn reload(&self) -> Config {
        let mut config = self.lock();
        *config = load(&self.folder, config.revision.wrapping_add(1));
        config.clone()
    }

    /// Changes only the given keys, keeping any others and their order.
    pub fn update_settings(&self, patch: Map<String, Value>) -> io::Result<()> {
        self.update("settings.json", |object| object.extend(patch))
    }

    /// Changes the given shortcuts. Null takes the user's key away, which brings back ours.
    pub fn update_keymap(&self, patch: Map<String, Value>) -> io::Result<()> {
        self.update("keymap.json", |object| {
            for (command, key) in patch {
                if key.is_null() {
                    object.shift_remove(&command);
                } else {
                    object.insert(command, key);
                }
            }
        })
    }

    fn update(&self, name: &str, change: impl FnOnce(&mut Map<String, Value>)) -> io::Result<()> {
        // Held throughout, so two windows cannot write over each other's change.
        let _config = self.lock();
        let path = self.folder.join(name);
        let mut object = match fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str::<Map<String, Value>>(&text).map_err(|error| {
                io::Error::other(format!("fix the mistake in {name} first ({error})"))
            })?,
            Err(error) if error.kind() == io::ErrorKind::NotFound => Map::new(),
            Err(error) => return Err(error),
        };
        change(&mut object);
        fs::create_dir_all(&self.folder)?;
        fs::write(path, serde_json::to_string_pretty(&object)? + "\n")
    }

    /// Makes the folder and its parts, with a user.css that lists what can be changed and an
    /// example theme, both without effect until the user edits or picks them.
    pub fn create_folders(&self) -> io::Result<()> {
        fs::create_dir_all(self.folder.join("icons"))?;
        let themes = self.folder.join("themes");
        if !themes.is_dir() {
            fs::create_dir_all(&themes)?;
            fs::write(themes.join("blueprint.css"), EXAMPLE_THEME)?;
        }
        match fs::File::create_new(self.folder.join("user.css")) {
            Ok(mut file) => file.write_all(EXAMPLE_STYLES.as_bytes()),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => Ok(()),
            Err(error) => Err(error),
        }
    }

    /// A file the page may load from the folder: style sheets and what they use, never
    /// code.
    pub fn servable(&self, relative: &str) -> Option<PathBuf> {
        let path = Path::new(relative);
        if !path
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
        {
            return None;
        }
        let extension = path.extension()?.to_str()?.to_ascii_lowercase();
        let allowed = matches!(
            extension.as_str(),
            "css" | "woff2" | "woff" | "ttf" | "otf" | "png" | "jpg" | "svg" | "webp"
        );
        allowed.then(|| self.folder.join(path))
    }

    fn lock(&self) -> MutexGuard<'_, Config> {
        self.config.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn load(folder: &Path, revision: u32) -> Config {
    let mut problems = Vec::new();
    let settings = read_object(folder, "settings.json", &mut problems);
    let settings = Settings::read(&settings, &mut problems);
    let keymap = read_object(folder, "keymap.json", &mut problems)
        .into_iter()
        .filter_map(|(command, key)| match key {
            Value::String(key) => Some((command, key)),
            _ => {
                problems.push(format!("keymap.json: \"{command}\" must be text."));
                None
            }
        })
        .collect();
    Config {
        settings,
        user_themes: names_in(&folder.join("themes"), "css"),
        icon_files: names_in(&folder.join("icons"), "svg"),
        has_user_css: folder.join("user.css").is_file(),
        keymap,
        revision,
        problems,
    }
}

/// The files with an extension, without it, in order.
fn names_in(folder: &Path, extension: &str) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .filter_map(|entry| {
            let path = entry.ok()?.path();
            (path.extension()? == extension)
                .then(|| path.file_stem()?.to_str().map(str::to_owned))?
        })
        .collect();
    names.sort();
    names
}

fn read_object(folder: &Path, name: &str, problems: &mut Vec<String>) -> Map<String, Value> {
    let text = match fs::read_to_string(folder.join(name)) {
        Ok(text) => text,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Map::new(),
        Err(error) => {
            problems.push(format!("{name} could not be read: {error}."));
            return Map::new();
        }
    };
    serde_json::from_str(&text).unwrap_or_else(|error| {
        problems.push(format!("{name} is not valid JSON: {error}."));
        Map::new()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn with_files(files: &[(&str, &str)]) -> (tempfile::TempDir, Customization) {
        let folder = tempfile::tempdir().unwrap();
        for (name, text) in files {
            let path = folder.path().join(name);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        }
        let customization = Customization::open(folder.path().to_owned());
        (folder, customization)
    }

    #[test]
    fn a_missing_folder_gives_the_defaults() {
        let config = Customization::open(PathBuf::from("/nonexistent/markyn")).config();
        assert_eq!(config.settings, Settings::default());
        assert_eq!(config.problems, Vec::<String>::new());
    }

    #[test]
    fn themes_and_keys_are_found() {
        let (_folder, customization) = with_files(&[
            ("themes/solar.css", ""),
            ("themes/notes.txt", ""),
            (
                "keymap.json",
                r#"{ "view.toggleSource": "Mod-e", "format.bold": 1 }"#,
            ),
        ]);
        let config = customization.config();
        assert_eq!(config.user_themes, ["solar"]);
        assert_eq!(config.keymap["view.toggleSource"], "Mod-e");
        assert_eq!(config.problems.len(), 1);
    }

    #[test]
    fn updating_keeps_the_other_settings() {
        let (_folder, customization) = with_files(&[("settings.json", r#"{ "tabSize": 2 }"#)]);
        let patch = json!({ "fontSize": 20 }).as_object().unwrap().clone();
        customization.update_settings(patch).unwrap();
        let settings = customization.reload().settings;
        assert_eq!((settings.tab_size, settings.font_size), (2.0, Some(20.0)));
    }

    #[test]
    fn a_shortcut_is_changed_and_given_back() {
        let (_folder, customization) = with_files(&[
            ("keymap.json", r#"{ "format.bold": "Mod-d" }"#),
            ("themes/solar.css", ""),
        ]);
        let patch = json!({ "format.bold": null, "view.toggleFocus": "F6" });
        customization
            .update_keymap(patch.as_object().unwrap().clone())
            .unwrap();
        let config = customization.reload();
        assert_eq!(config.keymap.get("format.bold"), None);
        assert_eq!(config.keymap["view.toggleFocus"], "F6");
        assert_eq!(config.user_themes, ["solar"]);
    }

    #[test]
    fn a_broken_settings_file_is_never_overwritten() {
        let (folder, customization) = with_files(&[("settings.json", "{ \"tabSize\": 2, ")]);
        assert!(customization.update_settings(Map::new()).is_err());
        let text = fs::read_to_string(folder.path().join("settings.json")).unwrap();
        assert_eq!(text, "{ \"tabSize\": 2, ");
    }

    #[test]
    fn a_new_folder_has_examples_and_keeps_what_is_there() {
        let (folder, customization) = with_files(&[("user.css", "mine"), ("icons/find.svg", "")]);
        customization.create_folders().unwrap();
        let config = customization.reload();
        assert_eq!(config.user_themes, ["blueprint"]);
        assert_eq!(config.icon_files, ["find"]);
        let styles = fs::read_to_string(folder.path().join("user.css")).unwrap();
        assert_eq!(styles, "mine");
        fs::remove_file(folder.path().join("themes/blueprint.css")).unwrap();
        customization.create_folders().unwrap();
        assert!(!folder.path().join("themes/blueprint.css").exists());
    }

    #[test]
    fn styles_are_served_and_code_is_not() {
        let (_folder, customization) = with_files(&[]);
        assert!(customization.servable("themes/code.js").is_none());
        assert!(customization.servable("themes/solar.css").is_some());
        assert!(customization.servable("settings.json").is_none());
        assert!(customization.servable("../secret.css").is_none());
        assert!(customization.servable("/etc/secret.css").is_none());
    }
}
