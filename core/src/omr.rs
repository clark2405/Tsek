//! Reads a photo of a printed Tsek sheet on the device, with no network.
//! A line-for-line port of `frontend/src/core/omr.ts`.
//!
//! 1. Find the four solid corner squares.
//! 2. Work out the perspective from the sheet (in mm) to the photo (in pixels).
//! 3. Read the code strip, which says which exam, key layout and page this is,
//!    and which way up the sheet is.
//! 4. Measure how dark each bubble is and decide the answer for each item.
//!
//! Written answers are not read here. `read_sheet` gives back where each
//! written box is, so the app can cut it out for the teacher.
//!
//! Grey values are stored as `f32`, like the `Float32Array` the TypeScript
//! core uses, and all other arithmetic is `f64` in the same order, so both
//! cores reach the same numbers.

use crate::js;
use crate::layout::{
    decode_strip, layout_sheet, strip_cell_centre, Code, LayoutBubble, LayoutPage, MmRect, Pt,
    FRAME_W, MARKER, MARKER_CENTRES, STRIP_CELL, STRIP_CELLS, STRIP_X, STRIP_Y,
};
use crate::types::Exam;
use serde::Serialize;
use std::f64::consts::PI;

/// Row-major 3×3 matrix that maps sheet mm to photo pixels.
pub type Homography = [f64; 9];

