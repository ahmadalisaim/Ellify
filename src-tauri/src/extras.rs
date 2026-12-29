use super::Library;
use base64::{engine::general_purpose::STANDARD, Engine};
use lofty::{file::TaggedFileExt, tag::ItemKey};
use serde::Serialize;
use tauri::State;
#[derive(Serialize)]
pub struct Art {
    mime: String,
    data: String,
}
#[derive(Default, Serialize)]
pub struct Extras {
    lyrics: Option<String>,
    art: Option<Art>,
}
#[tauri::command]
pub async fn track_extras(id: String, state: State<'_, Library>) -> Result<Extras, String> {
    let path = state
        .entries
        .lock()
        .map_err(|_| "Library busy.")?
        .get(&id)
        .ok_or("Track not in library.")?
        .path
        .clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = Extras::default();
        if let Ok(tagged) = lofty::read_from_path(path) {
            if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
                out.lyrics = tag
                    .get_string(&ItemKey::Lyrics)
                    .filter(|v| v.len() <= 512 * 1024)
                    .map(str::to_owned);
                if let Some(pic) = tag.pictures().iter().find(|p| {
                    p.data().len() <= 3 * 1024 * 1024
                        && p.mime_type().is_some_and(|m| {
                            matches!(m.as_str(), "image/jpeg" | "image/png" | "image/webp")
                        })
                }) {
                    out.art = Some(Art {
                        mime: pic.mime_type().unwrap().as_str().to_owned(),
                        data: STANDARD.encode(pic.data()),
                    })
                }
            }
        }
        out
    })
    .await
    .map_err(|_| "Could not read local metadata.".into())
}
