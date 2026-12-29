use rodio::{
    cpal::{
        self,
        traits::{DeviceTrait, HostTrait},
    },
    OutputStream, OutputStreamBuilder,
};
pub fn names() -> Result<Vec<String>, String> {
    let mut names: Vec<String> = cpal::default_host()
        .output_devices()
        .map_err(|_| "Could not list audio devices.")?
        .filter_map(|d| d.name().ok())
        .collect();
    names.sort();
    let unique = names
        .iter()
        .filter(|x| names.iter().filter(|n| *n == *x).count() == 1)
        .cloned()
        .collect();
    Ok(unique)
}
pub fn stream(name: &str) -> Result<OutputStream, String> {
    if name.is_empty() {
        return OutputStreamBuilder::open_default_stream()
            .map_err(|_| "Default audio device unavailable.".into());
    }
    let devices = cpal::default_host()
        .output_devices()
        .map_err(|_| "Could not list audio devices.")?;
    let mut matches = devices.filter(|d| d.name().ok().as_deref() == Some(name));
    let d = matches
        .next()
        .ok_or("Selected output device unavailable. Choose another device.")?;
    if matches.next().is_some() {
        return Err("Ambiguous output device. Choose default output.".into());
    }
    OutputStreamBuilder::from_device(d)
        .and_then(|b| b.open_stream())
        .map_err(|_| "Could not open the selected audio output.".into())
}
#[tauri::command]
pub fn output_devices() -> Result<Vec<String>, String> {
    names()
}
#[tauri::command]
pub fn select_output(name: String, audio: tauri::State<super::Audio>) -> Result<(), String> {
    audio.ask(super::Job::Device(name)).map(|_| ())
}