/// Darkness above the page's empty-bubble level that counts as shaded.
pub const FILL: f64 = 0.2;
/// Darkness that is more than a stray mark but less than a clear shade.
pub const FAINT: f64 = 0.09;
/// A leftover mark this dark next to a shaded bubble is worth a look.
pub const ERASURE: f64 = 0.12;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct OmrAnswer {
    pub item: usize,
    /// '' for blank, 'A', 'T', or 'A,C' when several are marked.
    pub ans: String,
    /// '', 'unclear' or 'multi'.
    pub flag: &'static str,
    /// Per option, after subtracting the page's empty-bubble level.
    pub darkness: Vec<f64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum OmrFailure {
    NoCorners,
    NoCode,
    OtherExam,
    OldKey,
    BadPage,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OmrRead {
    pub page: u32,
    pub page_count: usize,
    pub layout_page: LayoutPage,
    #[serde(rename = "H")]
    pub h: Vec<f64>,
    pub answers: Vec<OmrAnswer>,
}

// ---- Geometry --------------------------------------------------------------

/// Solve for h (h33 = 1) from four point pairs: an 8×8 linear system.
pub fn solve_homography(src: &[Pt; 4], dst: &[Pt; 4]) -> Option<Homography> {
    let mut a: Vec<[f64; 9]> = Vec::with_capacity(8);
    for i in 0..4 {
        let Pt { x, y } = src[i];
        let Pt { x: u, y: v } = dst[i];
        a.push([x, y, 1.0, 0.0, 0.0, 0.0, -u * x, -u * y, u]);
        a.push([0.0, 0.0, 0.0, x, y, 1.0, -v * x, -v * y, v]);
    }
    let n = 8;
    for c in 0..n {
        let mut piv = c;
        for r in c + 1..n {
            if a[r][c].abs() > a[piv][c].abs() {
                piv = r;
            }
        }
        if a[piv][c].abs() < 1e-10 {
            return None;
        }
        a.swap(c, piv);
        for r in 0..n {
            if r == c {
                continue;
            }
            let f = a[r][c] / a[c][c];
            if f == 0.0 || f.is_nan() {
                continue;
            }
            let pivot_row = a[c];
            for (k, v) in a[r].iter_mut().enumerate().skip(c) {
                *v -= f * pivot_row[k];
            }
        }
    }
    let mut h = [0.0; 9];
    for i in 0..n {
        h[i] = a[i][n] / a[i][i];
    }
    h[8] = 1.0;
    Some(h)
}

pub fn apply_h(h: &Homography, p: Pt) -> Pt {
    let w = h[6] * p.x + h[7] * p.y + h[8];
    Pt {
        x: (h[0] * p.x + h[1] * p.y + h[2]) / w,
        y: (h[3] * p.x + h[4] * p.y + h[5]) / w,
    }
}

// ---- Pixels ----------------------------------------------------------------

/// A photo's grey levels, one per pixel.
pub struct Gray {
    pub w: usize,
    pub h: usize,
    pub g: Vec<f32>,
}

impl Gray {
    pub fn from_rgba(width: usize, height: usize, data: &[u8]) -> Gray {
        let n = width * height;
        let mut g = vec![0f32; n];
        for (i, px) in data.as_chunks::<4>().0.iter().take(n).enumerate() {
            g[i] = (0.299 * px[0] as f64 + 0.587 * px[1] as f64 + 0.114 * px[2] as f64) as f32;
        }
        Gray {
            w: width,
            h: height,
            g,
        }
    }

    #[inline]
    fn at(&self, x: usize, y: usize) -> f64 {
        self.g[y * self.w + x] as f64
    }

    /// Bilinear sample; off the photo counts as white paper.
    pub fn sample(&self, x: f64, y: f64) -> f64 {
        if x.is_nan() || y.is_nan() {
            return f64::NAN;
        }
        let (w, h) = (self.w as f64, self.h as f64);
        if x < 0.0 || y < 0.0 || x > w - 1.0 || y > h - 1.0 {
            return 255.0;
        }
        let x0 = x.floor();
        let y0 = y.floor();
        let x1 = js::min(w - 1.0, x0 + 1.0);
        let y1 = js::min(h - 1.0, y0 + 1.0);
        let fx = x - x0;
        let fy = y - y0;
        let (x0, y0, x1, y1) = (x0 as usize, y0 as usize, x1 as usize, y1 as usize);
        let a = self.at(x0, y0) * (1.0 - fx) + self.at(x1, y0) * fx;
        let b = self.at(x0, y1) * (1.0 - fx) + self.at(x1, y1) * fx;
        a * (1.0 - fy) + b * fy
    }
}

// ---- Finding the corner squares ---------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Blob {
    pub x: f64,
    pub y: f64,
    pub area: f64,
}

/// Solid, roughly square dark blobs: the corner squares and a few look-alikes.
pub fn find_square_blobs(gray: &Gray) -> Vec<Blob> {
    let (w, h) = (gray.w, gray.h);
    let g = &gray.g;
    let l = w.max(h) as f64;
    // Local mean through an integral image, so shadows across the page don't matter.
    let w1 = w + 1;
    let mut integ = vec![0f64; w1 * (h + 1)];
    for y in 0..h {
        let mut row = 0f64;
        for x in 0..w {
            row += g[y * w + x] as f64;
            integ[(y + 1) * w1 + x + 1] = integ[y * w1 + x + 1] + row;
        }
    }
    let r = js::max(8.0, js::round(l / 14.0)) as usize;
    let mut dark = vec![false; w * h];
    for y in 0..h {
        let y0 = y.saturating_sub(r);
        let y1 = (y + r + 1).min(h);
        for x in 0..w {
            let x0 = x.saturating_sub(r);
            let x1 = (x + r + 1).min(w);
            let sum = integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0]
                + integ[y0 * w1 + x0];
            let mean = sum / ((x1 - x0) * (y1 - y0)) as f64;
            let v = g[y * w + x] as f64;
            if v < mean * 0.7 && v < 150.0 {
                dark[y * w + x] = true;
            }
        }
    }

    let min_side = l * 0.012;
    let max_side = l * 0.16;
    let mut seen = vec![false; w * h];
    let mut stack: Vec<usize> = Vec::new();
    let mut order: Vec<usize> = Vec::new();
    let mut blobs = Vec::new();

    for start in 0..w * h {
        if !dark[start] || seen[start] {
            continue;
        }
        stack.clear();
        order.clear();
        stack.push(start);
        seen[start] = true;
        let (mut sx, mut sy) = (0f64, 0f64);
        let (mut min_x, mut max_x, mut min_y, mut max_y) = (w, 0, h, 0);
        while let Some(p) = stack.pop() {
            order.push(p);
            let px = p % w;
            let py = p / w;
            sx += px as f64;
            sy += py as f64;
            min_x = min_x.min(px);
            max_x = max_x.max(px);
            min_y = min_y.min(py);
            max_y = max_y.max(py);
            let mut visit = |q: usize| {
                if dark[q] && !seen[q] {
                    seen[q] = true;
                    stack.push(q);
                }
            };
            if px > 0 {
                visit(p - 1);
            }
            if px < w - 1 {
                visit(p + 1);
            }
            if py > 0 {
                visit(p - w);
            }
            if py < h - 1 {
                visit(p + w);
            }
        }
        let bw = (max_x - min_x + 1) as f64;
        let bh = (max_y - min_y + 1) as f64;
        if bw < min_side || bh < min_side || bw > max_side || bh > max_side {
            continue;
        }
        if min_x == 0 || min_y == 0 || max_x == w - 1 || max_y == h - 1 {
            continue;
        }
        let n = order.len() as f64;
        let cx = sx / n;
        let cy = sy / n;
        let mut max_d2 = 0f64;
        for &p in &order {
            let dx = (p % w) as f64 - cx;
            let dy = (p / w) as f64 - cy;
            let d2 = dx * dx + dy * dy;
            if d2 > max_d2 {
                max_d2 = d2;
            }
        }
        // A filled square has area = 2 × (centre-to-corner distance)². A filled
        // disc has π, and rings, letters and pen strokes have far less.
        let k = n / js::max(1.0, max_d2);
        #[allow(clippy::manual_range_contains)] // the same test, NaN included, as omr.ts
        if k < 1.5 || k > 2.7 {
            continue;
        }
        blobs.push(Blob {
            x: cx + 0.5,
            y: cy + 0.5,
            area: n,
        });
    }
    blobs
}

