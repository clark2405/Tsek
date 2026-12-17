//! Small helpers that behave exactly like the JavaScript built-ins the
//! TypeScript core uses, so the two cores give the same numbers.
//!
//! The differences they cover: `Number()` on strings, `Math.round` (halves go
//! up, not away from zero), `Math.max`/`Math.min` (NaN wins), `\s` and `trim`
//! (JavaScript's whitespace set), string length in UTF-16 units, and the
//! rounding a `Uint8ClampedArray` does when it stores a value.

use serde_json::Value;

/// JavaScript's `\s` and the characters `String.prototype.trim` removes.
pub fn is_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{0B}' | '\u{0C}' | '\r' | ' ' | '\u{A0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200A}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202F}'
                | '\u{205F}'
                | '\u{3000}'
                | '\u{FEFF}'
    )
}

pub fn trim(s: &str) -> &str {
    s.trim_matches(is_space)
}

/// `s.length` in JavaScript.
pub fn len16(s: &str) -> usize {
    s.encode_utf16().count()
}

/// `Number(value)`. A missing field (`undefined`) is NaN, `null` is 0.
pub fn number(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => {
            if *b {
                1.0
            } else {
                0.0
            }
        }
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => string_to_number(s),
        Some(Value::Array(a)) => match a.len() {
            0 => 0.0,
            1 => number(Some(&Value::String(string(a.first())))),
            _ => f64::NAN,
        },
        Some(Value::Object(_)) => f64::NAN,
    }
}

/// `Number(x) || fallback`: NaN and 0 fall through.
pub fn or(x: f64, fallback: f64) -> f64 {
    if x == 0.0 || x.is_nan() {
        fallback
    } else {
        x
    }
}

fn string_to_number(s: &str) -> f64 {
    let t = trim(s);
    if t.is_empty() {
        return 0.0;
    }
    match t {
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    let radix = |prefix: &[&str], r: u32| -> Option<f64> {
        let p = prefix.iter().find(|p| t.starts_with(**p))?;
        let digits = &t[p.len()..];
        if digits.is_empty() {
            return Some(f64::NAN);
        }
        let mut v = 0f64;
        for c in digits.chars() {
            match c.to_digit(r) {
                Some(d) => v = v * r as f64 + d as f64,
                None => return Some(f64::NAN),
            }
        }
        Some(v)
    };
    if let Some(v) = radix(&["0x", "0X"], 16) {
        return v;
    }
    if let Some(v) = radix(&["0o", "0O"], 8) {
        return v;
    }
    if let Some(v) = radix(&["0b", "0B"], 2) {
        return v;
    }
    // Rust also accepts "inf" and "nan"; JavaScript does not.
    let ok = t
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '.' | 'e' | 'E' | '+' | '-'));
    if !ok {
        return f64::NAN;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}

/// `String(value ?? '')` for the values a stored exam holds.
pub fn string(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => num_str(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::Array(a)) => a
            .iter()
            .map(|x| string(Some(x)))
            .collect::<Vec<_>>()
            .join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}

/// `String(x || '')`: also drops 0, false and NaN.
pub fn string_or_empty(v: Option<&Value>) -> String {
    match v {
        Some(Value::Bool(false)) => String::new(),
        Some(Value::Number(n)) if n.as_f64().is_none_or(|x| x == 0.0) => String::new(),
        Some(Value::String(s)) if s.is_empty() => String::new(),
        other => string(other),
    }
}

/// How JavaScript prints a number (for the values Tsek prints: small ones).
pub fn num_str(x: f64) -> String {
    if x.is_nan() {
        "NaN".into()
    } else if x.is_infinite() {
        if x > 0.0 { "Infinity" } else { "-Infinity" }.into()
    } else if x == x.trunc() && x.abs() < 1e21 {
        format!("{}", x as i128)
    } else {
        format!("{}", x)
    }
}

