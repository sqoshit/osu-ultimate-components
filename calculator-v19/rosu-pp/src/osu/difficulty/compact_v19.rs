// MIT. Port of ppy/osu b11b274d, difficulty version 20260706.
// Validated against the pinned .NET v19; see calculator-v19/differential-report.json.
use super::{DifficultyValues, OsuDifficultySetup, object::OsuDifficultyObject as Obj};
use crate::osu::convert::convert_objects;
use crate::{Beatmap, Difficulty};
use std::f64::consts::PI;
use std::pin::Pin;

#[derive(Debug)]
pub struct Attributes {
    pub star_rating: f64,
    pub max_combo: u32,
    pub aim_difficulty: f64,
    pub speed_difficulty: f64,
    pub reading_difficulty: f64,
    pub flashlight_difficulty: f64,
    pub speed_note_count: f64,
    pub aim_difficult_slider_count: f64,
    pub slider_factor: f64,
    pub aim_difficult_strain_count: f64,
    pub speed_difficult_strain_count: f64,
    pub reading_difficult_note_count: f64,
    pub aim_top_weighted_slider_factor: f64,
    pub speed_top_weighted_slider_factor: f64,
    pub hit_circle_count: u32,
    pub slider_count: u32,
    pub spinner_count: u32,
}

fn clamp(x: f64, a: f64, b: f64) -> f64 {
    if x.is_nan() { x } else { x.max(a).min(b) }
}
fn rl(x: f64, a: f64, b: f64) -> f64 {
    clamp((x - a) / (b - a), 0., 1.)
}
fn smooth(x: f64, a: f64, b: f64) -> f64 {
    let x = rl(x, a, b);
    x * x * (3. - 2. * x)
}
fn smoother(x: f64, a: f64, b: f64) -> f64 {
    let x = rl(x, a, b);
    x * x * x * (x * (6. * x - 15.) + 10.)
}
fn logistic(x: f64, mid: f64, mul: f64, max: f64) -> f64 {
    max / (1. + (mul * (mid - x)).exp())
}
fn norm(p: f64, xs: &[f64]) -> f64 {
    xs.iter().map(|x| x.powf(p)).sum::<f64>().powf(1. / p)
}
fn acute(a: f64) -> f64 {
    smooth(a, 140. * PI / 180., 40. * PI / 180.)
}
fn wide(a: f64) -> f64 {
    smooth(a, 40. * PI / 180., 140. * PI / 180.)
}
fn jump(o: &Obj, sliders: bool) -> f64 {
    if sliders {
        o.lazy_jump_dist
    } else {
        o.jump_dist
    }
}