fn is_convex_quad(q: &[Blob; 4]) -> bool {
    let mut sign = 0.0;
    for i in 0..4 {
        let a = q[i];
        let b = q[(i + 1) % 4];
        let c = q[(i + 2) % 4];
        let cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        if cross.abs() < 1e-6 {
            return false;
        }
        let s = js::sign(cross);
        if sign != 0.0 && s != sign {
            return false;
        }
        sign = s;
    }
    true
}

// ---- The code strip --------------------------------------------------------

fn cell_mean(g: &Gray, h: &Homography, c: Pt, half: f64) -> f64 {
    let mut s = 0.0;
    let mut n = 0.0;
    for dy in -1..=1 {
        for dx in -1..=1 {
            let p = apply_h(
                h,
                Pt {
                    x: c.x + dx as f64 * half,
                    y: c.y + dy as f64 * half,
                },
            );
            s += g.sample(p.x, p.y);
            n += 1.0;
        }
    }
    s / n
}

fn read_strip(g: &Gray, h: &Homography) -> Option<Code> {
    let means: Vec<f64> = (0..STRIP_CELLS)
        .map(|i| cell_mean(g, h, strip_cell_centre(i), STRIP_CELL * 0.22))
        .collect();
    // Paper: a line just above the strip. Ink: the middle of the corner squares.
    let mut paper = Vec::new();
    let mut x = STRIP_X;
    while x <= STRIP_X + STRIP_CELLS as f64 * STRIP_CELL {
        let p = apply_h(
            h,
            Pt {
                x,
                y: STRIP_Y - 2.2,
            },
        );
        paper.push(g.sample(p.x, p.y));
        x += 2.0;
    }
    paper.sort_by(|a, b| js::cmp_num(*a, *b));
    let white = paper[(paper.len() as f64 * 0.8).floor() as usize];
    let black = MARKER_CENTRES
        .iter()
        .fold(0.0, |s, c| s + cell_mean(g, h, *c, MARKER * 0.2))
        / MARKER_CENTRES.len() as f64;
    if white - black < 50.0 {
        return None;
    }
    let mid = (white + black) / 2.0;
    let margin = (white - black) * 0.15;
    let mut cells = Vec::with_capacity(STRIP_CELLS);
    for m in means {
        if (m - mid).abs() < margin {
            return None;
        }
        cells.push(m < mid);
    }
    decode_strip(&cells)
}

