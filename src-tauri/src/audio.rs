use super::{dsp, mpsc, Decoder, Duration, File, PathBuf, Sink, Source, Status};
use std::time::Instant;
pub enum Job {
    Start(String, PathBuf, Option<f64>),
    Pause,
    Resume,
    Seek(f64),
    Volume(f32),
    Studio(dsp::Settings),
    Device(String),
    Stop,
    Status,
}
pub struct Audio(mpsc::Sender<(Job, mpsc::Sender<Result<Status, String>>)>);
struct Fade {
    out: Sink,
    elapsed: f32,
    seconds: f32,
    last: Instant,
}
impl Fade {
    fn tick(&mut self, active: &Sink, vol: f32) -> bool {
        let now = Instant::now();
        if !active.is_paused() {
            self.elapsed += now.duration_since(self.last).as_secs_f32();
        }
        self.last = now;
        let t = (self.elapsed / self.seconds.max(0.001)).clamp(0., 1.);
        let angle = t * std::f32::consts::FRAC_PI_2;
        self.out.set_volume(vol * angle.cos());
        active.set_volume(vol * angle.sin());
        self.elapsed >= self.seconds || self.out.empty()
    }
}
impl Audio {
    pub fn new() -> Self {
        let (tx, rx) = mpsc::channel::<(Job, mpsc::Sender<Result<Status, String>>)>();
        std::thread::spawn(move || {
            let mut output = None;
            let mut output_name = String::new();
            let mut selected = String::new();
            let mut sink: Option<Sink> = None;
            let mut fade: Option<Fade> = None;
            let mut state = Status::default();
            let mut vol = 0.8;
            let ctrl = dsp::Control::default();
            let mut settings = dsp::Settings::default();
            loop {
                if let (Some(f), Some(s)) = (&mut fade, &sink) {
                    if f.tick(s, vol) {
                        f.out.stop();
                        s.set_volume(vol);
                        fade = None;
                    }
                }
                let cmd = if fade.is_some() && sink.as_ref().is_some_and(|s| !s.is_paused()) {
                    match rx.recv_timeout(Duration::from_millis(16)) {
                        Ok(x) => x,
                        Err(mpsc::RecvTimeoutError::Timeout) => continue,
                        Err(_) => break,
                    }
                } else {
                    match rx.recv() {
                        Ok(x) => x,
                        Err(_) => break,
                    }
                };
                let (job, reply) = cmd;
                let res = (|| -> Result<(), String> {
                    match job {
                        Job::Start(id, path, transition) => {
                            let file=File::open(path).map_err(|_|"This file is missing or unreadable. Add it again from its current location.")?;
                            let decoder = Decoder::try_from(file)
                                .map_err(|_| "This recording could not be decoded.")?;
                            let dur = decoder.total_duration().unwrap_or_default().as_secs_f64();
                            if output.is_none() || selected != output_name {
                                let replacement = super::device::stream(&selected)?;
                                if let Some(old) = fade.take() {
                                    old.out.stop()
                                }
                                if let Some(old) = sink.take() {
                                    old.stop()
                                }
                                output = Some(replacement);
                                output_name = selected.clone();
                            }
                            let next = Sink::connect_new(output.as_ref().unwrap().mixer());
                            next.pause();
                            next.set_speed(settings.speed());
                            let mut secs = transition
                                .unwrap_or(settings.crossfade as f64)
                                .clamp(0., 12.) as f32;
                            if settings.direct {
                                secs = 0.;
                            }
                            if let Some(old) = fade.take() {
                                old.out.stop()
                            }
                            if let Some(old) = sink.take() {
                                if secs > 0.02 && !old.is_paused() && !old.empty() {
                                    fade = Some(Fade {
                                        out: old,
                                        elapsed: 0.,
                                        seconds: secs,
                                        last: Instant::now(),
                                    });
                                } else {
                                    old.stop()
                                }
                            }
                            next.set_volume(if fade.is_some() { 0. } else { vol });
                            next.append(dsp::StudioSource::new(decoder, ctrl.clone()));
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
                                s.pause()
                            }
                            if let Some(f) = &fade {
                                f.out.pause()
                            }
                        }
                        Job::Resume => {
                            if let Some(s) = &sink {
                                s.play()
                            }
                            if let Some(f) = &mut fade {
                                f.out.play();
                                f.last = Instant::now()
                            }
                        }
                        Job::Seek(p) => {
                            if !p.is_finite() || p < 0. {
                                return Err("Invalid seek time.".into());
                            }
                            if let Some(f) = fade.take() {
                                f.out.stop()
                            }
                            if let Some(s) = &sink {
                                s.set_volume(vol);
                                s.try_seek(Duration::from_secs_f64(p.min(864000.)))
                                    .map_err(|_| "This file does not support seeking.")?;
                            }
                        }
                        Job::Volume(v) => {
                            if !v.is_finite() {
                                return Err("Invalid volume.".into());
                            }
                            vol = v.clamp(0., 1.);
                            if fade.is_none() {
                                if let Some(s) = &sink {
                                    s.set_volume(vol)
                                }
                            }
                        }
                        Job::Studio(s) => {
                            s.validate()?;
                            if s.direct {
                                if let Some(f) = fade.take() {
                                    f.out.stop()
                                }
                                if let Some(v) = &sink {
                                    v.set_volume(vol);
                                }
                            }
                            if let Some(v) = &sink {
                                v.set_speed(s.speed())
                            }
                            if let Some(f) = &fade {
                                f.out.set_speed(s.speed())
                            }
                            *ctrl.write().map_err(|_| "Studio settings unavailable.")? = s.clone();
                            settings = s;
                        }
                        Job::Device(name) => {
                            if !name.is_empty() && !super::device::names()?.contains(&name) {
                                return Err("Output device is unavailable or ambiguous.".into());
                            }
                            selected = name;
                        }
                        Job::Stop => {
                            if let Some(f) = fade.take() {
                                f.out.stop()
                            }
                            if let Some(s) = sink.take() {
                                s.stop()
                            }
                            state = Status::default()
                        }
                        Job::Status => {}
                    }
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
    pub fn ask(&self, j: Job) -> Result<Status, String> {
        let (t, r) = mpsc::channel();
        self.0.send((j, t)).map_err(|_| "Player unavailable.")?;
        r.recv_timeout(Duration::from_secs(8))
            .map_err(|_| "Player did not respond.".to_string())?
    }
}
