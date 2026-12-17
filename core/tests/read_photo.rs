//! Reads made-up photos of a printed sheet, the same ones the TypeScript tests
//! use (frontend/src/core/__tests__/omr.test.ts): tilted, upside down,
//! sideways, steep, with uneven light and sensor noise.

use std::collections::HashMap;
use tsek_core::js;
use tsek_core::layout::{
    layout_sheet, strip_cell_centre, LayoutPage, Pt, FRAME_H, FRAME_W, MARKER, MARKER_CENTRES,
    STRIP_CELL,
};
use tsek_core::omr::{apply_h, read_sheet, solve_homography, warp_rect, OmrFailure};
use tsek_core::types::{Exam, ExamItem};

struct Shade {
    letters: Vec<char>,
    ink: f64,
}

fn shade(letters: &str) -> Shade {
    Shade {
        letters: letters.chars().collect(),
        ink: 70.0,
    }
}

/// The same Lehmer generator the TypeScript test uses.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f64 {
        self.0 = (self.0 * 16807) % 2147483647;
        self.0 as f64 / 2147483647.0
    }
}

fn paper_at(page: &LayoutPage, shades: &HashMap<usize, Shade>, x: f64, y: f64) -> f64 {
    let m = 12.0;
    if x < -m || y < -m || x > FRAME_W + m || y > FRAME_H + m {
        return -1.0;
    }
    for c in MARKER_CENTRES {
        if (x - c.x).abs() <= MARKER / 2.0 && (y - c.y).abs() <= MARKER / 2.0 {
            return 25.0;
        }
    }
    for (i, on) in page.strip.iter().enumerate() {
        if !on {
            continue;
        }
        let c = strip_cell_centre(i);
        if (x - c.x).abs() <= STRIP_CELL / 2.0 && (y - c.y).abs() <= STRIP_CELL / 2.0 {
            return 25.0;
        }
    }
    for b in &page.bubbles {
        let d = js::hypot(x - b.cx, y - b.cy);
        if d > b.r + 0.2 {
            continue;
        }
        if let Some(s) = shades.get(&b.item) {
            if s.letters.contains(&b.letter) && d < b.r * 0.95 {
                return s.ink;
            }
        }
        if (d - b.r).abs() < 0.16 {
            return 40.0;
        }
        if d < 0.9 && (x - b.cx).abs() < 0.5 {
            return 170.0;
        }
        return 238.0;
    }
    for f in &page.fields {
        let r = f.rect;
        let inside = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
        let edge = (y - (r.y + r.h)).abs() < 0.18
            || (f.kind != "item"
                && ((y - r.y).abs() < 0.18
                    || (x - r.x).abs() < 0.18
                    || (x - (r.x + r.w)).abs() < 0.18));
        if inside && edge {
            return 40.0;
        }
    }
    if y > 1.0 && y < 6.0 && x > 15.0 && x < 90.0 {
        return if ((x * 3.0) as i64) % 2 != 0 {
            40.0
        } else {
            238.0
        };
    }
    238.0
}

struct Photo {
    w: usize,
    h: usize,
    data: Vec<u8>,
}

fn photo(
    page: &LayoutPage,
    shades: &HashMap<usize, Shade>,
    w: usize,
    h: usize,
    corners: [Pt; 4],
    noise: f64,
) -> Photo {
    let frame = [
        Pt { x: 0.0, y: 0.0 },
        Pt { x: FRAME_W, y: 0.0 },
        Pt {
            x: FRAME_W,
            y: FRAME_H,
        },
        Pt { x: 0.0, y: FRAME_H },
    ];
    let inv = solve_homography(&corners, &frame).unwrap();
    let mut rng = Rng(1);
    let mut data = vec![0u8; w * h * 4];
    for py in 0..h {
        for px in 0..w {
            let p = apply_h(
                &inv,
                Pt {
                    x: px as f64 + 0.5,
                    y: py as f64 + 0.5,
                },
            );
            let mut v = paper_at(page, shades, p.x, p.y);
            if v < 0.0 {
                v = 95.0;
            }
            v = v * (1.0 - 0.18 * (px as f64 / w as f64) * (py as f64 / h as f64))
                + (rng.next() - 0.5) * noise;
            let i = (py * w + px) * 4;
            let g = js::clamp_u8(v);
            data[i] = g;
            data[i + 1] = g;
            data[i + 2] = g;
            data[i + 3] = 255;
        }
    }
    Photo { w, h, data }
}

fn pt(x: f64, y: f64) -> Pt {
    Pt { x, y }
}

const BASE: [Pt; 4] = [
    Pt { x: 110.0, y: 130.0 },
    Pt { x: 800.0, y: 110.0 },
    Pt {
        x: 830.0,
        y: 1100.0,
    },
    Pt { x: 80.0, y: 1080.0 },
];

fn exam() -> Exam {
    let mc = |k: &str, o: f64| {
        let mut it = ExamItem::new("mc", k);
        it.opts = o;
        it
    };
    let tf = |k: &str| ExamItem::new("tf", k);
    Exam::new(
        "e_test_sheet",
        vec![
            mc("B", 4.0),
            mc("C", 4.0),
            mc("A", 4.0),
            mc("D", 4.0),
            mc("B", 5.0),
            tf("T"),
            tf("F"),
            tf("T"),
            ExamItem::new("id", "xylem"),
            mc("A", 4.0),
            mc("C", 4.0),
            mc("D", 4.0),
        ],
    )
}

