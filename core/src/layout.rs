//! Geometry of the printed Tsek answer sheet, in millimetres.
//! A line-for-line port of `frontend/src/core/sheetLayout.ts`.
//!
//! The sheet is drawn from this layout and read back from a photo with the
//! same layout, so a bubble is always where the reader looks for it. Every
//! position is measured from the top-left corner of the frame: the box whose
//! four corners hold the solid corner squares.

use crate::js;
use crate::scoring::{enum_keys, LET};
use crate::types::{Exam, ExamItem};
use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Pt {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct MmRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LayoutBubble {
    pub item: usize,
    pub letter: char,
    pub cx: f64,
    pub cy: f64,
    pub r: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LayoutLabel {
    pub text: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LayoutField {
    /// 'name', 'section', 'date', 'score' or 'item'.
    pub kind: &'static str,
    pub label: String,
    pub rect: MmRect,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sub: Option<usize>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutEssay {
    pub item: usize,
    pub text_rect: MmRect,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LayoutPage {
    pub index: usize,
    pub items: Vec<usize>,
    pub bubbles: Vec<LayoutBubble>,
    pub labels: Vec<LayoutLabel>,
    pub fields: Vec<LayoutField>,
    pub essays: Vec<LayoutEssay>,
    pub strip: Vec<bool>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SheetLayout {
    pub exam_bits: u32,
    pub layout_bits: u32,
    pub pages: Vec<LayoutPage>,
    pub overflow: bool,
}

// ---- Fixed geometry --------------------------------------------------------

/// The frame fits A4 and short bond (US Letter) with 12 mm margins.
pub const FRAME_W: f64 = 182.0;
pub const FRAME_H: f64 = 254.0;
/// Side of each solid corner square.
pub const MARKER: f64 = 9.0;
/// Top left, top right, bottom right, bottom left.
pub const MARKER_CENTRES: [Pt; 4] = [
    Pt {
        x: MARKER / 2.0,
        y: MARKER / 2.0,
    },
    Pt {
        x: FRAME_W - MARKER / 2.0,
        y: MARKER / 2.0,
    },
    Pt {
        x: FRAME_W - MARKER / 2.0,
        y: FRAME_H - MARKER / 2.0,
    },
    Pt {
        x: MARKER / 2.0,
        y: FRAME_H - MARKER / 2.0,
    },
];

pub const BUBBLE_R: f64 = 2.6;
pub const BUBBLE_PITCH: f64 = 6.6;
const NUM_W: f64 = 8.0;
const ROW_H: f64 = 7.5;
const BLOCK_GAP: f64 = 4.0;
const ITEMS_TOP: f64 = 50.0;
const ITEMS_BOTTOM: f64 = FRAME_H - 17.0;
pub const FOOTER_Y: f64 = FRAME_H - 15.0;

pub const STRIP_CELL: f64 = 4.0;
/// Top of the strip cells; centred on the bottom markers.
pub const STRIP_Y: f64 = FRAME_H - MARKER / 2.0 - 2.0;
const STRIP_START: [bool; 3] = [true, true, false];
const STRIP_STOP: [bool; 3] = [false, true, true];
const EXAM_BITS: usize = 12;
const LAYOUT_BITS: usize = 8;
const PAGE_BITS: usize = 2;
const CHECK_BITS: usize = 4;
pub const STRIP_CELLS: usize =
    STRIP_START.len() + EXAM_BITS + LAYOUT_BITS + PAGE_BITS + CHECK_BITS + STRIP_STOP.len();
pub const STRIP_X: f64 = (FRAME_W - STRIP_CELLS as f64 * STRIP_CELL) / 2.0;
pub const MAX_PAGES: usize = 1 << PAGE_BITS;

pub const HEADER_NAME: MmRect = MmRect {
    x: 0.0,
    y: 17.0,
    w: 120.0,
    h: 10.0,
};
pub const HEADER_SECTION: MmRect = MmRect {
    x: 0.0,
    y: 29.0,
    w: 84.0,
    h: 10.0,
};
pub const HEADER_DATE: MmRect = MmRect {
    x: 88.0,
    y: 29.0,
    w: 32.0,
    h: 10.0,
};
pub const HEADER_SCORE: MmRect = MmRect {
    x: 124.0,
    y: 17.0,
    w: 58.0,
    h: 22.0,
};

// ---- Codes -----------------------------------------------------------------

/// FNV-1a over UTF-16 units, as `charCodeAt` gives them.
fn fnv1a(s: &str) -> u32 {
    let mut h: u32 = 0x811c_9dc5;
    for u in s.encode_utf16() {
        h ^= u as u32;
        h = h.wrapping_mul(0x0100_0193);
    }
    h
}

fn mc_opts(it: &ExamItem) -> f64 {
    js::min(LET.len() as f64, js::max(2.0, js::or(it.opts, 4.0)))
}

fn enum_lines(it: &ExamItem) -> f64 {
    js::max(
        1.0,
        js::or(it.need, js::or(enum_keys(&it.key).len() as f64, 3.0)),
    )
}

/// Anything that moves a bubble or a box changes this signature.
pub fn layout_signature(ex: &Exam) -> String {
    ex.items
        .iter()
        .map(|it| {
            if it.is("mc") {
                format!("m{}", js::num_str(mc_opts(it)))
            } else if it.is("enum") {
                format!("e{}", js::num_str(enum_lines(it)))
            } else {
                // `it.type[0]`: the first UTF-16 unit, or nothing.
                it.kind
                    .encode_utf16()
                    .next()
                    .map(|u| String::from_utf16_lossy(&[u]))
                    .unwrap_or_default()
            }
        })
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Code {
    pub exam_bits: u32,
    pub layout_bits: u32,
    pub page: u32,
}

pub fn exam_code(ex: &Exam) -> (u32, u32) {
    (
        fnv1a(&ex.id) & ((1 << EXAM_BITS) - 1),
        fnv1a(&layout_signature(ex)) & ((1 << LAYOUT_BITS) - 1),
    )
}

fn to_bits(value: u32, n: usize) -> impl Iterator<Item = bool> {
    (0..n).map(move |i| (value >> (n - 1 - i)) & 1 == 1)
}

fn from_bits(bits: &[bool]) -> u32 {
    bits.iter().fold(0, |v, b| (v << 1) | u32::from(*b))
}

fn checksum(data: &[bool]) -> u32 {
    let mut s = 0u32;
    for (i, b) in data.iter().enumerate() {
        if *b {
            s += (i % 7) as u32 + 1 + 3 * (i % 3) as u32;
        }
    }
    s & ((1 << CHECK_BITS) - 1)
}

pub fn encode_strip(exam_bits: u32, layout_bits: u32, page: u32) -> Vec<bool> {
    let data: Vec<bool> = to_bits(exam_bits, EXAM_BITS)
        .chain(to_bits(layout_bits, LAYOUT_BITS))
        .chain(to_bits(page, PAGE_BITS))
        .collect();
    let mut cells = STRIP_START.to_vec();
    cells.extend(&data);
    cells.extend(to_bits(checksum(&data), CHECK_BITS));
    cells.extend(STRIP_STOP);
    cells
}

pub fn decode_strip(cells: &[bool]) -> Option<Code> {
    if cells.len() != STRIP_CELLS {
        return None;
    }
    let s = STRIP_START.len();
    if cells[..s] != STRIP_START || cells[STRIP_CELLS - STRIP_STOP.len()..] != STRIP_STOP {
        return None;
    }
    let n_data = EXAM_BITS + LAYOUT_BITS + PAGE_BITS;
    let data = &cells[s..s + n_data];
    let check = from_bits(&cells[s + n_data..s + n_data + CHECK_BITS]);
    if check != checksum(data) {
        return None;
    }
    Some(Code {
        exam_bits: from_bits(&data[..EXAM_BITS]),
        layout_bits: from_bits(&data[EXAM_BITS..EXAM_BITS + LAYOUT_BITS]),
        page: from_bits(&data[EXAM_BITS + LAYOUT_BITS..]),
    })
}

pub fn strip_cell_centre(i: usize) -> Pt {
    Pt {
        x: STRIP_X + i as f64 * STRIP_CELL + STRIP_CELL / 2.0,
        y: STRIP_Y + STRIP_CELL / 2.0,
    }
}

// ---- Layout ----------------------------------------------------------------

fn new_page(index: usize) -> LayoutPage {
    let field = |kind, label: &str, rect| LayoutField {
        kind,
        label: label.into(),
        rect,
        item: None,
        sub: None,
    };
    LayoutPage {
        index,
        items: Vec::new(),
        bubbles: Vec::new(),
        labels: Vec::new(),
        fields: vec![
            field("name", "Name", HEADER_NAME),
            field("section", "Grade and section", HEADER_SECTION),
            field("date", "Date", HEADER_DATE),
            field("score", "Score", HEADER_SCORE),
        ],
        essays: Vec::new(),
        strip: Vec::new(),
    }
}

fn bubble_letters(it: &ExamItem) -> Vec<char> {
    if it.is("tf") {
        vec!['T', 'F']
    } else {
        LET.chars()
            .take(js::slice_end(mc_opts(it), LET.len()))
            .collect()
    }
}

fn is_bubble(it: &ExamItem) -> bool {
    it.is("mc") || it.is("tf")
}

struct Cursor {
    pages: Vec<LayoutPage>,
    y: f64,
}

impl Cursor {
    fn page(&mut self) -> &mut LayoutPage {
        self.pages.last_mut().expect("there is always a page")
    }
    fn next_page(&mut self) {
        let n = self.pages.len();
        self.pages.push(new_page(n));
        self.y = ITEMS_TOP;
    }
    fn room(&self) -> f64 {
        ITEMS_BOTTOM - self.y
    }
    fn label(&mut self, item: usize, x: f64, y: f64) {
        self.page().labels.push(LayoutLabel {
            text: format!("{}.", item + 1),
            x,
            y,
        });
    }
}

pub fn layout_sheet(ex: &Exam) -> SheetLayout {
    let (exam_bits, layout_bits) = exam_code(ex);
    let mut c = Cursor {
        pages: vec![new_page(0)],
        y: ITEMS_TOP,
    };
    let items = &ex.items;
    let mut i = 0;
    while i < items.len() {
        let it = &items[i];

        if is_bubble(it) {
            // A run of bubble items, laid out down each column, then across.
            let mut j = i;
            while j < items.len() && is_bubble(&items[j]) {
                j += 1;
            }
            let run: Vec<usize> = (i..j).collect();
            let max_opts = run
                .iter()
                .map(|&k| bubble_letters(&items[k]).len())
                .max()
                .unwrap_or(0) as f64;
            let col_need = NUM_W + 1.0 + max_opts * BUBBLE_PITCH + 3.0;
            let cols = js::max(1.0, js::min(4.0, (FRAME_W / col_need).floor()));
            let col_w = FRAME_W / cols;

            let mut rest: &[usize] = &run;
            while !rest.is_empty() {
                let mut rows_fit = (c.room() / ROW_H).floor();
                if rows_fit < 1.0 {
                    c.next_page();
                    rows_fit = (c.room() / ROW_H).floor();
                }
                let rows = js::min(rows_fit, (rest.len() as f64 / cols).ceil());
                let take = ((rows * cols) as usize).min(rest.len());
                let (chunk, after) = rest.split_at(take);
                rest = after;
                let y = c.y;
                for (k, &item) in chunk.iter().enumerate() {
                    let col = (k as f64 / rows).floor();
                    let row = k as f64 % rows;
                    let x0 = col * col_w;
                    let cy = y + row * ROW_H + ROW_H / 2.0;
                    c.page().items.push(item);
                    c.label(item, x0 + NUM_W, cy);
                    for (b, letter) in bubble_letters(&items[item]).into_iter().enumerate() {
                        c.page().bubbles.push(LayoutBubble {
                            item,
                            letter,
                            cx: x0 + NUM_W + 1.0 + BUBBLE_R + 0.7 + b as f64 * BUBBLE_PITCH,
                            cy,
                            r: BUBBLE_R,
                        });
                    }
                }
                c.y += rows * ROW_H + BLOCK_GAP;
                if !rest.is_empty() {
                    c.next_page();
                }
            }
            i = j;
            continue;
        }

        if it.is("id") {
            // Identification answers sit two to a row.
            let pair: Vec<usize> = if i + 1 < items.len() && items[i + 1].is("id") {
                vec![i, i + 1]
            } else {
                vec![i]
            };
            let h = 9.0;
            if c.room() < h {
                c.next_page();
            }
            let y = c.y;
            for (k, &item) in pair.iter().enumerate() {
                let x0 = k as f64 * (FRAME_W / 2.0);
                c.page().items.push(item);
                c.label(item, x0 + NUM_W, y + h / 2.0);
                c.page().fields.push(LayoutField {
                    kind: "item",
                    label: String::new(),
                    rect: MmRect {
                        x: x0 + NUM_W + 2.0,
                        y,
                        w: FRAME_W / 2.0 - NUM_W - 6.0,
                        h: h - 1.0,
                    },
                    item: Some(item),
                    sub: None,
                });
            }
            c.y += h + BLOCK_GAP / 2.0;
            i += pair.len();
            continue;
        }

        if it.is("enum") {
            let k = enum_lines(it);
            let rows = (k / 2.0).ceil();
            let h = rows * 9.0;
            if c.room() < h {
                c.next_page();
            }
            let y = c.y;
            c.page().items.push(i);
            c.label(i, NUM_W, y + 4.5);
            let line_w = (FRAME_W - NUM_W - 4.0) / 2.0;
            let mut s = 0usize;
            while (s as f64) < k {
                let col = (s % 2) as f64;
                let row = (s / 2) as f64;
                let letter = char::from_u32(97 + s as u32).unwrap_or('?');
                c.page().fields.push(LayoutField {
                    kind: "item",
                    label: format!("{letter}."),
                    rect: MmRect {
                        x: NUM_W + 2.0 + col * line_w + 5.0,
                        y: y + row * 9.0,
                        w: line_w - 8.0,
                        h: 8.0,
                    },
                    item: Some(i),
                    sub: Some(s),
                });
                s += 1;
            }
            c.y += h + BLOCK_GAP;
            i += 1;
            continue;
        }

        // Essay: the question, then a box to write in.
        let h = 12.0 + 38.0;
        if c.room() < h {
            c.next_page();
        }
        let y = c.y;
        c.page().items.push(i);
        c.label(i, NUM_W, y + 3.0);
        c.page().essays.push(LayoutEssay {
            item: i,
            text_rect: MmRect {
                x: NUM_W + 2.0,
                y,
                w: FRAME_W - NUM_W - 2.0,
                h: 11.0,
            },
        });
        c.page().fields.push(LayoutField {
            kind: "item",
            label: String::new(),
            rect: MmRect {
                x: NUM_W + 2.0,
                y: y + 12.0,
                w: FRAME_W - NUM_W - 2.0,
                h: 38.0,
            },
            item: Some(i),
            sub: None,
        });
        c.y += h + BLOCK_GAP;
        i += 1;
    }

    let overflow = c.pages.len() > MAX_PAGES;
    for p in &mut c.pages {
        p.strip = encode_strip(exam_bits, layout_bits, (p.index % MAX_PAGES) as u32);
    }
    SheetLayout {
        exam_bits,
        layout_bits,
        pages: c.pages,
        overflow,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mc(key: &str) -> ExamItem {
        ExamItem::new("mc", key)
    }

    #[test]
    fn places_every_item_once_inside_the_frame_without_overlap() {
        let mut items: Vec<ExamItem> = (0..40).map(|_| mc("A")).collect();
        items.extend((0..10).map(|_| ExamItem::new("tf", "T")));
        items.extend((0..5).map(|_| ExamItem::new("id", "x")));
        let mut en = ExamItem::new("enum", "a, b, c");
        en.need = 3.0;
        items.push(en);
        let mut essay = ExamItem::new("essay", "");
        essay.pts = 5.0;
        items.push(essay);
        items.extend((0..8).map(|_| {
            let mut it = mc("A");
            it.opts = 6.0;
            it
        }));
        let ex = Exam::new("e_big", items);
        let layout = layout_sheet(&ex);
        let mut placed: Vec<usize> = layout.pages.iter().flat_map(|p| p.items.clone()).collect();
        placed.sort();
        placed.dedup();
        assert_eq!(placed.len(), ex.items.len());
        for p in &layout.pages {
            for b in &p.bubbles {
                assert!(b.cx - b.r >= 0.0);
                assert!(b.cx + b.r <= FRAME_W);
                assert!(b.cy + b.r < FRAME_H - 15.0);
            }
            for (i, a) in p.bubbles.iter().enumerate() {
                for b in &p.bubbles[i + 1..] {
                    assert!(js::hypot(a.cx - b.cx, a.cy - b.cy) > a.r + b.r);
                }
            }
        }
    }

    #[test]
    fn long_exams_split_and_the_strip_names_the_page() {
        let ex = Exam::new("e_long", (0..130).map(|_| mc("A")).collect());
        let layout = layout_sheet(&ex);
        assert_eq!(layout.pages.len(), 2);
        assert_eq!(
            decode_strip(&layout.pages[1].strip).map(|c| c.page),
            Some(1)
        );
    }

    #[test]
    fn strip_round_trips_and_catches_a_flipped_cell() {
        let cells = encode_strip(0xabc, 0x5d, 2);
        let want = Code {
            exam_bits: 0xabc,
            layout_bits: 0x5d,
            page: 2,
        };
        assert_eq!(decode_strip(&cells), Some(want));
        for i in 3..cells.len() - 3 {
            let mut bad = cells.clone();
            bad[i] = !bad[i];
            assert_ne!(decode_strip(&bad), Some(want));
        }
    }

    #[test]
    fn layout_code_follows_shape_not_answers() {
        let ex = Exam::new("e", vec![mc("B"), mc("C"), ExamItem::new("tf", "T")]);
        let same_shape = Exam::new("e", vec![mc("A"), mc("A"), ExamItem::new("tf", "F")]);
        let mut more = ex.clone();
        more.items.push(mc("A"));
        assert_eq!(exam_code(&ex).1, exam_code(&same_shape).1);
        assert_ne!(exam_code(&ex).1, exam_code(&more).1);
        assert_eq!(layout_signature(&ex), "m4m4t");
    }
}
