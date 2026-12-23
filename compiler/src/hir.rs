mod methods;
pub use methods::Implementation;
mod patterns;
mod views;
use crate::{
    Snapshot,
    parse::{self, Atom, Checked, Span, Statement},
};
use serde::Serialize;
use std::collections::HashMap;
pub use views::{Contract, Record, Source};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub enum Type {
    Struct(usize),
    Bound(usize),
    Enum(usize),
    MaybeView,
    MaybeRecord(usize),
    RecordResult {
        record: usize,
        optional: bool,
        error: usize,
    },
    Optional,
    Result {
        optional: bool,
        error: usize,
    },
    U64,
    Bool,
    Bytes,
    View,
    Record(usize),
    Unit,
}
#[derive(Debug, Serialize)]
pub struct SourceModule {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extensions: Vec<String>,
    pub name: String,
    pub file: String,
    pub snapshot: String,
    pub imports: Vec<String>,
}
#[derive(Debug, Serialize)]
pub struct Module {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub structs: Vec<Record>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub traits: Vec<Record>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub implementations: Vec<Implementation>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub records: Vec<Record>,
    pub modules: Vec<SourceModule>,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub name: String,
    pub functions: Vec<Function>,
    pub errors: Vec<ErrorType>,
}
#[derive(Debug, Serialize)]
pub struct Function {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub sources: Contract,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub params: Vec<Param>,
    pub module: String,
    pub name: String,
    pub public: bool,
    pub result: Type,
    pub values: Vec<Value>,
    pub output: Option<usize>,
}
#[derive(Debug, Serialize)]
pub struct Value {
    pub span: Span,
    pub ty: Type,
    pub op: Op,
    #[serde(skip)]
    pub(crate) constant: Option<u64>,
}
#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Op {
    Struct {
        fields: Vec<usize>,
    },
    Get {
        base: usize,
        field: usize,
        bound: Option<usize>,
    },
    Set {
        base: usize,
        field: usize,
        value: usize,
    },
    Adapt {
        base: usize,
        fields: Vec<usize>,
    },
    Slot,
    Save {
        slot: usize,
        value: usize,
    },
    Load {
        slot: usize,
    },
    ErrorValue {
        value: usize,
    },
    Failure {
        value: usize,
    },
    SafeField {
        base: usize,
        field: usize,
    },
    Field {
        base: usize,
        field: usize,
    },
    Record {
        fields: Vec<usize>,
    },
    Parameter {
        index: usize,
    },
    Finish,
    Call {
        #[serde(skip_serializing_if = "Vec::is_empty")]
        args: Vec<usize>,
        function: usize,
    },
    Pack {
        tag: u64,
        value: Option<usize>,
    },
    WrapOk {
        value: usize,
    },
    Tag {
        value: usize,
    },
    Success {
        value: usize,
    },
    Fallback {
        value: usize,
        end: usize,
    },
    Default {
        start: usize,
        value: usize,
    },
    Compare {
        predicate: Predicate,
        left: usize,
        right: usize,
    },
    Branch {
        condition: usize,
        otherwise: usize,
    },
    Repeat {
        target: usize,
    },
    Jump {
        target: usize,
    },
    Return {
        value: usize,
    },
    DropIfLive {
        root: usize,
    },
    Bytes {
        text: String,
    },
    Slice {
        base: usize,
        root: usize,
        lo: usize,
        hi: usize,
    },
    Byte {
        base: usize,
        root: usize,
        index: usize,
    },
    Move {
        source: usize,
    },
    SetByte {
        root: usize,
        index: usize,
        value: usize,
    },
    Stdio {
        channel: Channel,
        value: usize,
    },
    Arg {
        index: usize,
    },
    Length {
        base: usize,
    },
    Zeros {
        length: usize,
    },
    ReadFile {
        path: usize,
    },
    Release {
        root: usize,
        implicit: bool,
    },
    Integer {
        decimal: String,
    },
    Boolean {
        value: bool,
    },
    Bind {
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        mutable: bool,
        name: String,
        value: usize,
    },
    Read {
        binding: usize,
    },
    Add {
        left: usize,
        right: usize,
    },
    Subtract {
        left: usize,
        right: usize,
    },
}

#[derive(Debug, Copy, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Channel {
    Stdout,
    Stderr,
}

#[derive(Debug, Copy, Clone, Serialize)]
pub enum Predicate {
    Equal,
    NotEqual,
    Less,
    Greater,
    LessEqual,
    GreaterEqual,
}

