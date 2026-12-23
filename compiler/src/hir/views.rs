use super::*;

#[derive(Debug, Serialize)]
pub struct Record {
    pub module: String,
    pub name: String,
    pub fields: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Ord, PartialOrd, Serialize)]
pub struct Source {
    pub param: usize,
    pub field: usize,
}
pub type Contract = Vec<Vec<Source>>;
pub(super) type Origins = Vec<Vec<usize>>;

impl Signatures {
    pub(super) fn record(&self, s: &Snapshot, module: &SourceModule, at: Span) -> Checked<usize> {
        let key = &s.text()[at.clone()];
        let visible = |name: &str, owner: &str| {
            name == key && (owner == module.name || module.imports.iter().any(|i| i == owner))
        };
        let mut matches = self
            .records
            .iter()
            .enumerate()
            .filter(|(_, r)| visible(&r.name, &r.module));
        let Some((id, _)) = matches.next() else {
            return Err(s.diagnostic(
                at,
                "unknown",
                "unknown type in this module and its direct imports",
            ));
        };
        if matches.next().is_some() || self.errors.iter().any(|e| visible(&e.name, &e.module)) {
            return Err(s.diagnostic(at, "ambiguous", "ambiguous view record"));
        }
        Ok(id)
    }
    pub(super) fn field(&self, s: &Snapshot, ty: Type, at: Span) -> Checked<usize> {
        let Type::Record(i) = ty else {
            return Err(s.diagnostic(at, "type", "expected a view record"));
        };
        self.records[i]
            .fields
            .iter()
            .position(|f| f == &s.text()[at.clone()])
            .ok_or_else(|| s.diagnostic(at, "field", "unknown view field"))
    }
    pub(super) fn contract(
        &self,
        s: &Snapshot,
        f: &parse::Function,
        params: &[Param],
        ty: Type,
    ) -> Checked<Option<Contract>> {
        let count = match ty {
            Type::View => 1,
            Type::Record(i) => self.records[i].fields.len(),
            _ => 0,
        };
        let fail = |span: Span, msg: &str| s.diagnostic(span, "source", msg);
        if count == 0 {
            if !f.sources.is_empty() {
                return Err(fail(f.name.clone(), "only borrowed returns have origins"));
            }
            return Ok(Some(vec![]));
        }
        let mut candidates = vec![];
        for (param, p) in params.iter().enumerate() {
            if p.mode != Mode::Read || !matches!(p.ty, Type::Record(_) | Type::Bytes) {
                continue;
            }
            let n = match p.ty {
                Type::Record(i) => self.records[i].fields.len(),
                _ => 1,
            };
            candidates.extend((0..n).map(|field| Source { param, field }));
        }
        if f.sources.is_empty() {
            if candidates.len() == 1 {
                return Ok(Some(vec![candidates; count]));
            }
            if f.public && candidates.len() > 1 {
                return Err(fail(
                    f.name.clone(),
                    "public multi-source result requires from",
                ));
            }
            return Ok(None);
        }
        let mut result = vec![vec![]; count];
        for mapping in &f.sources {
            let dest = match &mapping.field {
                Some(at) => self.field(s, ty, at.clone())?,
                None => 0,
            };
            if !result[dest].is_empty() {
                return Err(fail(
                    mapping.field.clone().unwrap_or(f.name.clone()),
                    "duplicate result field",
                ));
            }
            for (base, member) in &mapping.paths {
                let Some(param) = f
                    .params
                    .iter()
                    .position(|p| s.text()[p.name.clone()] == s.text()[base.clone()])
                else {
                    return Err(fail(base.clone(), "unknown source parameter"));
                };
                let p = params[param];
                if p.mode != Mode::Read || !matches!(p.ty, Type::Record(_) | Type::Bytes) {
                    return Err(fail(base.clone(), "source must be a read parameter"));
                }
                if mapping.field.is_none() && matches!(ty, Type::Record(_)) {
                    if mapping.paths.len() != 1 || member.is_some() || p.ty != ty {
                        return Err(fail(
                            base.clone(),
                            "use per-field origins or forward the same record",
                        ));
                    }
                    return Ok(Some(
                        (0..count)
                            .map(|field| vec![Source { param, field }])
                            .collect(),
                    ));
                }
                let field = match member {
                    Some(at) => self.field(s, p.ty, at.clone())?,
                    None if p.ty == Type::Bytes => 0,
                    None => return Err(fail(base.clone(), "select a source field")),
                };
                let src = Source { param, field };
                if result[dest].contains(&src) {
                    return Err(fail(base.clone(), "duplicate origin"));
                }
                result[dest].push(src);
            }
            result[dest].sort();
        }
        if result.iter().any(Vec::is_empty) {
            return Err(fail(f.name.clone(), "missing result field origin"));
        }
        Ok(Some(result))
    }
}

