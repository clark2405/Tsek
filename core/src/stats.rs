//! Class results and item analysis.
//! A port of the numeric parts of `frontend/src/core/stats.ts`; the labels and
//! file exports stay in the app.

use crate::js;
use crate::scoring::{exam_max, item_max, tfv, LET};
use crate::types::{Exam, ExamItem, Paper};
use serde::Serialize;

pub const MASTERY: [(f64, &str); 7] = [
    (96.0, "Mastered"),
    (86.0, "Closely approximating mastery"),
    (66.0, "Moving towards mastery"),
    (35.0, "Average mastery"),
    (15.0, "Low mastery"),
    (5.0, "Very low mastery"),
    (0.0, "Absolutely no mastery"),
];

/// Below this many papers, the groups are too small for key checks or distractor tips.
pub const ANALYSIS_MIN: usize = 10;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Summary {
    pub n: usize,
    pub mean: f64,
    pub sd: f64,
    pub mps: f64,
    pub hi: f64,
    pub lo: f64,
    pub mx: f64,
    pub lvl: &'static str,
    pub pass: usize,
}

pub fn summary(ex: &Exam, papers: &[Paper]) -> Option<Summary> {
    let scores: Vec<f64> = papers
        .iter()
        .filter(|r| r.exam_id == ex.id)
        .map(|r| r.total)
        .collect();
    if scores.is_empty() {
        return None;
    }
    let mx = exam_max(ex);
    let n = scores.len() as f64;
    let mean = scores.iter().fold(0.0, |a, b| a + b) / n;
    let sd = (scores.iter().fold(0.0, |a, b| a + (b - mean).powi(2)) / n).sqrt();
    let has_max = mx != 0.0 && !mx.is_nan();
    let mps = if has_max { (mean / mx) * 100.0 } else { 0.0 };
    let lvl = MASTERY
        .iter()
        .find(|(t, _)| mps >= *t)
        .unwrap_or(&MASTERY[6])
        .1;
    let pass = if has_max {
        scores.iter().filter(|v| **v / mx >= 0.75).count()
    } else {
        0
    };
    Some(Summary {
        n: scores.len(),
        mean,
        sd,
        mps,
        hi: scores.iter().copied().fold(f64::NEG_INFINITY, js::max),
        lo: scores.iter().copied().fold(f64::INFINITY, js::min),
        mx,
        lvl,
        pass,
    })
}

struct Groups<'a> {
    rs: Vec<&'a Paper>,
    up: Vec<&'a Paper>,
    lo: Vec<&'a Paper>,
}

/// Papers for one exam, best first, with the top and bottom 27% (at least 1 each).
fn groups<'a>(ex: &Exam, papers: &'a [Paper]) -> Groups<'a> {
    let mut rs: Vec<&Paper> = papers.iter().filter(|r| r.exam_id == ex.id).collect();
    rs.sort_by(|a, b| js::cmp_num(b.total - a.total, 0.0));
    let k = js::max(1.0, js::round(rs.len() as f64 * 0.27)) as usize;
    let up = rs[..k.min(rs.len())].to_vec();
    let lo = rs[rs.len().saturating_sub(k)..].to_vec();
    Groups { rs, up, lo }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ItemStat {
    pub i: usize,
    /// Share of the class that got it right.
    pub p: f64,
    /// Top group's share minus the bottom group's.
    #[serde(rename = "D")]
    pub d: f64,
    /// How many picked each choice, in first-seen order (choice items only).
    pub opts: Option<Vec<(String, usize)>>,
}

fn earned(r: &Paper, i: usize) -> f64 {
    js::or(r.rows.get(i).map_or(f64::NAN, |row| row.earned), 0.0)
}

fn ans(r: &Paper, i: usize) -> &str {
    r.rows.get(i).map_or("", |row| row.ans.as_str())
}