#[derive(Clone)]
struct Write {
    before: usize,
    index: Option<u64>,
    span: Span,
}
type Interval = std::ops::Range<u64>;
fn overlaps(range: Option<&Interval>, index: Option<u64>) -> bool {
    match (range, index) {
        (Some(r), _) if r.is_empty() => false,
        (Some(r), Some(i)) => r.contains(&i),
        _ => true,
    }
}
#[derive(Default, Clone)]
struct State {
    present: std::collections::HashSet<usize>,
    consumed: HashMap<usize, Span>,
    definite: std::collections::HashSet<usize>,
    writes: HashMap<usize, Vec<Write>>,
}
impl State {
    // Consumed on either path blocks access. Only consumption on both paths skips cleanup.
    fn merge(mut self, other: Self, prior: &Self) -> Self {
        self.present.retain(|id| other.present.contains(id));
        self.definite.retain(|k| other.definite.contains(k));
        for (id, span) in other.consumed {
            self.consumed.entry(id).or_insert(span);
        }
        for (id, writes) in other.writes {
            let n = prior.writes.get(&id).map_or(0, Vec::len);
            self.writes
                .entry(id)
                .or_default()
                .extend(writes.into_iter().skip(n));
        }
        self
    }
}
#[derive(Debug, Serialize)]
pub struct ErrorType {
    pub module: String,
    pub name: String,
    pub members: Vec<String>,
    pub payloads: Vec<bool>,
}
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    Value,
    Read,
    Edit,
    Take,
}
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Param {
    pub mode: Mode,
    pub ty: Type,
}
struct Signature {
    method: bool,
    sources: Option<Contract>,
    params: Vec<Param>,
    id: usize,
    result: Type,
    public: bool,
}
#[derive(Default)]
struct Signatures {
    structs: Vec<Record>,
    traits: Vec<Record>,
    implementations: Vec<Implementation>,
    records: Vec<Record>,
    errors: Vec<ErrorType>,
    functions: HashMap<String, HashMap<String, Signature>>,
}
struct Loan {
    root: usize,
    exclusive: bool,
    span: Span,
}
struct Scope<'a> {
    owned_structs: std::collections::HashSet<usize>,
    borrowed_at: HashMap<usize, usize>,
    tests: HashMap<usize, (usize, bool)>,
    loans: Vec<Loan>,
    passed: std::collections::HashSet<usize>,
    module: &'a SourceModule,
    signatures: &'a Signatures,
    result: Type,
    s: &'a Snapshot,
    bindings: HashMap<&'a str, usize>,
    values: Vec<Value>,
    origins: HashMap<usize, views::Origins>,
    inputs: HashMap<usize, Source>,
    declared: Option<&'a Contract>,
    inferred: Contract,
    state: State,
    output: Option<usize>,
    branched: bool,
    owners: Vec<usize>,
    literal_owners: Vec<usize>,
    ranges: HashMap<usize, Interval>,
}
impl Scope<'_> {
    fn push(&mut self, span: Span, ty: Type, op: Op) -> usize {
        let id = self.values.len();
        // Compute once in evaluation order. This fact never replaces a runtime check.
        let known = |n: usize| self.values[n].constant;
        let constant = match &op {
            Op::Integer { decimal } => decimal.parse().ok(),
            Op::Length { base } => self.known_range(*base).map(|r| r.end - r.start),
            Op::Bind {
                mutable: false,
                value,
                ..
            }
            | Op::Read { binding: value } => known(*value),
            Op::Add { left, right } => known(*left)
                .zip(known(*right))
                .and_then(|(a, b)| a.checked_add(b)),
            Op::Subtract { left, right } => known(*left)
                .zip(known(*right))
                .and_then(|(a, b)| a.checked_sub(b)),
            _ => None,
        };
        self.values.push(Value {
            span,
            ty,
            op,
            constant,
        });
        id
    }
    fn lookup(&self, span: Span) -> Checked<usize> {
        let name = &self.s.text()[span.clone()];
        let binding = self.bindings.get(name).copied();
        #[cfg(test)]
        if let Some(id) = binding {
            binding_trace::record(self.s.file(), span.start, self.values[id].span.start);
        }
        binding.ok_or_else(|| {
            self.s
                .diagnostic(span, "unknown", &format!("unknown local {name}"))
        })
    }
    fn access(&self, span: Span) -> Checked<(usize, usize)> {
        let base = self.lookup(span.clone())?;
        if !matches!(self.values[base].ty, Type::Bytes | Type::View) {
            return Err(self
                .s
                .diagnostic(span, "type", "expected Bytes or a byte view"));
        };
        let roots = &self.origins[&base][0];
        for &root in roots {
            self.validate_root(base, root, span.clone())?;
        }
        Ok((base, roots.first().copied().unwrap_or(base)))
    }
    fn validate_root(&self, base: usize, root: usize, span: Span) -> Checked<()> {
        self.check_loan(root, false, span.clone())?;
        if let Some(at) = self.state.consumed.get(&root) {
            let owner = &self.s.text()[self.values[root].span.clone()];
            if root != base {
                return Err(self
                    .s
                    .diagnostic(
                        at.clone(),
                        "conflict",
                        &format!("cannot consume {owner} before the last view use"),
                    )
                    .related(span));
            }
            return Err(self
                .s
                .diagnostic(span, "moved", &format!("{owner} was already consumed"))
                .related(at.clone()));
        }
        // A view becomes invalid only if it is actually used after an overlapping write.
        if base != root
            && let Some(writes) = self.state.writes.get(&root)
        {
            let since = self.borrowed_at.get(&base).copied().unwrap_or(base);
            for write in writes.iter().rev().take_while(|w| w.before > since) {
                if overlaps(self.ranges.get(&base), write.index) {
                    return Err(self
                        .s
                        .diagnostic(
                            write.span.clone(),
                            "conflict",
                            "write overlaps a later view use",
                        )
                        .related(span));
                }
            }
        }
        Ok(())
    }
    fn known_range(&self, value: usize) -> Option<Interval> {
        match &self.values[value].op {
            Op::Bytes { text } => Some(0..text.len() as u64),
            Op::Read { binding: source } | Op::Move { source } => self.ranges.get(source).cloned(),
            Op::Slice { base, lo, hi, .. } => {
                let parent = self.ranges.get(base)?;
                let l = self.values[*lo].constant?;
                let h = self.values[*hi].constant?;
                if l > h || h > parent.end - parent.start {
                    return None;
                }
                Some(parent.start + l..parent.start + h)
            }
            _ => None,
        }
    }
    fn check_loan(&self, root: usize, exclusive: bool, span: Span) -> Checked<()> {
        if let Some(prev) = self
            .loans
            .iter()
            .find(|l| l.root == root && (exclusive || l.exclusive))
        {
            return Err(self
                .s
                .diagnostic(span, "conflict", "overlapping argument access")
                .related(prev.span.clone()));
        }
        Ok(())
    }
    fn consume(&mut self, span: Span) -> Checked<usize> {
        let id = self.lookup(span.clone())?;
        if !self.owners.contains(&id) {
            return Err(self
                .s
                .diagnostic(span, "ownership", "take requires an owned buffer"));
        }
        self.access(span.clone())?;
        self.check_loan(id, true, span.clone())?;
        self.state.definite.insert(id);
        self.state.consumed.insert(id, span);
        Ok(id)
    }
    fn write(&mut self, span: Span, offset: parse::Expression, arg: Atom) -> Checked<()> {
        let (dst, root) = self.access(span.clone())?;
        if dst != root || !matches!(self.values[dst].op, Op::Bind { mutable: true, .. }) {
            return Err(self
                .s
                .diagnostic(span, "immutable", "edit requires a var owner")
                .related(self.values[dst].span.clone()));
        }
        let edit = Loan {
            root,
            exclusive: true,
            span: span.clone(),
        };
        self.loans.push(edit);
        let index = self.index(offset)?;
        let position = self.values[index].constant;
        let value = if let Atom::Byte(src, None, offset) = arg {
            // Only the direct source view may use the disjoint-range exception.
            // Restore the destination loan before evaluating its nested index.
            let edit = self.loans.pop().unwrap();
            let (base, source) = self.access(src.clone())?;
            if self.origins[&base][0].contains(&root) && overlaps(self.ranges.get(&base), position)
            {
                return Err(self
                    .s
                    .diagnostic(span, "conflict", "read overlaps the active edit argument")
                    .related(src));
            }
            self.loans.push(edit);
            self.read_byte(src, base, source, *offset)?
        } else {
            self.atom(arg)?
        };
        self.loans.pop();
        self.require(value, Type::U64)?;
        self.state.writes.entry(root).or_default().push(Write {
            before: self.values.len(),
            index: position,
            span: span.clone(),
        });
        self.push(span, Type::Unit, Op::SetByte { root, index, value });
        Ok(())
    }
    fn reserve_view(&mut self, base: usize, at: &Span) -> usize {
        let start = self.loans.len();
        for &root in &self.origins[&base][0] {
            self.loans.push(Loan {
                root,
                exclusive: false,
                span: at.clone(),
            });
        }
        start
    }
    fn read_byte(
        &mut self,
        span: Span,
        base: usize,
        root: usize,
        offset: parse::Expression,
    ) -> Checked<usize> {
        let start = self.reserve_view(base, &span);
        let index = self.index(offset)?;
        self.loans.truncate(start);
        Ok(self.push(span, Type::U64, Op::Byte { base, root, index }))
    }
    fn index(&mut self, expr: parse::Expression) -> Checked<usize> {
        let n = self.expr(expr)?;
        self.require(n, Type::U64)?;
        Ok(n)
    }
    fn arguments(
        &mut self,
        at: &Span,
        params: &[Param],
        args: Vec<parse::Argument>,
    ) -> Checked<Vec<usize>> {
        if params.len() != args.len() {
            return Err(self
                .s
                .diagnostic(at.clone(), "arity", "wrong number of arguments"));
        }
        let start = self.loans.len();
        let mut ids = Vec::with_capacity(args.len());
        let mut transfers = vec![];
        let mut struct_moves = vec![];
        for (param, arg) in params.iter().zip(args) {
            let mode = arg.mode.as_ref().map(|m| &self.s.text()[m.clone()]);
            if !matches!(
                (param.mode, mode),
                (Mode::Value, None)
                    | (Mode::Read, None | Some("read"))
                    | (Mode::Edit, Some("edit"))
                    | (Mode::Take, Some("take"))
            ) {
                return Err(self.s.diagnostic(
                    arg.mode.unwrap_or_else(|| at.clone()),
                    "mode",
                    &format!("expected {:?} argument", param.mode),
                ));
            }
            if matches!(param.ty, Type::Struct(_) | Type::Bound(_)) {
                let (id, place, span) = self.struct_argument(param, arg, at)?;
                if let Some(root) = place {
                    if param.mode == Mode::Take {
                        struct_moves.push((root, span.clone()));
                    }
                    self.loans.push(Loan {
                        root,
                        exclusive: param.mode != Mode::Read,
                        span,
                    });
                }
                ids.push(id);
                continue;
            }
            if param.mode == Mode::Value {
                let value = self.expr(arg.expr)?;
                self.require(value, param.ty)?;
                ids.push(value);
                continue;
            }
            if param.mode == Mode::Read {
                let id = if matches!(param.ty, Type::Record(_)) {
                    let id = self.expr(arg.expr)?;
                    self.require(id, param.ty)?;
                    id
                } else {
                    self.borrow_expr(arg.expr)?
                };
                for &root in self.origins[&id].iter().flatten() {
                    self.loans.push(Loan {
                        root,
                        exclusive: false,
                        span: self.values[id].span.clone(),
                    });
                }
                ids.push(id);
                continue;
            }
            let parse::Expression {
                first: Atom::Scalar(span),
                rest,
                comparison: None,
                fallback: None,
            } = arg.expr
            else {
                return Err(self.s.diagnostic(
                    at.clone(),
                    "profile",
                    "bind byte arguments before calling",
                ));
            };
            if !rest.is_empty() {
                return Err(self.s.diagnostic(span, "type", "expected byte binding"));
            }
            let (base, root) = self.access(span.clone())?;
            let exclusive = param.mode != Mode::Read;
            self.check_loan(root, exclusive, span.clone())?;
            if param.mode == Mode::Edit {
                if base != root || !matches!(self.values[root].op, Op::Bind { mutable: true, .. }) {
                    return Err(self.s.diagnostic(
                        span,
                        "immutable",
                        "edit requires a mutable owner or edit parameter",
                    ));
                }
                self.state.writes.entry(root).or_default().push(Write {
                    before: self.values.len(),
                    index: None,
                    span: span.clone(),
                });
            }
            if param.mode == Mode::Take {
                if !self.owners.contains(&base) {
                    return Err(self
                        .s
                        .diagnostic(span, "ownership", "cannot transfer a borrow"));
                }
                transfers.push((ids.len(), span.clone()));
            }
            self.passed.insert(root);
            self.loans.push(Loan {
                root,
                exclusive,
                span,
            });
            ids.push(base);
        }
        // Reserve exclusive access during evaluation. If a later argument propagates
        // an error, cleanup still belongs to this caller until the call is entered.
        self.loans.truncate(start);
        for (id, span) in struct_moves {
            self.state.consumed.insert(id, span);
        }
        for (i, span) in transfers {
            let source = self.consume(span.clone())?;
            ids[i] = self.push(span, Type::Bytes, Op::Move { source });
        }
        Ok(ids)
    }
    fn atom(&mut self, a: Atom) -> Checked<usize> {
        match a {
            Atom::Variant(owner, member, payload) => self.variant(owner, member, payload),
            Atom::SafeField(base, at) => {
                let id = self.lookup(base)?;
                self.projection(id, at, true)
            }
            Atom::Method(receiver, mode, at, args) => self.method(*receiver, mode, at, args),
            Atom::Field(base, at) => {
                let id = self.lookup(base)?;
                if matches!(self.values[id].ty, Type::Bound(_)) {
                    return Err(self.s.diagnostic(
                        at,
                        "constraint",
                        "generic fields are hidden. Call the trait requirement with ()",
                    ));
                }
                if matches!(self.values[id].ty, Type::Struct(_)) {
                    let field = self.struct_field(id, at.clone(), false)?;
                    return Ok(self.push(
                        at,
                        Type::U64,
                        Op::Get {
                            base: id,
                            field,
                            bound: None,
                        },
                    ));
                }
                self.project(id, at)
            }
            Atom::Record(at, args) => {
                match self.signatures.nominal(self.s, self.module, at.clone())? {
                    Type::Struct(r) => self.construct_struct(at, r, args),
                    Type::Record(_) => self.construct(at, args),
                    _ => Err(self.s.diagnostic(at, "type", "expected struct constructor")),
                }
            }
            Atom::Move(span) => {
                let source = self.consume(span.clone())?;
                Ok(self.push(span, Type::Bytes, Op::Move { source }))
            }
            Atom::Call(prefix, span, args) => {
                let local = prefix.is_none();
                let text = self.s.text();
                let owner = if let Some(at) = prefix {
                    let name = &text[at.clone()];
                    if self.bindings.contains_key(name) {
                        if self.module.imports.iter().any(|d| d == name) {
                            return Err(self.s.diagnostic(
                                at,
                                "ambiguous_receiver",
                                "name refers to a local and a module",
                            ));
                        }
                        return self.method(Atom::Scalar(at), None, span, args);
                    }
                    if !self.module.imports.iter().any(|m| m == name) {
                        return Err(self.s.diagnostic(at, "import", "module not imported"));
                    }
                    name
                } else {
                    &self.module.name
                };
                let name = &text[span.clone()];
                if local && !self.signatures.functions[&self.module.name].contains_key(name) {
                    if matches!(name, "stdout" | "stderr") {
                        let channel = if name == "stdout" {
                            Channel::Stdout
                        } else {
                            Channel::Stderr
                        };
                        return self.stdio(channel, span, args);
                    }
                    if matches!(name, "arg" | "zeros") {
                        return self.argument(span, args, name == "zeros");
                    }
                    if name == "read" || name == "len" {
                        let base = self.read_bytes(&span, args)?;
                        return if name == "len" {
                            Ok(self.push(span, Type::U64, Op::Length { base }))
                        } else {
                            Ok(self.push(span, Type::Bytes, Op::ReadFile { path: base }))
                        };
                    }
                }
                let Some(sig) = self.signatures.functions[owner].get(name) else {
                    return Err(self.s.diagnostic(span, "unknown", "unknown function"));
                };
                if owner != self.module.name && !sig.public {
                    return Err(self.s.diagnostic(span, "private", "function is private"));
                }
                self.call(sig, span, args, None)
            }
            Atom::Propagate(at, inner) => {
                let value = self.atom(*inner)?;
                let Some((success, error)) = self.values[value].ty.result_parts() else {
                    return Err(self.s.diagnostic(at, "propagation", "expected Result"));
                };
                if self.result.result_parts().map(|p| p.1) != Some(error) {
                    return Err(self.s.diagnostic(
                        at,
                        "propagation",
                        &format!(
                            "cannot propagate {} into {}",
                            self.error_name(error),
                            self.type_name(self.result)
                        ),
                    ));
                }
                let tag = self.push(at.clone(), Type::U64, Op::Tag { value });
                let one = self.push(
                    at.clone(),
                    Type::U64,
                    Op::Integer {
                        decimal: "1".into(),
                    },
                );
                let condition = self.push(
                    at.clone(),
                    Type::Bool,
                    Op::Compare {
                        predicate: Predicate::Less,
                        left: one,
                        right: tag,
                    },
                );
                let branch = self.push(
                    at.clone(),
                    Type::Unit,
                    Op::Branch {
                        condition,
                        otherwise: 0,
                    },
                );
                self.cleanup(0);
                let failure = self.push(at.clone(), self.result, Op::Failure { value });
                self.push(at.clone(), Type::Unit, Op::Return { value: failure });
                self.values[branch].op = Op::Branch {
                    condition,
                    otherwise: self.values.len(),
                };
                Ok(self.with_origins(at, success, Op::Success { value }, value))
            }
            Atom::Error(owner, member) => {
                let Some((_, error)) = self.result.result_parts() else {
                    return Err(self
                        .s
                        .diagnostic(owner, "type", "err requires a Result context"));
                };
                let def = &self.signatures.errors[error];
                if def.name != self.s.text()[owner.clone()] {
                    return Err(self.s.diagnostic(owner, "type", "wrong error enum"));
                }
                let Some(index) = def
                    .members
                    .iter()
                    .position(|m| m == &self.s.text()[member.clone()])
                else {
                    return Err(self
                        .s
                        .diagnostic(member, "variant", "undeclared error variant"));
                };
                if def.payloads[index] {
                    return Err(self
                        .s
                        .diagnostic(member, "payload", "expected error payload"));
                }
                let id = self.push(
                    owner.start..member.end,
                    self.result,
                    Op::Pack {
                        tag: 2 + index as u64,
                        value: None,
                    },
                );
                self.empty_origins(id);
                Ok(id)
            }
            Atom::Wrap(at, inner) => {
                let Some(expr) = inner else {
                    let expected = self.result.result_parts().map_or(self.result, |p| p.0);
                    let ty = if matches!(expected, Type::MaybeRecord(_)) {
                        expected
                    } else {
                        Type::Optional
                    };
                    let id = self.push(
                        at,
                        ty,
                        Op::Pack {
                            tag: 1,
                            value: None,
                        },
                    );
                    self.empty_origins(id);
                    return Ok(id);
                };
                let value = self.expr(*expr)?;
                if &self.s.text()[at.clone()] == "some" {
                    let ty = match self.values[value].ty {
                        Type::Record(r) => Type::MaybeRecord(r),
                        _ => {
                            self.require(value, Type::U64)?;
                            Type::Optional
                        }
                    };
                    Ok(self.with_origins(
                        at,
                        ty,
                        Op::Pack {
                            tag: 0,
                            value: Some(value),
                        },
                        value,
                    ))
                } else {
                    let Some((success, _)) = self.result.result_parts() else {
                        return Err(self
                            .s
                            .diagnostic(at, "type", "ok requires a Result context"));
                    };
                    self.require(value, success)?;
                    Ok(self.with_origins(at, self.result, Op::WrapOk { value }, value))
                }
            }
            Atom::Literal(span) => {
                let text = self.s.text()[span.start + 1..span.end - 1].to_owned();
                Ok(self.push(span, Type::Bytes, Op::Bytes { text }))
            }
            Atom::Slice(span, field, l, h) => {
                let (base, root) = if let Some(at) = field {
                    let id = self.project(self.lookup(span.clone())?, at)?;
                    (id, self.origins[&id][0].first().copied().unwrap_or(id))
                } else {
                    self.access(span.clone())?
                };
                let start = self.reserve_view(base, &span);
                let lo = self.index(*l)?;
                let hi = self.index(*h)?;
                self.loans.truncate(start);
                let id = self.push(span, Type::View, Op::Slice { base, root, lo, hi });
                self.origins.insert(id, self.origins[&base].clone());
                Ok(id)
            }
            Atom::Byte(span, field, i) => {
                let (base, root) = if let Some(at) = field {
                    let id = self.project(self.lookup(span.clone())?, at)?;
                    (id, self.origins[&id][0].first().copied().unwrap_or(id))
                } else {
                    self.access(span.clone())?
                };
                self.read_byte(span, base, root, *i)
            }
            Atom::Scalar(span) => self.scalar(span),
        }
    }
    fn scalar(&mut self, span: Span) -> Checked<usize> {
        let text = &self.s.text()[span.clone()];
        let (ty, op) = match text {
            "true" | "false" => (
                Type::Bool,
                Op::Boolean {
                    value: text == "true",
                },
            ),
            t if t.as_bytes()[0].is_ascii_digit() => {
                let n = t.parse::<u64>().map_err(|_| {
                    self.s
                        .diagnostic(span.clone(), "range", "literal exceeds U64")
                })?;
                (
                    Type::U64,
                    Op::Integer {
                        decimal: n.to_string(),
                    },
                )
            }
            _ => {
                let binding = self.lookup(span.clone())?;
                if matches!(self.values[binding].ty, Type::Struct(_) | Type::Bound(_)) {
                    return Err(self.s.diagnostic(
                        span,
                        "ownership",
                        "implicit record copy is unsupported",
                    ));
                }
                if self.values[binding].ty.record_id().is_some()
                    || self.values[binding].ty == Type::MaybeView
                {
                    self.whole(binding, span.clone())?;
                } else if self.origins.contains_key(&binding) {
                    self.access(span.clone())?;
                    if self.values[binding].ty == Type::Bytes {
                        return Err(self.s.diagnostic(
                            span,
                            "profile",
                            "implicit owner copy is unsupported",
                        ));
                    }
                }
                let ty = self.values[binding].ty;
                if matches!(ty, Type::U64 | Type::Bool)
                    && matches!(self.values[binding].op, Op::Bind { mutable: true, .. })
                {
                    (ty, Op::Load { slot: binding })
                } else {
                    (ty, Op::Read { binding })
                }
            }
        };
        let id = self.push(span, ty, op);
        if let Op::Read { binding } = self.values[id].op
            && let Some(origins) = self.origins.get(&binding)
        {
            self.origins.insert(id, origins.clone());
        }
        Ok(id)
    }
    fn error_name(&self, id: usize) -> String {
        let def = &self.signatures.errors[id];
        if self.signatures.functions.len() > 1 {
            format!("{}.{}", def.module, def.name)
        } else {
            def.name.clone()
        }
    }
    fn type_name(&self, ty: Type) -> String {
        match ty {
            Type::Optional => "U64?".into(),
            Type::Result { optional, error } => format!(
                "Result<U64{}, {}>",
                if optional { "?" } else { "" },
                self.error_name(error)
            ),
            _ => format!("{ty:?}"),
        }
    }
    fn stdio(
        &mut self,
        channel: Channel,
        span: Span,
        args: Vec<parse::Argument>,
    ) -> Checked<usize> {
        let value = self.read_bytes(&span, args)?;
        Ok(self.push(span, Type::Unit, Op::Stdio { channel, value }))
    }
    fn argument(
        &mut self,
        span: Span,
        args: Vec<parse::Argument>,
        allocate: bool,
    ) -> Checked<usize> {
        if args.len() != 1 {
            return Err(self
                .s
                .diagnostic(span, "arity", "wrong number of arguments"));
        }
        let arg = args.into_iter().next().unwrap();
        if let Some(mode) = arg.mode {
            return Err(self.s.diagnostic(mode, "mode", "expected value argument"));
        }
        let index = self.expr(arg.expr)?;
        self.require(index, Type::U64)?;
        if allocate {
            return Ok(self.push(span, Type::Bytes, Op::Zeros { length: index }));
        }
        let id = self.push(span, Type::View, Op::Arg { index });
        self.origins.insert(id, vec![vec![id]]);
        Ok(id)
    }
    fn read_bytes(&mut self, span: &Span, args: Vec<parse::Argument>) -> Checked<usize> {
        if args.len() != 1 {
            return Err(self
                .s
                .diagnostic(span.clone(), "arity", "wrong number of arguments"));
        }
        let arg = args.into_iter().next().unwrap();
        if let Some(mode) = &arg.mode
            && &self.s.text()[mode.clone()] != "read"
        {
            return Err(self
                .s
                .diagnostic(mode.clone(), "mode", "expected Read argument"));
        }
        self.bytes_expr(arg.expr)
    }
    fn bytes_expr(&mut self, expr: parse::Expression) -> Checked<usize> {
        if let Atom::Scalar(span) = &expr.first
            && expr.rest.is_empty()
            && expr.comparison.is_none()
            && expr.fallback.is_none()
            && self.bindings.contains_key(&self.s.text()[span.clone()])
        {
            let (base, root) = self.access(span.clone())?;
            self.passed.insert(root);
            let id = self.push(span.clone(), Type::View, Op::Read { binding: base });
            self.origins.insert(id, self.origins[&base].clone());
            return Ok(id);
        }
        let id = self.expr(expr)?;
        if !matches!(self.values[id].ty, Type::Bytes | Type::View) {
            let span = self.values[id].span.clone();
            return Err(self.s.diagnostic(span, "type", "expected Bytes"));
        }
        Ok(id)
    }
    fn require(&self, id: usize, ty: Type) -> Checked<()> {
        let v = &self.values[id];
        if v.ty != ty {
            return Err(self.s.diagnostic(
                v.span.clone(),
                "type",
                &format!(
                    "expected {}, found {}{}",
                    self.type_name(ty),
                    self.type_name(v.ty),
                    match (ty, v.ty) {
                        (Type::Optional, Type::U64) =>
                            ". Use some(value) for presence or none for absence.",
                        (Type::Optional, Type::Result { optional: true, .. }) =>
                            ". Propagate or handle the error before using the optional payload.",
                        _ => "",
                    }
                ),
            ));
        }
        Ok(())
    }
    fn expr(&mut self, e: parse::Expression) -> Checked<usize> {
        if let Some((op, rhs)) = &e.comparison
            && matches!(rhs.first, Atom::Wrap(_, None))
            && rhs.rest.is_empty()
            && e.rest.is_empty()
            && matches!(&self.s.text()[op.clone()], "==" | "!=")
        {
            let base = if let Atom::Scalar(span) = e.first {
                self.lookup(span)?
            } else {
                self.atom(e.first)?
            };
            return self.none_test(base, op.clone(), &self.s.text()[op.clone()] == "!=");
        }
        let mut left = self.atom(e.first)?;
        for (span, rhs) in e.rest {
            self.require(left, Type::U64)?;
            let right = self.atom(rhs)?;
            self.require(right, Type::U64)?;
            let op = if &self.s.text()[span.clone()] == "+" {
                Op::Add { left, right }
            } else {
                Op::Subtract { left, right }
            };
            left = self.push(span, Type::U64, op);
        }
        if let Some((at, rhs)) = e.comparison {
            let right = self.expr(*rhs)?;
            let predicate = match &self.s.text()[at.clone()] {
                "==" => Predicate::Equal,
                "!=" => Predicate::NotEqual,
                "<" => Predicate::Less,
                ">" => Predicate::Greater,
                "<=" => Predicate::LessEqual,
                ">=" => Predicate::GreaterEqual,
                _ => unreachable!("unexpected comparison token"),
            };
            let ty = self.values[left].ty;
            if ty != Type::U64
                && (!matches!(predicate, Predicate::Equal | Predicate::NotEqual)
                    || ty != Type::Bool)
            {
                return Err(self.s.diagnostic(at, "type", "expected scalar comparison"));
            }
            self.require(right, ty)?;
            left = self.push(
                at,
                Type::Bool,
                Op::Compare {
                    predicate,
                    left,
                    right,
                },
            );
        }
        if let Some(rhs) = e.fallback {
            if self.values[left].ty == Type::MaybeView {
                return self.view_fallback(left, *rhs);
            }
            self.require(left, Type::Optional)?;
            let span = self.values[left].span.clone();
            let start = self.push(
                span.clone(),
                Type::Unit,
                Op::Fallback {
                    value: left,
                    end: 0,
                },
            );
            let prior = self.state.clone();
            let value = self.expr(*rhs)?;
            self.state = std::mem::take(&mut self.state).merge(prior.clone(), &prior);
            self.require(value, Type::U64)?;
            let end = self.push(span, Type::U64, Op::Default { start, value });
            self.values[start].op = Op::Fallback { value: left, end };
            return Ok(end);
        }
        Ok(left)
    }
}
impl Scope<'_> {
    fn cleanup(&mut self, start: usize) {
        for i in (start..self.owners.len()).rev() {
            let root = self.owners[i];
            if !self.state.definite.contains(&root) {
                let op = if self.state.consumed.contains_key(&root) {
                    Op::DropIfLive { root }
                } else {
                    Op::Release {
                        root,
                        implicit: true,
                    }
                };
                self.push(self.values[root].span.clone(), Type::Unit, op);
            }
        }
    }
    // The false edge includes zero trips. Only paths reaching the latch
    // must preserve the ownership assumptions made at the header.
    fn loop_body(
        &mut self,
        at: Span,
        cond: parse::Expression,
        body: Vec<Statement>,
        result: Type,
    ) -> Checked<()> {
        let header = self.values.len();
        let initial = self.state.clone();
        let condition = self.expr(cond)?;
        self.require(condition, Type::Bool)?;
        let exit = self.state.clone();
        let branch = self.push(
            at.clone(),
            Type::Unit,
            Op::Branch {
                condition,
                otherwise: 0,
            },
        );
        if let Some(&(base, true)) = self.tests.get(&condition) {
            self.state.present.insert(base);
        }
        if self.block(body, result)? {
            if let Some((&root, site)) = self
                .state
                .consumed
                .iter()
                .filter(|(root, _)| **root < header && !initial.consumed.contains_key(root))
                .min_by_key(|(_, span)| span.start)
            {
                return Err(self
                    .s
                    .diagnostic(
                        site.clone(),
                        "loop_move",
                        "outer value consumed before the next iteration",
                    )
                    .related(self.values[root].span.clone()));
            }
            if let Some(write) = self
                .state
                .writes
                .iter()
                .filter(|(root, _)| **root < header)
                // Only a binding already visible at the header can carry a
                // borrowed view across the back edge. Local views die at block
                // exit. Include record fields and every possible origin.
                .filter(|(root, _)| {
                    self.bindings.values().any(|base| {
                        base != *root
                            && self.origins.get(base).is_some_and(|origins| {
                                origins.iter().flatten().any(|origin| origin == *root)
                            })
                    })
                })
                .filter_map(|(root, writes)| {
                    writes.get(initial.writes.get(root).map_or(0, Vec::len))
                })
                .min_by_key(|w| w.span.start)
            {
                return Err(self
                    .s
                    .diagnostic(
                        write.span.clone(),
                        "profile",
                        "outer buffer edit with a pre-existing view is not supported",
                    )
                    .related(at));
            }
            if let Some(v) = self.values[header..]
                .iter()
                .find(|v| matches!(v.op, Op::Zeros { .. }))
            {
                return Err(self.s.diagnostic(
                    v.span.clone(),
                    "profile",
                    "allocate the buffer outside the repeating loop",
                ));
            }
            if let Some(v) = self.values[header..]
                .iter()
                .find(|v| matches!(v.op, Op::ReadFile { .. } | Op::Stdio { .. }))
            {
                return Err(self.s.diagnostic(
                    v.span.clone(),
                    "profile",
                    "file and stream operations inside repeating loops are not supported",
                ));
            }
            self.push(at, Type::Unit, Op::Repeat { target: header });
        }
        self.state = exit;
        self.values[branch].op = Op::Branch {
            condition,
            otherwise: self.values.len(),
        };
        Ok(())
    }
    fn block(&mut self, body: Vec<Statement>, result: Type) -> Checked<bool> {
        let s = self.s;
        let text = s.text();
        let mut live = true;
        let saved = self.bindings.clone();
        let base = self.owners.len();
        for statement in body {
            if !live {
                return Err(self.s.diagnostic(
                    self.values.last().unwrap().span.clone(),
                    "unreachable",
                    "both branches returned",
                ));
            }
            let (span, expr, mutable) = match statement {
                Statement::Match(at, expr, arms, target) => {
                    live = self.matching(at, expr, arms, target)?;
                    continue;
                }
                Statement::Yield(_) => unreachable!(),
                Statement::Unpack(fields, base) => {
                    let base = self.lookup(base)?;
                    for field in fields {
                        let name = &text[field.clone()];
                        if self.bindings.contains_key(name) {
                            return Err(s.diagnostic(field, "duplicate", "duplicate local"));
                        }
                        let value = self.project(base, field.clone())?;
                        let id = self.push(
                            field,
                            Type::View,
                            Op::Bind {
                                name: name.into(),
                                value,
                                mutable: false,
                            },
                        );
                        self.origins.insert(id, self.origins[&value].clone());
                        self.bindings.insert(name, id);
                    }
                    continue;
                }
                Statement::Return(at, expr) => {
                    let value = if result == Type::View {
                        self.borrow_expr(expr)?
                    } else {
                        self.expr(expr)?
                    };
                    self.require(value, result)?;
                    if result == Type::View || result.record_id().is_some() {
                        self.verify_return(value)?;
                    }
                    self.cleanup(0);
                    if self.branched {
                        self.push(at, Type::Unit, Op::Return { value });
                    } else {
                        self.output = Some(value)
                    }
                    live = false;
                    continue;
                }
                Statement::While(at, condition, body) => {
                    self.loop_body(at, condition, body, result)?;
                    continue;
                }
                Statement::Update(name, expr) => {
                    let slot = self.lookup(name.clone())?;
                    if !matches!(self.values[slot].op, Op::Bind { mutable: true, .. }) {
                        return Err(s
                            .diagnostic(name, "immutable", "assignment requires var")
                            .related(self.values[slot].span.clone()));
                    }
                    let ty = self.values[slot].ty;
                    if !matches!(ty, Type::U64 | Type::Bool) {
                        return Err(s.diagnostic(
                            name,
                            "profile",
                            "assignment requires scalar var",
                        ));
                    }
                    let value = self.expr(expr)?;
                    self.require(value, ty)?;
                    self.push(name, Type::Unit, Op::Save { slot, value });
                    continue;
                }
                Statement::If(at, condition, yes, no) => {
                    let id = self.expr(condition)?;
                    self.require(id, Type::Bool)?;
                    let prior = self.state.clone();
                    let branch = self.push(
                        at.clone(),
                        Type::Unit,
                        Op::Branch {
                            condition: id,
                            otherwise: 0,
                        },
                    );
                    if let Some(&(base, true)) = self.tests.get(&id) {
                        self.state.present.insert(base);
                    }
                    let then_live = self.block(yes, result)?;
                    let then_state = std::mem::replace(&mut self.state, prior.clone());
                    let jump = then_live
                        .then(|| self.push(at.clone(), Type::Unit, Op::Jump { target: 0 }));
                    self.values[branch].op = Op::Branch {
                        condition: id,
                        otherwise: self.values.len(),
                    };
                    if let Some(&(base, false)) = self.tests.get(&id) {
                        self.state.present.insert(base);
                    }
                    let else_live = self.block(no, result)?;
                    if let Some(j) = jump {
                        self.values[j].op = Op::Jump {
                            target: self.values.len(),
                        }
                    }
                    match (then_live, else_live) {
                        (true, true) => {
                            self.state = then_state.merge(std::mem::take(&mut self.state), &prior)
                        }
                        (true, false) => self.state = then_state,
                        (false, true) => {}
                        (false, false) => live = false,
                    }
                    continue;
                }

                Statement::Assign(name, member, expr) => {
                    let base = self.lookup(name)?;
                    let field = self.struct_field(base, member.clone(), true)?;
                    let value = self.expr(expr)?;
                    self.require(value, Type::U64)?;
                    self.struct_field(base, member.clone(), true)?;
                    self.push(member, Type::Unit, Op::Set { base, field, value });
                    continue;
                }
                Statement::Invoke(call) => {
                    let id = self.atom(call)?;
                    self.require(id, Type::Unit)?;
                    continue;
                }
                Statement::Local(span, expr, mutable) => (span, expr, mutable),
                Statement::SetByte(span, offset, arg) => {
                    self.write(span, *offset, arg)?;
                    continue;
                }
                Statement::Release(span) => {
                    let binding = self.consume(span.clone())?;
                    self.push(
                        span,
                        Type::Unit,
                        Op::Release {
                            root: binding,
                            implicit: false,
                        },
                    );
                    continue;
                }
            };
            let name = &text[span.clone()];
            if let Some(&prev) = self.bindings.get(name) {
                return Err(s
                    .diagnostic(span, "duplicate", "duplicate local")
                    .related(self.values[prev].span.clone()));
            }
            let value = self.expr(expr)?;
            let id = self.push(
                span,
                self.values[value].ty,
                Op::Bind {
                    mutable,
                    name: name.into(),
                    value,
                },
            );
            if matches!(self.values[value].ty, Type::Struct(_)) {
                self.owned_structs.insert(id);
            } else if mutable
                && !matches!(self.values[value].ty, Type::Bytes | Type::Bool | Type::U64)
            {
                return Err(s.diagnostic(
                    self.values[id].span.clone(),
                    "profile",
                    "var requires a scalar, owned buffer or value struct",
                ));
            }
            if let Some(range) = self.known_range(value) {
                self.ranges.insert(id, range);
            }
            match self.values[value].op {
                Op::Bytes { .. } | Op::Move { .. } | Op::ReadFile { .. } | Op::Zeros { .. } => {
                    self.origins.insert(id, vec![vec![id]]);
                    self.owners.push(id);
                    if matches!(self.values[value].op, Op::Bytes { .. }) {
                        self.literal_owners.push(id);
                    }
                }
                _ => {
                    if let Some(origins) = self.origins.get(&value) {
                        self.origins.insert(id, origins.clone());
                    }
                }
            }
            self.bindings.insert(name, id);
        }

        if live {
            self.cleanup(base)
        }
        for id in self.owners.drain(base..) {
            self.state.consumed.remove(&id);
            self.state.definite.remove(&id);
            self.state.writes.remove(&id);
        }
        self.bindings = saved;
        Ok(live)
    }
}
fn declare_types(
    s: &Snapshot,
    m: &mut parse::Module,
    module: &SourceModule,
    signatures: &mut Signatures,
) -> Checked<()> {
    let text = s.text();
    let mut seen = std::collections::HashSet::new();
    for (items, output) in [
        (&mut m.structs, &mut signatures.structs),
        (&mut m.traits, &mut signatures.traits),
        (&mut m.records, &mut signatures.records),
    ] {
        for r in std::mem::take(items) {
            let key = &text[r.name.clone()];
            if matches!(key, "U64" | "Bool" | "Bytes" | "Option" | "Result" | "Unit")
                || !seen.insert(key)
            {
                return Err(s.diagnostic(r.name, "duplicate", "duplicate type"));
            }
            let mut fields = vec![];
            for at in r.fields {
                let name = &text[at.clone()];
                if fields.iter().any(|f| f == name) {
                    return Err(s.diagnostic(at, "duplicate", "duplicate field"));
                }
                fields.push(name.to_string());
            }
            output.push(Record {
                module: module.name.clone(),
                name: key.into(),
                fields,
            });
        }
    }
    for (name, variants) in std::mem::take(&mut m.enums) {
        let key = &text[name.clone()];
        if matches!(key, "U64" | "Bool" | "Bytes" | "Option" | "Result" | "Unit")
            || !seen.insert(key)
        {
            return Err(s.diagnostic(name, "duplicate", "duplicate type"));
        }
        let mut members = vec![];
        let mut payloads = vec![];
        for variant in variants {
            payloads.push(variant.payload);
            let v = variant.name;
            let n = &text[v.clone()];
            if members.iter().any(|m| m == n) {
                return Err(s.diagnostic(v, "duplicate", "duplicate error variant"));
            }
            members.push(n.to_owned());
        }
        signatures.errors.push(ErrorType {
            module: module.name.clone(),
            name: key.into(),
            members,
            payloads,
        });
    }
    Ok(())
}

