//! Checked operations fall through on success and exit on failure.
use crate::hir::{Channel, Mode, Module, Op, Predicate, Type};

#[derive(Debug, Copy, Clone)]
pub enum Operand {
    Constant(u64),
    Result(usize),
    Tag(usize),
}
#[derive(Debug, Copy, Clone)]
pub enum Arithmetic {
    Add,
    Subtract,
}
#[derive(Debug, Copy, Clone)]
pub enum Terminator {
    Ref(Mode),
    Parameter(usize, Mode),
    Call(usize),
    Project(usize, usize),
    ReturnViews(usize, Option<Operand>),
    EmptyView,
    Slot(bool),
    Save(usize, Operand),
    Load(usize),
    SaveView(usize, usize),
    LoadView(usize),
    Fallback(Operand, Operand, usize),
    SetDefault(usize, Operand),
    LoadDefault(usize),
    Tagged(Operand, Operand),
    Compare(Predicate, Operand, Operand),
    Branch(Operand, usize),
    Jump(usize),
    Repeat(usize),
    Rearm(usize),
    Event(usize),
    Buffer(usize),
    Slice(usize, Operand, Operand),
    Length(usize),
    Byte(usize, Operand),
    Store(usize, Operand, Operand),
    Stdio(Channel, usize),
    Arg(Operand),
    ReadFile(usize),
    Zeros(Operand),
    Checked(Arithmetic, Operand, Operand),
    Return(Operand),
}
#[derive(Debug)]
pub enum Argument {
    Ref(usize, Mode),
    Scalar(Operand),
    Bytes(usize, Mode),
}
#[derive(Debug)]
pub struct Call {
    pub tagged: bool,
    pub views: usize,
    pub function: usize,
    pub args: Vec<Argument>,
}
#[derive(Debug)]
pub struct Program {
    pub(crate) returns: Vec<Vec<usize>>,
    pub(crate) calls: Vec<Call>,
    pub(crate) written: Vec<bool>,
    blocks: Vec<Terminator>,
    data: Vec<String>,
    events: Vec<Event>,
    helpers: Vec<(usize, Program)>,
    errors: Vec<String>,
}
#[derive(Debug)]
pub struct Event {
    pub root: usize,
    pub text: String,
    pub conditional: bool,
}

