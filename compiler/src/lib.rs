pub mod hir;
pub mod mir;
pub mod native;
mod parse;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::ops::Range;

#[derive(Debug)]
pub struct Snapshot {
    file: String,
    text: String,
    id: String,
    lines: Vec<usize>,
}

impl Snapshot {
    pub fn new(file: String, text: String) -> Self {
        let id = format!("sha256:{:x}", Sha256::digest(text.as_bytes()));
        let lines = std::iter::once(0)
            .chain(text.match_indices('\n').map(|(i, _)| i + 1))
            .collect();
        Self {
            file,
            text,
            id,
            lines,
        }
    }
    pub fn text(&self) -> &str {
        &self.text
    }
    pub fn id(&self) -> &str {
        &self.id
    }
    fn diagnostic(&self, span: Range<usize>, code: &'static str, message: &str) -> Diagnostic {
        let line = self.lines.partition_point(|start| *start <= span.start);
        let column = self.text[self.lines[line - 1]..span.start].chars().count() + 1;
        Diagnostic {
            code,
            message: message.into(),
            line,
            column,
            span,
            related: None,
        }
    }
    pub fn check(&self) -> Report {
        check_files(std::slice::from_ref(self))
    }
}

pub fn check_files(files: &[Snapshot]) -> Report {
    if files.is_empty() {
        return Report {
            file: None,
            snapshot: None,
            status: Status::InputError,
            error: Some(Diagnostic {
                code: "input",
                message: "expected source files".into(),
                line: 1,
                column: 1,
                span: 0..0,
                related: None,
            }),
            hir: None,
        };
    }
    let mut ordered: Vec<_> = files.iter().collect();
    ordered.sort_by_key(|s| (&s.id, &s.file));
    let snapshot = if files.len() == 1 {
        files[0].id.clone()
    } else {
        let mut hash = Sha256::new();
        hash.update(b"tenon-files-v1\0");
        for s in &ordered {
            hash.update(s.id.as_bytes());
        }
        format!("sha256:{:x}", hash.finalize())
    };
    match hir::check(ordered) {
        Ok(module) => Report {
            file: (files.len() == 1).then(|| files[0].file.clone()),
            snapshot: Some(snapshot),
            status: Status::Ok,
            hir: Some(module),
            error: None,
        },
        Err((s, e)) => Report {
            file: Some(s.file.clone()),
            snapshot: Some(snapshot),
            status: if e.code == "profile" {
                Status::Unsupported
            } else {
                Status::Invalid
            },
            hir: None,
            error: Some(e),
        },
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Ok,
    Invalid,
    Unsupported,
    InputError,
    BuildError,
}
impl Status {
    pub fn exit_code(&self) -> u8 {
        match self {
            Self::Ok => 0,
            Self::Invalid => 1,
            Self::Unsupported => 2,
            Self::InputError => 3,
            Self::BuildError => 4,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct Diagnostic {
    pub code: &'static str,
    pub message: String,
    pub line: usize,
    pub column: usize,
    pub span: Range<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub related: Option<Range<usize>>,
}
impl Diagnostic {
    fn related(mut self, span: Range<usize>) -> Self {
        self.related = Some(span);
        self
    }
}

#[derive(Debug, Serialize)]
pub struct Report {
    pub file: Option<String>,
    pub snapshot: Option<String>,
    pub status: Status,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<Diagnostic>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hir: Option<hir::Module>,
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn positions_are_scalar_based_with_byte_ranges() {
        let s = Snapshot::new("a".into(), "// 榫\r\n甲x\n".into());
        let i = s.text().find('x').unwrap();
        let d = s.diagnostic(i..i + 1, "unknown", "unknown name");
        assert_eq!((d.line, d.column), (2, 2));
        assert_eq!(&s.text()[d.span], "x");
        let end = s.text().len();
        let d = s.diagnostic(end..end, "grammar", "EOF");
        assert_eq!((d.line, d.column), (3, 1));
    }
    #[test]
    fn content_identity_ignores_path_and_preserves_original() {
        let a = Snapshot::new("a".into(), "abc".into());
        assert_eq!(
            a.id(),
            "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(a.id(), Snapshot::new("b".into(), "abc".into()).id());
        assert_ne!(a.id(), Snapshot::new("a".into(), "abc\n".into()).id());
        assert_eq!(a.text(), "abc");
    }
}
