use crate::{Diagnostic, Snapshot};
use std::ops::Range;
pub type Span = Range<usize>;
pub type Checked<T> = Result<T, Diagnostic>;
pub struct Record {
    pub name: Span,
    pub fields: Vec<Span>,
}
#[derive(Clone)]
pub struct Mapping {
    pub field: Option<Span>,
    pub paths: Vec<(Span, Option<Span>)>,
}
pub struct Variant {
    pub name: Span,
    pub payload: bool,
    pub end: usize,
}
pub struct Implementation {
    pub bound: Span,
    pub target: Span,
    pub bindings: Vec<(Span, Span)>,
}
pub struct Module {
    pub extensions: Vec<(Span, Span)>,
    pub structs: Vec<Record>,
    pub traits: Vec<Record>,
    pub implementations: Vec<Implementation>,
    pub records: Vec<Record>,
    pub imports: Vec<Span>,
    pub name: Span,
    pub functions: Vec<Function>,
    pub enums: Vec<(Span, Vec<Variant>)>,
}
#[derive(Clone)]
pub struct Parameter {
    pub name: Span,
    pub mode: Option<Span>,
    pub ty: Span,
}
#[derive(Clone)]
pub struct Argument {
    pub mode: Option<Span>,
    pub expr: Expression,
}
#[derive(Clone)]
pub struct Function {
    pub generic: Option<(Span, Span)>,
    pub sources: Vec<Mapping>,
    pub params: Vec<Parameter>,
    pub public: bool,
    pub name: Span,
    pub result: Option<Span>,
    pub view: Option<Span>,
    pub optional: bool,
    pub error: Option<Span>,
    pub body: Vec<Statement>,
}
#[derive(Clone)]
pub struct Arm {
    pub pattern: Span,
    pub binding: Option<Span>,
    pub body: Vec<Statement>,
}
#[derive(Clone)]
pub enum Statement {
    Assign(Span, Span, Expression),
    Match(Span, Expression, Vec<Arm>, Option<Span>),
    Yield(Expression),
    Unpack(Vec<Span>, Span),
    Invoke(Atom),
    Return(Span, Expression),
    While(Span, Expression, Vec<Statement>),
    Update(Span, Expression),
    If(Span, Expression, Vec<Statement>, Vec<Statement>),
    Local(Span, Expression, bool),
    SetByte(Span, Box<Expression>, Atom),
    Release(Span),
}
#[derive(Clone)]
pub enum Atom {
    Method(Box<Atom>, Option<Span>, Span, Vec<Argument>),
    Variant(Span, Span, Option<Box<Expression>>),
    SafeField(Span, Span),
    Field(Span, Span),
    Record(Span, Vec<Argument>),
    Call(Option<Span>, Span, Vec<Argument>),
    Propagate(Span, Box<Atom>),
    Wrap(Span, Option<Box<Expression>>),
    Error(Span, Span),
    Scalar(Span),
    Literal(Span),
    Move(Span),
    Slice(Span, Option<Span>, Box<Expression>, Box<Expression>),
    Byte(Span, Option<Span>, Box<Expression>),
}
#[derive(Clone)]
pub struct Expression {
    pub first: Atom,
    pub rest: Vec<(Span, Atom)>,
    pub fallback: Option<Box<Expression>>,
    pub comparison: Option<(Span, Box<Expression>)>,
}

const RESERVED: &str = "module import use pub fn val var let if else while return match read edit take try catch panic true false some none ok err struct enum trait impl for from view";
fn name(t: &str) -> bool {
    t.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && !RESERVED.split_ascii_whitespace().any(|k| t == k)
}

