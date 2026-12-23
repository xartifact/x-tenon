use crate::hir::{Channel, Mode};
use crate::mir::{Argument, Arithmetic, Operand, Program, Terminator};
use std::{fmt::Write, fs, path::Path, process::Command};

fn operand(v: Operand) -> String {
    match v {
        Operand::Constant(n) => n.to_string(),
        Operand::Tag(i) => format!("%tag{i}"),
        Operand::Result(i) => format!("%v{i}"),
    }
}

fn literal(data: &str) -> String {
    let mut bytes = format!("[{} x i8] c\"", data.len());
    for b in data.bytes() {
        write!(bytes, "\\{b:02X}").unwrap()
    }
    bytes.push('"');
    bytes
}

fn needs_bounds(program: &Program) -> bool {
    program.blocks().iter().any(|b| {
        matches!(
            b,
            Terminator::Byte(..) | Terminator::Slice(..) | Terminator::Store(..)
        )
    })
}

pub fn llvm(program: &Program) -> String {
    let mut ir = String::from(
        "declare {i64, i1} @llvm.uadd.with.overflow.i64(i64, i64)\ndeclare {i64, i1} @llvm.usub.with.overflow.i64(i64, i64)\ndeclare i32 @dprintf(i32, ptr, ...)\n",
    );
    for (label, text) in [
        ("overflow", "tenon: U64 overflow"),
        ("underflow", "tenon: U64 underflow"),
        ("range", "tenon: exit out of range: %llu"),
    ] {
        writeln!(
            ir,
            r#"@{label} = private constant [{} x i8] c"{text}\0A\00""#,
            text.len() + 2
        )
        .unwrap();
    }
    ir.push_str("declare void @exit(i32) noreturn\n");
    let all = std::iter::once(program).chain(program.helpers().iter().map(|(_, p)| p));
    if all
        .clone()
        .any(|p| p.blocks().iter().any(|b| matches!(b, Terminator::Arg(_))))
    {
        ir.push_str(
            "@tenon_argc = internal global i64 0\n@tenon_argv = internal global ptr null\n",
        );
    }
    if all.clone().any(|p| {
        !p.events().is_empty()
            || p.blocks().iter().any(|b| {
                matches!(
                    b,
                    Terminator::Stdio(..) | Terminator::Arg(_) | Terminator::ReadFile(_)
                )
            })
    }) {
        ir.push_str("declare i64 @write(i32, ptr, i64)\n");
    }
    let allocates = all
        .clone()
        .any(|p| p.blocks().iter().any(|b| matches!(b, Terminator::Zeros(_))));
    if allocates {
        ir.push_str("declare ptr @calloc(i64, i64)\n");
        writeln!(
            ir,
            "@allocation = private constant {}",
            literal("tenon: buffer allocation failed\n\0")
        )
        .unwrap();
    }
    if allocates
        || all.clone().any(|p| {
            p.blocks()
                .iter()
                .any(|b| matches!(b, Terminator::ReadFile(_)))
        })
    {
        ir.push_str("declare void @free(ptr)\n");
    }
    if all.clone().any(|p| {
        p.blocks()
            .iter()
            .any(|b| matches!(b, Terminator::ReadFile(_)))
    }) {
        let errno_fn = if cfg!(target_os = "linux") {
            "__errno_location"
        } else {
            "__error"
        };
        ir.push_str(&format!("declare i32 @open(ptr, i32, ...)\ndeclare i64 @read(i32, ptr, i64)\ndeclare i32 @close(i32)\ndeclare i32 @fstat(i32, ptr)\ndeclare ptr @malloc(i64)\ndeclare ptr @realloc(ptr, i64)\ndeclare ptr @memcpy(ptr, ptr, i64)\ndeclare ptr @{errno_fn}()\n"));
        writeln!(
            ir,
            "@missing_file = private constant {}",
            literal("missing file\0")
        )
        .unwrap();
        writeln!(
            ir,
            "@unreadable_file = private constant {}",
            literal("unreadable file\0")
        )
        .unwrap();
        writeln!(
            ir,
            "@truncated_file = private constant {}",
            literal("truncated file\0")
        )
        .unwrap();
        // One descriptor per synchronous read. Never retry a failed close.
        ir.push_str(
            r#"@close_failed = private constant [13 x i8] c"\0Aclose failed"
define internal void @tenon_close(i32 %fd, ptr %buf, i32 %primary) {
entry:
  %rc = call i32 @close(i32 %fd)
  %failed = icmp ne i32 %rc, 0
  %prior = icmp ne i32 %primary, 0
  %abort = or i1 %prior, %failed
  br i1 %abort, label %dispose, label %done
done:
  ret void
dispose:
  call void @free(ptr %buf)
  br i1 %prior, label %report, label %closeonly
closeonly:
  %msg = getelementptr i8, ptr @close_failed, i64 1
  call i64 @write(i32 2, ptr %msg, i64 12)
  call void @exit(i32 6)
  unreachable
report:
  %short = icmp eq i32 %primary, 5
  %text = select i1 %short, ptr @truncated_file, ptr @unreadable_file
  %len = select i1 %short, i64 14, i64 15
  call i64 @write(i32 2, ptr %text, i64 %len)
  br i1 %failed, label %secondary, label %stop
secondary:
  call i64 @write(i32 2, ptr @close_failed, i64 13)
  br label %stop
stop:
  call void @exit(i32 %primary)
  unreachable
}
"#,
        );
    }
    if all
        .clone()
        .any(|p| p.blocks().iter().any(|b| matches!(b, Terminator::Arg(_))))
    {
        ir.push_str("declare i64 @strlen(ptr)\n");
        writeln!(
            ir,
            "@missing_argument = private constant {}",
            literal("missing argument\0")
        )
        .unwrap();
    }
    if all.clone().any(needs_bounds) {
        writeln!(
            ir,
            "@bounds = private constant {}",
            literal("tenon: byte out of range\n\0")
        )
        .unwrap();
    }
    if all.clone().any(|p| {
        p.blocks()
            .iter()
            .any(|b| matches!(b, Terminator::Store(..)))
    }) {
        writeln!(
            ir,
            "@value = private constant {}",
            literal("tenon: byte value out of range\n\0")
        )
        .unwrap();
    }
    for (i, name) in program.errors().iter().enumerate() {
        writeln!(
            ir,
            "@error{i} = private constant {}",
            literal(&format!("tenon: err {name}\n\0"))
        )
        .unwrap();
    }
    for (i, helper) in program.helpers() {
        emit(&mut ir, helper, Some(*i));
    }
    emit(&mut ir, program, None);
    ir
}
fn view_layout(count: usize) -> String {
    format!("[{count} x {{ptr, i64}}]")
}
fn emit(ir: &mut String, program: &Program, helper: Option<usize>) {
    let prefix = helper.map(|i| format!("f{i}_")).unwrap_or_default();
    let has_arg = program
        .blocks()
        .iter()
        .chain(
            program
                .helpers()
                .iter()
                .flat_map(|(_, p)| p.blocks().iter()),
        )
        .any(|b| matches!(b, Terminator::Arg(_)));

    let written = &program.written;
    // Bound the inline initializer and total stack payload including alignment.
    let mut stack = vec![false; written.len()];
    let mut remaining = 4096;
    for (i, data) in program.data().iter().enumerate() {
        let cost = data.len().max(1).next_multiple_of(16);
        if written[i] && (helper.is_some() || data.len() <= 64) && cost <= remaining {
            stack[i] = true;
            remaining -= cost;
            continue;
        }
        let storage = if written[i] { "global" } else { "constant" };
        writeln!(
            ir,
            "@{prefix}buffer{i} = private {storage} {}",
            literal(data)
        )
        .unwrap();
    }
    let guarded: std::collections::BTreeSet<_> = program
        .events()
        .iter()
        .filter(|e| e.conditional)
        .map(|e| e.root)
        .collect();
    if !program.events().is_empty() {
        for (i, e) in program.events().iter().enumerate() {
            writeln!(
                ir,
                "@{prefix}event{i} = private constant {}",
                literal(&e.text)
            )
            .unwrap();
        }
    }
    if let Some(i) = helper {
        let params = program
            .blocks()
            .iter()
            .enumerate()
            .filter_map(|(id, block)| match block {
                Terminator::Ref(_) => Some(format!("ptr %match{id}")),
                Terminator::Parameter(n, Mode::Value) => Some(format!("i64 %arg{n}")),
                Terminator::Parameter(n, _) => Some(format!("ptr %arg{n}, i64 %size{n}")),
                _ => None,
            })
            .collect::<Vec<_>>()
            .join(", ");
        let result = program
            .returns
            .first()
            .map(|fields| {
                let layout = view_layout(fields.len());
                if program
                    .blocks()
                    .iter()
                    .any(|b| matches!(b, Terminator::ReturnViews(_, Some(_))))
                {
                    format!("{{i64, {layout}}}")
                } else {
                    layout
                }
            })
            .unwrap_or_else(|| "{ i64, i64 }".into());
        writeln!(ir, "define internal {result} @fn{i}({params}) {{\nentry:").unwrap();
    } else {
        ir.push_str("define i32 @main(i32 %argc, ptr %argv) {\nentry:\n");
        if has_arg {
            ir.push_str(
                "  %argc64 = zext i32 %argc to i64\n  store i64 %argc64, ptr @tenon_argc\n  store ptr %argv, ptr @tenon_argv\n",
            );
        }
    }
    // Each site executes at most once per frame. Ownership can move into
    // synchronous calls but owned buffers cannot escape a function return.
    let allocations: Vec<_> = program
        .blocks()
        .iter()
        .enumerate()
        .filter_map(|(id, b)| {
            matches!(b, Terminator::Zeros(_) | Terminator::ReadFile(_)).then_some(id)
        })
        .collect();
    for id in &allocations {
        writeln!(
            ir,
            "  %heap{id} = alloca ptr\n  store ptr null, ptr %heap{id}"
        )
        .unwrap();
    }
    let dispose = |ir: &mut String, label: &str| {
        for n in allocations.iter().rev() {
            writeln!(ir,"  %drop{label}_{n} = load ptr, ptr %heap{n}\n  call void @free(ptr %drop{label}_{n})").unwrap();
        }
    };
    for root in &guarded {
        writeln!(
            ir,
            "  %live{root} = alloca i1\n  store i1 true, ptr %live{root}"
        )
        .unwrap();
    }
    // Static storage belongs to the activation, never to the back edge.
    // Initializers remain at the original program point on each iteration.
    let mut repeated = vec![false; program.blocks().len()];
    let mut first = usize::MAX;
    for (id, b) in program.blocks().iter().enumerate().rev() {
        if let Terminator::Repeat(header) = b {
            first = first.min(*header);
        }
        repeated[id] = id >= first;
        if id == first {
            first = usize::MAX;
        }
        match *b {
            Terminator::Slot(view) => {
                let ty = if view { "{ptr,i64}" } else { "i64" };
                writeln!(ir, "  %match{id} = alloca {ty}").unwrap();
            }
            Terminator::Fallback(..) => writeln!(ir, "  %slot{id} = alloca i64").unwrap(),
            Terminator::Buffer(n) if stack[n] => writeln!(
                ir,
                "  %p{id} = alloca [{} x i8], align 1",
                program.data()[n].len()
            )
            .unwrap(),
            _ => {}
        }
    }
    ir.push_str("  br label %bb0\n");
    for (id, block) in program.blocks().iter().enumerate() {
        writeln!(ir, "bb{id}:").unwrap();
        let next = id + 1;
        if matches!(
            block,
            Terminator::Return(..) | Terminator::ReturnViews(..) | Terminator::Tagged(..)
        ) && !allocations.is_empty()
        {
            dispose(ir, &id.to_string());
        }
        match *block {
            Terminator::Zeros(length) => {
                writeln!(ir, "  %len{id} = add i64 {}, 0
  %large{id} = icmp ugt i64 %len{id}, 4294967295
  br i1 %large{id}, label %allocation_failed, label %alloc{id}
alloc{id}:
  %zero{id} = icmp eq i64 %len{id}, 0
  %capacity{id} = select i1 %zero{id}, i64 1, i64 %len{id}
  %p{id} = call ptr @calloc(i64 %capacity{id}, i64 1)
  store ptr %p{id}, ptr %heap{id}
  %allocbad{id} = icmp eq ptr %p{id}, null
  br i1 %allocbad{id}, label %allocation_failed, label %bb{next}",operand(length)).unwrap();
            }
            Terminator::Ref(_)=>writeln!(ir,"  br label %bb{next}").unwrap(),
            Terminator::Parameter(n, Mode::Value) => {
                writeln!(ir, "  %v{id} = add i64 %arg{n}, 0\n  br label %bb{next}").unwrap();
            }
            Terminator::Parameter(n, _) => {
                writeln!(ir,"  %p{id} = getelementptr i8, ptr %arg{n}, i64 0\n  %len{id} = add i64 %size{n}, 0\n  br label %bb{next}").unwrap();
            }
            Terminator::Project(call, field) => {
                let Terminator::Call(site) = program.blocks()[call] else {
                    unreachable!()
                };
                let layout = view_layout(program.calls[site].views);
                writeln!(ir,"  %p{id} = extractvalue {layout} %views{call}, {field}, 0\n  %len{id} = extractvalue {layout} %views{call}, {field}, 1\n  br label %bb{next}").unwrap();
            }
            Terminator::EmptyView=>writeln!(ir,"  %p{id} = getelementptr i8, ptr null, i64 0\n  %len{id} = add i64 0, 0\n  br label %bb{next}").unwrap(),
            Terminator::Slot(_)=>writeln!(ir,"  br label %bb{next}").unwrap(),
            Terminator::Rearm(root)=>writeln!(ir,"  store i1 true, ptr %live{root}\n  br label %bb{next}").unwrap(),
            Terminator::Save(slot,v)=>writeln!(ir,"  store i64 {}, ptr %match{slot}\n  br label %bb{next}",operand(v)).unwrap(),
            Terminator::Load(slot)=>writeln!(ir,"  %v{id} = load i64, ptr %match{slot}\n  br label %bb{next}").unwrap(),
            Terminator::SaveView(slot,v)=>writeln!(ir,"  %tmp{id} = insertvalue {{ptr,i64}} zeroinitializer, ptr %p{v}, 0\n  %desc{id} = insertvalue {{ptr,i64}} %tmp{id}, i64 %len{v}, 1\n  store {{ptr,i64}} %desc{id}, ptr %match{slot}\n  br label %bb{next}").unwrap(),
            Terminator::LoadView(slot)=>writeln!(ir,"  %desc{id} = load {{ptr,i64}}, ptr %match{slot}\n  %p{id} = extractvalue {{ptr,i64}} %desc{id}, 0\n  %len{id} = extractvalue {{ptr,i64}} %desc{id}, 1\n  br label %bb{next}").unwrap(),
            Terminator::ReturnViews(k,tag) => {
                let fields = &program.returns[k];
                let layout = view_layout(fields.len());
                let mut acc = "zeroinitializer".to_string();
                for (i, base) in fields.iter().enumerate() {
                    writeln!(ir,"  %rp{id}_{i} = insertvalue {layout} {acc}, ptr %p{base}, {i}, 0\n  %rv{id}_{i} = insertvalue {layout} %rp{id}_{i}, i64 %len{base}, {i}, 1").unwrap();
                    acc = format!("%rv{id}_{i}");
                }
                if let Some(t)=tag{
                    let ty=format!("{{i64, {layout}}}");
                    writeln!(ir,"  %tagged{id} = insertvalue {ty} zeroinitializer, i64 {}, 0\n  %out{id} = insertvalue {ty} %tagged{id}, {layout} {acc}, 1\n  ret {ty} %out{id}",operand(t)).unwrap();
                }else{writeln!(ir, "  ret {layout} {acc}").unwrap();}
            }
            Terminator::Call(site) => {
                let call = &program.calls[site];
                let i = call.function;
                let args = call
                    .args
                    .iter()
                    .map(|arg| match arg {
                        Argument::Ref(k,_)=>format!("ptr %match{k}"),
                        Argument::Scalar(v) => format!("i64 {}", operand(*v)),
                        Argument::Bytes(base, _) => format!("ptr %p{base}, i64 %len{base}"),
                    })
                    .collect::<Vec<_>>()
                    .join(", ");
                if call.views > 0 {
                    let layout = view_layout(call.views);
                    if call.tagged{
                        let ty=format!("{{i64, {layout}}}");
                        writeln!(ir,"  %packed{id} = call {ty} @fn{i}({args})\n  %tag{id} = extractvalue {ty} %packed{id}, 0\n  %views{id} = extractvalue {ty} %packed{id}, 1\n  br label %bb{next}").unwrap();
                        continue;
                    }
                    writeln!(
                        ir,
                        "  %views{id} = call {layout} @fn{i}({args})\n  br label %bb{next}"
                    )
                    .unwrap();
                    continue;
                }
                writeln!(
                    ir,
                    "  %pair{id} = call {{i64,i64}} @fn{i}({args})
  %tag{id} = extractvalue {{i64,i64}} %pair{id}, 0
  %v{id} = extractvalue {{i64,i64}} %pair{id}, 1
  br label %bb{next}"
                )
                .unwrap();
            }
            Terminator::Fallback(tag, v, target) => {
                writeln!(
                    ir,
                    "  store i64 {}, ptr %slot{id}
  %present{id} = icmp eq i64 {}, 0
  br i1 %present{id}, label %bb{target}, label %bb{next}",
                    operand(v),
                    operand(tag)
                )
                .unwrap();
            }
            Terminator::SetDefault(slot, v) => writeln!(
                ir,
                "  store i64 {}, ptr %slot{slot}\n  br label %bb{next}",
                operand(v)
            )
            .unwrap(),
            Terminator::LoadDefault(slot) => writeln!(
                ir,
                "  %v{id} = load i64, ptr %slot{slot}\n  br label %bb{next}"
            )
            .unwrap(),
            Terminator::Return(v) if helper.is_some() => {
                writeln!(ir,"  %out{id} = insertvalue {{i64,i64}} zeroinitializer, i64 {}, 1\n  ret {{i64,i64}} %out{id}",operand(v)).unwrap();
            }
            Terminator::Tagged(tag, v) if helper.is_some() => {
                writeln!(
                    ir,
                    "  %t{id} = insertvalue {{i64,i64}} zeroinitializer, i64 {}, 0
  %out{id} = insertvalue {{i64,i64}} %t{id}, i64 {}, 1
  ret {{i64,i64}} %out{id}",
                    operand(tag),
                    operand(v)
                )
                .unwrap();
            }
            Terminator::Compare(predicate, left, right) => {
                use crate::hir::Predicate;
                let op = match predicate {
                    Predicate::Equal => "eq",
                    Predicate::NotEqual => "ne",
                    Predicate::Less => "ult",
                    Predicate::Greater => "ugt",
                    Predicate::LessEqual => "ule",
                    Predicate::GreaterEqual => "uge",
                };
                writeln!(ir,"  %cmp{id} = icmp {op} i64 {}, {}\n  %v{id} = zext i1 %cmp{id} to i64\n  br label %bb{next}",operand(left),operand(right)).unwrap();
            }
            Terminator::Branch(cond, otherwise) => {
                writeln!(ir,"  %cond{id} = icmp ne i64 {}, 0\n  br i1 %cond{id}, label %bb{next}, label %bb{otherwise}",operand(cond)).unwrap();
            }
            Terminator::Jump(target) | Terminator::Repeat(target) => writeln!(ir, "  br label %bb{target}").unwrap(),
            Terminator::Event(index) => {
                let event = &program.events()[index];
                let root = event.root;
                if event.conditional {
                    writeln!(ir,"  %owns{id} = load i1, ptr %live{root}\n  br i1 %owns{id}, label %drop{id}, label %bb{next}\ndrop{id}:").unwrap();
                }
                if guarded.contains(&root) {
                    writeln!(ir, "  store i1 false, ptr %live{root}").unwrap();
                }
                writeln!(
                    ir,
                    "  call i64 @write(i32 2, ptr @{prefix}event{index}, i64 {})\n  br label %bb{next}",
                    event.text.len()
                )
                .unwrap();
            }
            Terminator::Buffer(n) if stack[n] => {
                let data = &program.data()[n];
                let len = data.len();
                writeln!(
                    ir,
                    "  store {}, ptr %p{id}, align 1
  %len{id} = add i64 0, {len}
  br label %bb{next}",
                    literal(data)
                )
                .unwrap();
            }
            Terminator::Buffer(n) => {
                if written[n] && repeated[id] {
                    writeln!(ir,"  store {}, ptr @{prefix}buffer{n}, align 1",literal(&program.data()[n])).unwrap();
                }
                writeln!(
                    ir,
                    "  %p{id} = getelementptr i8, ptr @{prefix}buffer{n}, i64 0
  %len{id} = add i64 0, {}
  br label %bb{next}",
                    program.data()[n].len()
                )
                .unwrap();
            }
            Terminator::Slice(base, l, h) => {
                let lo = operand(l);
                let hi = operand(h);
                writeln!(
                    ir,
                    "  %order{id} = icmp ule i64 {lo}, {hi}
  %within{id} = icmp ule i64 {hi}, %len{base}
  %valid{id} = and i1 %order{id}, %within{id}
  br i1 %valid{id}, label %slice{id}, label %bounds
slice{id}:
  %p{id} = getelementptr i8, ptr %p{base}, i64 {lo}
  %len{id} = sub i64 {hi}, {lo}
  br label %bb{next}"
                )
                .unwrap();
            }
            Terminator::Length(base)=>writeln!(ir,"  %v{id} = add i64 %len{base}, 0\n  br label %bb{next}").unwrap(),
            Terminator::Byte(base, index) => {
                let offset = operand(index);
                writeln!(
                    ir,
                    "  %valid{id} = icmp ult i64 {offset}, %len{base}
  br i1 %valid{id}, label %read{id}, label %bounds
read{id}:
  %address{id} = getelementptr i8, ptr %p{base}, i64 {offset}
  %byte{id} = load i8, ptr %address{id}, align 1
  %v{id} = zext i8 %byte{id} to i64
  br label %bb{next}"
                )
                .unwrap();
            }
            Terminator::Store(base, index, value) => {
                let offset = operand(index);
                let byte = operand(value);
                writeln!(
                    ir,
                    "  %valid{id} = icmp ult i64 {offset}, %len{base}
  br i1 %valid{id}, label %check{id}, label %bounds
check{id}:
  %fits{id} = icmp ule i64 {byte}, 255
  br i1 %fits{id}, label %write{id}, label %value
write{id}:
  %address{id} = getelementptr i8, ptr %p{base}, i64 {offset}
  %byte{id} = trunc i64 {byte} to i8
  store i8 %byte{id}, ptr %address{id}, align 1
  br label %bb{next}"
                )
                .unwrap();
            }
            Terminator::Arg(index) => {
                writeln!(
                    ir,
                    "  %argc{id} = load i64, ptr @tenon_argc
  %argv{id} = load ptr, ptr @tenon_argv
  %hasarg{id} = icmp ugt i64 %argc{id}, 0
  %limit{id} = sub i64 %argc{id}, 1
  %within{id} = icmp ult i64 {}, %limit{id}
  %valid{id} = and i1 %hasarg{id}, %within{id}
  br i1 %valid{id}, label %argok{id}, label %argmissing{id}
argok{id}:
  %idx{id} = add i64 {}, 1
  %slot{id} = getelementptr ptr, ptr %argv{id}, i64 %idx{id}
  %p{id} = load ptr, ptr %slot{id}
  %len{id} = call i64 @strlen(ptr %p{id})
  br label %bb{next}
argmissing{id}:
  call i64 @write(i32 2, ptr @missing_argument, i64 16)
  call void @exit(i32 2)
  unreachable",
                    operand(index),
                    operand(index)
                )
                .unwrap();
            }
            Terminator::ReadFile(base) => {
                let mode_offset: i64 = if cfg!(target_os = "linux") { 24 } else { 4 };
                let size_offset: i64 = if cfg!(target_os = "linux") { 48 } else { 96 };
                let errno_fn = if cfg!(target_os = "linux") {
                    "__errno_location"
                } else {
                    "__error"
                };
                writeln!(
                    ir,
                    "  %rplen{id} = add i64 %len{base}, 1
  %rpath{id} = alloca i8, i64 %rplen{id}, align 1
  %rcopy{id} = call ptr @memcpy(ptr %rpath{id}, ptr %p{base}, i64 %len{base})
  %rnulptr{id} = getelementptr i8, ptr %rpath{id}, i64 %len{base}
  store i8 0, ptr %rnulptr{id}, align 1
  %rfd{id} = call i32 (ptr, i32, ...) @open(ptr %rpath{id}, i32 0)
  %ropenbad{id} = icmp slt i32 %rfd{id}, 0
  br i1 %ropenbad{id}, label %ropenfail{id}, label %ropened{id}
ropenfail{id}:
  %rerrloc{id} = call ptr @{errno_fn}()
  %rerrno{id} = load i32, ptr %rerrloc{id}
  %rnotfound{id} = icmp eq i32 %rerrno{id}, 2
  br i1 %rnotfound{id}, label %rmissing{id}, label %runreadable{id}
rmissing{id}:
  call i64 @write(i32 2, ptr @missing_file, i64 12)
  call void @exit(i32 3)
  unreachable
runreadable{id}:
  call i64 @write(i32 2, ptr @unreadable_file, i64 15)
  call void @exit(i32 4)
  unreachable
ropened{id}:
  %rst{id} = alloca [144 x i8], align 8
  %rfstat{id} = call i32 @fstat(i32 %rfd{id}, ptr %rst{id})
  %rstatbad{id} = icmp ne i32 %rfstat{id}, 0
  br i1 %rstatbad{id}, label %runreadableclose{id}, label %rstatok{id}
rstatok{id}:
  %rmodeptr{id} = getelementptr i8, ptr %rst{id}, i64 {mode_offset}
  %rmode{id} = load i16, ptr %rmodeptr{id}, align 2
  %rmodetype{id} = and i16 %rmode{id}, 61440
  %risdir{id} = icmp eq i16 %rmodetype{id}, 16384
  br i1 %risdir{id}, label %runreadableclose{id}, label %rsizeok{id}
rsizeok{id}:
  %rsizeptr{id} = getelementptr i8, ptr %rst{id}, i64 {size_offset}
  %rsize{id} = load i64, ptr %rsizeptr{id}, align 8
  %rnonempty{id} = icmp ugt i64 %rsize{id}, 0
  %rcap0{id} = select i1 %rnonempty{id}, i64 %rsize{id}, i64 1
  %rbuf0{id} = call ptr @malloc(i64 %rcap0{id})
  %rmallocbad{id} = icmp eq ptr %rbuf0{id}, null
  br i1 %rmallocbad{id}, label %runreadableclose{id}, label %rinit{id}
rinit{id}:
  %rhave0{id} = alloca i64
  store i64 0, ptr %rhave0{id}
  %rcap0s{id} = alloca i64
  store i64 %rcap0{id}, ptr %rcap0s{id}
  %rbufs{id} = alloca ptr
  store ptr %rbuf0{id}, ptr %rbufs{id}
  br label %rloop{id}
rloop{id}:
  %rhave{id} = load i64, ptr %rhave0{id}
  %rcap{id} = load i64, ptr %rcap0s{id}
  %rbuf{id} = load ptr, ptr %rbufs{id}
  %rrest{id} = sub i64 %rcap{id}, %rhave{id}
  %rfull{id} = icmp eq i64 %rrest{id}, 0
  br i1 %rfull{id}, label %rgrow{id}, label %rread{id}
rgrow{id}:
  %rnewcap{id} = mul i64 %rcap{id}, 2
  %rrealloc{id} = call ptr @realloc(ptr %rbuf{id}, i64 %rnewcap{id})
  %rreallocbad{id} = icmp eq ptr %rrealloc{id}, null
  br i1 %rreallocbad{id}, label %rfreereadfail{id}, label %rgrown{id}
rgrown{id}:
  store i64 %rnewcap{id}, ptr %rcap0s{id}
  store ptr %rrealloc{id}, ptr %rbufs{id}
  br label %rloop{id}
rread{id}:
  %raddr{id} = getelementptr i8, ptr %rbuf{id}, i64 %rhave{id}
  %rn{id} = call i64 @read(i32 %rfd{id}, ptr %raddr{id}, i64 %rrest{id})
  %rneg{id} = icmp slt i64 %rn{id}, 0
  br i1 %rneg{id}, label %rfreereadfail{id}, label %rreadok{id}
rreadok{id}:
  %rnext{id} = add i64 %rhave{id}, %rn{id}
  store i64 %rnext{id}, ptr %rhave0{id}
  %reof{id} = icmp eq i64 %rn{id}, 0
  br i1 %reof{id}, label %rfinish{id}, label %rloop{id}
rfinish{id}:
  %rhavefin{id} = load i64, ptr %rhave0{id}
  %rshort{id} = icmp ult i64 %rhavefin{id}, %rsize{id}
  br i1 %rshort{id}, label %rtruncated{id}, label %rcomplete{id}
rcomplete{id}:
  %rpout{id} = load ptr, ptr %rbufs{id}
  call void @tenon_close(i32 %rfd{id}, ptr %rpout{id}, i32 0)
  store ptr %rpout{id}, ptr %heap{id}
  %rlenout{id} = load i64, ptr %rhave0{id}
  %p{id} = getelementptr i8, ptr %rpout{id}, i64 0
  %len{id} = add i64 %rlenout{id}, 0
  br label %bb{next}
rtruncated{id}:
  %rtbuf{id} = load ptr, ptr %rbufs{id}
  call void @tenon_close(i32 %rfd{id}, ptr %rtbuf{id}, i32 5)
  unreachable
rfreereadfail{id}:
  %rfailbuf{id} = load ptr, ptr %rbufs{id}
  call void @tenon_close(i32 %rfd{id}, ptr %rfailbuf{id}, i32 4)
  unreachable
runreadableclose{id}:
  call void @tenon_close(i32 %rfd{id}, ptr null, i32 4)
  unreachable"
                )
                .unwrap();
            }
            Terminator::Stdio(channel, base) => {
                let fd = match channel {
                    Channel::Stdout => 1,
                    Channel::Stderr => 2,
                };
                writeln!(
                    ir,
                    "  %offset{id} = alloca i64
  store i64 0, ptr %offset{id}
  %empty{id} = icmp eq i64 %len{base}, 0
  br i1 %empty{id}, label %bb{next}, label %stdio{id}
stdio{id}:
  %done{id} = load i64, ptr %offset{id}
  %rest{id} = sub i64 %len{base}, %done{id}
  %addr{id} = getelementptr i8, ptr %p{base}, i64 %done{id}
  %n{id} = call i64 @write(i32 {fd}, ptr %addr{id}, i64 %rest{id})
  %bad{id} = icmp sle i64 %n{id}, 0
  br i1 %bad{id}, label %stdiofail{id}, label %stdiook{id}
stdiook{id}:
  %new{id} = add i64 %done{id}, %n{id}
  store i64 %new{id}, ptr %offset{id}
  %more{id} = icmp ult i64 %new{id}, %len{base}
  br i1 %more{id}, label %stdio{id}, label %bb{next}
stdiofail{id}:
  call void @exit(i32 75)
  unreachable"
                )
                .unwrap();
            }
            Terminator::Checked(kind, left, right) => {
                let (op, fail) = match kind {
                    Arithmetic::Add => ("uadd", "overflow"),
                    Arithmetic::Subtract => ("usub", "underflow"),
                };
                writeln!(
                    ir,
                    "  %pair{id} = call {{i64, i1}} @llvm.{op}.with.overflow.i64(i64 {}, i64 {})
  %v{id} = extractvalue {{i64, i1}} %pair{id}, 0
  %bad{id} = extractvalue {{i64, i1}} %pair{id}, 1
  br i1 %bad{id}, label %{fail}, label %bb{}",
                    operand(left),
                    operand(right),
                    id + 1
                )
                .unwrap();
            }
            Terminator::Return(v) | Terminator::Tagged(_, v) => {
                if let Terminator::Tagged(tag, _) = *block {
                    writeln!(
                        ir,
                        "  switch i64 {}, label %invalid{id} [ i64 0, label %ok{id}",
                        operand(tag)
                    )
                    .unwrap();
                    for i in 0..program.errors().len() {
                        writeln!(ir, "    i64 {}, label %err{id}_{i}", i + 2).unwrap();
                    }
                    writeln!(ir, "  ]\ninvalid{id}:\n  unreachable").unwrap();
                    for i in 0..program.errors().len() {
                        writeln!(ir,"err{id}_{i}:\n  call i32 (i32, ptr, ...) @dprintf(i32 2, ptr @error{i})\n  ret i32 74").unwrap();
                    }
                    writeln!(ir, "ok{id}:").unwrap();
                }
                let x = operand(v);
                writeln!(
                    ir,
                    "  %large{id} = icmp ugt i64 {x}, 255
  br i1 %large{id}, label %range{id}, label %success{id}
success{id}:
  %exit{id} = trunc i64 {x} to i32
  ret i32 %exit{id}
range{id}:
  call i32 (i32, ptr, ...) @dprintf(i32 2, ptr @range, i64 {x})
  ret i32 71"
                )
                .unwrap();
            }
        }
    }
    if program
        .blocks()
        .iter()
        .any(|b| matches!(b, Terminator::Zeros(_)))
    {
        ir.push_str("allocation_failed:\n");
        dispose(ir, "fail");
        ir.push_str("  call i32 (i32, ptr, ...) @dprintf(i32 2, ptr @allocation)\n  call void @exit(i32 76)\n  unreachable\n");
    }
    let stores = program
        .blocks()
        .iter()
        .any(|b| matches!(b, Terminator::Store(..)));
    let checks = needs_bounds(program);
    for (tag, code) in [
        ("overflow", 70),
        ("underflow", 70),
        ("bounds", 72),
        ("value", 73),
    ] {
        if (tag == "bounds" && !checks) || (tag == "value" && !stores) {
            continue;
        }
        writeln!(
            ir,
            "{tag}:\n  call i32 (i32, ptr, ...) @dprintf(i32 2, ptr @{tag})"
        )
        .unwrap();
        dispose(ir, tag);
        if helper.is_some() {
            writeln!(ir, "  call void @exit(i32 {code})\n  unreachable").unwrap();
        } else {
            writeln!(ir, "  ret i32 {code}").unwrap();
        }
    }
    ir.push_str("}\n");
}

fn command(cmd: &mut Command) -> Result<String, String> {
    let output = cmd
        .output()
        .map_err(|e| format!("{:?}: {e}", cmd.get_program()))?;
    if !output.status.success() {
        return Err(format!(
            "{}: {}",
            output.status,
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}
pub struct Toolchain {
    pub target: String,
    pub sdk: String,
    pub version: String,
}
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Profile {
    #[default]
    Debug,
    Release,
}

impl Toolchain {
    pub fn detect() -> Result<Self, String> {
        let macos = cfg!(all(target_os = "macos", target_arch = "aarch64"));
        let linux = cfg!(all(target_os = "linux", target_arch = "x86_64"));
        if !macos && !linux {
            return Err("expected macOS arm64".into());
        }
        let target = command(Command::new("clang").arg("-dumpmachine"))?;
        let prefix = if macos {
            "arm64-apple-"
        } else {
            "x86_64-pc-linux-"
        };
        if !target.starts_with(prefix)
            || !target[prefix.len()..]
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b".-".contains(&b))
        {
            return Err("unexpected host target".into());
        }
        let sdk = if macos {
            command(Command::new("xcrun").args(["--sdk", "macosx", "--show-sdk-path"]))?
        } else {
            String::new()
        };
        let version = command(Command::new("clang").arg("--version"))?
            .lines()
            .next()
            .unwrap_or_default()
            .to_owned();
        Ok(Self {
            target,
            sdk,
            version,
        })
    }
    fn clang(&self) -> Command {
        let mut c = Command::new("clang");
        c.args(["-target", &self.target]);
        if !self.sdk.is_empty() {
            c.args(["-isysroot", &self.sdk]);
        }
        c
    }
    pub fn object(&self, program: &Program, dir: &Path) -> Result<(), String> {
        self.object_with_profile(program, dir, Profile::Debug)
    }
    fn object_with_profile(
        &self,
        program: &Program,
        dir: &Path,
        profile: Profile,
    ) -> Result<(), String> {
        let source = dir.join("main.ll");
        fs::write(
            &source,
            format!("target triple = \"{}\"\n{}", self.target, llvm(program)),
        )
        .map_err(|e| e.to_string())?;
        command(
            self.clang()
                .arg(match profile {
                    Profile::Debug => "-O0",
                    Profile::Release => "-O2",
                })
                .arg("-c")
                .arg(source)
                .arg("-o")
                .arg(dir.join("main.o")),
        )?;
        Ok(())
    }
}

#[derive(Debug)]
pub struct Failure(pub &'static str, pub String);
pub fn build(program: &Program, source: &Path, output: &Path) -> Result<Toolchain, Failure> {
    build_files(program, &[source], output)
}
pub fn build_files(
    program: &Program,
    sources: &[impl AsRef<Path>],
    output: &Path,
) -> Result<Toolchain, Failure> {
    build_files_with_profile(program, sources, output, Profile::Debug)
}
pub fn build_files_with_profile(
    program: &Program,
    sources: &[impl AsRef<Path>],
    output: &Path,
    profile: Profile,
) -> Result<Toolchain, Failure> {
    let io = |e: std::io::Error| Failure("output", e.to_string());
    let parent = output
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."))
        .canonicalize()
        .map_err(io)?;
    if output.file_name().is_none() {
        return Err(Failure("output", "expected output file".into()));
    }
    match fs::symlink_metadata(output) {
        Ok(info) => {
            if !info.is_file() {
                return Err(Failure("output", "expected regular output file".into()));
            }
            #[cfg(unix)]
            for source in sources {
                use std::os::unix::fs::MetadataExt;
                let src = fs::metadata(source).map_err(io)?;
                if (src.dev(), src.ino()) == (info.dev(), info.ino()) {
                    return Err(Failure("output", "cannot replace input".into()));
                }
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(io(e)),
    }
    let tools = Toolchain::detect().map_err(|e| Failure("toolchain", e))?;
    let dir = tempfile::Builder::new()
        .prefix(".tenon-")
        .tempdir_in(parent)
        .map_err(io)?;
    tools
        .object_with_profile(program, dir.path(), profile)
        .map_err(|e| Failure("object", e))?;
    let binary = dir.path().join("program");
    command(
        tools
            .clang()
            .arg(dir.path().join("main.o"))
            .arg("-o")
            .arg(&binary),
    )
    .map_err(|e| Failure("link", e))?;
    fs::rename(binary, output).map_err(io)?;
    Ok(tools)
}
#[cfg(test)]
mod tests {
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    use super::*;
    #[test]
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    fn clang_accepts_both_checked_terminators() {
        let tools = Toolchain::detect().unwrap();
        for expr in ["40+2", "18446744073709551615+1", "0-1", "255", "10-2+3"] {
            let dir = tempfile::tempdir().unwrap();
            let text = format!("module a pub fn f()->U64{{return {expr}}}");
            let m = crate::Snapshot::new("a".into(), text).check().hir.unwrap();
            let p = crate::mir::lower(&m, "a.f").unwrap();
            tools.object(&p, dir.path()).unwrap();
            let object = fs::read(dir.path().join("main.o")).unwrap();
            assert_eq!(&object[..4], &[0xcf, 0xfa, 0xed, 0xfe]);
        }
    }
}