impl Scope<'_> {
    pub(super) fn project(&mut self, base: usize, at: Span) -> Checked<usize> {
        self.projection(base, at, false)
    }
    pub(super) fn projection(&mut self, base: usize, at: Span, safe: bool) -> Checked<usize> {
        let ty = match self.values[base].ty {
            Type::MaybeRecord(r) if safe || self.state.present.contains(&base) => Type::Record(r),
            Type::MaybeRecord(_) => {
                return Err(self.s.diagnostic(
                    at,
                    "optional",
                    "prove presence before field access",
                ));
            }
            ty if !safe => ty,
            _ => return Err(self.s.diagnostic(at, "type", "expected optional record")),
        };
        let field = self.signatures.field(self.s, ty, at.clone())?;
        let roots = self.origins[&base][field].clone();
        for &root in &roots {
            self.validate_root(base, root, at.clone())?;
        }
        let id = if safe {
            self.push(at, Type::MaybeView, Op::SafeField { base, field })
        } else {
            self.push(at, Type::View, Op::Field { base, field })
        };
        self.origins.insert(id, vec![roots]);
        Ok(id)
    }
    pub(super) fn whole(&self, id: usize, at: Span) -> Checked<()> {
        for &root in self.origins[&id].iter().flatten() {
            self.validate_root(id, root, at.clone())?;
        }
        Ok(())
    }
    pub(super) fn construct(&mut self, at: Span, args: Vec<parse::Argument>) -> Checked<usize> {
        let record = self.signatures.record(self.s, self.module, at.clone())?;
        if args.len() != self.signatures.records[record].fields.len() {
            return Err(self.s.diagnostic(at, "arity", "wrong field count"));
        }
        let mut fields = vec![];
        let mut origins = vec![];
        let start = self.loans.len();
        for arg in args {
            if let Some(mode) = arg.mode
                && &self.s.text()[mode.clone()] != "read"
            {
                return Err(self
                    .s
                    .diagnostic(mode, "mode", "record fields are shared views"));
            }
            let id = self.borrow_expr(arg.expr)?;
            let roots = self.origins[&id][0].clone();
            for &root in &roots {
                self.loans.push(Loan {
                    root,
                    exclusive: false,
                    span: self.values[id].span.clone(),
                });
            }
            fields.push(id);
            origins.push(roots);
        }
        self.loans.truncate(start);
        let id = self.push(at, Type::Record(record), Op::Record { fields });
        self.origins.insert(id, origins);
        Ok(id)
    }
    pub(super) fn borrow_expr(&mut self, e: parse::Expression) -> Checked<usize> {
        if let Atom::Scalar(span) = &e.first
            && e.rest.is_empty()
            && e.comparison.is_none()
            && e.fallback.is_none()
        {
            let (base, root) = self.access(span.clone())?;
            self.passed.insert(root);
            let id = self.push(span.clone(), Type::View, Op::Read { binding: base });
            self.origins.insert(id, self.origins[&base].clone());
            return Ok(id);
        }
        let id = self.expr(e)?;
        self.require(id, Type::View)?;
        Ok(id)
    }
    pub(super) fn verify_return(&mut self, value: usize) -> Checked<()> {
        let at = self.values[value].span.clone();
        let fields = &self.origins[&value];
        if self.inferred.is_empty() {
            self.inferred.resize(fields.len(), vec![]);
        }
        for (i, roots) in fields.iter().enumerate() {
            for root in roots {
                let Some(&src) = self.inputs.get(root) else {
                    return Err(self.s.diagnostic(
                        at,
                        "local_escape",
                        "returned view must originate in a read parameter",
                    ));
                };
                if let Some(declared) = self.declared
                    && !declared[i].contains(&src)
                {
                    let name = match self.result {
                        Type::Record(r) => &self.signatures.records[r].fields[i],
                        _ => "view",
                    };
                    return Err(self.s.diagnostic(
                        at,
                        "source",
                        &format!("undeclared origin for {name}"),
                    ));
                }
                if !self.inferred[i].contains(&src) {
                    self.inferred[i].push(src);
                    self.inferred[i].sort();
                }
            }
        }
        Ok(())
    }
    pub(super) fn substitute(&self, args: &[usize], contract: &Contract) -> Origins {
        contract
            .iter()
            .map(|field| {
                let mut roots = vec![];
                for src in field {
                    roots.extend(&self.origins[&args[src.param]][src.field]);
                }
                roots.sort_unstable();
                roots.dedup();
                roots
            })
            .collect()
    }
}
