//! The bridge the web app calls through WebAssembly.
//!
//! There is one entry point, `tsek_call`, which takes a JSON request such as
//! `{"op":"readSheet","width":1200,"height":1600,"exam":{...}}` and, for the
//! ops that need a photo, the photo's RGBA pixels. It answers with JSON (and,
//! for `warpRect`, pixels), which the caller reads with `tsek_out` and
//! `tsek_bin`. Nothing is kept between calls except those two answers.
//!
//! Memory: the caller reserves room with `tsek_alloc`, copies its bytes in,
//! and gives the room back with `tsek_free` when it is done with it.

use crate::layout::{self, MmRect};
use crate::omr::{self, Homography};
use crate::types::Exam;
#[cfg(feature = "analysis")]
use crate::{
    scoring, stats,
    types::{Paper, Row},
};
use serde_json::{json, Value};
use std::cell::RefCell;

/// Bumped when a request or an answer changes shape.
pub const API_VERSION: u32 = 1;

thread_local! {
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static BIN: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

/// Reserve `len` bytes in this module's memory.
#[no_mangle]
pub extern "C" fn tsek_alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// Give back bytes reserved with `tsek_alloc(len)`.
///
/// # Safety
/// `ptr` must come from `tsek_alloc` with the same `len`, and be freed once.
#[no_mangle]
pub unsafe extern "C" fn tsek_free(ptr: *mut u8, len: usize) {
    drop(Vec::from_raw_parts(ptr, 0, len));
}

/// Run one request. Returns the length of the JSON answer.
///
/// # Safety
/// The pointers must point at `req_len` and `img_len` readable bytes (a length
/// of 0 needs no valid pointer).
#[no_mangle]
pub unsafe extern "C" fn tsek_call(
    req: *const u8,
    req_len: usize,
    img: *const u8,
    img_len: usize,
) -> usize {
    let req = if req_len == 0 {
        &[][..]
    } else {
        std::slice::from_raw_parts(req, req_len)
    };
    let img = if img_len == 0 {
        &[][..]
    } else {
        std::slice::from_raw_parts(img, img_len)
    };
    let (answer, bin) = match call_bytes(req, img) {
        Ok(v) => v,
        Err(e) => (json!({ "error": e }), Vec::new()),
    };
    let text = serde_json::to_vec(&answer).unwrap_or_else(|_| br#"{"error":"answer"}"#.to_vec());
    let n = text.len();
    OUT.with(|o| *o.borrow_mut() = text);
    BIN.with(|b| *b.borrow_mut() = bin);
    n
}

/// Where the last JSON answer starts.
#[no_mangle]
pub extern "C" fn tsek_out() -> *const u8 {
    OUT.with(|o| o.borrow().as_ptr())
}

/// Where the last pixel answer starts, and its length.
#[no_mangle]
pub extern "C" fn tsek_bin() -> *const u8 {
    BIN.with(|b| b.borrow().as_ptr())
}

#[no_mangle]
pub extern "C" fn tsek_bin_len() -> usize {
    BIN.with(|b| b.borrow().len())
}

fn call_bytes(req: &[u8], img: &[u8]) -> Result<(Value, Vec<u8>), String> {
    let req: Value = serde_json::from_slice(req).map_err(|e| format!("bad request: {e}"))?;
    call(&req, img)
}

fn exam_of(req: &Value) -> Result<Exam, String> {
    Exam::from_value(req.get("exam").ok_or("missing exam")?)
}

#[cfg(feature = "analysis")]
fn papers_of(req: &Value) -> Vec<Paper> {
    match req.get("results") {
        Some(Value::Array(a)) => a.iter().map(Paper::from_value).collect(),
        _ => Vec::new(),
    }
}

fn usize_of(req: &Value, key: &str) -> Result<usize, String> {
    req.get(key)
        .and_then(Value::as_u64)
        .map(|v| v as usize)
        .ok_or_else(|| format!("missing {key}"))
}

fn f64_of(v: Option<&Value>) -> Result<f64, String> {
    v.and_then(Value::as_f64)
        .ok_or_else(|| "expected a number".to_string())
}

fn photo<'a>(req: &Value, img: &'a [u8]) -> Result<(usize, usize, &'a [u8]), String> {
    let w = usize_of(req, "width")?;
    let h = usize_of(req, "height")?;
    if w == 0 || h == 0 || img.len() < w * h * 4 {
        return Err("the photo is smaller than width × height".into());
    }
    Ok((w, h, img))
}

fn to_json<T: serde::Serialize>(v: &T) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|e| e.to_string())
}

#[cfg(feature = "analysis")]
fn item_stats_json(s: &stats::ItemStat) -> Value {
    json!({
        "i": s.i,
        "p": s.p,
        "D": s.d,
        "opts": s.opts.as_ref().map(|o| {
            o.iter().map(|(k, n)| (k.clone(), json!(n))).collect::<serde_json::Map<_, _>>()
        }),
    })
}

