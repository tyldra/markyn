//! `markyn://` addresses: the media a document shows and the user's own styles.

use std::fs;
use std::path::PathBuf;

use percent_encoding::percent_decode_str;
use tauri::http::{Request, Response, StatusCode, header};
use tauri::{Manager, Runtime, UriSchemeContext, UriSchemeResponder};

use crate::customization::Customization;

/// Where the page finds this protocol; web views differ in how they name it.
pub const BASE: &str = if cfg!(windows) {
    "http://markyn.localhost"
} else {
    "markyn://localhost"
};

pub fn respond<R: Runtime>(
    context: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = context.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let file = locate(request.uri().path(), &app.state::<Customization>());
        responder.respond(answer(file));
    });
}

struct Servable {
    path: PathBuf,
    mime: String,
}

fn locate(url_path: &str, customization: &Customization) -> Option<Servable> {
    let decoded = percent_decode_str(url_path).decode_utf8().ok()?;
    if let Some(relative) = decoded.strip_prefix("/config/") {
        let path = customization.servable(relative)?;
        let mime = mime_guess::from_path(&path).first()?.to_string();
        return Some(Servable { path, mime });
    }
    let path = decoded.strip_prefix("/file")?;
    // "/C:/notes/a.png" on Windows, "/Users/me/a.png" elsewhere, "/~/a.png" for the home folder.
    let path = if let Some(inside) = path.strip_prefix("/~/") {
        std::env::home_dir()?.join(inside)
    } else if cfg!(windows) {
        PathBuf::from(path.trim_start_matches('/'))
    } else {
        PathBuf::from(path)
    };
    let mime = mime_guess::from_path(&path).first()?;
    // Only what an <img>, <video> or <audio> shows, so a document cannot read other files.
    let media = matches!(mime.type_().as_str(), "image" | "video" | "audio");
    (media && path.is_absolute()).then(|| Servable {
        path,
        mime: mime.to_string(),
    })
}

fn answer(file: Option<Servable>) -> Response<Vec<u8>> {
    let body = file.and_then(|file| Some((fs::read(file.path).ok()?, file.mime)));
    let (status, body, mime) = match body {
        Some((bytes, mime)) => (StatusCode::OK, bytes, mime),
        None => (StatusCode::NOT_FOUND, Vec::new(), "text/plain".to_owned()),
    };
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    if let Ok(mime) = mime.parse() {
        headers.insert(header::CONTENT_TYPE, mime);
    }
    // Fonts need this, as the page itself has another origin.
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        header::HeaderValue::from_static("*"),
    );
    headers.insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-cache"),
    );
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    fn locate_path(url: &str) -> Option<PathBuf> {
        let customization = Customization::open(PathBuf::from("/nonexistent"));
        locate(url, &customization).map(|file| file.path)
    }

    #[test]
    fn documents_reach_nothing_but_media() {
        assert_eq!(locate_path("/file/~/.ssh/id_ed25519"), None);
        assert_eq!(locate_path("/file/Users/me/.ssh/id_ed25519"), None);
        assert_eq!(locate_path("/file/Users/me/notes.md"), None);
        assert_eq!(locate_path("/file/Users/me/page.html"), None);
        assert_eq!(locate_path("/other/a.png"), None);
    }

    #[test]
    #[cfg(unix)]
    fn documents_reach_media() {
        assert_eq!(
            locate_path("/file/Users/me/a%20b%23.png"),
            Some(PathBuf::from("/Users/me/a b#.png"))
        );
        let home = std::env::home_dir().unwrap();
        assert_eq!(
            locate_path("/file/~/Pictures/a.png"),
            Some(home.join("Pictures/a.png"))
        );
    }
}