// ---- Bubbles ---------------------------------------------------------------

fn bubble_darkness(g: &Gray, h: &Homography, b: &LayoutBubble) -> f64 {
    let mut inner_sum = 0.0;
    let mut inner_n = 0usize;
    let steps = 4i32;
    let r_in = b.r * 0.6;
    for iy in -steps..=steps {
        for ix in -steps..=steps {
            let dx = (ix as f64 / steps as f64) * r_in;
            let dy = (iy as f64 / steps as f64) * r_in;
            if dx * dx + dy * dy > r_in * r_in {
                continue;
            }
            let p = apply_h(
                h,
                Pt {
                    x: b.cx + dx,
                    y: b.cy + dy,
                },
            );
            inner_sum += g.sample(p.x, p.y);
            inner_n += 1;
        }
    }
    let mut ring = Vec::with_capacity(32);
    for k in [1.3, 1.55] {
        for a in 0..16 {
            let t = (a as f64 / 16.0) * PI * 2.0;
            let p = apply_h(
                h,
                Pt {
                    x: b.cx + t.cos() * b.r * k,
                    y: b.cy + t.sin() * b.r * k,
                },
            );
            ring.push(g.sample(p.x, p.y));
        }
    }
    ring.sort_by(|a, b| js::cmp_num(*a, *b));
    let white = js::max(40.0, ring[(ring.len() as f64 * 0.85).floor() as usize]);
    let mean = inner_sum / inner_n as f64;
    js::max(0.0, js::min(1.0, (white - mean) / white))
}

/// Decide one item from how dark each option is (after the empty level is removed).
pub fn decide_bubbles(letters: &[char], v: &[f64]) -> (String, &'static str) {
    let mut idx: Vec<usize> = (0..v.len()).collect();
    idx.sort_by(|&a, &b| js::cmp_num(v[b], v[a]));
    let top = v[idx[0]];
    let second = if idx.len() > 1 { v[idx[1]] } else { 0.0 };
    let strong: Vec<usize> = idx.iter().copied().filter(|&i| v[i] >= FILL).collect();

    if strong.is_empty() {
        if top >= FAINT && top - second >= FAINT * 0.8 {
            return (letters[idx[0]].to_string(), "unclear");
        }
        if top >= FAINT {
            return (String::new(), "unclear");
        }
        return (String::new(), "");
    }
    if strong.len() == 1 {
        // A second bubble with a visible mark is usually a poor erasure: keep
        // the dark one, and ask the teacher to look.
        if second >= FAINT && second >= js::min(top * 0.55, ERASURE) {
            return (letters[idx[0]].to_string(), "unclear");
        }
        return (letters[idx[0]].to_string(), "");
    }
    // Two or more shaded. If one is far darker, the rest are likely erasures.
    if second < top * 0.5 {
        return (letters[idx[0]].to_string(), "unclear");
    }
    let mut marked = strong;
    marked.sort_unstable();
    let joined: Vec<String> = marked.iter().map(|&i| letters[i].to_string()).collect();
    (joined.join(","), "multi")
}

// ---- Putting it together ---------------------------------------------------