pub fn item_stats(ex: &Exam, papers: &[Paper]) -> Vec<ItemStat> {
    let g = groups(ex, papers);
    let frac = |r: &Paper, i: usize| {
        let m = item_max(&ex.items[i]);
        if m != 0.0 && !m.is_nan() {
            js::min(1.0, earned(r, i) / m)
        } else {
            0.0
        }
    };
    let avg = |group: &[&Paper], i: usize| {
        group.iter().fold(0.0, |s, r| s + frac(r, i))
            / (if group.is_empty() { 1 } else { group.len() }) as f64
    };
    ex.items
        .iter()
        .enumerate()
        .map(|(i, it)| {
            let p = avg(&g.rs, i);
            let d = avg(&g.up, i) - avg(&g.lo, i);
            let opts = (it.is("mc") || it.is("tf")).then(|| {
                let mut counts: Vec<(String, usize)> = Vec::new();
                for r in &g.rs {
                    let mut a = js::trim(ans(r, i)).to_uppercase();
                    if it.is("tf") {
                        a = tfv(&a).to_string();
                    }
                    if a.is_empty() {
                        a = "blank".into();
                    }
                    match counts.iter_mut().find(|(k, _)| *k == a) {
                        Some(e) => e.1 += 1,
                        None => counts.push((a, 1)),
                    }
                }
                counts
            });
            ItemStat { i, p, d, opts }
        })
        .collect()
}

// ---- Distractors and key checks ------------------------------------------------

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChoiceStat {
    /// 'A'…, 'T'/'F', 'blank', or 'multi' (two or more marked).
    pub opt: String,
    pub n: usize,
    pub share: f64,
    pub up_share: f64,
    pub lo_share: f64,
    pub is_key: bool,
    /// '', 'pull', 'upper' or 'dead'.
    pub tag: &'static str,
}

fn choice_of(it: &ExamItem, raw: &str) -> String {
    let a = js::trim(raw).to_uppercase();
    if a.is_empty() {
        return "blank".into();
    }
    if it.is("tf") {
        let t = tfv(&a);
        return if t.is_empty() {
            "other".into()
        } else {
            t.into()
        };
    }
    if a.chars().any(|c| c == ',' || js::is_space(c)) || js::len16(&a) > 1 {
        return "multi".into();
    }
    a
}

fn options_of(it: &ExamItem) -> Vec<String> {
    if it.is("tf") {
        return vec!["T".into(), "F".into()];
    }
    LET.chars()
        .take(js::slice_end(js::or(it.opts, 4.0), LET.len()))
        .map(|c| c.to_string())
        .collect()
}

fn key_of(it: &ExamItem) -> String {
    if it.is("tf") {
        tfv(&it.key).into()
    } else {
        js::trim(&it.key).to_uppercase()
    }
}

fn count(it: &ExamItem, group: &[&Paper], i: usize, opt: &str) -> usize {
    group
        .iter()
        .filter(|r| choice_of(it, ans(r, i)) == opt)
        .count()
}

fn share(n: usize, of: usize) -> f64 {
    if of == 0 {
        0.0
    } else {
        n as f64 / of as f64
    }
}

