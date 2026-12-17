//! Marking one answer against the key, and re-marking a whole paper.
//! A line-for-line port of `frontend/src/core/scoring.ts`.

use crate::js;
use crate::types::{Exam, ExamItem, Row};
use unicode_normalization::UnicodeNormalization;

pub const LET: &str = "ABCDEFGH";

/// Lowercase, drop accents and punctuation, squeeze spaces.
pub fn norm(s: &str) -> String {
    let lowered = s.to_lowercase();
    let mut out = String::with_capacity(lowered.len());
    for c in lowered.nfd() {
        if ('\u{300}'..='\u{36F}').contains(&c) {
            continue;
        }
        let keep = c.is_ascii_lowercase() || c.is_ascii_digit() || c == 'ñ' || js::is_space(c);
        out.push(if keep { c } else { ' ' });
    }
    let mut squeezed = String::with_capacity(out.len());
    let mut in_space = false;
    for c in out.chars() {
        if js::is_space(c) {
            if !in_space {
                squeezed.push(' ');
            }
            in_space = true;
        } else {
            squeezed.push(c);
            in_space = false;
        }
    }
    js::trim(&squeezed).to_string()
}

/// True or false in English or Filipino: 'T', 'F' or ''.
pub fn tfv(s: &str) -> &'static str {
    match norm(s).as_str() {
        "t" | "true" | "tama" | "totoo" => "T",
        "f" | "false" | "mali" => "F",
        _ => "",
    }
}

fn split_list(s: &str) -> impl Iterator<Item = &str> {
    s.split(['\n', ',', ';'])
}

pub fn enum_keys(key: &str) -> Vec<String> {
    split_list(key)
        .map(js::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

pub fn item_max(it: &ExamItem) -> f64 {
    let pts = js::or(it.pts, 1.0);
    if it.is("enum") {
        return js::or(it.need, js::or(enum_keys(&it.key).len() as f64, 1.0)) * pts;
    }
    pts
}

pub fn exam_max(ex: &Exam) -> f64 {
    ex.items.iter().fold(0.0, |sum, it| sum + item_max(it))
}

/// Edit distance, over UTF-16 units as in JavaScript.
pub fn lev(a: &str, b: &str) -> usize {
    let a: Vec<u16> = a.encode_utf16().collect();
    let b: Vec<u16> = b.encode_utf16().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            let sub = prev[j - 1] + usize::from(a[i - 1] != b[j - 1]);
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(sub);
        }
        prev = cur;
    }
    prev[b.len()]
}