fn declare_functions(
    s: &Snapshot,
    m: &parse::Module,
    module: &SourceModule,
    signatures: &mut Signatures,
    base: usize,
    warnings: &mut Vec<crate::Migration>,
) -> Checked<()> {
    let text = s.text();
    let mut names = HashMap::new();
    let mut functions = HashMap::new();
    for f in &m.functions {
        if matches!(
            &text[f.name.clone()],
            "slice" | "byte" | "release" | "moveBytes" | "setByte"
        ) {
            return Err(s.diagnostic(f.name.clone(), "profile", "shadowed byte intrinsic"));
        }
        let name = &text[f.name.clone()];
        let generic = if let Some((ty, bound)) = &f.generic {
            Some((
                &text[ty.clone()],
                signatures.bound(s, module, bound.clone())?,
            ))
        } else {
            None
        };
        let mut params = vec![];
        let mut seen = HashMap::new();
        for p in &f.params {
            if let Some(prev) = seen.insert(&text[p.name.clone()], p.name.clone()) {
                return Err(s
                    .diagnostic(p.name.clone(), "duplicate", "duplicate parameter")
                    .related(prev));
            }
            let ty = match &text[p.ty.clone()] {
                n if generic.is_some_and(|(t, _)| t == n) => Type::Bound(generic.unwrap().1),
                "U64" => Type::U64,
                "Bool" => Type::Bool,
                "Bytes" => Type::Bytes,
                _ => signatures.nominal(s, module, p.ty.clone())?,
            };
            let mode = match (&ty, p.mode.as_ref().map(|m| &text[m.clone()])) {
                (Type::Struct(_) | Type::Bound(_), Some("read")) => Mode::Read,
                (Type::Struct(_), Some("edit")) => Mode::Edit,
                (Type::Struct(_), Some("take")) => Mode::Take,
                (Type::Struct(_) | Type::Bound(_), _) => {
                    return Err(s.diagnostic(
                        p.ty.clone(),
                        "mode",
                        "records require a mode and generic parameters require read",
                    ));
                }
                (Type::Record(_), Some("read")) => Mode::Read,
                (Type::Record(_), _) => {
                    return Err(s.diagnostic(p.ty.clone(), "mode", "view record requires read"));
                }
                (Type::Bytes, Some("read")) => Mode::Read,
                (Type::Bytes, Some("edit")) => Mode::Edit,
                (Type::Bytes, Some("take")) => Mode::Take,
                (Type::Bytes, _) => {
                    return Err(s.diagnostic(
                        p.ty.clone(),
                        "mode",
                        "Bytes requires read, edit or take",
                    ));
                }
                (_, None) => Mode::Value,
                _ => {
                    return Err(s.diagnostic(
                        p.name.clone(),
                        "profile",
                        "scalar parameters use value passing",
                    ));
                }
            };
            params.push(Param { ty, mode });
        }
        if generic.is_some()
            && params
                .iter()
                .filter(|p| matches!(p.ty, Type::Bound(_)))
                .count()
                != 1
        {
            return Err(s.diagnostic(
                f.name.clone(),
                "generic",
                "expected one constrained parameter",
            ));
        }
        let base_ty = match f.result.clone().map(|r| &text[r]).unwrap_or("Unit") {
            "U64" => Type::U64,
            "Bool" => Type::Bool,
            "Bytes" => Type::View,
            "Unit" => Type::Unit,
            _ => signatures.nominal(s, module, f.result.clone().unwrap())?,
        };
        if let Some(span) = &f.view {
            match base_ty {
                Type::View => {}
                Type::Record(id) if !f.optional && f.error.is_none() => {
                    warnings.push(crate::Migration {
                        file: s.file.clone(),
                        function: format!("{}.{}", module.name, &text[f.name.clone()]),
                        code: "redundant_view",
                        span: span.clone(),
                        replacement: if &text[span.clone()] == "view" {
                            String::new()
                        } else {
                            format!("-> {}", signatures.records[id].name)
                        },
                    });
                }
                _ => {
                    return Err(s.diagnostic(
                        span.clone(),
                        "view_type",
                        "view requires a direct Bytes return",
                    ));
                }
            }
        }
        let ty = if let Some(span) = &f.error {
            let key = &text[span.clone()];
            let mut candidates = signatures.errors.iter().enumerate().filter(|(_, e)| {
                e.name == key && (e.module == module.name || module.imports.contains(&e.module))
            });
            let Some((error, first)) = candidates.next() else {
                return Err(s.diagnostic(span.clone(), "unknown", "undeclared error type"));
            };
            if signatures.records.iter().any(|r| {
                r.name == key && (r.module == module.name || module.imports.contains(&r.module))
            }) {
                return Err(s.diagnostic(span.clone(), "ambiguous", "ambiguous type"));
            }
            if let Some((_, other)) = candidates.next() {
                return Err(s.diagnostic(
                    span.clone(),
                    "ambiguous",
                    &format!("{key} exported by {} and {}", first.module, other.module),
                ));
            }
            if first.payloads.contains(&true) {
                return Err(s.diagnostic(
                    span.clone(),
                    "profile",
                    "Result errors require payload-free variants",
                ));
            }
            match base_ty {
                Type::Record(record) => Type::RecordResult {
                    record,
                    optional: f.optional,
                    error,
                },
                Type::U64 => Type::Result {
                    optional: f.optional,
                    error,
                },
                _ => {
                    return Err(s.diagnostic(
                        span.clone(),
                        "profile",
                        "unsupported Result payload",
                    ));
                }
            }
        } else if f.optional {
            match base_ty {
                Type::Record(r) => Type::MaybeRecord(r),
                Type::U64 => Type::Optional,
                _ => {
                    return Err(s.diagnostic(
                        f.name.clone(),
                        "profile",
                        "unsupported optional payload",
                    ));
                }
            }
        } else {
            base_ty
        };
        if let Some(prev) = names.insert(name, f.name.clone()) {
            return Err(s
                .diagnostic(f.name.clone(), "duplicate", "duplicate function")
                .related(prev));
        }
        functions.insert(
            name.to_owned(),
            Signature {
                method: generic.is_none()
                    && f.params
                        .first()
                        .is_some_and(|p| &text[p.name.clone()] == "self")
                    && params[0].mode != Mode::Value,
                sources: signatures.contract(s, f, &params, base_ty)?,
                params,
                id: base + functions.len(),
                result: ty,
                public: f.public,
            },
        );
    }
    signatures.functions.insert(module.name.clone(), functions);
    Ok(())
}

