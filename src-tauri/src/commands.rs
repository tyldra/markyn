//! What the page can ask for. Each command acts on the window that called it.

use std::path::{Component, Path, PathBuf};
use std::{fs, io};

use percent_encoding::percent_decode_str;
use serde::Serialize;
use serde_json::{Map, Value};
use tauri::{AppHandle, Emitter, Manager, State, Url, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogResult};
use tauri_plugin_opener::OpenerExt;

use crate::customization::{Config, Customization};
use crate::documents::{Documents, Opened, Place, Quitting, SaveResult};
use crate::folders::{self, Entry, Folders};
use crate::installation::Installation;
use crate::recent::{Item, Recent};
use crate::updates::{self, Updates};
use crate::watcher::Watcher;
use crate::{convert, fonts, images, menu, protocol, uninstall, windows};

type Result<T> = std::result::Result<T, String>;

fn explain(error: impl ToString) -> String {
    error.to_string()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    document: Opened,
    config: Config,
    platform: &'static str,
    media_base: &'static str,
    /// The window was opened on a folder, so it starts with its files in view.
    folder: bool,
    version: String,
    update: updates::State,
    /// There is a new version no window has told of yet.
    update_found: bool,
    /// The version before this one, the first time this one runs.
    replaced: Option<String>,
    /// Whether this copy replaces itself, and else the package manager that does.
    updates_itself: bool,
    manager: Option<&'static str>,
    smoke: bool,
}

#[tauri::command(async)]
pub fn list_fonts(app: AppHandle) -> Result<Vec<String>> {
    fonts::installed(&app).map_err(explain)
}

#[tauri::command(async)]
pub fn start(
    window: WebviewWindow,
    documents: State<'_, Documents>,
    customization: State<'_, Customization>,
    folders: State<'_, Folders>,
) -> Result<Start> {
    let path = documents.path(window.label());
    let smoke = windows::smoke_report_path().is_some();
    let updates = window.state::<Updates>();
    let version = window.app_handle().package_info().version.to_string();
    let copy = Installation::find().ok();
    let document = match path {
        Some(path) => documents.read(window.label(), &path).map_err(explain)?,
        None => Documents::untitled(),
    };
    windows::follow_files(window.app_handle());
    Ok(Start {
        document,
        config: customization.config(),
        platform: std::env::consts::OS,
        media_base: protocol::BASE,
        folder: folders.is_chosen(window.label()),
        update: updates.state(),
        update_found: updates.take_untold(),
        replaced: if smoke {
            None
        } else {
            updates.take_replaced(&version)
        },
        updates_itself: copy.as_ref().is_some_and(Installation::replaces_itself),
        manager: copy.as_ref().and_then(Installation::manager),
        version,
        smoke,
    })
}

/// The page has its look, whose background is this color.
#[tauri::command(async)]
pub fn page_ready(window: WebviewWindow, paper: [u8; 3]) {
    windows::page_ready(&window, paper);
}

#[tauri::command(async)]
pub fn new_window(app: AppHandle) {
    windows::open(&app, None);
}

#[tauri::command(async)]
pub fn open(window: WebviewWindow) -> bool {
    choose_and_open(window.app_handle())
}

#[derive(Serialize)]
pub struct RecentItem {
    path: PathBuf,
    name: String,
    /// The folder it is in, with the home folder as ~.
    place: String,
    folder: bool,
}

/// What was opened last, without what this window shows already.
#[tauri::command(async)]
pub fn list_recent(window: WebviewWindow, recent: State<'_, Recent>) -> Vec<RecentItem> {
    let document = window.state::<Documents>().path(window.label());
    let folders = window.state::<Folders>();
    let folder = folders
        .is_chosen(window.label())
        .then(|| folders.root(window.label(), None))
        .flatten();
    let home = dirs::home_dir();
    let items = recent.list().into_iter();
    items
        .filter(|item| ![&document, &folder].contains(&&Some(item.path.clone())))
        .map(|Item { path, folder }| {
            let parent = path.parent().unwrap_or(&path);
            let place = home
                .as_deref()
                .and_then(|home| parent.strip_prefix(home).ok())
                .map_or_else(|| parent.to_owned(), |rest| Path::new("~").join(rest));
            let name = path.file_name().unwrap_or(path.as_os_str());
            RecentItem {
                name: name.to_string_lossy().into_owned(),
                place: place
                    .to_string_lossy()
                    .trim_end_matches(std::path::MAIN_SEPARATOR)
                    .to_owned(),
                path,
                folder,
            }
        })
        .collect()
}