fn agility(objs: &[Obj], i: usize) -> f64 {
    let o = &objs[i];
    if o.base.is_spinner() {
        return 0.;
    }
    let travel = if i > 0 {
        objs[i - 1].lazy_travel_dist
    } else {
        0.
    };
    ((travel + o.lazy_jump_dist).min(120.) / 120.) * 1000. / o.adjusted_delta_time
        * o.small_circle_bonus.powf(1.5)
        / (1. - 0.2f64.powf(o.adjusted_delta_time / 1000.))
}
fn repetition(objs: &[Obj], i: usize) -> f64 {
    let o = &objs[i];
    let prev = &objs[i - 1];
    let (Some(a), Some(pa)) = (o.angle, prev.angle) else {
        return 1.;
    };
    let mut count = 0.;
    for n in 0..6.min(i) {
        let p = &objs[i - 1 - n];
        if o.adjusted_delta_time.max(p.adjusted_delta_time)
            > 1.1 * o.adjusted_delta_time.min(p.adjusted_delta_time)
        {
            break;
        }
        if let (Some(v), Some(pv)) = (o.vector_angle, p.vector_angle) {
            count += (8. * ((v - pv).abs().min(11.25 * PI / 180.))).cos();
        }
    }
    let rep = (0.5 / count).min(1.).powi(2);
    let stack = smoother(o.lazy_jump_dist, 0., 100.);
    let angle = (2. * ((a - pa).abs() * stack).min(45. * PI / 180.)).cos();
    let base = 1. - 0.15 * acute(pa) * angle;
    (base + (1. - base) * rep * 0.5 * stack).powi(2)
}
fn snap(objs: &[Obj], i: usize, sliders: bool) -> f64 {
    let o = &objs[i];
    if o.base.is_spinner() || i <= 1 || objs[i - 1].base.is_spinner() {
        return 0.;
    }
    let p = &objs[i - 1];
    let cd = jump(o, sliders);
    let pd = jump(p, sliders);
    let ct = o.adjusted_delta_time;
    let pt = p.adjusted_delta_time;
    let mut cv = cd / ct;
    if p.base.is_slider() && sliders {
        cv = cv.max((p.lazy_travel_dist + o.lazy_jump_dist) / ct);
    }
    let pv = pd / pt;
    let mut diff = cv * repetition(objs, i);
    if let (Some(a), Some(pa)) = (o.angle, p.angle) {
        let vi = cv.min(pv);
        let mut ab = 0.;
        if ct.max(pt) < 1.25 * ct.min(pt) {
            ab = acute(a);
            ab *= 0.08 + 0.92 * (1. - ab.min(acute(pa).powi(3)));
            ab *= vi * smoother(30000. / ct, 300., 400.) * smoother(cd, 0., 200.);
        }
        let mut wb = wide(a);
        wb *= 0.25 + 0.75 * (1. - wb.min(wide(pa).powi(3)));
        let mut wcv = cd / ct.powf(1.45);
        let wpv = pd / pt.powf(1.45);
        if p.base.is_slider() && sliders {
            wcv = wcv.max((p.lazy_travel_dist + o.lazy_jump_dist) / ct.powf(1.45));
        }
        wb *= wcv.min(wpv);
        if i >= 3 {
            let d = (objs[i - 3].base.stacked_pos() - p.base.stacked_pos()).length();
            if d < 1. {
                wb *= 1. - 0.55 * (1. - f64::from(d));
            }
        }
        diff += (ab * 2.41).max(wb * 9.67);
        let wiggle = vi
            * smoother(cd, 50., 100.)
            * rl(cd, 300., 100.).powf(1.8)
            * smoother(a, 110. * PI / 180., 60. * PI / 180.)
            * smoother(pd, 50., 100.)
            * rl(pd, 300., 100.).powf(1.8)
            * smoother(pa, 110. * PI / 180., 60. * PI / 180.);
        diff += wiggle * 1.02;
    }
    if pv.max(cv) != 0. {
        if sliders {
            cv = cd / ct;
        }
        let ratio = smooth((pv - cv).abs() / pv.max(cv), 0., 1.);
        let buff = (125. / ct.min(pt)).min((pv - cv).abs());
        diff += buff * ratio * (ct.min(pt) / ct.max(pt)).powi(2) * 0.9;
    }
    if o.base.is_slider() && sliders {
        let b = o.travel_dist / o.travel_time;
        diff += if b < 1. { b * 1.5 } else { b.powf(0.75) * 1.5 };
    }
    diff * o.small_circle_bonus / (1. - 0.03f64.powf((ct / 1000.).powf(0.65)))
}
fn flow(objs: &[Obj], i: usize, sliders: bool, radius: f64) -> f64 {
    let o = &objs[i];
    if o.base.is_spinner() || i <= 1 || objs[i - 1].base.is_spinner() {
        return 0.;
    }
    let p = &objs[i - 1];
    let pp = &objs[i - 2];
    let cd = jump(o, sliders);
    let pd = jump(p, sliders);
    let ct = o.adjusted_delta_time;
    let pt = p.adjusted_delta_time;
    let mut cv = cd / ct;
    if p.base.is_slider() && sliders {
        cv = cv.max((p.lazy_travel_dist + o.lazy_jump_dist) / ct);
    }
    let pv = pd / pt;
    let mut diff = cv * o.small_circle_bonus.sqrt();
    diff *= 1. + ((ct.max(pt) - ct.min(pt)) / 50.).powi(4).min(0.25);
    if let (Some(a), Some(pa)) = (o.angle, p.angle) {
        let velocity = ((a - pa).abs() / 2.).sin() * 180. / (ct * 0.1);
        diff *= 0.8 + (velocity / 270.).sqrt();
    }
    let overlap = |a: &Obj, b: &Obj| {
        clamp(
            1. - ((f64::from((a.base.stacked_pos() - b.base.stacked_pos()).length()) - radius)
                .max(0.)
                / radius)
                .powi(2),
            0.,
            1.,
        )
    };
    let weight = if i > 2 {
        1. - overlap(o, p) * overlap(o, pp) * overlap(p, pp)
    } else {
        1.
    };
    if let Some(a) = o.angle {
        diff += cv * acute(a) * weight;
    }
    if pv.max(cv) != 0. {
        if sliders {
            cv = cd / ct;
        }
        let ratio = smooth((pv - cv).abs() / pv.max(cv), 0., 1.);
        diff += (125. / ct.min(pt)).min((pv - cv).abs()) * ratio * weight * 0.52;
    }
    if o.base.is_slider() && sliders {
        diff += o.travel_dist / o.travel_time;
    }
    diff.powf(1.45) * smoother(cd, 0., 50.)
}
fn doubletap(o: &Obj, next: Option<&Obj>, hitwindow: f64) -> f64 {
    let Some(n) = next else {
        return 0.;
    };
    let c = o.delta_time.max(1.);
    let nt = n.delta_time.max(1.);
    let ratio = c / c.max((nt - c).abs());
    let x = (c / hitwindow).min(1.);
    let window = x * x * x * x * x;
    let dist = rl(o.lazy_jump_dist, 100., 50.).powi(2);
    1. - ratio.powf(dist * (1. - window))
}
fn speed(objs: &[Obj], i: usize, hw: f64) -> f64 {
    let o = &objs[i];
    if o.base.is_spinner() {
        return 0.;
    }
    let mut time = o.adjusted_delta_time;
    let tap = 1. - doubletap(o, objs.get(i + 1), hw);
    time /= clamp((time / hw) / 0.93, 0.92, 1.);
    let bonus = if 15000. / time > 200. {
        0.75 * ((75. - time) / 40.).powi(2)
    } else {
        0.
    };
    (1. + bonus) * 1000. / time / (1. - 0.3f64.powf(o.adjusted_delta_time / 1000.)) * tap
}

