#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use lofty::{
    file::{AudioFile, TaggedFileExt},
    tag::Accessor,
};
use rodio::{Decoder, OutputStreamBuilder, Sink, Source};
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
enum Job {
    Start(String, PathBuf),
    Pause,
    Resume,
    Seek(f64),
    Volume(f32),
    Stop,
    Status,
}
struct Audio(mpsc::Sender<(Job, mpsc::Sender<Result<Status, String>>)>);
impl Audio {
    fn new() -> Self {
        let (tx, rx) = mpsc::channel::<(Job, mpsc::Sender<Result<Status, String>>)>();
        std::thread::spawn(move || {
            let mut output = None;
            let mut sink: Option<Sink> = None;
            let mut state = Status::default();
            let mut vol = 0.8;
            while let Ok((job, reply)) = rx.recv() {
                let res = (|| -> Result<(), String> {
                    match job {
                        Job::Start(id, path) => {
                            let file=File::open(path).map_err(|_|"This file is missing or unreadable. Add it again from its current location.")?;
                            let decoder = Decoder::try_from(file)
                                .map_err(|_| "This recording could not be decoded.")?;
                            let dur = decoder.total_duration().unwrap_or_default().as_secs_f64();
                            if output.is_none() {
                                output=Some(OutputStreamBuilder::open_default_stream().map_err(|_|"No audio output is available. Connect a playback device and try again.")?);
                            }
                            let next = Sink::connect_new(output.as_ref().unwrap().mixer());
                            next.pause();
                            next.set_volume(vol);
                            if let Some(old) = sink.take() {
                                old.stop();
                            }
                            next.append(decoder);
                            next.play();
                            sink = Some(next);
                            state = Status {
                                id: Some(id),
                                duration: dur,
                                ..Default::default()
                            };
                        }
                        Job::Pause => {
                            if let Some(s) = &sink {
                                s.pause();
                            }
                        }
                        Job::Resume => {
                            if let Some(s) = &sink {
                                s.play();
                            }
                        }
                        Job::Seek(p) => {
                            if !p.is_finite() || p < 0. {
                                return Err("Invalid seek time.".into());
                            }
                            if let Some(s) = &sink {
                                s.try_seek(Duration::from_secs_f64(p.min(864000.)))
                                    .map_err(|_| "This file does not support seeking.")?;
                            }
                        }
                        Job::Volume(v) => {
                            if !v.is_finite() {
                                return Err("Invalid volume.".into());
                            }
                            vol = v.clamp(0., 1.);
                            if let Some(s) = &sink {
                                s.set_volume(vol);
                            }
                        }
                        Job::Stop => {
                            if let Some(s) = sink.take() {
                                s.stop();
                            }
                            state = Status::default();
                        }
                        Job::Status => {}
                    };
                    Ok(())
                })();
                if let Some(s) = &sink {
                    state.ended = s.empty();
                    state.playing = !s.is_paused() && !state.ended;
                    state.position = s.get_pos().as_secs_f64();
                }
                let _ = reply.send(res.map(|_| state.clone()));
            }
        });
        Self(tx)
    }
    fn ask(&self, j: Job) -> Result<Status, String> {
        let (t, r) = mpsc::channel();
        self.0.send((j, t)).map_err(|_| "Player unavailable.")?;
        r.recv_timeout(Duration::from_secs(8))
            .map_err(|_| "Player did not respond.".to_string())?
    }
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
            Job::Start(id, path)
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
fn main() {
    tauri::Builder::default()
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
