//! Ellify Studio. All processing happens on decoded local PCM in the output callback.
//! Dry bypass is exact at this stage; the operating system still mixes/resamples audio.
use rodio::{source::SeekError, Source};
use serde::{Deserialize, Serialize};
use std::{
    f32::consts::PI,
    sync::{Arc, RwLock},
    time::Duration,
};
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Band {
    pub hz: f32,
    pub gain: f32,
    pub q: f32,
}
impl Default for Band {
    fn default() -> Self {
        Self {
            hz: 1000.,
            gain: 0.,
            q: 1.2,
        }
    }
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub direct: bool,
    pub eq: [f32; 10],
    pub parametric: Vec<Band>,
    pub bass: f32,
    pub clarity: f32,
    pub room: f32,
    pub width: f32,
    pub balance: f32,
    pub mono: bool,
    pub sing: bool,
    pub orbit: bool,
    pub normalize: bool,
    pub rate: f32,
    pub crossfade: f32,
    pub preamp: f32,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            direct: false,
            eq: [0.; 10],
            parametric: vec![],
            bass: 0.,
            clarity: 0.,
            room: 0.,
            width: 1.,
            balance: 0.,
            mono: false,
            sing: false,
            orbit: false,
            normalize: false,
            rate: 1.,
            crossfade: 0.,
            preamp: 0.,
        }
    }
}
impl Settings {
    pub fn validate(&self) -> Result<(), String> {
        fn v(x: f32, min: f32, max: f32) -> bool {
            x.is_finite() && (min..=max).contains(&x)
        }
        if self.eq.iter().any(|a| !v(*a, -18., 18.))
            || self.parametric.len() > 32
            || self
                .parametric
                .iter()
                .any(|a| !v(a.hz, 15., 24000.) || !v(a.gain, -18., 18.) || !v(a.q, 0.1, 18.))
            || !v(self.bass, 0., 1.)
            || !v(self.clarity, 0., 1.)
            || !v(self.room, 0., 1.)
            || !v(self.width, 0., 2.)
            || !v(self.balance, -1., 1.)
            || !v(self.rate, 0.5, 2.)
            || !v(self.crossfade, 0., 12.)
            || !v(self.preamp, -18., 12.)
        {
            Err("Unsupported sound settings.".into())
        } else {
            Ok(())
        }
    }
    pub fn speed(&self) -> f32 {
        if self.direct {
            1.
        } else {
            self.rate
        }
    }
}
#[derive(Clone)]
struct Eq {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
}
impl Eq {
    fn peak(hz: f32, gain: f32, q: f32, rate: f32) -> Self {
        let w = 2. * PI * hz.min(rate * 0.47) / rate;
        let a = 10f32.powf(gain / 40.);
        let alpha = w.sin() / (2. * q);
        let n = 1. + alpha / a;
        Self {
            b0: (1. + alpha * a) / n,
            b1: -2. * w.cos() / n,
            b2: (1. - alpha * a) / n,
            a1: -2. * w.cos() / n,
            a2: (1. - alpha / a) / n,
        }
    }
}
pub type Control = Arc<RwLock<Settings>>;
pub struct Processor {
    rate: u32,
    channels: usize,
    settings: Settings,
    filters: Vec<Eq>,
    z: Vec<(f32, f32)>,
    echo: Vec<f32>,
    echo_pos: usize,
    frame: u64,
    rms: f32,
    norm_gain: f32,
    pre: f32,
    dry: bool,
}
impl Processor {
    pub fn new(rate: u32, channels: usize, s: &Settings) -> Self {
        let mut p = Self {
            rate: rate.clamp(1, 768000),
            channels: channels.max(1),
            settings: s.clone(),
            filters: vec![],
            z: vec![],
            echo: vec![],
            echo_pos: 0,
            frame: 0,
            rms: 0.0225,
            norm_gain: 1.,
            pre: 1.,
            dry: true,
        };
        p.configure(s);
        p
    }
    pub fn configure(&mut self, s: &Settings) {
        self.settings = s.clone();
        self.filters.clear();
        self.pre = 10f32.powf(s.preamp / 20.);
        for (hz, g) in [
            31.25, 62.5, 125., 250., 500., 1000., 2000., 4000., 8000., 16000.,
        ]
        .into_iter()
        .zip(s.eq)
        {
            if g.abs() > 0.001 && hz < (self.rate as f32) * 0.49 {
                self.filters.push(Eq::peak(hz, g, 1.3, self.rate as f32));
            }
        }
        for b in &s.parametric {
            if b.gain.abs() > 0.001 && b.hz < (self.rate as f32) * 0.49 {
                self.filters
                    .push(Eq::peak(b.hz, b.gain, b.q, self.rate as f32));
            }
        }
        if s.bass > 0. {
            self.filters
                .push(Eq::peak(95., s.bass * 9., 0.62, self.rate as f32));
        }
        if s.clarity > 0. {
            self.filters
                .push(Eq::peak(3600., s.clarity * 6., 0.68, self.rate as f32));
        }
        self.z = vec![(0., 0.); self.channels * self.filters.len()];
        let n = (self.rate as usize * 71 / 1000).max(1) * self.channels;
        if s.room > 0. && self.echo.len() != n {
            self.echo = vec![0.; n];
            self.echo_pos = 0;
        } else if s.room == 0. {
            self.echo.clear();
            self.echo_pos = 0;
        }
        self.dry = s.direct
            || (self.filters.is_empty()
                && s.preamp == 0.
                && s.room == 0.
                && s.width == 1.
                && s.balance == 0.
                && !s.mono
                && !s.sing
                && !s.orbit
                && !s.normalize);
    }
    pub fn process(&mut self, frame: &mut [f32]) {
        if self.dry {
            return;
        }
        let s = &self.settings;
        let size = self.filters.len();
        for (ch, x) in frame.iter_mut().enumerate() {
            let mut y = *x * self.pre;
            for (i, f) in self.filters.iter().enumerate() {
                let st = &mut self.z[ch * size + i];
                let v = f.b0 * y + st.0;
                st.0 = f.b1 * y - f.a1 * v + st.1;
                st.1 = f.b2 * y - f.a2 * v;
                y = v;
            }
            *x = y;
        }
        if frame.len() >= 2 {
            let m = (frame[0] + frame[1]) * 0.5;
            let side = (frame[0] - frame[1]) * 0.5 * s.width;
            let (mut l, mut r) = if s.sing {
                (side, -side)
            } else if s.mono {
                (m, m)
            } else {
                (m + side, m - side)
            };
            let mut pan = s.balance;
            if s.orbit {
                pan = (pan + (self.frame as f32 * (2. * PI / (self.rate as f32 * 7.))).sin() * 0.8)
                    .clamp(-1., 1.)
            }
            if pan > 0. {
                l *= 1. - pan
            } else if pan < 0. {
                r *= 1. + pan
            }
            frame[0] = l;
            frame[1] = r;
        }
        if !self.echo.is_empty() {
            for x in frame.iter_mut() {
                let delay = self.echo[self.echo_pos];
                self.echo[self.echo_pos] = (*x + delay * 0.26).clamp(-2., 2.);
                *x += delay * s.room * 0.32;
                self.echo_pos = (self.echo_pos + 1) % self.echo.len();
            }
        }
        if s.normalize {
            let power = frame.iter().map(|x| x * x).sum::<f32>() / (frame.len().max(1) as f32);
            self.rms += (power - self.rms) * (1. / (self.rate as f32 * 0.24)).min(1.);
            let goal = (0.16 / (self.rms.max(0.0004)).sqrt()).clamp(0.3, 2.4);
            self.norm_gain += (goal - self.norm_gain) * (1. / (self.rate as f32 * 0.12)).min(1.);
            for x in frame.iter_mut() {
                *x *= self.norm_gain;
            }
        }
        for x in frame.iter_mut() {
            *x = if x.is_finite() { x.clamp(-1., 1.) } else { 0. }
        }
        self.frame = self.frame.wrapping_add(1);
    }
}
pub struct StudioSource<S: Source> {
    inner: S,
    control: Control,
    processor: Processor,
    frame: Vec<f32>,
    index: usize,
    count: u16,
}
impl<S: Source> StudioSource<S> {
    pub fn new(inner: S, control: Control) -> Self {
        let settings = control.read().map(|x| x.clone()).unwrap_or_default();
        let p = Processor::new(inner.sample_rate(), inner.channels() as usize, &settings);
        Self {
            frame: Vec::with_capacity(inner.channels() as usize),
            index: 0,
            inner,
            control,
            processor: p,
            count: 0,
        }
    }
}
impl<S: Source> Iterator for StudioSource<S> {
    type Item = f32;
    fn next(&mut self) -> Option<f32> {
        if self.index >= self.frame.len() {
            let channels = self.inner.channels() as usize;
            if self.inner.sample_rate() != self.processor.rate
                || channels != self.processor.channels
            {
                self.processor =
                    Processor::new(self.inner.sample_rate(), channels, &self.processor.settings);
            }
            if self.count == 0 {
                if let Ok(s) = self.control.try_read() {
                    if *s != self.processor.settings {
                        self.processor.configure(&s);
                    }
                }
            }
            self.count = (self.count + 1) % 512;
            self.frame.clear();
            for _ in 0..channels {
                if let Some(v) = self.inner.next() {
                    self.frame.push(v)
                } else {
                    break;
                }
            }
            if self.frame.is_empty() {
                return None;
            }
            self.processor.process(&mut self.frame);
            self.index = 0;
        }
        let x = self.frame[self.index];
        self.index += 1;
        Some(x)
    }
}
impl<S: Source> Source for StudioSource<S> {
    fn current_span_len(&self) -> Option<usize> {
        self.inner
            .current_span_len()
            .map(|x| x + self.frame.len().saturating_sub(self.index))
    }
    fn channels(&self) -> u16 {
        self.inner.channels()
    }
    fn sample_rate(&self) -> u32 {
        self.inner.sample_rate()
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)?;
        self.frame.clear();
        self.index = 0;
        self.processor = Processor::new(
            self.inner.sample_rate(),
            self.inner.channels() as usize,
            &self.processor.settings,
        );
        Ok(())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bypass_exact() {
        let mut s = Settings::default();
        s.direct = true;
        s.room = 1.;
        s.bass = 1.;
        let mut p = Processor::new(48000, 2, &s);
        let mut f = [0.35, -0.13];
        p.process(&mut f);
        assert_eq!(f, [0.35, -0.13]);
    }
    #[test]
    fn channel_transforms() {
        let mut s = Settings::default();
        s.sing = true;
        let mut p = Processor::new(48000, 2, &s);
        let mut f = [0.42, 0.42];
        p.process(&mut f);
        assert_eq!(f, [0., -0.]);
        s.sing = false;
        s.mono = true;
        p.configure(&s);
        let mut f = [0.2, 0.6];
        p.process(&mut f);
        assert!((f[0] - 0.4).abs() < 0.00001 && (f[0] - f[1]).abs() < 0.00001)
    }
    #[test]
    fn eq_boost_and_bounded() {
        let mut s = Settings::default();
        s.eq[5] = 6.;
        let mut p = Processor::new(48000, 1, &s);
        let mut e = 0.;
        for i in 0..4800 {
            let mut f = [(2. * PI * i as f32 / 48.).sin() * 0.1];
            p.process(&mut f);
            if i >= 2400 {
                e += f[0] * f[0];
            }
        }
        assert!((e / 2400. - 0.02).abs() < 0.003);
        s.eq[0] = f32::NAN;
        assert!(s.validate().is_err());
    }
    #[test]
    fn delay_impulse() {
        let mut s = Settings::default();
        s.room = 1.;
        let mut p = Processor::new(1000, 1, &s);
        let mut f = [1.];
        p.process(&mut f);
        for _ in 0..70 {
            let mut x = [0.];
            p.process(&mut x);
            assert_eq!(x, [0.]);
        }
        let mut x = [0.];
        p.process(&mut x);
        assert!(x[0] > 0.3);
    }
}