#[derive(Clone)]
struct Island {
    delta: i32,
    count: i32,
    occ: i32,
}
impl Island {
    fn new(d: i32) -> Self {
        Self {
            delta: d.max(25),
            count: 1,
            occ: 1,
        }
    }
    fn eq(&self, b: &Self, eps: f64) -> bool {
        f64::from((self.delta - b.delta).abs()) < eps && self.count == b.count
    }
    fn polarity(&self, b: &Self, eps: f64) -> bool {
        self.count > 1
            && b.count > 1
            && f64::from((self.delta - b.delta).abs()) < eps
            && self.count % 2 == b.count % 2
    }
}
fn effective(r: f64) -> f64 {
    let x = clamp((0.5 - (r - r.trunc() - 0.5).abs()) * 2., 0., 1.);
    1. + 26. * (x * x * (3. - 2. * x)).min(0.5)
}
fn rhythm(objs: &[Obj], i: usize, hw: f64) -> f64 {
    let o = &objs[i];
    if o.base.is_spinner() {
        return 0.;
    }
    let eps = hw * 0.3;
    let mut island = Island::new(i32::MAX);
    let mut prev_island = Island::new(i32::MAX);
    let mut islands: Vec<Island> = Vec::new();
    let mut start_diff = 0.;
    let mut switched = false;
    let mut complexity = 0.;
    let hist = i.min(32);
    let mut start = 0;
    while (start as i32) < hist as i32 - 2 && o.start_time - objs[i - 1 - start].start_time < 5000.
    {
        start += 1;
    }
    if start == 0 {
        return 1.;
    }
    let mut pidx = i - 1 - start;
    let mut ppidx = pidx.saturating_sub(1);
    for n in (1..=start).rev() {
        let ci = i - n;
        let c = &objs[ci];
        if c.base.is_spinner() {
            continue;
        }
        let p = &objs[pidx];
        let pp = &objs[ppidx];
        let decay =
            ((hist - n) as f64 / hist as f64).min((5000. - (o.start_time - c.start_time)) / 5000.);
        let cd = c.delta_time.max(1e-7);
        let pd = p.delta_time.max(1e-7);
        let delta = (pd - cd).abs();
        if island.delta == i32::MAX {
            island = Island::new(cd as i32);
        }
        let ratio = pd.max(cd) / pd.min(cd);
        let penalty = clamp((delta - eps) / eps, 0., 1.);
        let mut diff = effective(ratio) * penalty * clamp(2. - ratio / 8., 0., 1.);
        if p.base.is_slider() {
            let lazy = c.min_jump_time;
            let real = c.last_end_delta;
            diff = diff.min(
                effective(lazy.max(cd) / lazy.min(cd)).min(effective(real.max(cd) / real.min(cd))),
            );
        }
        if delta < eps {
            if island.delta == i32::MAX {
                island.delta = (cd as i32).max(25);
            }
            island.count += 1;
        }
        if switched {
            if delta > eps {
                if c.base.is_slider() {
                    diff *= 0.5;
                }
                if island.polarity(&prev_island, eps) {
                    diff *= 0.5;
                }
                if pp.delta_time.max(1e-7) > pd + eps && pd > cd + eps {
                    diff *= 0.125;
                }
                if prev_island.count == island.count {
                    diff *= 0.5;
                }
                if pd > cd + eps {
                    diff *= 0.65;
                }
                let mut found = false;
                for existing in &mut islands {
                    if existing.eq(&island, eps) {
                        if prev_island.eq(&island, eps) {
                            existing.occ += 1;
                        }
                        let power = logistic(island.delta as f64, 58.33, 0.24, 2.75);
                        diff *=
                            (3. / existing.occ as f64).min((1. / existing.occ as f64).powf(power));
                        found = true;
                        break;
                    }
                }
                if !found && island.count > 0 {
                    islands.push(island.clone());
                }
                diff *= 1. - doubletap(p, Some(c), hw) * 0.75;
                complexity += if island.count > 1 {
                    (diff * start_diff).sqrt() * decay
                } else {
                    0.7 * decay
                };
                start_diff = diff;
                if pd + eps < cd {
                    switched = false;
                }
                prev_island = island;
                island = Island::new(cd as i32);
            }
        } else if pd > cd + eps {
            switched = true;
            if c.base.is_slider() {
                diff *= 0.6;
            }
            if p.base.is_slider() {
                diff *= 0.6;
            }
            start_diff = diff;
            island = Island::new(cd as i32);
        }
        ppidx = pidx;
        pidx = ci;
    }
    complexity *= rl(island.count as f64, 22., 3.);
    (4. + complexity * 0.95).sqrt() / 2.
}