/// Opens only what is on the list, so the page cannot name any other file.
#[tauri::command(async)]
pub fn open_recent(app: AppHandle, recent: State<'_, Recent>, path: PathBuf) -> Result<bool> {
    if !recent.list().iter().any(|item| item.path == path) {
        return Err("it is no longer there".to_owned());
    }
    Ok(windows::open(&app, Some(path)))
}

#[tauri::command(async)]
pub fn clear_recent(app: AppHandle, recent: State<'_, Recent>) -> Result<()> {
    recent.clear().map_err(explain)?;
    menu::refresh(&app).map_err(explain)
}

/// Blocks on the file dialog, so never call it on the main thread.
/// Returns whether a file was opened.
pub fn choose_and_open(app: &AppHandle) -> bool {
    let chosen = app
        .dialog()
        .file()
        .add_filter("Markdown", &[&folders::MARKDOWN[..], &["txt"]].concat())
        .blocking_pick_files();
    let mut opened = false;
    for file in chosen.into_iter().flatten() {
        if let Ok(path) = file.into_path() {
            opened |= windows::open(app, Some(path));
        }
    }
    opened
}

#[tauri::command(async)]
pub fn save(
    window: WebviewWindow,
    documents: State<'_, Documents>,
    text: String,
    r#as: bool,
    overwrite: bool,
    auto: bool,
) -> Result<SaveResult> {
    let label = window.label();
    let current = documents.path(label);
    if auto && current.as_deref().is_none_or(|path| !path.exists()) {
        return Ok(SaveResult::Missing);
    }
    let is_new = current.is_none() || r#as;
    let result = if current.is_some() && !r#as {
        documents.save(label, text, overwrite)
    } else {
        let name = current
            .as_deref()
            .and_then(Path::file_name)
            .map_or("Untitled.md".into(), |name| name.to_string_lossy());
        let mut dialog = window
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter("Markdown", &["md", "markdown", "mdx", "txt"])
            .set_file_name(name);
        if let Some(folder) = current.as_deref().and_then(Path::parent) {
            dialog = dialog.set_directory(folder);
        }
        let Some(chosen) = dialog.blocking_save_file() else {
            return Ok(SaveResult::Cancelled);
        };
        documents.save_as(label, chosen.into_path().map_err(explain)?, text)
    };
    if let Ok(SaveResult::Saved { document }) = &result {
        windows::set_title(&window, &document.name);
        windows::follow_files(window.app_handle());
        if is_new && let Some(path) = documents.path(label) {
            windows::remember(window.app_handle(), &path);
        }
    }
    result.map_err(explain)
}

/// Every window with changes saves them, and asks where when its document has no file.
#[tauri::command(async)]
pub fn save_all(app: AppHandle) -> Result<()> {
    app.emit("command", "file.saveChanges").map_err(explain)
}

#[tauri::command(async)]
pub fn duplicate(
    window: WebviewWindow,
    documents: State<'_, Documents>,
    text: String,
) -> Result<bool> {
    let copy = documents
        .duplicate(window.label(), &text)
        .map_err(explain)?;
    Ok(windows::open(window.app_handle(), Some(copy)))
}

/// Gives the file another name in its folder. Without an ending, it keeps the one it has.
#[tauri::command(async)]
pub fn rename(
    window: WebviewWindow,
    documents: State<'_, Documents>,
    name: String,
) -> Result<Place> {
    let path = documents.path(window.label()).ok_or(NO_FILE)?;
    relocate(&window, &path.with_file_name(new_name(&path, &name)?))
}

/// Asks for another folder. Null when the user cancels.
#[tauri::command(async)]
pub fn move_to(window: WebviewWindow, documents: State<'_, Documents>) -> Result<Option<Place>> {
    let path = documents.path(window.label()).ok_or(NO_FILE)?;
    let mut dialog = window.dialog().file().set_parent(&window);
    if let Some(folder) = path.parent() {
        dialog = dialog.set_directory(folder);
    }
    let Some(folder) = dialog.blocking_pick_folder() else {
        return Ok(None);
    };
    let folder = folder.into_path().map_err(explain)?;
    relocate(&window, &folder.join(path.file_name().unwrap_or_default())).map(Some)
}

