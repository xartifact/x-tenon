use super::*;

#[derive(Debug, Serialize)]
pub struct Implementation {
    pub bound: usize,
    pub target: usize,
    pub fields: Vec<usize>,
}

impl SourceModule {
    pub(super) fn sees(&self, owner: &str) -> bool {
        self.name == owner || self.imports.iter().any(|m| m == owner)
    }
}

impl Signatures {
    pub(super) fn bound(&self, s: &Snapshot, module: &SourceModule, at: Span) -> Checked<usize> {
        let mut matches = self
            .traits
            .iter()
            .enumerate()
            .filter(|(_, t)| module.sees(&t.module) && t.name == s.text()[at.clone()]);
        let Some((id, _)) = matches.next() else {
            return Err(s.diagnostic(at, "unknown_trait", "unknown trait"));
        };
        if matches.next().is_some() {
            return Err(s.diagnostic(at, "ambiguous_trait", "ambiguous trait"));
        }
        Ok(id)
    }
    pub(super) fn link_methods(
        &mut self,
        s: &Snapshot,
        module: &mut SourceModule,
        m: &parse::Module,
        units: &std::collections::BTreeMap<&str, (&Snapshot, parse::Module)>,
    ) -> Checked<()> {
        for (owner, member) in &m.extensions {
            let dep = &s.text()[owner.clone()];
            let name = &s.text()[member.clone()];
            let key = format!("{dep}.{name}");
            let issue = if !module.imports.iter().any(|x| x == dep) {
                Some((
                    "not_imported",
                    "Use a directly imported source. Imports precede all use declarations.",
                ))
            } else if module.extensions.contains(&key) {
                Some((
                    "duplicate",
                    "Keep the first activation. Other sources may activate the same name.",
                ))
            } else {
                match self.functions[dep].get(name) {
                    None => Some((
                        "missing",
                        "Check the name against the source module's public methods.",
                    )),
                    Some(f) if !f.public => Some((
                        "private",
                        "A private declaration cannot be activated outside its module.",
                    )),
                    Some(f) if !f.method => Some((
                        "not_method",
                        "Only non-generic methods with a non-value first self parameter can be activated.",
                    )),
                    _ => None,
                }
            };
            if let Some((reason, constraint)) = issue {
                let site = |kind, file: &Snapshot, span: &Span| crate::DeclarationSite {
                    kind,
                    file: file.file().into(),
                    span: span.clone(),
                };
                let evidence = if reason == "duplicate" {
                    module
                        .extensions
                        .iter()
                        .position(|k| k == &key)
                        .map(|i| site("first_use", s, &m.extensions[i].1))
                } else {
                    units.get(dep).map(|(file, source)| {
                        match source
                            .functions
                            .iter()
                            .find(|f| &file.text()[f.name.clone()] == name)
                        {
                            Some(f) => site("function", file, &f.name),
                            None => site("module", file, &source.name),
                        }
                    })
                };
                let mut error = s.diagnostic(
                    member.clone(),
                    "extension_import",
                    "expected a unique imported public method",
                );
                error.extension = Some(Box::new(crate::ExtensionIssue {
                    reason,
                    target: key,
                    constraint,
                    evidence,
                }));
                return Err(error);
            }
            module.extensions.push(key);
        }
        for imp in &m.implementations {
            let bound = self.bound(s, module, imp.bound.clone())?;
            let Type::Struct(target) = self.nominal(s, module, imp.target.clone())? else {
                return Err(s.diagnostic(imp.target.clone(), "profile", "expected a value struct"));
            };
            let def = &self.structs[target];
            if def.module != module.name {
                return Err(s.diagnostic(
                    imp.target.clone(),
                    "impl_owner",
                    "implement in the type's module",
                ));
            }
            if self.implementation(bound, target).is_some() {
                return Err(s.diagnostic(
                    imp.target.clone(),
                    "duplicate_impl",
                    "duplicate trait implementation",
                ));
            }
            let requirements = &self.traits[bound].fields;
            let mut fields = vec![None; requirements.len()];
            for (member, provider) in &imp.bindings {
                let i = field(s, requirements, member.clone())?;
                if fields[i].is_some() {
                    return Err(s.diagnostic(
                        member.clone(),
                        "duplicate",
                        "duplicate requirement binding",
                    ));
                }
                fields[i] = Some(field(s, &def.fields, provider.clone())?);
            }
            if let Some(i) = fields.iter().position(Option::is_none) {
                return Err(s.diagnostic(
                    imp.bound.clone(),
                    "missing_member",
                    &format!("missing binding for {}", requirements[i]),
                ));
            }
            self.implementations.push(Implementation {
                bound,
                target,
                fields: fields.into_iter().flatten().collect(),
            });
        }
        Ok(())
    }
    fn implementation(&self, bound: usize, target: usize) -> Option<&Implementation> {
        self.implementations
            .iter()
            .find(|i| i.bound == bound && i.target == target)
    }
}