fn opacity(o: &Obj, time: f64, hidden: bool, preempt: f64) -> f64 {
    if time > o.base.start_time {
        return 0.;
    }
    let fade = 400. * (preempt / 450.).min(1.);
    let visible = clamp((time - (o.base.start_time - preempt)) / fade, 0., 1.);
    if hidden {
        visible.min(
            1. - clamp(
                (time
                    - (o.base.start_time - preempt
                        + if o.base.is_slider() {
                            fade
                        } else {
                            preempt * 0.4
                        }))
                    / (preempt * 0.3),
                0.,
                1.,
            ),
        )
    } else {
        visible
    }
}
fn angle_nerf(objs: &[Obj], i: usize) -> f64 {
    let o = &objs[i];
    let mut count = 0.;
    let mut gap = 0.;
    let mut n = 0;
    let mut p0 = Some(o);
    let mut p1: Option<&Obj> = None;
    let mut p2: Option<&Obj> = None;
    while gap < 2000. && n < i {
        let p = &objs[i - 1 - n];
        let long = 1. - rl(p.adjusted_delta_time, 200., 2000.);
        if let (Some(a), Some(pa)) = (o.angle, p.angle) {
            let delta = (a - pa).abs();
            let mut alternating = PI;
            if let (Some(a0), Some(a1), Some(a2)) = (
                p0.and_then(|p| p.angle),
                p1.and_then(|p| p.angle),
                p2.and_then(|p| p.angle),
            ) {
                alternating = (a1 - pa).abs() + (a2 - a0).abs();
                let weight =
                    rl(pa.min(a0) * 180. / PI, 20., 5.) * rl(pa.max(a0) * 180. / PI, 60., 120.);
                alternating = PI + (0.1 * alternating - PI) * weight;
            }
            let stack = smoother(p.lazy_jump_dist, 0., 50.);
            count += (3. * (30. * PI / 180.).min(delta.min(alternating) * stack)).cos() * long;
        }
        gap = o.start_time - p.start_time;
        n += 1;
        p2 = p1;
        p1 = p0;
        p0 = Some(p);
    }
    clamp(2. / count, 0.2, 1.)
}
fn reading(objs: &[Obj], i: usize, hidden: bool, preempt: f64, rate: f64) -> f64 {
    let o = &objs[i];
    if o.base.is_spinner() || i == 0 {
        return 0.;
    }
    let pre = preempt / rate;
    let velocity = (o.lazy_jump_dist / o.adjusted_delta_time).max(1.);
    let time_nerf = |t: f64| clamp(2. - t / 1500., 0., 1.);
    let mut density = 0.;
    for p in &objs[i + 1..] {
        if p.start_time - o.start_time > 3000. || o.start_time < p.start_time - pre {
            break;
        }
        density +=
            opacity(p, o.base.start_time, false, preempt) * time_nerf(p.start_time - o.start_time);
    }
    let mut past = 0.;
    for p in objs[..i].iter().rev() {
        if o.start_time - p.start_time > 3000. || p.start_time < o.start_time - pre {
            break;
        }
        past += opacity(o, p.base.start_time, false, preempt)
            * smoother(p.lazy_jump_dist, 15., 150.)
            * time_nerf(o.start_time - p.start_time);
    }
    let angle = angle_nerf(objs, i);
    let mut future = density.sqrt();
    if let Some(next) = objs.get(i + 1) {
        future *= smoother(next.lazy_jump_dist, 15., 150.);
    }
    let nd = (((past + future).powf(1.7) * 0.4 * angle * velocity - 2.5).max(0.)).powf(0.45) * 2.4;
    let pd = ((500. - pre + (pre - 500.).abs()) / 2.).powf(2.5) / 140000. * angle * velocity;
    let mut hd = 0.;
    if hidden {
        hd = ((pre.powf(2.2) * 0.01 + (density + past).powf(3.3) * 3.) * angle * velocity * 0.01)
            .powf(0.4)
            * 0.28;
        let p = &objs[i - 1];
        if o.lazy_jump_dist == 0.
            && opacity(o, p.base.start_time, true, preempt) == 0.
            && p.start_time > o.start_time - pre
        {
            hd += 0.28 * 2500. / o.adjusted_delta_time.powf(1.5);
        }
    }
    norm(1.5, &[pd, hd, nd]) / (1. - 0.8f64.powf(o.adjusted_delta_time / 1000.))
}
fn flashlight(objs: &[Obj], i: usize, radius: f64, hidden: bool, preempt: f64) -> f64 {
    let o = &objs[i];
    if o.base.is_spinner() {
        return 0.;
    }
    let scale = 52. / radius;
    let mut small = 1.;
    let mut time = 0.;
    let mut diff = 0.;
    let mut last = o;
    let mut repeats = 0.;
    for n in 0..i.min(10) {
        let p = &objs[i - 1 - n];
        time += last.adjusted_delta_time;
        if !p.base.is_spinner() {
            let distance = f64::from((o.base.stacked_pos() - p.base.stacked_end_pos()).length());
            if n == 0 {
                small = (distance / 75.).min(1.);
            }
            let stack = ((p.lazy_jump_dist / scale) / 25.).min(1.);
            let bonus = 1. + 0.4 * (1. - opacity(o, p.base.start_time, hidden, preempt));
            diff += stack * bonus * scale * distance / time;
            if let (Some(a), Some(pa)) = (o.angle, p.angle) {
                if (a - pa).abs() < 0.02 {
                    repeats += (1. - 0.1 * n as f64).max(0.);
                }
            }
        }
        last = p;
    }
    diff = (small * diff).powi(2);
    if hidden {
        diff *= 1.2;
    }
    diff *= 0.2 + 0.8 / (repeats + 1.);
    if let crate::osu::object::OsuObjectKind::Slider(ref slider) = o.base.kind {
        let pixels = o.lazy_travel_dist / scale;
        let mut bonus = (pixels / o.travel_time - 0.5).max(0.).sqrt() * pixels;
        if slider.repeat_count() > 0 {
            bonus /= (slider.repeat_count() + 1) as f64;
        }
        diff += bonus * 1.3;
    }
    diff
}