fn relocate(window: &WebviewWindow, to: &Path) -> Result<Place> {
    let place = window
        .state::<Documents>()
        .relocate(window.label(), to)
        .map_err(explain)?;
    windows::set_title(window, &place.name);
    windows::follow_files(window.app_handle());
    windows::remember(window.app_handle(), to);
    Ok(place)
}

fn new_name(path: &Path, name: &str) -> Result<PathBuf> {
    let mut new = PathBuf::from(name.trim());
    let mut parts = new.components();
    let plain = matches!(parts.next(), Some(Component::Normal(_))) && parts.next().is_none();
    if !plain || name.trim().starts_with('.') || name.contains(['/', '\\']) {
        return Err("this is not a name for a file".to_owned());
    }
    // "Notes 1.2" ends in no file type.
    if !folders::is_document(&new, true)
        && let Some(extension) = path.extension()
    {
        new.as_mut_os_string().push(".");
        new.as_mut_os_string().push(extension);
    }
    Ok(new)
}

/// Asks first. True when the file is in the Trash; the page then closes its window.
#[tauri::command(async)]
pub fn move_to_trash(window: WebviewWindow, documents: State<'_, Documents>) -> Result<bool> {
    let path = documents.path(window.label()).ok_or(NO_FILE)?;
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let place = if cfg!(windows) {
        "Recycle Bin"
    } else {
        "Trash"
    };
    let agreed = window
        .dialog()
        .message("Changes you have not saved are lost. The file can be put back from there.")
        .title(format!("Move “{name}” to the {place}?"))
        .parent(&window)
        .buttons(MessageDialogButtons::OkCancelCustom(
            format!("Move to {place}"),
            "Cancel".to_owned(),
        ))
        .blocking_show();
    if agreed {
        uninstall::trash(&path).map_err(explain)?;
        documents.close(window.label());
    }
    Ok(agreed)
}

#[tauri::command(async)]
pub fn reveal(window: WebviewWindow, documents: State<'_, Documents>) -> Result<()> {
    let path = documents.path(window.label()).ok_or(NO_FILE)?;
    window
        .app_handle()
        .opener()
        .reveal_item_in_dir(path)
        .map_err(explain)
}

const NO_FILE: &str = "save the document first";

/// The page stays, so what was about to follow its closing does not happen.
#[tauri::command(async)]
pub fn keep_open(quitting: State<'_, Quitting>) {
    quitting.cancel();
}

#[tauri::command(async)]
pub fn uninstall_plan(customization: State<'_, Customization>) -> Result<uninstall::Plan> {
    uninstall::plan(customization.folder()).map_err(explain)
}

/// Closes every window, which may ask about unsaved changes. The rest follows once all are gone.
#[tauri::command(async)]
pub fn uninstall(app: AppHandle, quitting: State<'_, Quitting>) {
    quitting.begin_uninstall();
    windows::close_all(&app);
}

/// The answer arrives as an event, in every window.
#[tauri::command]
pub async fn check_for_update(app: AppHandle) {
    updates::check(&app, true).await;
}

#[tauri::command(async)]
pub fn install_update(app: AppHandle) {
    updates::install(&app);
}

#[tauri::command(async)]
pub fn postpone_update(app: AppHandle) {
    updates::postpone(&app);
}

#[tauri::command(async)]
pub fn cancel_update(app: AppHandle) {
    updates::cancel(&app);
}

#[tauri::command(async)]
pub fn skip_update(app: AppHandle, version: String) -> Result<()> {
    updates::skip(&app, version).map_err(explain)
}

#[tauri::command(async)]
pub fn reload(window: WebviewWindow, documents: State<'_, Documents>) -> Result<Opened> {
    let path = documents
        .path(window.label())
        .ok_or("this document has no file yet")?;
    documents.read(window.label(), &path).map_err(explain)
}