/// How often each choice was picked, overall and by the top and bottom groups.
/// Wrong choices get a tag once there are enough papers:
/// - 'upper': top scorers picked it more than low scorers, so it may be confusing
/// - 'pull': a quarter or more of the class picked it, a shared misconception
/// - 'dead': under 5% picked it, so it isn't doing its job
pub fn choice_stats(ex: &Exam, papers: &[Paper], i: usize) -> Option<Vec<ChoiceStat>> {
    let it = ex.items.get(i)?;
    if !it.is("mc") && !it.is("tf") {
        return None;
    }
    let g = groups(ex, papers);
    let key = key_of(it);
    let enough = g.rs.len() >= ANALYSIS_MIN;
    let mut opts = options_of(it);
    opts.push("multi".into());
    opts.push("blank".into());
    Some(
        opts.into_iter()
            .map(|opt| {
                let n = count(it, &g.rs, i, &opt);
                let share_all = share(n, g.rs.len());
                let up_share = share(count(it, &g.up, i, &opt), g.up.len());
                let lo_share = share(count(it, &g.lo, i, &opt), g.lo.len());
                let is_key = opt == key;
                let is_option = opt != "multi" && opt != "blank";
                let mut tag = "";
                if enough && is_option && !is_key && it.is("mc") {
                    if up_share >= 0.2 && up_share > lo_share {
                        tag = "upper";
                    } else if share_all >= 0.25 {
                        tag = "pull";
                    } else if share_all < 0.05 {
                        tag = "dead";
                    }
                }
                ChoiceStat {
                    opt,
                    n,
                    share: share_all,
                    up_share,
                    lo_share,
                    is_key,
                    tag,
                }
            })
            .filter(|c| c.n > 0 || (c.opt != "multi" && c.opt != "blank"))
            .collect(),
    )
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyCheck {
    pub i: usize,
    /// The answer most top scorers chose instead of the key, when there is one.
    pub suggest: Option<String>,
    /// Share of the top group that chose `suggest`.
    pub up_share: f64,
    #[serde(rename = "D")]
    pub d: f64,
}

/// Items whose key may be wrong, once there are enough papers. See `keyChecks`
/// in stats.ts for the reasoning behind each rule.
pub fn key_checks(ex: &Exam, papers: &[Paper]) -> Vec<KeyCheck> {
    let g = groups(ex, papers);
    if g.rs.len() < ANALYSIS_MIN {
        return Vec::new();
    }
    let stats = item_stats(ex, papers);
    let warn_d = js::min(-0.15, -2.0 / g.up.len() as f64);
    let mut out = Vec::new();
    for (i, it) in ex.items.iter().enumerate() {
        let d = stats[i].d;
        if it.is("mc") || it.is("tf") {
            let key = key_of(it);
            let mut best: Vec<(String, usize)> = options_of(it)
                .into_iter()
                .map(|opt| {
                    let c = count(it, &g.up, i, &opt);
                    (opt, c)
                })
                .collect();
            best.sort_by_key(|b| std::cmp::Reverse(b.1));
            if let Some((opt, c)) = best.into_iter().next() {
                let up_share = c as f64 / g.up.len() as f64;
                if opt != key
                    && up_share >= 0.5
                    && c > count(it, &g.up, i, &key)
                    && count(it, &g.rs, i, &opt) as f64 / g.rs.len() as f64 >= 0.5
                    && d <= 0.05
                {
                    out.push(KeyCheck {
                        i,
                        suggest: Some(opt),
                        up_share,
                        d,
                    });
                    continue;
                }
            }
        }
        if d <= warn_d {
            out.push(KeyCheck {
                i,
                suggest: None,
                up_share: 0.0,
                d,
            });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::Row;

    fn paper(exam: &str, answers: &[&str], key: &[&str]) -> Paper {
        let rows: Vec<Row> = answers
            .iter()
            .zip(key)
            .map(|(a, k)| Row {
                ans: a.to_string(),
                earned: f64::from(u8::from(a == k)),
                ..Row::default()
            })
            .collect();
        Paper {
            exam_id: exam.into(),
            total: rows.iter().map(|r| r.earned).sum(),
            rows,
        }
    }

    #[test]
    fn summary_and_mastery_level() {
        let ex = Exam::new(
            "e",
            vec![ExamItem::new("mc", "A"), ExamItem::new("mc", "B")],
        );
        let key = ["A", "B"];
        let ps = vec![
            paper("e", &["A", "B"], &key),
            paper("e", &["A", "C"], &key),
            paper("x", &["A", "B"], &key),
        ];
        let s = summary(&ex, &ps).unwrap();
        assert_eq!(s.n, 2);
        assert_eq!(s.mean, 1.5);
        assert_eq!(s.mps, 75.0);
        assert_eq!(s.lvl, "Moving towards mastery");
        assert_eq!(s.pass, 1);
        assert!(summary(&Exam::new("none", vec![]), &ps).is_none());
    }

    #[test]
    fn flags_a_key_the_top_scorers_disagree_with() {
        // Item 0 is keyed B, but the strong half of the class answers C.
        let mut items = vec![ExamItem::new("mc", "B")];
        items.extend((0..6).map(|_| ExamItem::new("mc", "A")));
        let ex = Exam::new("e", items);
        let key = ["B", "A", "A", "A", "A", "A", "A"];
        let ps: Vec<Paper> = (0..12)
            .map(|ability| {
                let mut a = vec![if ability >= 5 { "C" } else { "B" }];
                a.extend((0..6).map(|j| if ability > j { "A" } else { "D" }));
                paper("e", &a, &key)
            })
            .collect();
        let checks = key_checks(&ex, &ps);
        assert_eq!(
            checks.first().map(|c| (c.i, c.suggest.clone())),
            Some((0, Some("C".into())))
        );
        let choices = choice_stats(&ex, &ps, 0).unwrap();
        assert_eq!(
            choices.iter().find(|c| c.opt == "C").map(|c| c.tag),
            Some("upper")
        );
    }
}