#[derive(Clone, Copy)]
struct Peak {
    value: f64,
    len: f64,
}
struct AimSkill {
    current: f64,
    peak: f64,
    begin: f64,
    end: f64,
    total: f64,
    peaks: Vec<Peak>,
    queued: std::collections::VecDeque<(f64, f64)>,
    objects: Vec<f64>,
    sliders: Vec<f64>,
    include_sliders: bool,
}
impl AimSkill {
    fn new(include_sliders: bool, n: usize) -> Self {
        Self {
            current: 0.,
            peak: 0.,
            begin: 0.,
            end: 0.,
            total: 0.,
            peaks: Vec::new(),
            queued: Default::default(),
            objects: Vec::with_capacity(n),
            sliders: Vec::new(),
            include_sliders,
        }
    }
    fn save(&mut self, len: f64) {
        let peak = Peak {
            value: self.peak,
            len: len.round_ties_even(),
        };
        let index = self.peaks.partition_point(|p| p.value >= peak.value);
        self.peaks.insert(index, peak);
        self.total += len;
        while self.total > 11. / (1. - 0.9) * 400. {
            if let Some(p) = self.peaks.pop() {
                self.total -= p.len;
            } else {
                break;
            }
        }
    }
    fn process(
        &mut self,
        objs: &[Obj],
        i: usize,
        radius: f64,
        od: f64,
        td: bool,
        rx: bool,
        ap: bool,
    ) {
        let o = &objs[i];
        if i == 0 {
            self.begin = o.start_time;
            self.end = self.begin + 400.;
        } else {
            while o.start_time > self.end {
                self.save(self.end - self.begin);
                self.begin = self.end;
                self.peak =
                    self.current * 0.2f64.powf((self.begin - objs[i - 1].start_time) / 1000.);
                if let Some((strain, start)) = self.queued.pop_front() {
                    self.end = start + 400.;
                    self.peak = self.peak.max(strain);
                } else {
                    self.end = self.begin + 400.;
                }
            }
        }
        let decay = 0.2f64.powf(o.adjusted_delta_time / 1000.);
        let snap = snap(objs, i, self.include_sliders) * 70.9;
        let agility = agility(objs, i) * 2.35;
        let mut flow = flow(objs, i, self.include_sliders, radius) * 242.;
        let combined = norm(1.2, &[snap, agility]);
        let ratio = flow / combined;
        let ps = if ratio == 0. {
            0.
        } else if ratio.is_nan() {
            1.
        } else {
            1. / (1. + (-7.27 * ratio.ln()).exp())
        };
        let mut combined = if td {
            norm(1.2, &[snap.powf(0.89), agility])
        } else {
            combined
        };
        if rx {
            combined *= 0.75;
            flow *= 0.6;
        }
        let difficulty =
            (combined * ps + flow * (1. - ps)) * 1.12 * (0.985 + od.max(0.).powi(2) / 4000.);
        let current = if ap {
            0.
        } else {
            self.current * decay + difficulty * (1. - decay)
        };
        self.current = current;
        self.objects.push(current);
        if o.base.is_slider() {
            self.sliders.push(current);
        }
        if i == 0 {
            self.peak = current;
        } else if current > self.peak {
            self.queued.clear();
            self.save(o.start_time - self.begin);
            self.begin = o.start_time;
            self.end = self.begin + 400.;
            self.peak = current;
        } else {
            while self.queued.back().is_some_and(|p| p.0 < current) {
                self.queued.pop_back();
            }
            self.queued.push_back((current, o.start_time));
        }
    }
    fn difficulty(&self) -> f64 {
        let mut peaks = self.peaks.clone();
        peaks.push(Peak {
            value: self.peak,
            len: (self.end - self.begin).round_ties_even(),
        });
        peaks.retain(|p| p.value > 0.);
        peaks.sort_by(|a, b| b.value.total_cmp(&a.value));
        let mut time = 0.;
        let mut skip = 0;
        while skip < peaks.len() && time < 4000. {
            let p = peaks[skip];
            let mut added = 0.;
            while added < p.len {
                let scale = (1. + 9. * clamp((time + added) / 4000., 0., 1.)).log10();
                peaks.push(Peak {
                    value: p.value * (0.727 + (1. - 0.727) * scale),
                    len: (20f64.min(p.len - added)).round_ties_even(),
                });
                added += 20.;
            }
            time += p.len;
            skip += 1;
        }
        let mut peaks = peaks[skip..].to_vec();
        peaks.sort_by(|a, b| b.value.total_cmp(&a.value));
        let mut t = 0.;
        let mut difficulty = 0.;
        for p in peaks {
            let end = t + p.len / 400.;
            difficulty += p.value * (0.9f64.powf(t) - 0.9f64.powf(end));
            t = end;
        }
        difficulty / (1. - 0.9)
    }
    fn count(&self, d: f64) -> f64 {
        if self.objects.is_empty() {
            0.
        } else if d == 0. {
            self.objects.len() as f64
        } else {
            self.objects
                .iter()
                .map(|v| logistic(v / (d * (1. - 0.9)), 0.88, 10., 1.1))
                .sum()
        }
    }
    fn slider_count(&self, d: f64) -> f64 {
        if d == 0. {
            0.
        } else {
            self.sliders
                .iter()
                .map(|v| logistic(v / (d * (1. - 0.9)), 0.88, 10., 1.1))
                .sum()
        }
    }
    fn difficult_sliders(&self) -> f64 {
        let top = self.sliders.iter().copied().fold(0., f64::max);
        if top == 0. {
            0.
        } else {
            self.sliders
                .iter()
                .map(|s| 1. / (1. + (-(s / top * 12. - 6.)).exp()))
                .sum()
        }
    }
}
fn harmonic(objects: &[f64], scale: f64) -> (f64, f64) {
    let mut values = objects.to_vec();
    values.sort_by(|a, b| b.total_cmp(a));
    let mut result = 0.;
    let mut weights = 0.;
    for (i, v) in values.iter().filter(|v| **v > 0.).enumerate() {
        let i = i as f64;
        let w = (1. + scale / (1. + i)) / (i.powf(0.9) + 1. + scale / (1. + i));
        weights += w;
        result += v * w;
    }
    (result, weights)
}
fn weighted_count(objects: &[f64], diff: f64, weight: f64, mid: f64, mul: f64) -> f64 {
    if weight == 0. || diff == 0. {
        0.
    } else {
        objects
            .iter()
            .map(|v| logistic(v / (diff / weight), mid, mul, 1.1))
            .sum()
    }
}