#[tauri::command(async)]
pub fn confirm_close(window: WebviewWindow, documents: State<'_, Documents>) -> &'static str {
    const SAVE: &str = "Save";
    const DISCARD: &str = "Don't Save";
    let path = documents.path(window.label());
    let name = path
        .as_deref()
        .and_then(Path::file_name)
        .map_or("this document".into(), |name| {
            format!("“{}”", name.to_string_lossy())
        });
    let answer = window
        .dialog()
        .message("Your changes will be lost if you don't save them.")
        .title(format!("Save the changes to {name}?"))
        .parent(&window)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            SAVE.to_owned(),
            DISCARD.to_owned(),
            "Cancel".to_owned(),
        ))
        .blocking_show_with_result();
    match answer {
        MessageDialogResult::Yes => "save",
        MessageDialogResult::No => "discard",
        MessageDialogResult::Custom(title) if title == SAVE => "save",
        MessageDialogResult::Custom(title) if title == DISCARD => "discard",
        _ => {
            window.state::<Quitting>().cancel();
            "cancel"
        }
    }
}

/// Answers with the revision that has the change: a copy read before it is older.
#[tauri::command(async)]
pub fn update_settings(
    customization: State<'_, Customization>,
    app: AppHandle,
    patch: Map<String, Value>,
) -> Result<u32> {
    change_folder(&app, &customization, || {
        customization.update_settings(patch)
    })?;
    let config = customization.reload();
    windows::apply_appearance(&app);
    Ok(config.revision)
}

/// Null for a command brings back its own key.
#[tauri::command(async)]
pub fn update_keymap(
    customization: State<'_, Customization>,
    app: AppHandle,
    patch: Map<String, Value>,
) -> Result<()> {
    change_folder(&app, &customization, || customization.update_keymap(patch))?;
    customization.reload();
    menu::refresh(&app).map_err(explain)
}