impl Program {
    pub fn helpers(&self) -> &[(usize, Program)] {
        &self.helpers
    }
    pub fn errors(&self) -> &[String] {
        &self.errors
    }
    pub fn blocks(&self) -> &[Terminator] {
        &self.blocks
    }
    pub fn data(&self) -> &[String] {
        &self.data
    }
    pub fn events(&self) -> &[Event] {
        &self.events
    }
    #[cfg(test)]
    fn verify(blocks: Vec<Terminator>, data: Vec<String>) -> Result<Self, &'static str> {
        Self::verify_cfg(blocks, data, vec![], vec![], vec![])
    }
    fn verify_cfg(
        blocks: Vec<Terminator>,
        data: Vec<String>,
        events: Vec<Event>,
        calls: Vec<Call>,
        returns: Vec<Vec<usize>>,
    ) -> Result<Self, &'static str> {
        // Removing structured back edges leaves topological order. A latch
        // may only repeat a dominating header, so cannot bypass a definition.
        let mut written = vec![false; data.len()];
        let mut parent = vec![usize::MAX; blocks.len()];
        if !blocks.is_empty() {
            parent[0] = 0;
        }
        for (i, block) in blocks.iter().enumerate() {
            if parent[i] == usize::MAX {
                return Err("unreachable_block");
            }
            let dominates = |n: usize| {
                let mut current = i;
                while current > n {
                    current = parent[current]
                }
                current == n && n < i
            };
            let scalar_call =
                |n: usize| matches!(blocks.get(n),Some(Terminator::Call(k)) if calls[*k].views==0);
            let defined = |op: &Operand| match op {
                Operand::Constant(_) => true,
                Operand::Tag(n) => {
                    dominates(*n)
                        && matches!(blocks[*n],Terminator::Call(site) if calls[site].tagged || calls[site].views==0)
                }
                Operand::Result(n) => {
                    dominates(*n)
                        && (scalar_call(*n)
                            || matches!(
                                blocks[..i].get(*n),
                                Some(
                                    Terminator::Parameter(_, Mode::Value)
                                        | Terminator::Checked(..)
                                        | Terminator::Length(_)
                                        | Terminator::Byte(..)
                                        | Terminator::Compare(..)
                                        | Terminator::LoadDefault(_)
                                        | Terminator::Load(_)
                                )
                            ))
                }
            };
            let view = |n: usize| {
                dominates(n)
                    && matches!(
                        blocks[..i].get(n),
                        Some(
                            Terminator::Parameter(_, Mode::Read | Mode::Edit | Mode::Take)
                                | Terminator::Project(..)
                                | Terminator::EmptyView
                                | Terminator::LoadView(_)
                                | Terminator::Buffer(_)
                                | Terminator::Arg(_)
                                | Terminator::Zeros(_)
                                | Terminator::ReadFile(_)
                                | Terminator::Slice(..)
                        )
                    )
            };
            let mut successors = [Some(i + 1), None];
            let slot =
                |n: usize| dominates(n) && matches!(blocks.get(n), Some(Terminator::Fallback(..)));
            let cell = |n: usize, write: bool| {
                dominates(n)
                    && match blocks[n] {
                        Terminator::Slot(false) => true,
                        Terminator::Ref(mode) => !write || mode == Mode::Edit,
                        _ => false,
                    }
            };
            match block {
                Terminator::Ref(_) => {}
                Terminator::Parameter(..) => {}
                Terminator::Project(call, field)
                    if dominates(*call)
                        && matches!(blocks[*call],Terminator::Call(site) if *field<calls[site].views) =>
                    {}
                Terminator::Slot(_) | Terminator::EmptyView => {}
                Terminator::Save(k, v) if cell(*k, true) && defined(v) => {}
                Terminator::Load(k) if cell(*k, false) => {}
                Terminator::SaveView(k, v)
                    if dominates(*k)
                        && matches!(blocks[*k], Terminator::Slot(true))
                        && view(*v) => {}
                Terminator::LoadView(k)
                    if dominates(*k) && matches!(blocks[*k], Terminator::Slot(true)) => {}
                Terminator::ReturnViews(k, tag)
                    if tag.as_ref().is_none_or(defined)
                        && returns.get(*k).is_some_and(|fields| {
                            !fields.is_empty()
                                && fields.len() == returns[0].len()
                                && fields.iter().all(|i| view(*i))
                        }) =>
                {
                    continue;
                }
                Terminator::Call(site) => {
                    let call = calls.get(*site).ok_or("undefined_call")?;
                    for arg in &call.args {
                        match arg {
                            Argument::Ref(k, mode) if cell(*k, *mode == Mode::Edit) => {}
                            Argument::Scalar(v) if defined(v) => {}
                            Argument::Bytes(base, mode) if view(*base) => {
                                if *mode != Mode::Read {
                                    match blocks[*base] {
                                        Terminator::Buffer(n) => written[n] = true,
                                        // read(path) owns a private heap allocation, unlike arg(i).
                                        Terminator::Zeros(_)
                                        | Terminator::ReadFile(_)
                                        | Terminator::Parameter(_, Mode::Edit | Mode::Take) => {}
                                        _ => return Err("readonly_argument"),
                                    }
                                }
                            }
                            _ => return Err("undefined_argument"),
                        }
                    }
                }
                Terminator::Fallback(tag, value, target)
                    if defined(tag)
                        && defined(value)
                        && matches!(blocks.get(*target),Some(Terminator::LoadDefault(n)) if *n==i) =>
                {
                    successors[1] = Some(*target)
                }
                Terminator::SetDefault(n, value) if slot(*n) && defined(value) => {}
                Terminator::LoadDefault(n) if slot(*n) => {}
                Terminator::Tagged(tag, value) if defined(tag) && defined(value) => continue,
                Terminator::Compare(_, a, b) if defined(a) && defined(b) => {}
                Terminator::Branch(c, target) if defined(c) => successors[1] = Some(*target),
                Terminator::Jump(target) => successors[0] = Some(*target),
                Terminator::Repeat(target) if dominates(*target) => continue,
                Terminator::Rearm(_) => {}
                Terminator::Event(n) if *n < events.len() => {}
                Terminator::Buffer(n) if *n < data.len() => {}
                Terminator::Slice(n, l, h) if view(*n) && defined(l) && defined(h) => {}
                Terminator::Length(base) | Terminator::Stdio(_, base) if view(*base) => {}
                Terminator::Zeros(index) | Terminator::Arg(index) if defined(index) => {}
                Terminator::ReadFile(base) if view(*base) => {}
                Terminator::Store(n, index, value)
                    if dominates(*n)
                        && matches!(
                            blocks[..i].get(*n),
                            Some(
                                Terminator::Buffer(_)
                                    | Terminator::Zeros(_)
                                    | Terminator::ReadFile(_)
                                    | Terminator::Parameter(_, Mode::Edit | Mode::Take)
                            )
                        )
                        && defined(index)
                        && defined(value) =>
                {
                    if let Terminator::Buffer(k) = blocks[*n] {
                        written[k] = true;
                    }
                }
                Terminator::Byte(n, index) if view(*n) && defined(index) => {}
                Terminator::Checked(_, a, b) if defined(a) && defined(b) => {}
                Terminator::Return(v) if defined(v) => continue,
                _ => return Err("undefined_value"),
            }
            for to in successors.into_iter().flatten() {
                if to <= i || to >= blocks.len() {
                    return Err("missing_return");
                }
                let mut a = parent[to];
                let mut b = i;
                if a == usize::MAX {
                    a = i
                }
                while a != b {
                    if a > b { a = parent[a] } else { b = parent[b] }
                }
                parent[to] = a;
            }
        }
        if blocks.is_empty() {
            return Err("missing_return");
        }
        Ok(Self {
            calls,
            returns,
            written,
            blocks,
            data,
            events,
            helpers: vec![],
            errors: vec![],
        })
    }
}
pub fn lower(m: &Module, entry: &str) -> Result<Program, &'static str> {
    lower_with_trace(m, entry, false)
}
pub fn lower_with_trace(m: &Module, entry: &str, trace: bool) -> Result<Program, &'static str> {
    let (module, name) = entry.split_once('.').ok_or("entry_name")?;
    if !m.modules.iter().any(|m| m.name == module) {
        return Err("entry_module");
    }
    let f = m
        .functions
        .iter()
        .find(|f| f.module == module && f.name == name)
        .ok_or("entry_missing")?;
    if !f.public {
        return Err("entry_private");
    }
    if !f.params.is_empty() {
        return Err("entry_parameters");
    }
    if !matches!(
        f.result,
        Type::U64
            | Type::Result {
                optional: false,
                ..
            }
    ) {
        return Err("entry_type");
    }
    let mut program = lower_fn(m, f, trace)?;
    if let Type::Result { error, .. } = f.result {
        let e = &m.errors[error];
        program.errors = e
            .members
            .iter()
            .map(|name| format!("{}.{}.{}", e.module, e.name, name))
            .collect();
    }
    let mut pending = vec![];
    let mut seen = std::collections::HashSet::new();
    let calls = |fun: &crate::hir::Function| {
        fun.values
            .iter()
            .filter_map(|v| {
                if let Op::Call { function, .. } = v.op {
                    Some(function)
                } else {
                    None
                }
            })
            .collect::<Vec<_>>()
    };
    pending.extend(calls(f));
    while let Some(i) = pending.pop() {
        if !seen.insert(i) {
            continue;
        }
        let helper = m.functions.get(i).ok_or("missing_function")?;
        pending.extend(calls(helper));
        let child = lower_fn(m, helper, trace)?;
        // Helpers may run more than once. Never use the entry-only writable globals.
        if child
            .data
            .iter()
            .zip(&child.written)
            .filter(|(_, w)| **w)
            .map(|(d, _)| d.len().max(1).next_multiple_of(16))
            .sum::<usize>()
            > 4096
        {
            return Err("helper_storage");
        }
        program.helpers.push((i, child));
    }
    Ok(program)
}
fn lower_fn(m: &Module, f: &crate::hir::Function, trace: bool) -> Result<Program, &'static str> {
    #[derive(Copy, Clone)]
    enum Value {
        Pair(Operand, Operand),
        Slot(usize),
        Scalar(Operand),
        View(usize),
        Record(usize),
        Struct(usize),
        Wrapped(Operand, usize),
        Other,
    }
    let mut records: Vec<Vec<usize>> = vec![];
    let mut returns = vec![];
    let mut finish =
        |value: Value, records: &[Vec<usize>], blocks: &mut Vec<Terminator>| match value {
            Value::Struct(k) => {
                for (dst, &src) in records[k].iter().enumerate() {
                    let id = blocks.len();
                    blocks.push(Terminator::Load(src));
                    blocks.push(Terminator::Save(dst, Operand::Result(id)));
                }
                Ok(Terminator::Return(Operand::Constant(0)))
            }
            Value::Scalar(v) => Ok(Terminator::Return(v)),
            Value::Pair(tag, v) => Ok(Terminator::Tagged(tag, v)),
            Value::View(id) => {
                returns.push(vec![id]);
                Ok(Terminator::ReturnViews(returns.len() - 1, None))
            }
            Value::Record(i) => {
                returns.push(records[i].clone());
                Ok(Terminator::ReturnViews(returns.len() - 1, None))
            }
            Value::Wrapped(tag, k) => {
                returns.push(records[k].clone());
                Ok(Terminator::ReturnViews(returns.len() - 1, Some(tag)))
            }
            _ => Err("return_type"),
        };
    let mut calls = vec![];
    let mut data = vec![];
    let mut blocks = vec![];
    // Return value structs into caller-owned slots, before regular parameters.
    if let Type::Struct(r) = f.result {
        blocks.resize(m.structs[r].fields.len(), Terminator::Ref(Mode::Edit));
    }
    let mut values: Vec<Value> = vec![];
    let mut offsets = vec![];
    let mut events = vec![];
    let guarded: std::collections::HashSet<_> = f
        .values
        .iter()
        .filter_map(|v| {
            if let Op::DropIfLive { root } = v.op {
                Some(root)
            } else {
                None
            }
        })
        .collect();
    for (index, v) in f.values.iter().enumerate() {
        offsets.push(blocks.len());
        if trace && guarded.contains(&index) {
            blocks.push(Terminator::Rearm(index));
        }
        if trace {
            let event = match v.op {
                Op::Move { source } => Some((source, "move", false)),
                Op::Release { root, implicit } => {
                    Some((root, if implicit { "drop" } else { "take" }, false))
                }
                Op::DropIfLive { root } => Some((root, "drop", true)),
                _ => None,
            };
            if let Some((root, kind, conditional)) = event {
                let Some(Op::Bind { name, .. }) = f.values.get(root).map(|v| &v.op) else {
                    return Err("invalid_owner");
                };
                blocks.push(Terminator::Event(events.len()));
                events.push(Event {
                    root,
                    text: format!("{kind} {name}\n"),
                    conditional,
                });
            }
        }
        let get = |i: usize| values.get(i).copied().ok_or("undefined_value");
        let scalar = |i| match get(i)? {
            Value::Scalar(x) => Ok(x),
            _ => Err("operand_type"),
        };
        let view = |i| match get(i)? {
            Value::View(x) => Ok(x),
            _ => Err("expected_view"),
        };
        let pair = |i| match get(i)? {
            Value::Pair(tag, value) => Ok((tag, value)),
            _ => Err("expected_tagged"),
        };
        let tag = |i| match get(i)? {
            Value::Pair(t, _) | Value::Wrapped(t, _) => Ok(t),
            _ => Err("expected_tagged"),
        };
        let cells = |id| match get(id)? {
            Value::Struct(k) => Ok(k),
            _ => Err("expected_struct"),
        };
        let operand = match &v.op {
            Op::Struct { fields } => {
                let mut slots = vec![];
                for &field in fields {
                    let k = blocks.len();
                    slots.push(k);
                    blocks.push(Terminator::Slot(false));
                    blocks.push(Terminator::Save(k, scalar(field)?));
                }
                records.push(slots);
                Value::Struct(records.len() - 1)
            }
            Op::Adapt { base, fields } => {
                let slots = &records[cells(*base)?];
                let selected = fields.iter().map(|i| slots[*i]).collect();
                records.push(selected);
                Value::Struct(records.len() - 1)
            }
            Op::Get { base, field, .. } => {
                let id = blocks.len();
                blocks.push(Terminator::Load(records[cells(*base)?][*field]));
                Value::Scalar(Operand::Result(id))
            }
            Op::Set { base, field, value } => {
                blocks.push(Terminator::Save(
                    records[cells(*base)?][*field],
                    scalar(*value)?,
                ));
                Value::Other
            }
            Op::Slot => {
                let id = blocks.len();
                blocks.push(Terminator::Slot(v.ty == Type::View));
                Value::Slot(id)
            }
            Op::Save { slot, value } => {
                let Value::Slot(k) = get(*slot)? else {
                    return Err("missing_slot");
                };
                blocks.push(match get(*value)? {
                    Value::View(id) => Terminator::SaveView(k, id),
                    _ => Terminator::Save(k, scalar(*value)?),
                });
                Value::Other
            }
            Op::Load { slot } => {
                let Value::Slot(k) = get(*slot)? else {
                    return Err("missing_slot");
                };
                let id = blocks.len();
                if v.ty == Type::View {
                    blocks.push(Terminator::LoadView(k));
                    Value::View(id)
                } else {
                    blocks.push(Terminator::Load(k));
                    Value::Scalar(Operand::Result(id))
                }
            }
            Op::ErrorValue { value } => Value::Pair(tag(*value)?, Operand::Constant(0)),
            Op::Failure { value } if !v.ty.wrapped() => {
                Value::Pair(tag(*value)?, Operand::Constant(0))
            }
            Op::Failure { .. } | Op::Pack { value: None, .. } if v.ty.wrapped() => {
                let t = match v.op {
                    Op::Failure { value } => tag(value)?,
                    Op::Pack { tag, .. } => Operand::Constant(tag),
                    _ => unreachable!(),
                };
                let n = m.records[v.ty.record_id().unwrap()].fields.len();
                records.push(vec![blocks.len(); n]);
                blocks.push(Terminator::EmptyView);
                Value::Wrapped(t, records.len() - 1)
            }
            Op::Failure { .. } => return Err("unexpected_failure"),
            Op::SafeField { base, field } => {
                let Value::Wrapped(t, k) = get(*base)? else {
                    return Err("expected_optional_record");
                };
                records.push(vec![records[k][*field]]);
                Value::Wrapped(t, records.len() - 1)
            }
            Op::Record { fields } => {
                records.push(fields.iter().map(|i| view(*i)).collect::<Result<_, _>>()?);
                Value::Record(records.len() - 1)
            }
            Op::Field { base, field } => {
                let (Value::Record(r) | Value::Wrapped(_, r)) = get(*base)? else {
                    return Err("expected_record");
                };
                Value::View(*records[r].get(*field).ok_or("unknown_field")?)
            }
            Op::Parameter { index } => {
                let id = blocks.len();
                let mode = f.params[*index].mode;
                if let Type::Struct(r) | Type::Bound(r) = v.ty {
                    let n = if matches!(v.ty, Type::Bound(_)) {
                        m.traits[r].fields.len()
                    } else {
                        m.structs[r].fields.len()
                    };
                    records.push((id..id + n).collect());
                    blocks.resize(id + n, Terminator::Ref(mode));
                    Value::Struct(records.len() - 1)
                } else if matches!(f.params[*index].ty, Type::Enum(_)) {
                    blocks.push(Terminator::Parameter(id, mode));
                    blocks.push(Terminator::Parameter(id + 1, mode));
                    Value::Pair(Operand::Result(id), Operand::Result(id + 1))
                } else if let Type::Record(r) = f.params[*index].ty {
                    let mut fields = vec![];
                    for _ in &m.records[r].fields {
                        fields.push(blocks.len());
                        blocks.push(Terminator::Parameter(blocks.len(), mode));
                    }
                    records.push(fields);
                    Value::Record(records.len() - 1)
                } else {
                    blocks.push(Terminator::Parameter(id, mode));
                    if mode == Mode::Value {
                        Value::Scalar(Operand::Result(id))
                    } else {
                        Value::View(id)
                    }
                }
            }
            Op::Finish => {
                blocks.push(Terminator::Return(Operand::Constant(0)));
                Value::Other
            }
            Op::Call { function, args } => {
                let params = &m.functions.get(*function).ok_or("missing_function")?.params;
                if params.len() != args.len() {
                    return Err("arity");
                }
                let mut operands = vec![];
                let mut result_slots = vec![];
                if let Type::Struct(r) = v.ty {
                    for _ in &m.structs[r].fields {
                        let k = blocks.len();
                        blocks.push(Terminator::Slot(false));
                        operands.push(Argument::Ref(k, Mode::Edit));
                        result_slots.push(k);
                    }
                }
                for (arg, param) in args.iter().zip(params) {
                    if matches!(param.ty, Type::Struct(_) | Type::Bound(_)) {
                        operands.extend(
                            records[cells(*arg)?]
                                .iter()
                                .map(|i| Argument::Ref(*i, param.mode)),
                        );
                    } else if matches!(param.ty, Type::Enum(_)) {
                        let (t, v) = pair(*arg)?;
                        operands.extend([Argument::Scalar(t), Argument::Scalar(v)]);
                    } else if let Type::Record(r) = param.ty {
                        let Value::Record(k) = get(*arg)? else {
                            return Err("expected_record");
                        };
                        if records[k].len() != m.records[r].fields.len() {
                            return Err("arity");
                        }
                        operands.extend(
                            records[k]
                                .iter()
                                .map(|base| Argument::Bytes(*base, Mode::Read)),
                        );
                    } else if param.mode == Mode::Value {
                        operands.push(Argument::Scalar(scalar(*arg)?));
                    } else {
                        operands.push(Argument::Bytes(view(*arg)?, param.mode));
                    }
                }
                let views = match v.ty {
                    Type::View => 1,
                    ty if ty.record_id().is_some() => {
                        m.records[ty.record_id().unwrap()].fields.len()
                    }
                    _ => 0,
                };
                let id = blocks.len();
                blocks.push(Terminator::Call(calls.len()));
                calls.push(Call {
                    tagged: v.ty.wrapped(),
                    function: *function,
                    args: operands,
                    views,
                });
                if !result_slots.is_empty() {
                    records.push(result_slots);
                    Value::Struct(records.len() - 1)
                } else if views > 0 {
                    let mut fields = vec![];
                    for i in 0..views {
                        fields.push(blocks.len());
                        blocks.push(Terminator::Project(id, i));
                    }
                    if v.ty.wrapped() {
                        records.push(fields);
                        Value::Wrapped(Operand::Tag(id), records.len() - 1)
                    } else if v.ty == Type::View {
                        Value::View(fields[0])
                    } else {
                        records.push(fields);
                        Value::Record(records.len() - 1)
                    }
                } else if matches!(v.ty, Type::Bool | Type::U64) {
                    Value::Scalar(Operand::Result(id))
                } else {
                    Value::Pair(Operand::Tag(id), Operand::Result(id))
                }
            }
            Op::Pack {
                value: Some(id),
                tag,
            } if v.ty.wrapped() => {
                let Value::Record(k) = get(*id)? else {
                    return Err("expected_record");
                };
                Value::Wrapped(Operand::Constant(*tag), k)
            }
            Op::Pack { tag, value } => Value::Pair(
                Operand::Constant(*tag),
                match value {
                    Some(i) => scalar(*i)?,
                    None => Operand::Constant(0),
                },
            ),
            Op::WrapOk { value } => match get(*value)? {
                Value::Scalar(v) => Value::Pair(Operand::Constant(0), v),
                Value::Record(k) => Value::Wrapped(Operand::Constant(0), k),
                p @ (Value::Pair(..) | Value::Wrapped(..)) => p,
                _ => return Err("expected_payload"),
            },
            Op::Tag { value } => Value::Scalar(tag(*value)?),
            Op::Success { value } => {
                if let Value::Wrapped(t, k) = get(*value)? {
                    match v.ty {
                        Type::View => Value::View(records[k][0]),
                        Type::Record(_) => Value::Record(k),
                        Type::MaybeRecord(_) => Value::Wrapped(t, k),
                        _ => return Err("expected_record"),
                    }
                } else if v.ty == Type::Optional {
                    get(*value)?
                } else {
                    Value::Scalar(pair(*value)?.1)
                }
            }
            Op::Fallback { value, end } => {
                let (tag, payload) = pair(*value)?;
                let id = blocks.len();
                blocks.push(Terminator::Fallback(tag, payload, *end));
                Value::Slot(id)
            }
            Op::Default { start, value } => {
                let Value::Slot(id) = get(*start)? else {
                    return Err("missing_slot");
                };
                blocks.push(Terminator::SetDefault(id, scalar(*value)?));
                let result = blocks.len();
                blocks.push(Terminator::LoadDefault(id));
                Value::Scalar(Operand::Result(result))
            }
            Op::Integer { decimal } => Value::Scalar(Operand::Constant(
                decimal.parse().map_err(|_| "invalid_literal")?,
            )),
            Op::Boolean { value } => Value::Scalar(Operand::Constant(u64::from(*value))),
            Op::Release { .. } | Op::DropIfLive { .. } => Value::Other,
            Op::Compare {
                predicate,
                left,
                right,
            } => {
                let id = blocks.len();
                blocks.push(Terminator::Compare(
                    *predicate,
                    scalar(*left)?,
                    scalar(*right)?,
                ));
                Value::Scalar(Operand::Result(id))
            }
            Op::Branch {
                condition,
                otherwise,
            } => {
                blocks.push(Terminator::Branch(scalar(*condition)?, *otherwise));
                Value::Other
            }
            Op::Repeat { target } => {
                blocks.push(Terminator::Repeat(*target));
                Value::Other
            }
            Op::Bind {
                mutable: true,
                value,
                ..
            } if matches!(v.ty, Type::U64 | Type::Bool) => {
                let id = blocks.len();
                blocks.push(Terminator::Slot(false));
                blocks.push(Terminator::Save(id, scalar(*value)?));
                Value::Slot(id)
            }
            Op::Jump { target } => {
                blocks.push(Terminator::Jump(*target));
                Value::Other
            }
            Op::Return { value } => {
                let ret = finish(get(*value)?, &records, &mut blocks)?;
                blocks.push(ret);
                Value::Other
            }
            Op::Bytes { text } => {
                let id = blocks.len();
                blocks.push(Terminator::Buffer(data.len()));
                data.push(text.clone());
                Value::View(id)
            }
            Op::Slice { base, lo, hi, .. } => {
                let id = blocks.len();
                blocks.push(Terminator::Slice(view(*base)?, scalar(*lo)?, scalar(*hi)?));
                Value::View(id)
            }
            Op::Length { base } => {
                let id = blocks.len();
                blocks.push(Terminator::Length(view(*base)?));
                Value::Scalar(Operand::Result(id))
            }
            Op::Byte { base, index, .. } => {
                let id = blocks.len();
                blocks.push(Terminator::Byte(view(*base)?, scalar(*index)?));
                Value::Scalar(Operand::Result(id))
            }
            Op::SetByte { root, index, value } => {
                blocks.push(Terminator::Store(
                    view(*root)?,
                    scalar(*index)?,
                    scalar(*value)?,
                ));
                Value::Other
            }
            Op::Stdio { channel, value } => {
                let base = view(*value)?;
                blocks.push(Terminator::Stdio(*channel, base));
                Value::Other
            }
            Op::Arg { index } => {
                let id = blocks.len();
                blocks.push(Terminator::Arg(scalar(*index)?));
                Value::View(id)
            }
            Op::Zeros { length } => {
                let id = blocks.len();
                blocks.push(Terminator::Zeros(scalar(*length)?));
                Value::View(id)
            }
            Op::ReadFile { path } => {
                let id = blocks.len();
                blocks.push(Terminator::ReadFile(view(*path)?));
                Value::View(id)
            }
            Op::Move { source: value } | Op::Bind { value, .. } | Op::Read { binding: value } => {
                get(*value)?
            }
            Op::Add { left, right } | Op::Subtract { left, right } => {
                let kind = if matches!(v.op, Op::Add { .. }) {
                    Arithmetic::Add
                } else {
                    Arithmetic::Subtract
                };
                let id = blocks.len();
                blocks.push(Terminator::Checked(kind, scalar(*left)?, scalar(*right)?));
                Value::Scalar(Operand::Result(id))
            }
        };
        values.push(operand);
    }
    if let Some(output) = f.output {
        let ret = finish(
            *values.get(output).ok_or("return_type")?,
            &records,
            &mut blocks,
        )?;
        blocks.push(ret);
    }
    for b in &mut blocks {
        if let Terminator::Fallback(_, _, end) = b {
            *end = offsets.get(*end).ok_or("invalid_target")? + 1;
        }
        if let Terminator::Branch(_, target)
        | Terminator::Jump(target)
        | Terminator::Repeat(target) = b
        {
            *target = *offsets.get(*target).ok_or("invalid_target")?;
        }
    }
    Program::verify_cfg(blocks, data, events, calls, returns)
}
#[cfg(test)]
mod tests {
    use super::*;
    use Operand::*;
    use Terminator::*;
    #[test]
    fn latch_requires_a_dominating_header() {
        let c = Constant(1);
        assert!(
            Program::verify(
                vec![Branch(c, 2), Branch(c, 3), Repeat(1), Return(c)],
                vec![]
            )
            .is_err()
        );
        assert!(Program::verify(vec![Branch(c, 2), Repeat(2), Return(c)], vec![]).is_err());
        assert!(Program::verify(vec![Branch(c, 2), Repeat(0), Return(c)], vec![]).is_ok());
    }
    #[test]
    fn malformed_blocks() {
        let ret = Return(Constant(1));
        for (blocks, code) in [
            (vec![], "missing_return"),
            (vec![Return(Result(0))], "undefined_value"),
            (vec![ret, ret], "unreachable_block"),
            (
                vec![Checked(Arithmetic::Add, Constant(1), Result(0)), ret],
                "undefined_value",
            ),
        ] {
            assert_eq!(Program::verify(blocks, vec![]).unwrap_err(), code);
        }
    }
    #[test]
    fn entry_contract_and_unused_arithmetic() {
        let text = "module m fn p()->U64{return 1} pub fn b()->Bool{return false} pub fn x()->U64{val flag=true val boom=0-1 return 2}";
        let m = crate::Snapshot::new("a".into(), text.into())
            .check()
            .hir
            .unwrap();
        for (name, reason) in [
            ("p", "entry_name"),
            ("q.p", "entry_module"),
            ("m.p", "entry_private"),
            ("m.b", "entry_type"),
            ("m.unknown", "entry_missing"),
        ] {
            assert_eq!(lower(&m, name).unwrap_err(), reason);
        }
        assert!(matches!(
            lower(&m, "m.x").unwrap().blocks(),
            [
                Checked(Arithmetic::Subtract, Constant(0), Constant(1)),
                Return(Constant(2))
            ]
        ));
    }
}
#[cfg(test)]
mod flow_tests {
    use super::*;
    #[test]
    fn branch_local_results_do_not_dominate_join() {
        let constant = Operand::Constant(0);
        let bad = vec![
            Terminator::Branch(constant, 2),
            Terminator::Checked(Arithmetic::Add, constant, constant),
            Terminator::Return(Operand::Result(1)),
        ];
        assert_eq!(Program::verify(bad, vec![]).unwrap_err(), "undefined_value");
        assert!(Program::verify(vec![Terminator::Jump(0)], vec![]).is_err());
    }
}