fn check_body(
    s: &Snapshot,
    f: parse::Function,
    module: &SourceModule,
    signatures: &Signatures,
) -> Checked<Function> {
    let text = s.text();
    let sig = &signatures.functions[&module.name][&text[f.name.clone()]];
    let result = sig.result;
    let mut scope = Scope {
        owned_structs: Default::default(),
        borrowed_at: HashMap::new(),
        tests: HashMap::new(),
        loans: vec![],
        passed: Default::default(),
        signatures,
        module,
        result,
        s,
        bindings: HashMap::new(),
        values: vec![],
        origins: HashMap::new(),
        inputs: HashMap::new(),
        declared: sig.sources.as_ref(),
        inferred: vec![],
        state: State::default(),
        output: None,
        branched: f.body.iter().any(|s| {
            matches!(
                s,
                Statement::If(..) | Statement::Match(..) | Statement::While(..)
            )
        }),
        literal_owners: vec![],
        owners: vec![],

        ranges: HashMap::new(),
    };

    for (index, (p, param)) in f.params.iter().zip(&sig.params).enumerate() {
        let name = &text[p.name.clone()];
        let value = scope.push(p.name.clone(), param.ty, Op::Parameter { index });
        let id = scope.push(
            p.name.clone(),
            param.ty,
            Op::Bind {
                name: name.into(),
                value,
                mutable: param.mode == Mode::Edit,
            },
        );
        scope.bindings.insert(name, id);
        if param.ty == Type::Bytes {
            scope.origins.insert(id, vec![vec![id]]);
            if param.mode == Mode::Read {
                scope.inputs.insert(
                    id,
                    Source {
                        param: index,
                        field: 0,
                    },
                );
            }
        }
        if let Type::Record(r) = param.ty {
            let mut origins = vec![];
            for field in 0..signatures.records[r].fields.len() {
                let root = scope.push(p.name.clone(), Type::View, Op::Field { base: id, field });
                scope.inputs.insert(
                    root,
                    Source {
                        param: index,
                        field,
                    },
                );
                origins.push(vec![root]);
            }
            scope.origins.insert(id, origins);
        }
        if param.mode == Mode::Take && matches!(param.ty, Type::Struct(_)) {
            scope.owned_structs.insert(id);
        } else if param.mode == Mode::Take {
            scope.owners.push(id);
        }
    }
    if scope.block(f.body, result)? {
        if result != Type::Unit {
            return Err(s.diagnostic(f.name, "missing_return", "not all paths return a value"));
        }
        scope.cleanup(0);
        scope.push(f.name.clone(), Type::Unit, Op::Finish);
    }
    let buffers: std::collections::HashSet<_> = scope
        .values
        .iter()
        .filter_map(|v| match v.op {
            Op::Move { source } => Some(source),
            Op::SetByte { root, .. }
            | Op::Slice { root, .. }
            | Op::Byte { root, .. }
            | Op::Release {
                root,
                implicit: false,
            } => Some(root),
            _ => None,
        })
        .collect();

    for root in &scope.literal_owners {
        if !buffers.contains(root) && !scope.passed.contains(root) {
            return Err(s.diagnostic(
                scope.values[*root].span.clone(),
                "profile",
                "literal requires byte context",
            ));
        }
    }
    Ok(Function {
        sources: sig.sources.clone().unwrap_or(scope.inferred),
        params: sig.params.clone(),
        module: module.name.clone(),
        name: text[f.name].into(),
        public: f.public,
        result,
        values: scope.values,
        output: scope.output,
    })
}