fn field(s: &Snapshot, names: &[String], at: Span) -> Checked<usize> {
    names
        .iter()
        .position(|n| n == &s.text()[at.clone()])
        .ok_or_else(|| s.diagnostic(at, "field", "unknown field or requirement"))
}
impl Scope<'_> {
    pub(super) fn construct_struct(
        &mut self,
        at: Span,
        r: usize,
        args: Vec<parse::Argument>,
    ) -> Checked<usize> {
        if args.len() != self.signatures.structs[r].fields.len() {
            return Err(self.s.diagnostic(at, "arity", "wrong struct field count"));
        }
        let mut fields = vec![];
        for arg in args {
            if let Some(mode) = arg.mode {
                return Err(self
                    .s
                    .diagnostic(mode, "mode", "scalar fields require values"));
            }
            let id = self.expr(arg.expr)?;
            self.require(id, Type::U64)?;
            fields.push(id);
        }
        Ok(self.push(at, Type::Struct(r), Op::Struct { fields }))
    }
    pub(super) fn struct_field(&self, id: usize, at: Span, write: bool) -> Checked<usize> {
        let Type::Struct(r) = self.values[id].ty else {
            return Err(self.s.diagnostic(at, "field", "expected a concrete struct"));
        };
        self.struct_access(id, at.clone(), if write { Mode::Edit } else { Mode::Read })?;
        field(self.s, &self.signatures.structs[r].fields, at)
    }
    fn struct_access(&self, id: usize, at: Span, mode: Mode) -> Checked<()> {
        if let Some(prev) = self.state.consumed.get(&id) {
            return Err(self
                .s
                .diagnostic(at, "moved", "record already transferred")
                .related(prev.clone()));
        }
        self.check_loan(id, mode != Mode::Read, at.clone())?;
        if mode == Mode::Edit && !matches!(self.values[id].op, Op::Bind { mutable: true, .. }) {
            return Err(self.s.diagnostic(
                at,
                "immutable",
                "edit requires var or an edit parameter",
            ));
        }
        if mode == Mode::Take && !self.owned_structs.contains(&id) {
            return Err(self
                .s
                .diagnostic(at, "ownership", "cannot transfer a borrowed record"));
        }
        Ok(())
    }
    pub(super) fn struct_argument(
        &mut self,
        param: &Param,
        arg: parse::Argument,
        at: &Span,
    ) -> Checked<(usize, Option<usize>, Span)> {
        let (id, place, span) = if let Atom::Scalar(name) = &arg.expr.first
            && arg.expr.rest.is_empty()
            && arg.expr.comparison.is_none()
            && arg.expr.fallback.is_none()
        {
            let id = self.lookup(name.clone())?;
            self.struct_access(id, name.clone(), param.mode)?;
            (id, Some(id), name.clone())
        } else {
            if param.mode == Mode::Edit {
                return Err(self.s.diagnostic(
                    at.clone(),
                    "immutable",
                    "bind a temporary to var before editing",
                ));
            }
            let id = self.expr(arg.expr)?;
            (id, None, self.values[id].span.clone())
        };
        let actual = self.values[id].ty;
        let id = if let Type::Bound(bound) = param.ty
            && let Type::Struct(target) = actual
        {
            let Some(imp) = self.signatures.implementation(bound, target) else {
                return Err(self.s.diagnostic(
                    span,
                    "missing_impl",
                    &format!(
                        "{} requires {}",
                        self.signatures.structs[target].name, self.signatures.traits[bound].name
                    ),
                ));
            };
            self.push(
                span.clone(),
                param.ty,
                Op::Adapt {
                    base: id,
                    fields: imp.fields.clone(),
                },
            )
        } else {
            self.require(id, param.ty)?;
            id
        };
        Ok((id, place, span))
    }
    pub(super) fn method(
        &mut self,
        receiver: Atom,
        explicit: Option<Span>,
        at: Span,
        mut args: Vec<parse::Argument>,
    ) -> Checked<usize> {
        let text = self.s.text();
        let name = &text[at.clone()];
        let (id, place) = if let Atom::Scalar(base) = receiver {
            (self.lookup(base.clone())?, Some(base))
        } else {
            (self.atom(receiver)?, None)
        };
        let ty = self.values[id].ty;
        let mut candidates = vec![];
        let mut function = None;
        let mut requirement = None;
        if !matches!(ty, Type::Bound(_)) {
            for owner in std::iter::once(&self.module.name).chain(&self.module.imports) {
                let key = format!("{owner}.{name}");
                if owner != &self.module.name && !self.module.extensions.contains(&key) {
                    continue;
                }
                if let Some(sig) = self.signatures.functions[owner].get(name)
                    && sig.method
                    && sig.params[0].ty == ty
                {
                    candidates.push(key);
                    function = Some(sig);
                }
            }
        }
        for (bound, t) in self.signatures.traits.iter().enumerate() {
            if !self.module.sees(&t.module) {
                continue;
            }
            let Some(pos) = t.fields.iter().position(|n| n == name) else {
                continue;
            };
            let field = match ty {
                Type::Bound(b) if b == bound => pos,
                Type::Struct(r) => match self.signatures.implementation(bound, r) {
                    Some(i) => i.fields[pos],
                    None => continue,
                },
                _ => continue,
            };
            candidates.push(format!("{}.{}.{}", t.module, t.name, name));
            requirement = Some((bound, field));
        }
        if candidates.is_empty() {
            return Err(self.s.diagnostic(
                at,
                "unknown_method",
                "no visible method or trait requirement",
            ));
        }
        if candidates.len() > 1 {
            candidates.sort();
            return Err(self.s.diagnostic(
                at,
                "ambiguous_method",
                &format!("ambiguous method: {}", candidates.join(", ")),
            ));
        }
        let mode = match explicit.as_ref().map(|s| &text[s.clone()]) {
            Some("edit") => Mode::Edit,
            Some("take") => Mode::Take,
            _ => Mode::Read,
        };
        let expected = function.map_or(Mode::Read, |f| f.params[0].mode);
        if mode != expected {
            return Err(self.s.diagnostic(
                at,
                "receiver_mode",
                &format!("expected {expected:?} receiver"),
            ));
        }
        if let Some((bound, field)) = requirement {
            if !args.is_empty() {
                return Err(self
                    .s
                    .diagnostic(at, "arity", "requirement takes no arguments"));
            }
            self.struct_access(id, at.clone(), mode)?;
            return Ok(self.push(
                at,
                Type::U64,
                Op::Get {
                    base: id,
                    field,
                    bound: Some(bound),
                },
            ));
        }
        let sig = function.unwrap();
        if let Some(base) = place {
            args.insert(
                0,
                parse::Argument {
                    mode: explicit,
                    expr: parse::Expression {
                        first: Atom::Scalar(base),
                        rest: vec![],
                        comparison: None,
                        fallback: None,
                    },
                },
            );
            self.call(sig, at, args, None)
        } else {
            if !matches!(ty, Type::Struct(_)) || mode != Mode::Read {
                return Err(self.s.diagnostic(
                    at,
                    "profile",
                    "temporary receiver requires a read struct method",
                ));
            }
            self.call(sig, at, args, Some(id))
        }
    }
    pub(super) fn call(
        &mut self,
        sig: &Signature,
        span: Span,
        args: Vec<parse::Argument>,
        temporary: Option<usize>,
    ) -> Checked<usize> {
        let mut ids =
            self.arguments(&span, &sig.params[usize::from(temporary.is_some())..], args)?;
        if let Some(id) = temporary {
            ids.insert(0, id);
        }
        let Some(contract) = &sig.sources else {
            return Err(self
                .s
                .diagnostic(span, "pending", "awaiting inferred origins"));
        };
        let origins = self.substitute(&ids, contract);
        let id = self.push(
            span,
            sig.result,
            Op::Call {
                function: sig.id,
                args: ids,
            },
        );
        if !origins.is_empty() {
            self.origins.insert(id, origins);
        }
        Ok(id)
    }
}
