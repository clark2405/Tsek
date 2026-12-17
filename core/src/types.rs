//! The exam and paper data the core works on, read from the same JSON the web
//! app stores. Reading is forgiving in the same way the TypeScript core is:
//! `pts`, `opts` and `need` may be numbers or strings, and missing fields
//! take the same defaults.

use crate::js;
use serde_json::Value;

#[derive(Clone, Debug, PartialEq)]
pub struct ExamItem {
    /// 'mc', 'tf', 'id', 'enum' or 'essay'.
    pub kind: String,
    pub key: String,
    /// `Number(it.pts)`: NaN when missing or not a number.
    pub pts: f64,
    pub opts: f64,
    pub need: f64,
}

impl ExamItem {
    pub fn new(kind: &str, key: &str) -> Self {
        ExamItem {
            kind: kind.into(),
            key: key.into(),
            pts: 1.0,
            opts: 4.0,
            need: 0.0,
        }
    }

    pub fn from_value(v: &Value) -> Self {
        ExamItem {
            kind: js::string(v.get("type")),
            key: js::string(v.get("key")),
            pts: js::number(v.get("pts")),
            opts: js::number(v.get("opts")),
            need: js::number(v.get("need")),
        }
    }

    pub fn is(&self, kind: &str) -> bool {
        self.kind == kind
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Exam {
    pub id: String,
    pub lenient: bool,
    pub items: Vec<ExamItem>,
}

impl Exam {
    pub fn new(id: &str, items: Vec<ExamItem>) -> Self {
        Exam {
            id: id.into(),
            lenient: true,
            items,
        }
    }

    pub fn from_value(v: &Value) -> Result<Self, String> {
        let items = match v.get("items") {
            Some(Value::Array(a)) => a.iter().map(ExamItem::from_value).collect(),
            _ => return Err("exam.items must be a list".into()),
        };
        Ok(Exam {
            id: js::string(v.get("id")),
            lenient: truthy(v.get("lenient")),
            items,
        })
    }
}

/// One answer on a saved paper.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Row {
    pub ans: String,
    pub earned: f64,
    pub over: bool,
    pub flag: Option<String>,
    /// Claude's essay score, when it gave one.
    pub ai: Option<f64>,
}

impl Row {
    pub fn from_value(v: &Value) -> Self {
        Row {
            ans: js::string(v.get("ans")),
            earned: js::number(v.get("earned")),
            over: truthy(v.get("over")),
            flag: match v.get("flag") {
                None | Some(Value::Null) => None,
                f => Some(js::string(f)),
            },
            ai: match v.get("ai") {
                None | Some(Value::Null) => None,
                a => Some(js::number(a)),
            },
        }
    }
}

/// A saved, checked paper.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Paper {
    pub exam_id: String,
    pub total: f64,
    pub rows: Vec<Row>,
}

impl Paper {
    pub fn from_value(v: &Value) -> Self {
        Paper {
            exam_id: js::string(v.get("examId")),
            total: js::number(v.get("total")),
            rows: match v.get("rows") {
                Some(Value::Array(a)) => a.iter().map(Row::from_value).collect(),
                _ => Vec::new(),
            },
        }
    }
}

pub fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}