fn lex(text: &str) -> Vec<Span> {
    let mut tokens = Vec::new();
    let mut pos = 0;
    while pos < text.len() {
        let s = &text[pos..];
        let ch = s.chars().next().unwrap();
        if ch.is_whitespace() {
            pos += ch.len_utf8();
            continue;
        }
        if s.starts_with("//") {
            pos += s.find('\n').unwrap_or(s.len());
            continue;
        }
        let len = if ch == '"' {
            let tail = &s[1..];
            match tail.find(['"', '\n', '\r']) {
                Some(n) if tail.as_bytes()[n] == b'"' => n + 2,
                Some(n) => n + 1,
                None => s.len(),
            }
        } else if ch.is_ascii_alphabetic() || ch == '_' {
            s.bytes()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == b'_')
                .count()
        } else if ch.is_ascii_digit() {
            s.bytes().take_while(u8::is_ascii_digit).count()
        } else if (cfg!(feature = "comparison-hints")
            && (s.starts_with("<=") || s.starts_with(">=")))
            || ["->", "==", "!=", "=>", "?.", "?:"]
                .iter()
                .any(|k| s.starts_with(k))
        {
            2
        } else {
            ch.len_utf8()
        };
        tokens.push(pos..pos + len);
        pos += len;
    }
    tokens.push(pos..pos);
    tokens
}
struct Parser<'a> {
    s: &'a Snapshot,
    nesting: usize,
    tokens: std::vec::IntoIter<Span>,
}
impl Parser<'_> {
    fn span(&self) -> Span {
        self.tokens.as_slice()[0].clone()
    }
    fn peek(&self) -> &str {
        &self.s.text()[self.span()]
    }
    fn next(&mut self) -> Span {
        self.tokens.next().unwrap()
    }
    fn eat(&mut self, k: &str) -> bool {
        if self.peek() == k {
            self.next();
            true
        } else {
            false
        }
    }
    fn err(&self, msg: &str) -> Diagnostic {
        self.s.diagnostic(self.span(), "grammar", msg)
    }
    fn limit(&self) -> Diagnostic {
        self.s.diagnostic(
            self.span(),
            "profile",
            "outside the current compiler subset",
        )
    }
    fn expect(&mut self, k: &str) -> Checked<()> {
        if self.eat(k) {
            Ok(())
        } else {
            Err(self.err(&format!("expected {k}")))
        }
    }
    fn ident(&mut self) -> Checked<Span> {
        if name(self.peek()) {
            Ok(self.next())
        } else {
            Err(self.err("expected lowercase identifier"))
        }
    }
    fn nominal(&mut self) -> Checked<Span> {
        if self
            .peek()
            .as_bytes()
            .first()
            .is_some_and(u8::is_ascii_uppercase)
        {
            Ok(self.next())
        } else {
            Err(self.err("expected type or variant name"))
        }
    }
    fn atom(&mut self) -> Checked<Atom> {
        let mut atom = if self.peek() == "read"
            && self
                .tokens
                .as_slice()
                .get(1)
                .is_some_and(|s| &self.s.text()[s.clone()] == "(")
        {
            let span = self.next();
            Atom::Call(None, span, self.arguments()?)
        } else if let Some(mode) = self.mode() {
            let base = self.ident()?;
            self.expect(".")?;
            let member = self.ident()?;
            Atom::Method(
                Box::new(Atom::Scalar(base)),
                Some(mode),
                member,
                self.arguments()?,
            )
        } else {
            self.primary()?
        };
        let mut depth = 0;
        while self.eat(".") {
            depth += 1;
            if depth > 16 {
                return Err(self.limit());
            }
            let member = self.ident()?;
            atom = Atom::Method(Box::new(atom), None, member, self.arguments()?);
        }
        if self.peek() == "?" {
            return Ok(Atom::Propagate(self.next(), Box::new(atom)));
        }
        Ok(atom)
    }
    fn mode(&mut self) -> Option<Span> {
        matches!(self.peek(), "read" | "edit" | "take").then(|| self.next())
    }
    fn arguments(&mut self) -> Checked<Vec<Argument>> {
        let mut args = vec![];
        self.expect("(")?;
        if !self.eat(")") {
            loop {
                // A mode immediately before a local method belongs to its receiver.
                let t = self.tokens.as_slice();
                let receiver = t.len() >= 5
                    && &self.s.text()[t[2].clone()] == "."
                    && &self.s.text()[t[4].clone()] == "(";
                let read_call = t.len() >= 2
                    && &self.s.text()[t[0].clone()] == "read"
                    && &self.s.text()[t[1].clone()] == "(";
                args.push(Argument {
                    mode: if receiver || read_call {
                        None
                    } else {
                        self.mode()
                    },
                    expr: self.expr()?,
                });
                if self.eat(")") {
                    break;
                }
                self.expect(",")?;
            }
        }
        Ok(args)
    }
    fn primary(&mut self) -> Checked<Atom> {
        if self.peek() == "none" {
            return Ok(Atom::Wrap(self.next(), None));
        }
        if matches!(self.peek(), "some" | "ok" | "err") {
            let kind = self.next();
            self.expect("(")?;
            if &self.s.text()[kind.clone()] == "err" {
                let e = self.nominal()?;
                self.expect(".")?;
                let tag = self.nominal()?;
                self.expect(")")?;
                return Ok(Atom::Error(e, tag));
            }
            let value = self.expr()?;
            self.expect(")")?;
            return Ok(Atom::Wrap(kind, Some(Box::new(value))));
        }
        if self.peek().starts_with('"') {
            if self.peek().len() < 2 || !self.peek().ends_with('"') {
                return Err(self.err("unterminated literal"));
            }
            return Ok(Atom::Literal(self.next()));
        }
        if self.peek() == "moveBytes"
            && self
                .tokens
                .as_slice()
                .get(1)
                .is_some_and(|s| &self.s.text()[s.clone()] == "(")
        {
            self.next();
            self.next();
            self.expect("take")?;
            let base = self.ident()?;
            self.expect(")")?;
            return Ok(Atom::Move(base));
        }
        if matches!(self.peek(), "slice" | "byte")
            && self
                .tokens
                .as_slice()
                .get(1)
                .is_some_and(|s| &self.s.text()[s.clone()] == "(")
        {
            let slice = self.peek() == "slice";
            self.next();
            self.next();
            self.eat("read");
            let base = self.ident()?;
            let field = if self.eat(".") {
                Some(self.ident()?)
            } else {
                None
            };
            self.expect(",")?;
            let lo = Box::new(self.expr()?);
            let atom = if slice {
                self.expect(",")?;
                Atom::Slice(base, field, lo, Box::new(self.expr()?))
            } else {
                Atom::Byte(base, field, lo)
            };
            self.expect(")")?;
            return Ok(atom);
        }
        let t = &self.s.text()[self.span()];
        if t.as_bytes().first().is_some_and(u8::is_ascii_uppercase)
            && self
                .tokens
                .as_slice()
                .get(1)
                .is_some_and(|s| &self.s.text()[s.clone()] == ".")
        {
            let ty = self.next();
            self.next();
            let member = self.nominal()?;
            let payload = if self.eat("(") {
                let v = self.expr()?;
                self.expect(")")?;
                Some(Box::new(v))
            } else {
                None
            };
            return Ok(Atom::Variant(ty, member, payload));
        }
        if t.as_bytes().first().is_some_and(u8::is_ascii_uppercase)
            && self
                .tokens
                .as_slice()
                .get(1)
                .is_some_and(|s| &self.s.text()[s.clone()] == "(")
        {
            return Ok(Atom::Record(self.next(), self.arguments()?));
        }
        if matches!(t, "true" | "false")
            || name(t)
            || t.as_bytes().first().is_some_and(u8::is_ascii_digit)
        {
            let span = self.next();
            if name(t) && self.eat("?.") {
                return Ok(Atom::SafeField(span, self.ident()?));
            }
            if name(t) && self.eat(".") {
                let member = self.ident()?;
                if self.peek() != "(" {
                    return Ok(Atom::Field(span, member));
                }
                return Ok(Atom::Call(Some(span), member, self.arguments()?));
            }
            if self.peek() == "(" && name(t) {
                return Ok(Atom::Call(None, span, self.arguments()?));
            }
            if matches!(self.peek(), "(" | "." | "?.") {
                return Err(self.limit());
            }
            Ok(Atom::Scalar(span))
        } else if matches!(
            t,
            "try"
                | "match"
                | "some"
                | "none"
                | "ok"
                | "err"
                | "panic"
                | "read"
                | "edit"
                | "take"
                | "\""
        ) || t.as_bytes().first().is_some_and(u8::is_ascii_uppercase)
        {
            Err(self.limit())
        } else {
            Err(self.err("expected scalar operand"))
        }
    }
    fn expr(&mut self) -> Checked<Expression> {
        if self.nesting >= 16 {
            return Err(self.limit());
        }
        self.nesting += 1;
        let mut expr = self.sum()?;
        let extended = matches!(self.peek(), ">" | "<=" | ">=");
        if cfg!(feature = "comparison-hints") && !cfg!(feature = "comparison-full") && extended {
            let alternative = match self.peek() {
                ">" => "b < a",
                "<=" => "val outside = b < a then test outside == false",
                _ => "val outside = a < b then test outside == false",
            };
            return Err(self.err(&format!(
                "unsupported comparison {}. Evaluate operands once left-to-right into a and b on each test, including each loop iteration. Use {alternative}",
                self.peek()
            )));
        }
        if matches!(self.peek(), "==" | "!=" | "<")
            || (cfg!(feature = "comparison-full") && extended)
        {
            let op = self.next();
            expr.comparison = Some((op, Box::new(self.sum()?)));
        }
        if expr.comparison.is_none() && self.eat("?:") {
            let rhs = self.expr()?;
            if rhs.comparison.is_some() {
                return Err(self.err("bind comparison before fallback"));
            }
            expr.fallback = Some(Box::new(rhs));
        }
        self.nesting -= 1;
        Ok(expr)
    }
    fn sum(&mut self) -> Checked<Expression> {
        let first = self.atom()?;
        let mut rest = vec![];
        while matches!(self.peek(), "+" | "-") {
            rest.push((self.next(), self.atom()?))
        }
        Ok(Expression {
            first,
            rest,
            comparison: None,
            fallback: None,
        })
    }
    fn sources(&mut self) -> Checked<Vec<Mapping>> {
        if !self.eat("from") {
            return Ok(vec![]);
        }
        let named = self.eat("(");
        let mut mappings = vec![];
        loop {
            let field = if named {
                let f = self.ident()?;
                self.expect(":")?;
                Some(f)
            } else {
                None
            };
            let mut paths = vec![];
            loop {
                let base = self.ident()?;
                let member = if self.eat(".") {
                    Some(self.ident()?)
                } else {
                    None
                };
                paths.push((base, member));
                if !self.eat("|") {
                    break;
                }
            }
            mappings.push(Mapping { field, paths });
            if !named || !self.eat(",") {
                break;
            }
        }
        if named {
            self.expect(")")?;
        }
        Ok(mappings)
    }
    fn function(&mut self) -> Checked<Function> {
        let public = self.eat("pub");
        if !public && matches!(self.peek(), "struct" | "enum" | "view") {
            return Err(self.err("data declarations require pub"));
        }
        if matches!(
            self.peek(),
            "view" | "struct" | "enum" | "trait" | "impl" | "import" | "use"
        ) {
            return Err(self.limit());
        }
        self.expect("fn")?;
        let function_name = self.ident()?;
        let generic = if self.eat("<") {
            let ty = self.nominal()?;
            self.expect(":")?;
            let bound = self.nominal()?;
            self.expect(">")?;
            Some((ty, bound))
        } else {
            None
        };
        self.expect("(")?;
        let mut params = vec![];
        if !self.eat(")") {
            loop {
                let name = self.ident()?;
                self.expect(":")?;
                let mode = self.mode();
                let ty = self.nominal()?;
                params.push(Parameter { name, mode, ty });
                if self.eat(")") {
                    break;
                }
                self.expect(",")?;
            }
        }
        if self.peek() == "{" {
            return Ok(Function {
                generic,
                params,
                public,
                name: function_name,
                sources: vec![],
                result: None,
                view: None,
                optional: false,
                error: None,
                body: self.block(0)?,
            });
        }
        let arrow = self.span();
        self.expect("->")?;
        let fallible = self.eat("Result");
        if fallible {
            self.expect("<")?;
        }
        let option = self.eat("Option");
        if option {
            self.expect("<")?;
        }
        let keyword = self.span();
        let view = self.eat("view");
        if view && (option || fallible) {
            return Err(self.err("view belongs before the return type"));
        }
        if !view && self.peek() == "Bytes" {
            return Err(self.limit());
        }
        let result = self.nominal()?;
        let optional = if option {
            self.expect(">")?;
            true
        } else {
            self.eat("?")
        };
        let error = if fallible {
            self.expect(",")?;
            let t = self.nominal()?;
            self.expect(">")?;
            Some(t)
        } else {
            None
        };
        if (optional || fallible)
            && matches!(&self.s.text()[result.clone()], "Unit" | "Bool" | "Bytes")
        {
            return Err(self.limit());
        }
        if self.peek() == "?" {
            return Err(self.limit());
        }
        let sources = self.sources()?;
        let body = self.block(0)?;
        Ok(Function {
            generic,
            sources,
            params,
            public,
            name: function_name,
            // Keep comments intact when applying a migration edit.
            view: view.then(|| {
                let full = arrow.start..result.end;
                if self.s.text()[full.clone()].contains("//") {
                    keyword
                } else {
                    full
                }
            }),
            result: Some(result),
            optional,
            error,
            body,
        })
    }
    fn matching(&mut self, depth: usize, target: Option<Span>) -> Checked<Statement> {
        let at = self.next();
        let subject = self.expr()?;
        self.expect("{")?;
        let mut arms = vec![];
        while !self.eat("}") {
            let pattern = if matches!(self.peek(), "ok" | "err" | "some" | "none") {
                self.next()
            } else {
                self.nominal()?
            };
            let binding = if self.eat("(") {
                let b = self.ident()?;
                self.expect(")")?;
                Some(b)
            } else {
                None
            };
            self.expect("=>")?;
            let body = if target.is_some() {
                vec![Statement::Yield(self.expr()?)]
            } else {
                self.block(depth + 1)?
            };
            arms.push(Arm {
                pattern,
                binding,
                body,
            });
        }
        Ok(Statement::Match(at, subject, arms, target))
    }
    fn block(&mut self, depth: usize) -> Checked<Vec<Statement>> {
        if depth >= 32 {
            return Err(self.limit());
        }
        self.expect("{")?;
        let mut body = vec![];
        loop {
            if self.peek() == "match" {
                body.push(self.matching(depth, None)?);
                continue;
            }
            if self.peek() == "while" {
                let at = self.next();
                let cond = self.expr()?;
                body.push(Statement::While(at, cond, self.block(depth + 1)?));
                continue;
            }
            if name(self.peek())
                && self
                    .tokens
                    .as_slice()
                    .get(1)
                    .is_some_and(|t| &self.s.text()[t.clone()] == "=")
            {
                let name = self.ident()?;
                self.next();
                body.push(Statement::Update(name, self.expr()?));
                continue;
            }
            if self.peek() == "if" {
                let at = self.next();
                let cond = self.expr()?;
                let yes = self.block(depth + 1)?;
                let no = if self.eat("else") {
                    self.block(depth + 1)?
                } else {
                    vec![]
                };
                body.push(Statement::If(at, cond, yes, no));
                continue;
            }
            if self.peek() == "return" {
                let at = self.next();
                body.push(Statement::Return(at, self.expr()?));
                break;
            }
            if self.eat("release") {
                self.expect("(")?;
                self.expect("take")?;
                body.push(Statement::Release(self.ident()?));
                self.expect(")")?;
                continue;
            }
            if self.eat("setByte") {
                self.expect("(")?;
                self.expect("edit")?;
                let dst = self.ident()?;
                self.expect(",")?;
                let index = Box::new(self.expr()?);
                self.expect(",")?;
                let value = self.atom()?;
                self.expect(")")?;
                body.push(Statement::SetByte(dst, index, value));
                continue;
            }
            if name(self.peek())
                && self
                    .tokens
                    .as_slice()
                    .get(1)
                    .is_some_and(|x| &self.s.text()[x.clone()] == ".")
                && self
                    .tokens
                    .as_slice()
                    .get(3)
                    .is_some_and(|x| &self.s.text()[x.clone()] == "=")
            {
                let base = self.ident()?;
                self.next();
                let field = self.ident()?;
                self.expect("=")?;
                body.push(Statement::Assign(base, field, self.expr()?));
                continue;
            }
            if name(self.peek()) || matches!(self.peek(), "read" | "edit" | "take") {
                let call = self.atom()?;
                if !matches!(call, Atom::Call(..) | Atom::Method(..)) {
                    return Err(self.limit());
                }
                body.push(Statement::Invoke(call));
                continue;
            }
            let mutable = self.eat("var");
            if !mutable && !self.eat("val") {
                break;
            }
            if !mutable && self.eat("{") {
                let mut fields = vec![self.ident()?];
                while self.eat(",") {
                    fields.push(self.ident()?);
                }
                self.expect("}")?;
                self.expect("=")?;
                body.push(Statement::Unpack(fields, self.ident()?));
                continue;
            }
            let id = self.ident()?;
            self.expect("=")?;
            if !mutable && self.peek() == "match" {
                body.push(self.matching(depth, Some(id))?);
                continue;
            }
            let expr = self.expr()?;
            body.push(Statement::Local(id, expr, mutable));
        }
        if matches!(
            self.peek(),
            "var" | "if" | "while" | "match" | "edit" | "read" | "take"
        ) || name(self.peek())
        {
            return Err(self.limit());
        }
        self.expect("}")?;
        Ok(body)
    }
}
pub fn parse(s: &Snapshot) -> Checked<Module> {
    let mut p = Parser {
        s,
        nesting: 0,
        tokens: lex(s.text()).into_iter(),
    };
    p.expect("module")?;
    let name = p.ident()?;
    let mut imports = vec![];
    while p.eat("import") {
        imports.push(p.ident()?);
    }
    let mut extensions = vec![];
    while p.eat("use") {
        let dep = p.ident()?;
        p.expect(".")?;
        extensions.push((dep, p.ident()?));
    }
    let mut structs = vec![];
    let mut traits = vec![];
    let mut implementations = vec![];
    let mut functions = vec![];
    let mut enums = vec![];
    let mut records = vec![];
    while !p.peek().is_empty() {
        if p.eat("impl") {
            let bound = p.nominal()?;
            p.expect("for")?;
            let target = p.nominal()?;
            p.expect("{")?;
            let mut bindings = vec![];
            loop {
                let item = p.ident()?;
                p.expect("=")?;
                if !self::name(p.peek()) {
                    return Err(p.limit());
                }
                bindings.push((item, p.ident()?));
                if !p.eat(",") {
                    break;
                }
            }
            p.expect("}")?;
            implementations.push(Implementation {
                bound,
                target,
                bindings,
            });
            continue;
        }
        if p.peek() == "pub"
            && p.tokens
                .as_slice()
                .get(1)
                .is_some_and(|t| matches!(&s.text()[t.clone()], "trait" | "struct"))
        {
            p.next();
            let is_trait = p.next();
            let name = p.nominal()?;
            p.expect("{")?;
            let mut fields = vec![];
            loop {
                fields.push(p.ident()?);
                p.expect(":")?;
                if !p.eat("U64") {
                    return Err(p.limit());
                }
                if !p.eat(",") {
                    break;
                }
            }
            p.expect("}")?;
            let target = if &s.text()[is_trait] == "trait" {
                &mut traits
            } else {
                &mut structs
            };
            target.push(Record { name, fields });
            continue;
        }
        if p.peek() == "pub"
            && p.tokens
                .as_slice()
                .get(1)
                .is_some_and(|t| &s.text()[t.clone()] == "view")
        {
            p.next();
            p.next();
            p.expect("struct")?;
            let name = p.nominal()?;
            p.expect("{")?;
            let mut fields = vec![];
            loop {
                fields.push(p.ident()?);
                p.expect(":")?;
                if !p.eat("Bytes") {
                    return Err(p.limit());
                }
                if !p.eat(",") {
                    break;
                }
            }
            p.expect("}")?;
            records.push(Record { name, fields });
        } else if p.peek() == "pub"
            && p.tokens
                .as_slice()
                .get(1)
                .is_some_and(|t| &s.text()[t.clone()] == "enum")
        {
            p.next();
            p.next();
            let id = p.nominal()?;
            p.expect("{")?;
            let mut members = vec![];
            loop {
                let name = p.nominal()?;
                let payload = p.eat("(");
                let mut end = name.end;
                if payload {
                    p.ident()?;
                    p.expect(":")?;
                    if !p.eat("U64") {
                        return Err(p.limit());
                    }
                    let close = p.span();
                    p.expect(")")?;
                    end = close.end;
                }
                members.push(Variant { name, payload, end });
                if !p.eat(",") {
                    break;
                }
            }
            p.expect("}")?;
            enums.push((id, members));
        } else {
            functions.push(p.function()?)
        }
    }
    Ok(Module {
        extensions,
        structs,
        traits,
        implementations,
        records,
        imports,
        name,
        functions,
        enums,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    fn parse_text(t: &str) -> Checked<Module> {
        parse(&Snapshot::new("t".into(), t.into()))
    }
    #[test]
    fn comments_ranges_and_chains() {
        let t = "// 榫\r\nmodule a pub fn start()->U64{val n_2=9 return n_2-2+1} fn flag()->Bool{return true}";
        let m = parse_text(t).unwrap();
        assert_eq!(&t[m.name], "a");
        assert_eq!(m.functions.len(), 2);
        let f = &m.functions[0];
        assert!(f.public);
        assert_eq!(&t[f.name.clone()], "start");
        assert_eq!(&t[f.result.clone().unwrap()], "U64");
        let Statement::Local(id, _, _) = &f.body[0] else {
            panic!()
        };
        assert_eq!(&t[id.clone()], "n_2");
        let Statement::Return(_, output) = &f.body[1] else {
            panic!()
        };
        let Atom::Scalar(out) = &output.first else {
            panic!()
        };
        assert_eq!(&t[out.clone()], "n_2");
        assert_eq!(
            output
                .rest
                .iter()
                .map(|(o, _)| &t[o.clone()])
                .collect::<Vec<_>>(),
            ["-", "+"]
        );
    }
    #[test]
    fn rejects_malformed_and_incomplete() {
        for t in [
            "",
            "module let",
            "module bad fn",
            "module a fn f()->U64{return 1+}",
            "module a fn f()->U64{return (1)}",
            "module a fn f()->Bool{return false",
            "module a fn f()->U64{val x == 1 return x}",
        ] {
            assert_eq!(parse_text(t).err().unwrap().code, "grammar", "{t}");
        }
    }
    #[test]
    fn unsupported_is_distinct() {
        for t in [
            "module a pub struct S { x: String }",
            "module a fn f()->Bytes{return 1}",
        ] {
            assert_eq!(parse_text(t).err().unwrap().code, "profile")
        }
    }
    #[test]
    fn draft_scope_rejects_non_core_forms() {
        let grammar = [
            (
                "module a\nclass Foo { x: U64 }\nfn f() -> U64 { return 1 }",
                "expected fn",
            ),
            ("module a\nprotocol Named { name: U64 }", "expected fn"),
            (
                "module a\nfn f<'a>(x: read Bytes) -> U64 { return 1 }",
                "expected type or variant name",
            ),
        ];
        for (t, message) in grammar {
            let d = parse_text(t).err().unwrap();
            assert_eq!(d.code, "grammar", "{t}");
            assert!(d.message.contains(message), "{t}: {}", d.message);
        }
        let t = "module a\nfn f() -> U64 { return try g() }\nfn g() -> U64 { return 1 }";
        let d = parse_text(t).err().unwrap();
        assert_eq!(d.code, "profile", "{t}");
        assert_eq!(d.message, "outside the current compiler subset", "{t}");
    }
}

#[cfg(test)]
#[path = "../bootstrap/differential.rs"]
mod differential;

#[cfg(test)]
#[path = "../bootstrap/header/differential.rs"]
mod headers;

#[cfg(test)]
#[path = "../bootstrap/activation/differential.rs"]
mod activation;

#[cfg(test)]
#[path = "../bootstrap/exports/differential.rs"]
mod exports;

#[cfg(test)]
#[path = "../bootstrap/expr/differential.rs"]
mod expression_nodes;

#[cfg(test)]
#[path = "../bootstrap/blocks/differential.rs"]
mod block_nodes;

#[cfg(test)]
#[path = "../bootstrap/links/differential.rs"]
mod link_nodes;

#[cfg(test)]
#[path = "../bootstrap/scalars/differential.rs"]
mod scalar_nodes;