/// Writes to the customization folder, and follows it from then on if that created it.
fn change_folder(
    app: &AppHandle,
    customization: &Customization,
    write: impl FnOnce() -> io::Result<()>,
) -> Result<()> {
    let existed = customization.folder().is_dir();
    write().map_err(explain)?;
    if !existed {
        app.state::<Watcher>()
            .follow_customization(customization.folder())
            .map_err(explain)?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn open_config_folder(app: AppHandle, customization: State<'_, Customization>) -> Result<()> {
    change_folder(&app, &customization, || customization.create_folders())?;
    app.opener()
        .open_path(customization.folder().to_string_lossy(), None::<&str>)
        .map_err(explain)
}

/// Opens web and mail addresses in their apps and Markdown files here. Any other file is only
/// shown in its folder, as opening it could run it.
#[tauri::command(async)]
pub fn open_link(
    window: WebviewWindow,
    documents: State<'_, Documents>,
    href: String,
) -> Result<()> {
    let app = window.app_handle();
    match link_target(
        &href,
        documents.path(window.label()).as_deref(),
        text_files(&window),
    )? {
        Target::Web(url) => app.opener().open_url(url, None::<&str>).map_err(explain),
        Target::Document(path) => {
            windows::open(app, Some(path));
            Ok(())
        }
        Target::Other(path) => app.opener().reveal_item_in_dir(path).map_err(explain),
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Target {
    Web(String),
    Document(PathBuf),
    Other(PathBuf),
}

fn link_target(href: &str, document: Option<&Path>, text_files: bool) -> Result<Target> {
    let path = match Url::parse(href) {
        Ok(url) if matches!(url.scheme(), "http" | "https" | "mailto") => {
            return Ok(Target::Web(url.into()));
        }
        Ok(url) if url.scheme() == "file" => url
            .to_file_path()
            .map_err(|()| "this is not a file on this computer")?,
        // One letter is a Windows drive, not a scheme.
        Ok(url) if url.scheme().len() > 1 => {
            return Err(format!("Markyn does not open {}: links", url.scheme()));
        }
        _ => {
            let path = href.split(['#', '?']).next().unwrap_or_default();
            let path = percent_decode_str(path).decode_utf8().map_err(explain)?;
            let folder = document.and_then(Path::parent);
            folder.map_or_else(|| PathBuf::from(&*path), |folder| folder.join(&*path))
        }
    };
    let path = fs::canonicalize(&path).map_err(|error| match error.kind() {
        io::ErrorKind::NotFound => format!("{} does not exist", path.display()),
        _ => error.to_string(),
    })?;
    Ok(if folders::is_document(&path, text_files) {
        Target::Document(path)
    } else {
        Target::Other(path)
    })
}

#[derive(Serialize)]
pub struct Listing {
    /// The folder's own name.
    root: String,
    /// The open document, when it lies in this folder.
    current: Option<String>,
    entries: Vec<Entry>,
}

/// Whether the user wants .txt files in folders.
fn text_files(window: &WebviewWindow) -> bool {
    window.state::<Customization>().config().settings.text_files
}

fn root(window: &WebviewWindow) -> Result<PathBuf> {
    let document = window.state::<Documents>().path(window.label());
    window
        .state::<Folders>()
        .root(window.label(), document.as_deref())
        .ok_or_else(|| "no folder is open".to_owned())
}

/// Null when the window has neither a folder nor a saved document.
#[tauri::command(async)]
pub fn list_folder(window: WebviewWindow, path: String) -> Result<Option<Listing>> {
    let Ok(root) = root(&window) else {
        return Ok(None);
    };
    let document = window.state::<Documents>().path(window.label());
    let current = document
        .as_deref()
        .and_then(|document| document.strip_prefix(&root).ok())
        .map(|path| {
            path.to_string_lossy()
                .replace(std::path::MAIN_SEPARATOR, "/")
        });
    let name = root.file_name().unwrap_or(root.as_os_str());
    Ok(Some(Listing {
        root: name.to_string_lossy().into_owned(),
        current,
        entries: folders::list(&root, &path, text_files(&window)).map_err(explain)?,
    }))
}

#[tauri::command(async)]
pub fn find_files(window: WebviewWindow) -> Result<Vec<String>> {
    Ok(folders::find(&root(&window)?, text_files(&window)))
}

#[tauri::command(async)]
pub fn create_file(window: WebviewWindow, path: String) -> Result<String> {
    folders::create(&root(&window)?, &path, text_files(&window)).map_err(explain)
}

/// Shows a file of the folder in this window. Null when another window has it, which then
/// comes forward.
#[tauri::command(async)]
pub fn open_file(window: WebviewWindow, path: String) -> Result<Option<Opened>> {
    let path = folders::resolve(&root(&window)?, &path).map_err(explain)?;
    if !folders::is_document(&path, text_files(&window)) {
        return Err("this is not a Markdown file".to_owned());
    }
    let documents = window.state::<Documents>();
    if documents
        .window_showing(&path)
        .is_some_and(|other| other != window.label())
    {
        windows::open(window.app_handle(), Some(path));
        return Ok(None);
    }
    let document = documents.read(window.label(), &path).map_err(explain)?;
    windows::remember(window.app_handle(), &path);
    windows::set_title(&window, &document.name);
    windows::follow_files(window.app_handle());
    Ok(Some(document))
}

/// Asks for a folder to show in this window. False when the user cancels.
#[tauri::command(async)]
pub fn open_folder(window: WebviewWindow, folders: State<'_, Folders>) -> Result<bool> {
    let Some(chosen) = window
        .dialog()
        .file()
        .set_parent(&window)
        .blocking_pick_folder()
    else {
        return Ok(false);
    };
    let path = chosen.into_path().map_err(explain)?;
    folders.choose(window.label(), &path).map_err(explain)?;
    windows::remember(window.app_handle(), &path);
    Ok(true)
}

const UNSAVED: &str = "save the document first, so its pictures have a place beside it";

/// Saves pasted or dropped bytes; the page sends the name in a header.
#[tauri::command(async)]
pub fn add_image(
    window: WebviewWindow,
    customization: State<'_, Customization>,
    request: tauri::ipc::Request<'_>,
) -> Result<String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("the picture has no data".to_owned());
    };
    let name = request
        .headers()
        .get("name")
        .ok_or("the picture has no name")?;
    let name = percent_decode_str(name.to_str().map_err(explain)?)
        .decode_utf8()
        .map_err(explain)?;
    let documents = window.state::<Documents>();
    let document = documents.path(window.label()).ok_or(UNSAVED)?;
    let folder = customization.config().settings.image_folder;
    images::add(&document, &folder, &name, bytes).map_err(explain)
}

/// Asks for pictures and returns the paths to link.
#[tauri::command(async)]
pub fn pick_images(
    window: WebviewWindow,
    documents: State<'_, Documents>,
    customization: State<'_, Customization>,
) -> Result<Vec<String>> {
    let document = documents.path(window.label()).ok_or(UNSAVED)?;
    let mut dialog = window.dialog().file().set_parent(&window).add_filter(
        "Pictures",
        &[
            "png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp", "tiff", "heic",
        ],
    );
    if let Some(folder) = document.parent() {
        dialog = dialog.set_directory(folder);
    }
    let folder = customization.config().settings.image_folder;
    dialog
        .blocking_pick_files()
        .into_iter()
        .flatten()
        .map(|picture| {
            let picture = picture.into_path().map_err(explain)?;
            images::link(&document, &folder, &picture).map_err(explain)
        })
        .collect()
}

/// Asks where to put an exported file, beside the document at first.
fn choose_export(
    window: &WebviewWindow,
    document: Option<&Path>,
    title: &str,
    extension: &str,
) -> Result<Option<PathBuf>> {
    let mut dialog = window
        .dialog()
        .file()
        .set_parent(window)
        .add_filter(title, &[extension])
        .set_file_name(format!("{}.{extension}", export_title(document)));
    if let Some(folder) = document.and_then(Path::parent) {
        dialog = dialog.set_directory(folder);
    }
    let chosen = dialog.blocking_save_file();
    chosen
        .map(|chosen| chosen.into_path().map_err(explain))
        .transpose()
}

fn export_title(document: Option<&Path>) -> String {
    let name = document.and_then(Path::file_stem);
    name.map_or("Untitled".into(), |name| name.to_string_lossy())
        .into_owned()
}

/// False when the user cancels.
#[tauri::command(async)]
pub fn export_html(
    window: WebviewWindow,
    documents: State<'_, Documents>,
    html: String,
) -> Result<bool> {
    let document = documents.path(window.label());
    let Some(to) = choose_export(&window, document.as_deref(), "Web page", "html")? else {
        return Ok(false);
    };
    fs::write(to, html).map_err(explain)?;
    Ok(true)
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Exported {
    Saved,
    Cancelled,
    /// Pandoc is not installed.
    Missing,
}

#[tauri::command(async)]
pub fn export_document(
    window: WebviewWindow,
    documents: State<'_, Documents>,
    format: String,
    text: String,
) -> Result<Exported> {
    let format = convert::find_format(&format).ok_or("this format is not known")?;
    let Some(pandoc) = convert::find_pandoc() else {
        return Ok(Exported::Missing);
    };
    let document = documents.path(window.label());
    let document = document.as_deref();
    let Some(to) = choose_export(&window, document, format.title, format.extension)? else {
        return Ok(Exported::Cancelled);
    };
    convert::export(&pandoc, text, format, &export_title(document), &to).map_err(explain)?;
    Ok(Exported::Saved)
}

/// Opens the system's print dialog, which also saves PDFs.
#[tauri::command(async)]
pub fn print(window: WebviewWindow) -> Result<()> {
    window.print().map_err(explain)
}

#[tauri::command(async)]
pub fn smoke_report(app: AppHandle, report: Value) -> Result<()> {
    let path = windows::smoke_report_path().ok_or("this is not a smoke run")?;
    fs::write(path, format!("{report:#}\n")).map_err(explain)?;
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_name_stays_in_the_folder_and_keeps_its_ending() {
        let name = |name: &str| new_name(Path::new("/n/a.markdown"), name);
        assert_eq!(name("Plan.md"), Ok("Plan.md".into()));
        assert_eq!(name(" Plan 1.2 "), Ok("Plan 1.2.markdown".into()));
        for bad in [
            "", " ", "..", ".hidden", "../b.md", "a/b.md", "a\\b.md", "b/",
        ] {
            assert!(name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn links_open_only_what_is_safe() {
        let folder = tempfile::tempdir().unwrap();
        let folder = fs::canonicalize(folder.path()).unwrap();
        fs::create_dir_all(folder.join("docs")).unwrap();
        for name in ["docs/my guide.md", "run.command"] {
            fs::write(folder.join(name), "").unwrap();
        }
        let document = folder.join("README.md");
        let target = |href: &str| link_target(href, Some(&document), false);
        assert_eq!(
            target("https://example.com/"),
            Ok(Target::Web("https://example.com/".to_owned()))
        );
        assert_eq!(
            target("docs/my%20guide.md#setup"),
            Ok(Target::Document(folder.join("docs/my guide.md")))
        );
        assert_eq!(
            target("run.command"),
            Ok(Target::Other(folder.join("run.command")))
        );
        assert!(target("javascript:alert(1)").is_err());
        assert!(target("missing.md").is_err());
    }
}