pub(crate) fn check<'a>(
    files: Vec<&'a Snapshot>,
    warnings: &mut Vec<crate::Migration>,
) -> Result<Module, (&'a Snapshot, crate::Diagnostic)> {
    let mut units = std::collections::BTreeMap::new();
    for s in files {
        let m = parse::parse(s).map_err(|e| (s, e))?;
        let name = &s.text()[m.name.clone()];
        if units.contains_key(name) {
            return Err((
                s,
                s.diagnostic(m.name, "duplicate_module", "duplicate module"),
            ));
        }
        units.insert(name, (s, m));
    }
    // Allocate IDs by module name and declaration order, independent of input paths.
    let mut signatures = Signatures::default();
    let mut modules = vec![];
    let names: std::collections::HashSet<_> = units.keys().copied().collect();
    for (&name, (s, m)) in &mut units {
        let s = *s;
        let mut imports = vec![];
        for span in &m.imports {
            let dep = &s.text()[span.clone()];
            let issue = if dep == name {
                Some("self import")
            } else if !names.contains(dep) {
                Some("missing module")
            } else if imports.iter().any(|n| n == dep) {
                Some("duplicate import")
            } else {
                None
            };
            if let Some(msg) = issue {
                return Err((s, s.diagnostic(span.clone(), "import", msg)));
            }
            imports.push(dep.to_owned());
        }
        let module = SourceModule {
            extensions: vec![],
            name: name.into(),
            file: s.file.clone(),
            snapshot: s.id.clone(),
            imports,
        };
        declare_types(s, m, &module, &mut signatures).map_err(|e| (s, e))?;
        modules.push(module);
    }
    let mut base = 0;
    for ((s, m), module) in units.values().zip(&modules) {
        declare_functions(s, m, module, &mut signatures, base, warnings).map_err(|e| (*s, e))?;
        base += m.functions.len();
    }
    for ((s, m), module) in units.values().zip(&mut modules) {
        signatures
            .link_methods(s, module, m, &units)
            .map_err(|e| (*s, e))?;
    }
    let mut functions: Vec<Option<Function>> = (0..base).map(|_| None).collect();
    let mut locations = vec![];
    let mut pending = vec![];
    let mut declared = vec![];
    for ((s, m), module) in units.into_values().zip(&modules) {
        for f in m.functions {
            let index = locations.len();
            locations.push((s, f.name.clone()));
            if signatures.functions[&module.name][&s.text()[f.name.clone()]]
                .sources
                .is_none()
            {
                pending.push((index, s, module, f));
            } else {
                declared.push((index, s, module, f));
            }
        }
    }
    // Only inferred signatures can block other bodies. Resolve them before
    // consuming the ordinary ASTs, preserving the preassigned function IDs.
    while !pending.is_empty() {
        let count = pending.len();
        let mut deferred = vec![];
        for (id, s, module, f) in pending {
            match check_body(s, f.clone(), module, &signatures) {
                Ok(body) => {
                    let sig = signatures
                        .functions
                        .get_mut(&module.name)
                        .unwrap()
                        .get_mut(&body.name)
                        .unwrap();
                    if sig.sources.is_none() {
                        sig.sources = Some(body.sources.clone());
                    }
                    functions[id] = Some(body);
                }
                Err(e) if e.code == "pending" => deferred.push((id, s, module, f)),
                Err(e) => return Err((s, e)),
            }
        }
        if count == deferred.len() {
            let (_, s, _, f) = &deferred[0];
            return Err((
                *s,
                s.diagnostic(f.name.clone(), "profile", "recursive origin inference"),
            ));
        }
        pending = deferred;
    }
    for (id, s, module, f) in declared {
        functions[id] = Some(check_body(s, f, module, &signatures).map_err(|e| (s, e))?);
    }
    let functions: Vec<_> = functions.into_iter().map(Option::unwrap).collect();
    // Recursive calls remain outside the supported profile.
    let mut degree = vec![0usize; functions.len()];
    for f in &functions {
        for v in &f.values {
            if let Op::Call { function, .. } = v.op {
                degree[function] += 1
            }
        }
    }
    let mut ready: Vec<_> = (0..functions.len()).filter(|i| degree[*i] == 0).collect();
    while let Some(i) = ready.pop() {
        for v in &functions[i].values {
            if let Op::Call { function, .. } = v.op {
                degree[function] -= 1;
                if degree[function] == 0 {
                    ready.push(function)
                }
            }
        }
    }
    if let Some(mut i) = degree.iter().position(|n| *n != 0) {
        // Kahn leaves both cycles and their callees. Follow remaining callers
        // until we reach a declaration that actually participates in a cycle.
        let mut caller = vec![0; functions.len()];
        for (from, f) in functions.iter().enumerate() {
            if degree[from] > 0 {
                for v in &f.values {
                    if let Op::Call { function, .. } = v.op {
                        caller[function] = from;
                    }
                }
            }
        }
        for _ in 0..functions.len() {
            i = caller[i];
        }
        let (s, span) = &locations[i];
        return Err((
            *s,
            s.diagnostic(span.clone(), "profile", "recursive calls are unsupported"),
        ));
    }
    Ok(Module {
        name: if modules.len() == 1 {
            modules[0].name.clone()
        } else {
            String::new()
        },
        modules,
        functions,
        structs: signatures.structs,
        traits: signatures.traits,
        implementations: signatures.implementations,
        records: signatures.records,
        errors: signatures.errors,
    })
}

#[cfg(test)]
#[path = "../bootstrap/bindings/differential.rs"]
mod binding_trace;