fn shades() -> HashMap<usize, Shade> {
    let mut m = HashMap::new();
    m.insert(0, shade("B"));
    m.insert(1, shade("C"));
    m.insert(2, shade("D"));
    m.insert(3, shade("AD"));
    m.insert(4, shade("E"));
    m.insert(5, shade("T"));
    m.insert(6, shade("T"));
    m.insert(
        7,
        Shade {
            letters: vec!['F'],
            ink: 120.0,
        },
    );
    m.insert(10, shade("C"));
    m.insert(11, shade("D"));
    m
}

fn expected() -> Vec<(usize, String, &'static str)> {
    [
        (0, "B", ""),
        (1, "C", ""),
        (2, "D", ""),
        (3, "A,D", "multi"),
        (4, "E", ""),
        (5, "T", ""),
        (6, "T", ""),
        (7, "F", ""),
        (9, "", ""),
        (10, "C", ""),
        (11, "D", ""),
    ]
    .into_iter()
    .map(|(i, a, f)| (i, a.to_string(), f))
    .collect()
}

fn answers(p: &Photo, ex: &Exam) -> Vec<(usize, String, &'static str)> {
    let r = read_sheet(p.w, p.h, &p.data, ex).unwrap_or_else(|e| panic!("read failed: {e:?}"));
    r.answers
        .into_iter()
        .map(|a| (a.item, a.ans, a.flag))
        .collect()
}

#[test]
fn reads_a_tilted_photo_with_uneven_light() {
    let ex = exam();
    let page = &layout_sheet(&ex).pages[0];
    let p = photo(page, &shades(), 900, 1200, BASE, 12.0);
    assert_eq!(answers(&p, &ex), expected());
}

#[test]
fn reads_upside_down_and_sideways() {
    let ex = exam();
    let page = &layout_sheet(&ex).pages[0];
    let flipped = std::array::from_fn(|k| BASE[(k + 2) % 4]);
    assert_eq!(
        answers(&photo(page, &shades(), 900, 1200, flipped, 12.0), &ex),
        expected()
    );
    let side = [
        pt(1090.0, 70.0),
        pt(1110.0, 830.0),
        pt(80.0, 850.0),
        pt(110.0, 90.0),
    ];
    assert_eq!(
        answers(&photo(page, &shades(), 1200, 900, side, 12.0), &ex),
        expected()
    );
}

#[test]
fn reads_a_steep_photo_that_fills_the_frame() {
    let ex = exam();
    let page = &layout_sheet(&ex).pages[0];
    let steep = [
        pt(150.0, 60.0),
        pt(760.0, 90.0),
        pt(880.0, 1170.0),
        pt(20.0, 1150.0),
    ];
    assert_eq!(
        answers(&photo(page, &shades(), 900, 1200, steep, 20.0), &ex),
        expected()
    );
}

#[test]
fn names_another_exam_or_an_older_key() {
    let ex = exam();
    let page = &layout_sheet(&ex).pages[0];
    let p = photo(page, &shades(), 900, 1200, BASE, 12.0);
    let other = Exam {
        id: "e_some_other_exam".into(),
        ..ex.clone()
    };
    assert_eq!(
        read_sheet(p.w, p.h, &p.data, &other).unwrap_err(),
        OmrFailure::OtherExam
    );
    let mut longer = ex.clone();
    longer.items.push(ExamItem::new("mc", "A"));
    assert_eq!(
        read_sheet(p.w, p.h, &p.data, &longer).unwrap_err(),
        OmrFailure::OldKey
    );
}

#[test]
fn says_when_there_is_no_sheet() {
    let data = vec![200u8; 600 * 800 * 4];
    assert!(read_sheet(600, 800, &data, &exam()).is_err());
}

#[test]
fn reads_page_two_of_a_long_exam() {
    let items = (0..130)
        .map(|i| ExamItem::new("mc", &"ABCD"[i % 4..i % 4 + 1]))
        .collect();
    let ex = Exam::new("e_test_sheet", items);
    let page = layout_sheet(&ex).pages[1].clone();
    let sh: HashMap<usize, Shade> = page
        .items
        .iter()
        .map(|&i| (i, shade(&"ABCD"[i % 4..i % 4 + 1])))
        .collect();
    let p = photo(&page, &sh, 900, 1200, BASE, 12.0);
    let r = read_sheet(p.w, p.h, &p.data, &ex).unwrap();
    assert_eq!(r.page, 1);
    assert!(r
        .answers
        .iter()
        .all(|a| a.ans == "ABCD"[a.item % 4..a.item % 4 + 1] && a.flag.is_empty()));
}

#[test]
fn cuts_out_a_written_box_straightened() {
    let ex = exam();
    let page = &layout_sheet(&ex).pages[0];
    let p = photo(page, &shades(), 900, 1200, BASE, 12.0);
    let r = read_sheet(p.w, p.h, &p.data, &ex).unwrap();
    let field = r
        .layout_page
        .fields
        .iter()
        .find(|f| f.kind == "item")
        .unwrap();
    let hm: [f64; 9] = r.h.clone().try_into().unwrap();
    let (w, h, px) = warp_rect(p.w, p.h, &p.data, &hm, field.rect, 5.0);
    assert_eq!(w as f64, js::round(field.rect.w * 5.0));
    assert_eq!(h as f64, js::round(field.rect.h * 5.0));
    assert_eq!(px.len(), w * h * 4);
}