pub fn read_sheet(
    width: usize,
    height: usize,
    rgba: &[u8],
    exam: &Exam,
) -> Result<OmrRead, OmrFailure> {
    let g = Gray::from_rgba(width, height, rgba);
    read_gray(&g, exam)
}

pub fn read_gray(g: &Gray, exam: &Exam) -> Result<OmrRead, OmrFailure> {
    let layout = layout_sheet(exam);
    let blobs = find_square_blobs(g);
    if blobs.len() < 4 {
        return Err(OmrFailure::NoCorners);
    }

    // The best few blobs toward each corner of the photo.
    let dirs: [fn(&Blob) -> f64; 4] = [
        |b| -(b.x + b.y), // top left
        |b| b.x - b.y,    // top right
        |b| b.x + b.y,    // bottom right
        |b| b.y - b.x,    // bottom left
    ];
    let picks: Vec<Vec<usize>> = dirs
        .iter()
        .map(|f| {
            let mut ids: Vec<usize> = (0..blobs.len()).collect();
            ids.sort_by(|&a, &b| js::cmp_num(f(&blobs[b]), f(&blobs[a])));
            ids.truncate(3);
            ids
        })
        .collect();

    let mut matched: Option<(Homography, Code)> = None;
    let mut other: Option<(Homography, Code)> = None;
    let l = g.w.max(g.h) as f64;

    'search: for rank in 0..=9 {
        for a in 0..3 {
            for b in 0..3 {
                for c in 0..3 {
                    for d in 0..3 {
                        if a + b + c + d != rank {
                            continue;
                        }
                        let ids = [
                            picks[0].get(a),
                            picks[1].get(b),
                            picks[2].get(c),
                            picks[3].get(d),
                        ];
                        if ids.iter().any(Option::is_none) {
                            continue;
                        }
                        let ids: [usize; 4] = ids.map(|i| *i.unwrap());
                        let distinct = (0..4).all(|i| (i + 1..4).all(|j| ids[i] != ids[j]));
                        if !distinct {
                            continue;
                        }
                        let quad = ids.map(|i| blobs[i]);
                        if !is_convex_quad(&quad) {
                            continue;
                        }
                        let areas = quad.map(|q| q.area);
                        let amax = areas.iter().copied().fold(f64::NEG_INFINITY, js::max);
                        let amin = areas.iter().copied().fold(f64::INFINITY, js::min);
                        if amax > amin * 4.0 {
                            continue;
                        }
                        let min_side = (0..4)
                            .map(|i| {
                                let (p, q) = (quad[i], quad[(i + 1) % 4]);
                                js::hypot(p.x - q.x, p.y - q.y)
                            })
                            .fold(f64::INFINITY, js::min);
                        if min_side < l * 0.2 {
                            continue;
                        }

                        for r in 0..4 {
                            let dst: [Pt; 4] = std::array::from_fn(|k| {
                                let q = quad[(k + r) % 4];
                                Pt { x: q.x, y: q.y }
                            });
                            let Some(hm) = solve_homography(&MARKER_CENTRES, &dst) else {
                                continue;
                            };
                            // The corner squares must be about the size the perspective predicts.
                            let side_px = js::hypot(dst[1].x - dst[0].x, dst[1].y - dst[0].y);
                            let predicted = (side_px / (FRAME_W - MARKER)) * MARKER;
                            let actual = quad[r % 4].area.sqrt();
                            if actual < predicted * 0.5 || actual > predicted * 1.8 {
                                continue;
                            }
                            let Some(code) = read_strip(g, &hm) else {
                                continue;
                            };
                            if code.exam_bits == layout.exam_bits {
                                matched = Some((hm, code));
                                break 'search;
                            }
                            if other.is_none() {
                                other = Some((hm, code));
                            }
                        }
                    }
                }
            }
        }
    }

    let Some((hm, code)) = matched else {
        return Err(if other.is_some() {
            OmrFailure::OtherExam
        } else {
            OmrFailure::NoCode
        });
    };
    if code.layout_bits != layout.layout_bits {
        return Err(OmrFailure::OldKey);
    }
    let page_count = layout.pages.len();
    let Some(layout_page) = layout.pages.into_iter().nth(code.page as usize) else {
        return Err(OmrFailure::BadPage);
    };

    let raw: Vec<f64> = layout_page
        .bubbles
        .iter()
        .map(|b| bubble_darkness(g, &hm, b))
        .collect();
    // The empty-bubble level: most bubbles on a page are empty (at most half
    // are shaded, on an all true/false page), so the 25th percentile is an
    // empty one.
    let mut sorted = raw.clone();
    sorted.sort_by(|a, b| js::cmp_num(*a, *b));
    let base = if sorted.is_empty() {
        0.0
    } else {
        sorted[((sorted.len() - 1) as f64 * 0.25).floor() as usize]
    };

    // Items in the order they first appear, as a JavaScript Map keeps them.
    let mut by_item: Vec<(usize, Vec<char>, Vec<f64>)> = Vec::new();
    for (i, b) in layout_page.bubbles.iter().enumerate() {
        let v = js::max(0.0, raw[i] - base);
        match by_item.iter_mut().find(|e| e.0 == b.item) {
            Some(e) => {
                e.1.push(b.letter);
                e.2.push(v);
            }
            None => by_item.push((b.item, vec![b.letter], vec![v])),
        }
    }
    let mut answers: Vec<OmrAnswer> = by_item
        .into_iter()
        .map(|(item, letters, v)| {
            let (ans, flag) = decide_bubbles(&letters, &v);
            OmrAnswer {
                item,
                ans,
                flag,
                darkness: v,
            }
        })
        .collect();
    answers.sort_by_key(|a| a.item);

    Ok(OmrRead {
        page: code.page,
        page_count,
        layout_page,
        h: hm.to_vec(),
        answers,
    })
}