/// `Math.round`: halves round up, toward +∞.
pub fn round(x: f64) -> f64 {
    if !x.is_finite() {
        return x;
    }
    let f = x.floor();
    if x - f >= 0.5 {
        f + 1.0
    } else {
        f
    }
}

/// `Math.max(a, b)`: NaN if either is NaN.
pub fn max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a > b {
        a
    } else {
        b
    }
}

/// `Math.min(a, b)`: NaN if either is NaN.
pub fn min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a < b {
        a
    } else {
        b
    }
}

/// `Math.hypot(a, b)`, computed the way V8 does it (scaled, compensated sum).
pub fn hypot(a: f64, b: f64) -> f64 {
    let (a, b) = (a.abs(), b.abs());
    if a.is_infinite() || b.is_infinite() {
        return f64::INFINITY;
    }
    if a.is_nan() || b.is_nan() {
        return f64::NAN;
    }
    let m = if a > b { a } else { b };
    if m == 0.0 {
        return 0.0;
    }
    let mut sum = 0.0;
    let mut comp = 0.0;
    for v in [a, b] {
        let n = v / m;
        let summand = n * n - comp;
        let pre = sum + summand;
        comp = (pre - sum) - summand;
        sum = pre;
    }
    sum.sqrt() * m
}

/// `Math.sign`.
pub fn sign(x: f64) -> f64 {
    if x.is_nan() {
        f64::NAN
    } else if x > 0.0 {
        1.0
    } else if x < 0.0 {
        -1.0
    } else {
        x
    }
}

/// The end index `str.slice(0, n)` uses, for a string of `len` units.
pub fn slice_end(n: f64, len: usize) -> usize {
    if n.is_nan() {
        return 0;
    }
    let n = n.trunc();
    if n < 0.0 {
        let e = len as f64 + n;
        if e < 0.0 {
            0
        } else {
            e as usize
        }
    } else if n > len as f64 {
        len
    } else {
        n as usize
    }
}

/// Storing a number into a `Uint8ClampedArray`: clamp, then round half to even.
pub fn clamp_u8(x: f64) -> u8 {
    if x.is_nan() || x <= 0.0 {
        return 0;
    }
    if x >= 255.0 {
        return 255;
    }
    let f = x.floor();
    let d = x - f;
    let r = if d > 0.5 {
        f + 1.0
    } else if d < 0.5 || f % 2.0 == 0.0 {
        f
    } else {
        f + 1.0
    };
    r as u8
}

/// A comparator for `sort((a, b) => a - b)` on numbers. A NaN difference counts as equal.
pub fn cmp_num(a: f64, b: f64) -> std::cmp::Ordering {
    a.partial_cmp(&b).unwrap_or(std::cmp::Ordering::Equal)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn number_matches_js() {
        assert_eq!(number(Some(&json!(""))), 0.0);
        assert_eq!(number(Some(&json!(" 3 "))), 3.0);
        assert_eq!(number(Some(&json!("0x10"))), 16.0);
        assert!(number(Some(&json!("abc"))).is_nan());
        assert!(number(Some(&json!("inf"))).is_nan());
        assert!(number(None).is_nan());
        assert_eq!(number(Some(&json!(null))), 0.0);
    }

    #[test]
    fn round_and_clamp_match_js() {
        assert_eq!(round(2.5), 3.0);
        assert_eq!(round(-2.5), -2.0);
        assert_eq!(round(0.49999999999999994), 0.0);
        assert_eq!(clamp_u8(2.5), 2);
        assert_eq!(clamp_u8(3.5), 4);
        assert_eq!(clamp_u8(-1.0), 0);
        assert_eq!(clamp_u8(300.0), 255);
    }

    #[test]
    fn hypot_and_strings() {
        assert_eq!(hypot(3.0, 4.0), 5.0);
        assert_eq!(num_str(4.0), "4");
        assert_eq!(num_str(4.5), "4.5");
        assert_eq!(slice_end(-2.0, 8), 6);
        assert_eq!(slice_end(4.7, 8), 4);
        assert_eq!(len16("😀"), 2);
    }
}