/// A spelling close enough to count, for keys of five letters or more.
pub fn close(key: &str, ans: &str) -> bool {
    let n = js::len16(key);
    n >= 5 && lev(key, ans) <= if n >= 9 { 2 } else { 1 }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Mark {
    pub earned: f64,
    /// '', 'near', 'multi' or 'ai'.
    pub flag: &'static str,
}

fn mark(earned: f64, flag: &'static str) -> Mark {
    Mark { earned, flag }
}

/// Marks one answer. `ai` is Claude's essay score, if any.
pub fn auto(it: &ExamItem, ans: &str, lenient: bool, ai: Option<f64>) -> Mark {
    let m = item_max(it);
    if it.is("essay") {
        return match ai {
            None => mark(0.0, ""),
            Some(v) => mark(js::min(m, js::max(0.0, js::or(v, 0.0))), "ai"),
        };
    }
    if it.is("enum") {
        let keys: Vec<String> = enum_keys(&it.key).iter().map(|k| norm(k)).collect();
        let given: Vec<String> = split_list(ans)
            .map(norm)
            .filter(|s| !s.is_empty())
            .collect();
        let mut used = vec![false; keys.len()];
        let mut hit = 0.0;
        let mut near = false;
        for g in &given {
            let mut j = keys
                .iter()
                .enumerate()
                .position(|(i, k)| !used[i] && k == g);
            if j.is_none() && lenient {
                j = keys
                    .iter()
                    .enumerate()
                    .position(|(i, k)| !used[i] && close(k, g));
                if j.is_some() {
                    near = true;
                }
            }
            if let Some(j) = j {
                used[j] = true;
                hit += 1.0;
            }
        }
        let need = js::or(it.need, keys.len() as f64);
        let pts = js::or(it.pts, 1.0);
        return mark(js::min(hit, need) * pts, if near { "near" } else { "" });
    }
    let a = norm(ans);
    if a.is_empty() {
        return mark(0.0, "");
    }
    if it.is("mc") {
        if a.chars()
            .filter(|c| !js::is_space(*c))
            .map(char::len_utf16)
            .sum::<usize>()
            > 1
        {
            return mark(0.0, "multi");
        }
        return mark(if a == norm(&it.key) { m } else { 0.0 }, "");
    }
    if it.is("tf") {
        let t = tfv(ans);
        return mark(
            if !t.is_empty() && t == tfv(&it.key) {
                m
            } else {
                0.0
            },
            "",
        );
    }
    let alts: Vec<String> = it
        .key
        .split('|')
        .map(norm)
        .filter(|s| !s.is_empty())
        .collect();
    if alts.contains(&a) {
        return mark(m, "");
    }
    if lenient && alts.iter().any(|k| close(k, &a)) {
        return mark(m, "near");
    }
    mark(0.0, "")
}

/// A paper's answers, re-marked against the current key.
#[derive(Clone, Debug, PartialEq)]
pub struct Rescored {
    /// One per item. `None` keeps the row as it was (the teacher overrode it).
    pub rows: Vec<Option<Mark>>,
    /// The flag a re-marked row ends with; 'unclear' sticks.
    pub flags: Vec<Option<String>>,
    pub total: f64,
    pub max: f64,
}

pub fn rescore(ex: &Exam, rows: &[Row]) -> Rescored {
    let empty = Row::default();
    let mut out_rows = Vec::with_capacity(ex.items.len());
    let mut flags = Vec::with_capacity(ex.items.len());
    let mut total = 0.0;
    for (i, it) in ex.items.iter().enumerate() {
        let o = rows.get(i).unwrap_or(&empty);
        if o.over {
            total += js::or(o.earned, 0.0);
            out_rows.push(None);
            flags.push(o.flag.clone());
            continue;
        }
        let s = auto(it, &o.ans, ex.lenient, o.ai);
        total += js::or(s.earned, 0.0);
        let flag = if o.flag.as_deref() == Some("unclear") {
            "unclear".to_string()
        } else {
            s.flag.to_string()
        };
        flags.push(Some(flag));
        out_rows.push(Some(s));
    }
    Rescored {
        rows: out_rows,
        flags,
        total,
        max: exam_max(ex),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(kind: &str, key: &str) -> ExamItem {
        ExamItem::new(kind, key)
    }

    #[test]
    fn norm_drops_accents_and_punctuation() {
        assert_eq!(norm("  Ñiño,  café!! "), "nino cafe");
        assert_eq!(norm("Photo-synthesis"), "photo synthesis");
        assert_eq!(norm("A\u{3000}B"), "a b");
    }

    #[test]
    fn true_false_in_two_languages() {
        assert_eq!(tfv("Tama"), "T");
        assert_eq!(tfv("mali"), "F");
        assert_eq!(tfv("maybe"), "");
    }

    #[test]
    fn multiple_choice_and_two_marks() {
        let it = item("mc", "B");
        assert_eq!(auto(&it, "b", false, None), mark(1.0, ""));
        assert_eq!(auto(&it, "A,C", false, None), mark(0.0, "multi"));
        assert_eq!(auto(&it, "", false, None), mark(0.0, ""));
    }

    #[test]
    fn close_spelling_only_when_lenient() {
        let it = item("id", "photosynthesis|photo synthesis");
        assert_eq!(auto(&it, "Photosynthesis", false, None), mark(1.0, ""));
        assert_eq!(auto(&it, "photosinthesis", true, None), mark(1.0, "near"));
        assert_eq!(auto(&it, "photosinthesis", false, None), mark(0.0, ""));
    }

    #[test]
    fn enumeration_counts_each_key_once() {
        let mut it = item("enum", "xylem, phloem, root");
        it.need = 2.0;
        it.pts = 2.0;
        assert_eq!(item_max(&it), 4.0);
        assert_eq!(auto(&it, "xylem; xylem; root", false, None), mark(4.0, ""));
        assert_eq!(auto(&it, "xylum", true, None), mark(2.0, "near"));
    }

    #[test]
    fn essay_uses_the_suggested_score_within_bounds() {
        let mut it = item("essay", "");
        it.pts = 5.0;
        assert_eq!(auto(&it, "", false, Some(7.0)), mark(5.0, "ai"));
        assert_eq!(auto(&it, "", false, None), mark(0.0, ""));
    }

    #[test]
    fn rescore_keeps_overrides_and_unclear_flags() {
        let ex = Exam::new("e", vec![item("mc", "A"), item("mc", "B"), item("tf", "T")]);
        let rows = vec![
            Row {
                ans: "A".into(),
                flag: Some("unclear".into()),
                ..Row::default()
            },
            Row {
                ans: "C".into(),
                earned: 1.0,
                over: true,
                ..Row::default()
            },
        ];
        let r = rescore(&ex, &rows);
        assert_eq!(r.total, 2.0);
        assert_eq!(r.max, 3.0);
        assert_eq!(r.flags[0].as_deref(), Some("unclear"));
        assert!(r.rows[1].is_none());
        assert_eq!(r.rows[2], Some(mark(0.0, "")));
    }

    #[test]
    fn edit_distance() {
        assert_eq!(lev("kitten", "sitting"), 3);
        assert_eq!(lev("", "abc"), 3);
        assert!(close("phloem", "phlom"));
        assert!(!close("root", "rot"));
    }
}