/// Cut a box out of the photo and straighten it, at `scale` pixels per mm.
/// Returns (width, height, RGBA pixels).
pub fn warp_rect(
    width: usize,
    height: usize,
    data: &[u8],
    hm: &Homography,
    rect: MmRect,
    scale: f64,
) -> (usize, usize, Vec<u8>) {
    let ow = js::max(1.0, js::round(rect.w * scale)) as usize;
    let oh = js::max(1.0, js::round(rect.h * scale)) as usize;
    let mut out = vec![0u8; ow * oh * 4];
    let (w, h) = (width as f64, height as f64);
    for v in 0..oh {
        for u in 0..ow {
            let p = apply_h(
                hm,
                Pt {
                    x: rect.x + (u as f64 + 0.5) / scale,
                    y: rect.y + (v as f64 + 0.5) / scale,
                },
            );
            let o = (v * ow + u) * 4;
            let x = js::min(w - 1.0, js::max(0.0, p.x));
            let y = js::min(h - 1.0, js::max(0.0, p.y));
            if x.is_nan() || y.is_nan() {
                out[o + 3] = 255;
                continue;
            }
            let x0 = x.floor();
            let y0 = y.floor();
            let x1 = js::min(w - 1.0, x0 + 1.0) as usize;
            let y1 = js::min(h - 1.0, y0 + 1.0) as usize;
            let fx = x - x0;
            let fy = y - y0;
            let (x0, y0) = (x0 as usize, y0 as usize);
            for ch in 0..3 {
                let px = |xx: usize, yy: usize| data[(yy * width + xx) * 4 + ch] as f64;
                let a = px(x0, y0) * (1.0 - fx) + px(x1, y0) * fx;
                let b = px(x0, y1) * (1.0 - fx) + px(x1, y1) * fx;
                out[o + ch] = js::clamp_u8(a * (1.0 - fy) + b * fy);
            }
            out[o + 3] = 255;
        }
    }
    (ow, oh, out)
}
