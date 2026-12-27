//! settings.json. A bad value falls back to its default and is reported, so one typo never
//! costs the user the rest of their settings.

use serde::Serialize;
use serde_json::{Map, Value};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Appearance {
    System,
    Light,
    Dark,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ShowSymbols {
    Cursor,
    Line,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PageFit {
    Auto,
    Fixed,
    Full,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub appearance: Appearance,
    pub light_theme: String,
    pub dark_theme: String,
    pub font_family: Option<String>,
    pub heading_font_family: Option<String>,
    pub code_font_family: Option<String>,
    /// Pixels. None is the theme's, which grows with the window.
    pub font_size: Option<f64>,
    pub line_height: f64,
    pub page_fit: PageFit,
    /// Pixels, for a fixed page.
    pub page_width: f64,
    /// Pixels, for the lines between and around things.
    pub line_thickness: f64,
    /// Percent of the theme's; 0 is square.
    pub corners: f64,
    /// Percent of the theme's.
    pub icon_thickness: f64,
    pub show_symbols: ShowSymbols,
    pub line_numbers: bool,
    pub spellcheck: bool,
    /// Saves a document that has a file shortly after each change.
    pub autosave: bool,
    pub tab_size: f64,
    pub remote_images: bool,
    /// Folders also show .txt files.
    pub text_files: bool,
    /// Looks for a newer version once an hour.
    pub check_for_updates: bool,
    /// Gets a newer version by itself, which goes in when the app quits.
    pub update_automatically: bool,
    /// Where added pictures go, relative to the document.
    pub image_folder: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            appearance: Appearance::System,
            light_theme: "markyn-light".to_owned(),
            dark_theme: "markyn-dark".to_owned(),
            font_family: None,
            heading_font_family: None,
            code_font_family: None,
            font_size: None,
            line_height: 1.65,
            page_fit: PageFit::Auto,
            page_width: 740.0,
            line_thickness: 1.0,
            corners: 100.0,
            icon_thickness: 100.0,
            show_symbols: ShowSymbols::Cursor,
            line_numbers: false,
            spellcheck: true,
            autosave: false,
            tab_size: 4.0,
            remote_images: true,
            text_files: false,
            check_for_updates: true,
            update_automatically: true,
            image_folder: "assets".to_owned(),
        }
    }
}

impl Settings {
    pub fn read(object: &Map<String, Value>, problems: &mut Vec<String>) -> Self {
        let mut settings = Self::default();
        for (key, value) in object {
            if let Err(expected) = settings.set(key, value) {
                problems.push(format!("settings.json: \"{key}\" {expected}."));
            }
        }
        settings
    }

    fn set(&mut self, key: &str, value: &Value) -> Result<(), &'static str> {
        match key {
            "appearance" => {
                self.appearance = match value.as_str() {
                    Some("system") => Appearance::System,
                    Some("light") => Appearance::Light,
                    Some("dark") => Appearance::Dark,
                    _ => return Err("must be \"system\", \"light\" or \"dark\""),
                }
            }
            "showSymbols" => {
                self.show_symbols = match value.as_str() {
                    Some("cursor") => ShowSymbols::Cursor,
                    Some("line") => ShowSymbols::Line,
                    _ => return Err("must be \"cursor\" or \"line\""),
                }
            }
            "lightTheme" => self.light_theme = text(value)?,
            "darkTheme" => self.dark_theme = text(value)?,
            "fontFamily" => self.font_family = optional_text(value)?,
            "headingFontFamily" => self.heading_font_family = optional_text(value)?,
            "codeFontFamily" => self.code_font_family = optional_text(value)?,
            "fontSize" => {
                self.font_size = if value.is_null() {
                    None
                } else {
                    Some(number(value, 8.0, 48.0).ok_or("must be from 8 to 48, or null")?)
                };
            }
            "lineHeight" => {
                self.line_height = number(value, 1.0, 3.0).ok_or("must be from 1 to 3")?;
            }
            "pageFit" => {
                self.page_fit = match value.as_str() {
                    Some("auto") => PageFit::Auto,
                    Some("fixed") => PageFit::Fixed,
                    Some("full") => PageFit::Full,
                    _ => return Err("must be \"auto\", \"fixed\" or \"full\""),
                }
            }
            "pageWidth" => {
                self.page_width = number(value, 320.0, 4000.0).ok_or("must be from 320 to 4000")?;
            }
            "lineThickness" => {
                self.line_thickness = number(value, 0.0, 6.0).ok_or("must be from 0 to 6")?;
            }
            "corners" => {
                self.corners = number(value, 0.0, 300.0).ok_or("must be from 0 to 300")?;
            }
            "iconThickness" => {
                self.icon_thickness = number(value, 25.0, 300.0).ok_or("must be from 25 to 300")?;
            }
            "tabSize" => {
                self.tab_size = number(value, 1.0, 16.0)
                    .filter(|size| size.fract() == 0.0)
                    .ok_or("must be a whole number from 1 to 16")?;
            }
            "lineNumbers" => self.line_numbers = switch(value)?,
            "spellcheck" => self.spellcheck = switch(value)?,
            "autosave" => self.autosave = switch(value)?,
            "textFiles" => self.text_files = switch(value)?,
            "checkForUpdates" => self.check_for_updates = switch(value)?,
            "updateAutomatically" => self.update_automatically = switch(value)?,
            "remoteImages" => self.remote_images = switch(value)?,
            "imageFolder" => {
                self.image_folder = text(value)
                    .ok()
                    .filter(|folder| {
                        std::path::Path::new(folder)
                            .components()
                            .all(|part| matches!(part, std::path::Component::Normal(_)))
                    })
                    .ok_or(
                        "must be a folder name such as \"assets\", or \"\" for the document's own",
                    )?;
            }
            _ => return Err("is not a setting"),
        }
        Ok(())
    }
}

fn text(value: &Value) -> Result<String, &'static str> {
    value.as_str().map(str::to_owned).ok_or("must be text")
}

fn optional_text(value: &Value) -> Result<Option<String>, &'static str> {
    if value.is_null() {
        return Ok(None);
    }
    text(value).map(Some)
}

fn switch(value: &Value) -> Result<bool, &'static str> {
    value.as_bool().ok_or("must be true or false")
}

fn number(value: &Value, low: f64, high: f64) -> Option<f64> {
    value
        .as_f64()
        .filter(|number| (low..=high).contains(number))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn read(value: Value) -> (Settings, Vec<String>) {
        let mut problems = Vec::new();
        let settings = Settings::read(value.as_object().unwrap(), &mut problems);
        (settings, problems)
    }

    #[test]
    fn one_bad_value_keeps_the_others() {
        let (settings, problems) = read(json!({ "fontSize": "big", "pageWidth": 900, "typo": 1 }));
        assert_eq!(settings.font_size, Settings::default().font_size);
        assert_eq!(settings.page_width, 900.0);
        assert_eq!(problems.len(), 2);
        assert!(problems[0].contains("fontSize"));
    }

    #[test]
    fn what_the_app_writes_reads_back() {
        let settings = Settings {
            appearance: Appearance::Dark,
            line_thickness: 2.5,
            font_size: Some(20.0),
            page_fit: PageFit::Full,
            corners: 0.0,
            icon_thickness: 150.0,
            show_symbols: ShowSymbols::Line,
            font_family: Some("Georgia".to_owned()),
            ..Settings::default()
        };
        let (again, problems) = read(serde_json::to_value(&settings).unwrap());
        assert_eq!(again, settings);
        assert_eq!(problems, Vec::<String>::new());
    }
}