pub fn calculate(map: &Beatmap, bits: u32) -> Attributes {
    calculate_configured(map, bits, None)
}

pub fn calculate_configured(map: &Beatmap, bits: u32, configured: Option<Difficulty>) -> Attributes {
    let hr_first = bits & (1 << 29) != 0;
    let bits = bits & (2 | 4 | 8 | 16 | 64 | 256 | 512 | 1024);
    let original_mods = configured.as_ref().map_or_else(|| crate::GameMods::from(bits), |d| d.get_mods().clone());
    let adjusted;
    let (map, difficulty_bits) = if bits & 18 == 18 {
        adjusted = {
            let mut copy = map.clone();
            if hr_first {
                copy.ar = (copy.ar * 1.4).min(10.) * 0.5;
                copy.od = (copy.od * 1.4).min(10.) * 0.5;
                copy.cs = (copy.cs * 1.3).min(10.) * 0.5;
            } else {
                copy.ar = (copy.ar * 0.5 * 1.4).min(10.);
                copy.od = (copy.od * 0.5 * 1.4).min(10.);
                copy.cs = (copy.cs * 0.5 * 1.3).min(10.);
            }
            copy
        };
        (&adjusted, bits & !18)
    } else {
        (map, bits)
    };
    let default_rate =
        (if bits & (64 | 512) != 0 { 1.5 } else { 1. }) * (if bits & 256 != 0 { 0.75 } else { 1. });
    let difficulty = configured.unwrap_or_else(|| Difficulty::new().mods(difficulty_bits).clock_rate(default_rate));
    let rate = difficulty.get_clock_rate();
    let OsuDifficultySetup {
        scaling_factor,
        map_attrs,
        mut attrs,
        time_preempt: _,
    } = OsuDifficultySetup::new(&difficulty, map);
    let ar = f64::from(map_attrs.ar());
    let time_preempt = (if ar > 5. {
        1200. + (450. - 1200.) * ((ar - 5.) / 5.)
    } else {
        1200. + (1200. - 1800.) * ((ar - 5.) / 5.)
    })
    .trunc();
    let mut objects = convert_objects(
        map,
        &scaling_factor,
        original_mods.reflection(),
        time_preempt,
        usize::MAX,
        &mut attrs,
    );
    let diff = DifficultyValues::create_difficulty_objects(
        &difficulty,
        &scaling_factor,
        objects.iter_mut().map(Pin::new),
    );
    let hw = map_attrs.hit_windows().od_great.unwrap_or(0.) * 2.;
    let od = (79.5 - hw / 2.) / 6.;
    let td = bits & 4 != 0;
    let hd = bits & 8 != 0;
    let rx = bits & 128 != 0;
    let ap = bits & 8192 != 0;
    let fl = bits & 1024 != 0;
    let mut aim = AimSkill::new(true, diff.len());
    let mut no_sliders = AimSkill::new(false, diff.len());
    let mut speed_values = Vec::with_capacity(diff.len());
    let mut slider_values = Vec::new();
    let mut reading_values = Vec::with_capacity(diff.len());
    let mut speed_strain = 0.;
    let mut reading_strain = 0.;
    let mut fl_strain = 0.;
    let mut fl_peak = 0f64;
    let mut fl_end = 0.;
    let mut fl_peaks = Vec::new();
    for (i, o) in diff.iter().enumerate() {
        aim.process(&diff, i, scaling_factor.radius, od, td, rx, ap);
        no_sliders.process(&diff, i, scaling_factor.radius, od, td, rx, ap);
        let decay = 0.3f64.powf(o.adjusted_delta_time / 1000.);
        speed_strain = if rx {
            0.
        } else {
            speed_strain * decay
                + speed(&diff, i, hw) * (if ap { 0.5 } else { 1. }) * (1. - decay) * 1.16
        };
        let strain = speed_strain * rhythm(&diff, i, hw);
        speed_values.push(strain);
        if o.base.is_slider() {
            slider_values.push(strain);
        }
        let mut r = reading(&diff, i, hd, time_preempt, rate);
        if td {
            r = r.powf(0.89);
        }
        if rx {
            r *= 0.4;
        }
        if ap {
            r *= 0.1;
        }
        r *= 0.825 + od.max(0.).powf(2.2) / 1125.;
        let decay = 0.8f64.powf(o.delta_time / 1000.);
        reading_strain = reading_strain * decay + r * (1. - decay) * 2.5;
        reading_values.push(reading_strain);
        if fl {
            if i == 0 {
                fl_end = (o.start_time / 400.).ceil() * 400.;
            }
            while o.start_time > fl_end {
                fl_peaks.push(fl_peak);
                fl_peak = fl_strain
                    * 0.15f64
                        .powf((fl_end - if i > 0 { diff[i - 1].start_time } else { 0. }) / 1000.);
                fl_end += 400.;
            }
            let mut f = flashlight(&diff, i, scaling_factor.radius, hd, time_preempt);
            if td {
                f = f.powf(0.9);
            }
            if rx {
                f *= 0.7;
            }
            if ap {
                f *= 0.4;
            }
            f *= 0.985 + od.max(0.).powi(2) / 4000.;
            fl_strain = fl_strain * 0.15f64.powf(o.delta_time / 1000.) + f * 0.058;
            fl_peak = fl_peak.max(fl_strain);
        }
    }
    let ad = aim.difficulty();
    let nd = no_sliders.difficulty();
    let (sd, sw) = harmonic(&speed_values, 20.);
    let mut transformed: Vec<f64> = reading_values.iter().copied().filter(|x| *x > 0.).collect();
    let reduced = diff.first().map_or(0, |first| {
        diff.iter()
            .take_while(|o| o.start_time <= first.start_time + 60000.)
            .count()
    });
    for (i, v) in transformed.iter_mut().take(reduced).enumerate() {
        *v *= (1. + 9. * clamp(i as f64 / reduced as f64, 0., 1.)).log10();
    }
    let (rd, rw) = harmonic(&transformed, 1.);
    let aim_rating = ad.powf(0.63) * 0.02275;
    let speed_rating = sd.sqrt() * 0.0675;
    let reading_rating = rd.sqrt() * 0.0675;
    fl_peaks.push(fl_peak);
    let n = objects.len() as f64;
    let fd = fl_peaks.iter().sum::<f64>()
        * (0.7
            + 0.1 * (n / 200.).min(1.)
            + if n > 200. {
                0.2 * ((n - 200.) / 200.).min(1.)
            } else {
                0.
            });
    let fl_rating = fd.sqrt() * 0.0675;
    let rp = 4. * reading_rating.powi(3);
    let fp = 25. * fl_rating.powi(2);
    let cognition = if rp <= 0. {
        fp
    } else if fp <= 0. {
        rp
    } else {
        norm(1.1, &[rp, fp * clamp(fp / rp, 0.25, 1.)])
    };
    let base = norm(
        1.1,
        &[
            4. * aim_rating.powi(3),
            4. * speed_rating.powi(3),
            cognition,
        ],
    );
    let top = speed_values.iter().copied().fold(0., f64::max);
    let notes = if top == 0. {
        0.
    } else {
        speed_values
            .iter()
            .map(|v| 1. / (1. + (-(v / top * 12. - 6.)).exp()))
            .sum()
    };
    let count = weighted_count(&speed_values, sd, sw, 0.88, 10.);
    let sl = weighted_count(&slider_values, sd, sw, 0.88, 10.);
    let nsl = no_sliders.slider_count(nd);
    let nc = no_sliders.count(nd);
    Attributes {
        star_rating: (base * 1.12).cbrt(),
        max_combo: attrs.max_combo,
        aim_difficulty: aim_rating,
        speed_difficulty: speed_rating,
        reading_difficulty: reading_rating,
        flashlight_difficulty: fl_rating,
        speed_note_count: notes,
        aim_difficult_slider_count: aim.difficult_sliders(),
        slider_factor: if ad > 0. {
            nd.powf(0.63) / ad.powf(0.63)
        } else {
            if objects.is_empty() { 0. } else { 1. }
        },
        aim_difficult_strain_count: aim.count(ad),
        speed_difficult_strain_count: count,
        reading_difficult_note_count: weighted_count(&reading_values, rd, rw, 1.15, 5.),
        aim_top_weighted_slider_factor: nsl / (nc - nsl).max(1.),
        speed_top_weighted_slider_factor: sl / (count - sl).max(1.),
        hit_circle_count: attrs.n_circles,
        slider_count: attrs.n_sliders,
        spinner_count: attrs.n_spinners,
    }
}