/// Answers one request. Every op mirrors a function in `frontend/src/core`.
pub fn call(req: &Value, img: &[u8]) -> Result<(Value, Vec<u8>), String> {
    let op = req.get("op").and_then(Value::as_str).ok_or("missing op")?;
    let answer = match op {
        "version" => json!({
            "api": API_VERSION,
            "crate": env!("CARGO_PKG_VERSION"),
            "analysis": cfg!(feature = "analysis"),
        }),
        "layoutSheet" => to_json(&layout::layout_sheet(&exam_of(req)?))?,
        "readSheet" => {
            let (w, h, data) = photo(req, img)?;
            match omr::read_sheet(w, h, data, &exam_of(req)?) {
                Ok(read) => {
                    let mut v = to_json(&read)?;
                    v["ok"] = json!(true);
                    v
                }
                Err(reason) => json!({ "ok": false, "reason": reason }),
            }
        }
        "warpRect" => {
            let (w, h, data) = photo(req, img)?;
            let hm: Vec<f64> = req
                .get("H")
                .and_then(Value::as_array)
                .ok_or("missing H")?
                .iter()
                .map(|v| f64_of(Some(v)))
                .collect::<Result<_, _>>()?;
            let hm: Homography = hm.try_into().map_err(|_| "H must have 9 numbers")?;
            let r = req.get("rect").ok_or("missing rect")?;
            let rect = MmRect {
                x: f64_of(r.get("x"))?,
                y: f64_of(r.get("y"))?,
                w: f64_of(r.get("w"))?,
                h: f64_of(r.get("h"))?,
            };
            let scale = req.get("scale").and_then(Value::as_f64).unwrap_or(6.0);
            let (ow, oh, px) = omr::warp_rect(w, h, data, &hm, rect, scale);
            return Ok((json!({ "width": ow, "height": oh }), px));
        }
        "decideBubbles" => {
            let letters: Vec<char> = req
                .get("letters")
                .and_then(Value::as_array)
                .ok_or("missing letters")?
                .iter()
                .map(|l| l.as_str().and_then(|s| s.chars().next()).unwrap_or('?'))
                .collect();
            let v: Vec<f64> = req
                .get("v")
                .and_then(Value::as_array)
                .ok_or("missing v")?
                .iter()
                .map(|x| f64_of(Some(x)))
                .collect::<Result<_, _>>()?;
            if letters.is_empty() || letters.len() != v.len() {
                return Err("letters and v must be the same, non-zero length".into());
            }
            let (ans, flag) = omr::decide_bubbles(&letters, &v);
            json!({ "ans": ans, "flag": flag })
        }
        #[cfg(feature = "analysis")]
        "auto" => {
            let it = crate::types::ExamItem::from_value(req.get("item").ok_or("missing item")?);
            let ans = crate::js::string(req.get("ans"));
            let lenient = crate::types::truthy(req.get("lenient"));
            let ai = match req.get("prev").and_then(|p| p.get("ai")) {
                None | Some(Value::Null) => None,
                a => Some(crate::js::number(a)),
            };
            let m = scoring::auto(&it, &ans, lenient, ai);
            json!({ "earned": m.earned, "flag": m.flag })
        }
        #[cfg(feature = "analysis")]
        "norm" => json!(scoring::norm(&crate::js::string(req.get("s")))),
        #[cfg(feature = "analysis")]
        "examMax" => json!(scoring::exam_max(&exam_of(req)?)),
        #[cfg(feature = "analysis")]
        "rescore" => {
            let ex = exam_of(req)?;
            let rows: Vec<Row> = match req.get("rows") {
                Some(Value::Array(a)) => a.iter().map(Row::from_value).collect(),
                _ => Vec::new(),
            };
            let r = scoring::rescore(&ex, &rows);
            let rows: Vec<Value> = r
                .rows
                .iter()
                .zip(&r.flags)
                .map(|(m, flag)| match m {
                    None => json!({ "kept": true }),
                    Some(m) => json!({ "earned": m.earned, "flag": flag }),
                })
                .collect();
            json!({ "rows": rows, "total": r.total, "max": r.max })
        }
        #[cfg(feature = "analysis")]
        "summary" => to_json(&stats::summary(&exam_of(req)?, &papers_of(req)))?,
        #[cfg(feature = "analysis")]
        "itemStats" => {
            let s = stats::item_stats(&exam_of(req)?, &papers_of(req));
            Value::Array(s.iter().map(item_stats_json).collect())
        }
        #[cfg(feature = "analysis")]
        "choiceStats" => to_json(&stats::choice_stats(
            &exam_of(req)?,
            &papers_of(req),
            usize_of(req, "i")?,
        ))?,
        #[cfg(feature = "analysis")]
        "keyChecks" => to_json(&stats::key_checks(&exam_of(req)?, &papers_of(req)))?,
        other => return Err(format!("unknown op: {other}")),
    };
    Ok((answer, Vec::new()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(req: Value, img: &[u8]) -> Value {
        let bytes = serde_json::to_vec(&req).unwrap();
        let n = unsafe { tsek_call(bytes.as_ptr(), bytes.len(), img.as_ptr(), img.len()) };
        let out = unsafe { std::slice::from_raw_parts(tsek_out(), n) };
        serde_json::from_slice(out).unwrap()
    }

    #[test]
    fn answers_json_and_reports_errors() {
        assert_eq!(
            run(json!({ "op": "version" }), &[])["api"],
            json!(API_VERSION)
        );
        assert!(run(json!({ "op": "nope" }), &[])["error"].is_string());
        let exam =
            json!({ "id": "e", "items": [{ "type": "mc", "key": "B", "pts": "2", "opts": 4 }] });
        if cfg!(feature = "analysis") {
            let r = run(
                json!({ "op": "auto", "item": exam["items"][0], "ans": "b" }),
                &[],
            );
            assert_eq!(r, json!({ "earned": 2.0, "flag": "" }));
        }
        let r = run(
            json!({ "op": "readSheet", "exam": exam, "width": 10, "height": 10 }),
            &[255; 400],
        );
        assert_eq!(r, json!({ "ok": false, "reason": "no-corners" }));
        let r = run(
            json!({ "op": "readSheet", "exam": exam, "width": 10, "height": 10 }),
            &[255; 4],
        );
        assert!(r["error"].is_string());
    }

    #[test]
    fn alloc_and_free() {
        let p = tsek_alloc(64);
        unsafe { tsek_free(p, 64) };
    }
}
