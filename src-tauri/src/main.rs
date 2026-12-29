#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use lofty::{
    file::{AudioFile, TaggedFileExt},
    tag::Accessor,
};
use rodio::{Decoder, Sink, Source};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs::{self, File},
    path::{Path, PathBuf},
    sync::{mpsc, Mutex},
    time::Duration,
};
use tauri::{Manager, State};

#[derive(Clone, Serialize, Deserialize)]
struct Track {
    id: String,
    title: String,
    artist: String,
    album: String,
    duration: f64,
    format: String,
}
#[derive(Clone, Serialize, Deserialize)]
struct Entry {
    path: PathBuf,
    track: Track,
}
type Entries = BTreeMap<String, Entry>;
#[derive(Clone, Default, Serialize)]
struct Status {
    id: Option<String>,
    playing: bool,
    ended: bool,
    position: f64,
    duration: f64,
}
mod audio;
mod device;
mod dsp;
mod extras;
mod update;
use audio::{Audio, Job};
#[tauri::command]
fn studio(settings: dsp::Settings, audio: State<Audio>) -> Result<(), String> {
    audio.ask(Job::Studio(settings)).map(|_| ())
}
struct Library {
    entries: Mutex<Entries>,
    file: PathBuf,
}
impl Library {
    fn write(&self, data: &Entries) -> Result<(), String> {
        let b = serde_json::to_vec(data).map_err(|_| "Could not encode library.")?;
        let temp = self.file.with_extension("tmp");
        fs::write(&temp, b)
            .and_then(|_| fs::rename(&temp, &self.file))
            .map_err(|_| "Could not save your library index.".into())
    }
}
#[tauri::command]
fn library(state: State<Library>) -> Result<Vec<Track>, String> {
    Ok(state
        .entries
        .lock()
        .map_err(|_| "Library busy.")?
        .values()
        .map(|e| e.track.clone())
        .collect())
}
fn read_track(path: &Path) -> Option<Track> {
    let format = path.extension()?.to_str()?.to_ascii_lowercase();
    if ![
        "wav", "flac", "mp3", "ogg", "m4a", "aac", "aiff", "aif", "opus", "alac",
    ]
    .contains(&format.as_str())
    {
        return None;
    }
    let mut t = Track {
        id: uuid::Uuid::new_v4().to_string(),
        title: path.file_stem()?.to_string_lossy().to_string(),
        artist: String::new(),
        album: String::new(),
        duration: 0.,
        format,
    };
    if let Ok(tagged) = lofty::read_from_path(path) {
        t.duration = tagged.properties().duration().as_secs_f64();
        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(s) = tag.title() {
                t.title = s.to_string();
            }
            t.artist = tag.artist().unwrap_or_default().to_string();
            t.album = tag.album().unwrap_or_default().to_string();
        }
    }
    Some(t)
}
fn collect(p: &Path, out: &mut Vec<PathBuf>, depth: usize) {
    if depth > 20 || out.len() >= 5000 {
        return;
    }
    let Ok(m) = fs::symlink_metadata(p) else {
        return;
    };
    if m.file_type().is_symlink() {
        return;
    }
    if m.is_dir() {
        if let Ok(d) = fs::read_dir(p) {
            for c in d.flatten() {
                if out.len() >= 5000 {
                    break;
                }
                collect(&c.path(), out, depth + 1)
            }
        }
    } else if m.is_file()
        && p.extension().and_then(|x| x.to_str()).is_some_and(|x| {
            [
                "wav", "flac", "mp3", "ogg", "m4a", "aac", "aiff", "aif", "opus", "alac",
            ]
            .contains(&x.to_ascii_lowercase().as_str())
        })
    {
        out.push(p.to_owned())
    }
}
#[tauri::command]
async fn import_music(folder: bool, state: State<'_, Library>) -> Result<Vec<Track>, String> {
    let picker = rfd::AsyncFileDialog::new().set_title("Add music to Ellify");
    let paths: Vec<PathBuf> = if folder {
        picker
            .pick_folder()
            .await
            .into_iter()
            .map(|f| f.path().to_owned())
            .collect()
    } else {
        picker
            .add_filter(
                "Audio",
                &[
                    "wav", "flac", "mp3", "ogg", "m4a", "aac", "aiff", "aif", "opus", "alac",
                ],
            )
            .pick_files()
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|f| f.path().to_owned())
            .collect()
    };
    let old = state
        .entries
        .lock()
        .map_err(|_| "Library busy.")?
        .values()
        .map(|e| e.path.clone())
        .collect::<std::collections::HashSet<_>>();
    let fresh = tauri::async_runtime::spawn_blocking(move || {
        let mut files = vec![];
        for p in paths {
            collect(&p, &mut files, 0)
        }
        files.sort();
        files.dedup();
        files
            .into_iter()
            .filter(|p| !old.contains(p))
            .filter_map(|path| {
                Some(Entry {
                    track: read_track(&path)?,
                    path,
                })
            })
            .collect::<Vec<_>>()
    })
    .await
    .map_err(|_| "Import failed.")?;
    let mut db = state.entries.lock().map_err(|_| "Library busy.")?;
    let mut next = db.clone();
    let mut result = vec![];
    for e in fresh {
        if !next.values().any(|a| a.path == e.path) {
            result.push(e.track.clone());
            next.insert(e.track.id.clone(), e);
        }
    }
    state.write(&next)?;
    *db = next;
    Ok(result)
}
#[tauri::command]
fn forget_track(id: String, state: State<Library>) -> Result<(), String> {
    let mut db = state.entries.lock().map_err(|_| "Library busy.")?;
    let mut next = db.clone();
    next.remove(&id);
    state.write(&next)?;
    *db = next;
    Ok(())
}
#[tauri::command]
fn playback(
    action: String,
    id: Option<String>,
    value: Option<f64>,
    state: State<Library>,
    audio: State<Audio>,
) -> Result<Status, String> {
    let job = match action.as_str() {
        "play" => {
            let id = id.ok_or("Choose a track.")?;
            let path = state
                .entries
                .lock()
                .map_err(|_| "Library busy.")?
                .get(&id)
                .ok_or("Track not in library.")?
                .path
                .clone();
            Job::Start(id, path, value)
        }
        "pause" => Job::Pause,
        "resume" => Job::Resume,
        "stop" => Job::Stop,
        "status" => Job::Status,
        "seek" => Job::Seek(value.ok_or("Missing time.")?),
        "volume" => Job::Volume(value.ok_or("Missing volume.")? as f32),
        _ => return Err("Unknown playback action.".into()),
    };
    audio.ask(job)
}
#[tauri::command]
async fn export_local(id: String, state: tauri::State<'_, Library>) -> Result<bool, String> {
    let source = state
        .entries
        .lock()
        .map_err(|_| "Library busy.")?
        .get(&id)
        .ok_or("Track not in library.")?
        .path
        .clone();
    let source = std::path::PathBuf::from(source);
    let name = source
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Track")
        .to_string();
    let Some(target) = rfd::AsyncFileDialog::new()
        .set_title("Save a copy of original audio")
        .set_file_name(name)
        .save_file()
        .await
    else {
        return Ok(false);
    };
    let dest = target.path().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        let path = source
            .canonicalize()
            .map_err(|_| "Original file unavailable.")?;
        if dest.exists() && dest.canonicalize().ok().as_ref() == Some(&path) {
            return Err("Choose a different destination.".to_string());
        }
        std::fs::copy(path, dest).map_err(|_| "Could not save the selected copy.".to_string())?;
        Ok(true)
    })
    .await
    .map_err(|_| "File copy unavailable.")?
}
#[tauri::command]
fn open_release() -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg("https://github.com/ahmadalisaim/Ellify/releases/latest")
        .spawn()
        .map(|_| ())
        .map_err(|_| "Unable to open the release page.".to_string())
}
#[tauri::command]
fn open_provider(url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|_| "Invalid provider link.")?;
    if parsed.scheme() != "https"
        || !matches!(
            parsed.host_str(),
            Some("music.apple.com" | "itunes.apple.com")
        )
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
        || parsed.fragment().is_some()
    {
        return Err("Only official Apple Music HTTPS webpages can be opened.".into());
    }
    std::process::Command::new("explorer.exe")
        .arg(parsed.as_str())
        .spawn()
        .map(|_| ())
        .map_err(|_| "Unable to open the provider webpage.".to_string())
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let dir = if std::env::args_os().any(|a| a == "--portable") {
                std::env::current_exe()?
                    .parent()
                    .ok_or("Executable directory unavailable")?
                    .join("EllifyData")
            } else {
                app.path().app_data_dir()?
            };
            fs::create_dir_all(&dir)?;
            let file = dir.join("library-v1.json");
            let entries: Entries = if file.exists() {
                serde_json::from_slice(&fs::read(&file)?)?
            } else {
                Entries::new()
            };
            app.manage(Library {
                entries: Mutex::new(entries),
                file,
            });
            app.manage(Audio::new());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library,
            import_music,
            forget_track,
            studio,
            extras::track_extras,
            device::output_devices,
            device::select_output,
            update::check_signed_update,
            update::install_signed_update,
            export_local,
            open_release,
            open_provider,
            playback
        ])
        .run(tauri::generate_context!())
        .expect("Ellify could not start");
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    #[test]
    fn scan_read_decode_and_forget_synthetic_wav() {
        let root = std::env::temp_dir().join(format!("ellify-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&root).unwrap();
        let wav = root.join("Quiet.wav");
        let data = vec![0u8; 16000];
        let mut f = File::create(&wav).unwrap();
        f.write_all(b"RIFF").unwrap();
        f.write_all(&(36 + data.len() as u32).to_le_bytes())
            .unwrap();
        f.write_all(b"WAVEfmt ").unwrap();
        f.write_all(&16u32.to_le_bytes()).unwrap();
        f.write_all(&1u16.to_le_bytes()).unwrap();
        f.write_all(&1u16.to_le_bytes()).unwrap();
        f.write_all(&8000u32.to_le_bytes()).unwrap();
        f.write_all(&16000u32.to_le_bytes()).unwrap();
        f.write_all(&2u16.to_le_bytes()).unwrap();
        f.write_all(&16u16.to_le_bytes()).unwrap();
        f.write_all(b"data").unwrap();
        f.write_all(&(data.len() as u32).to_le_bytes()).unwrap();
        f.write_all(&data).unwrap();
        drop(f);
        let mut out = vec![];
        fs::write(root.join("ignore.txt"), "not audio").unwrap();
        collect(&root, &mut out, 0);
        assert_eq!(out, vec![wav.clone()]);
        let t = read_track(&wav).unwrap();
        assert_eq!(t.title, "Quiet");
        assert!((t.duration - 1.).abs() < 0.01);
        assert_eq!(
            Decoder::try_from(File::open(&wav).unwrap())
                .unwrap()
                .count(),
            8000
        );
        let file = root.join("library-v1.json");
        let lib = Library {
            entries: Mutex::new(Entries::new()),
            file: file.clone(),
        };
        let mut map = Entries::new();
        map.insert(
            t.id.clone(),
            Entry {
                track: t,
                path: wav.clone(),
            },
        );
        lib.write(&map).unwrap();
        lib.write(&Entries::new()).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "{}");
        assert!(wav.exists());
        fs::remove_dir_all(&root).unwrap();
    }
}
