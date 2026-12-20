use super::*;

impl Type {
    pub(crate) fn record_id(self) -> Option<usize> {
        match self {
            Self::Record(r) | Self::MaybeRecord(r) | Self::RecordResult { record: r, .. } => {
                Some(r)
            }
            _ => None,
        }
    }
    pub(crate) fn wrapped(self) -> bool {
        matches!(self, Self::MaybeRecord(_) | Self::RecordResult { .. })
    }
    pub(super) fn result_parts(self) -> Option<(Self, usize)> {
        match self {
            Self::Result { optional, error } => {
                Some((if optional { Self::Optional } else { Self::U64 }, error))
            }
            Self::RecordResult {
                record,
                optional,
                error,
            } => Some((
                if optional {
                    Self::MaybeRecord(record)
                } else {
                    Self::Record(record)
                },
                error,
            )),
            _ => None,
        }
    }
    fn some(self) -> Option<Self> {
        match self {
            Self::Optional => Some(Self::U64),
            Self::MaybeRecord(r) => Some(Self::Record(r)),
            Self::MaybeView => Some(Self::View),
            _ => None,
        }
    }
}
impl Signatures {
    pub(super) fn nominal(&self, s: &Snapshot, module: &SourceModule, at: Span) -> Checked<Type> {
        let key = &s.text()[at.clone()];
        let visible = |name: &str, owner: &str| {
            key == name && (owner == module.name || module.imports.iter().any(|i| i == owner))
        };
        let mut structs = self
            .structs
            .iter()
            .enumerate()
            .filter(|(_, d)| visible(&d.name, &d.module));
        if let Some((id, _)) = structs.next() {
            if structs.next().is_some()
                || self.errors.iter().any(|e| visible(&e.name, &e.module))
                || self.records.iter().any(|r| visible(&r.name, &r.module))
            {
                return Err(s.diagnostic(at, "ambiguous", "ambiguous struct"));
            }
            return Ok(Type::Struct(id));
        }
        let mut enums = self
            .errors
            .iter()
            .enumerate()
            .filter(|(_, e)| visible(&e.name, &e.module));
        if let Some((id, _)) = enums.next() {
            if enums.next().is_some() || self.records.iter().any(|r| visible(&r.name, &r.module)) {
                return Err(s.diagnostic(at, "ambiguous", "ambiguous enum"));
            }
            return Ok(Type::Enum(id));
        }
        self.record(s, module, at).map(Type::Record)
    }
}
impl Scope<'_> {
    pub(super) fn with_origins(&mut self, at: Span, ty: Type, op: Op, source: usize) -> usize {
        let id = self.push(at, ty, op);
        if let Some(origins) = self.origins.get(&source) {
            self.origins.insert(id, origins.clone());
        }
        id
    }
    pub(super) fn variant(
        &mut self,
        owner: Span,
        member: Span,
        payload: Option<Box<parse::Expression>>,
    ) -> Checked<usize> {
        let Type::Enum(e) = self
            .signatures
            .nominal(self.s, self.module, owner.clone())?
        else {
            return Err(self.s.diagnostic(owner, "type", "expected enum"));
        };
        let def = &self.signatures.errors[e];
        let Some(i) = def
            .members
            .iter()
            .position(|m| m == &self.s.text()[member.clone()])
        else {
            return Err(self.s.diagnostic(member, "variant", "unknown variant"));
        };
        if def.payloads[i] != payload.is_some() {
            return Err(self
                .s
                .diagnostic(member, "payload", "wrong variant payload"));
        }
        let value = if let Some(expr) = payload {
            let v = self.expr(*expr)?;
            self.require(v, Type::U64)?;
            Some(v)
        } else {
            None
        };
        Ok(self.push(
            owner.start..member.end,
            Type::Enum(e),
            Op::Pack {
                tag: i as u64 + 2,
                value,
            },
        ))
    }
    pub(super) fn none_test(&mut self, base: usize, at: Span, neq: bool) -> Checked<usize> {
        if self.values[base].ty.some().is_none() {
            return Err(self.s.diagnostic(at, "type", "expected optional value"));
        }
        let tag = self.push(at.clone(), Type::U64, Op::Tag { value: base });
        let zero = self.push(
            at.clone(),
            Type::U64,
            Op::Integer {
                decimal: "0".into(),
            },
        );
        let id = self.push(
            at,
            Type::Bool,
            Op::Compare {
                predicate: if neq {
                    Predicate::Equal
                } else {
                    Predicate::NotEqual
                },
                left: tag,
                right: zero,
            },
        );
        if matches!(self.values[base].op, Op::Bind { mutable: false, .. }) {
            self.tests.insert(id, (base, neq));
        }
        Ok(id)
    }
    pub(super) fn matching(
        &mut self,
        at: Span,
        expr: parse::Expression,
        arms: Vec<parse::Arm>,
        target: Option<Span>,
    ) -> Checked<bool> {
        let s = self.s;
        // Matching inspects only the tag. A selected payload still borrows
        // the original roots and must not hide writes preceding the match.
        let subject = if let Atom::Scalar(span) = &expr.first
            && expr.rest.is_empty()
            && expr.comparison.is_none()
            && expr.fallback.is_none()
            && let Some(&base) = self.bindings.get(&s.text()[span.clone()])
            && self.values[base].ty.wrapped()
        {
            base
        } else {
            self.expr(expr)?
        };
        let ty = self.values[subject].ty;
        // Each case has a tag, a name and an optional binding type.
        let cases: Vec<(u64, &str, Option<Type>)> = if let Some((ok, e)) = ty.result_parts() {
            vec![(0, "ok", Some(ok)), (2, "err", Some(Type::Enum(e)))]
        } else if let Some(inner) = ty.some() {
            vec![(0, "some", Some(inner)), (1, "none", None)]
        } else if let Type::Enum(e) = ty {
            let def = &self.signatures.errors[e];
            def.members
                .iter()
                .enumerate()
                .map(|(i, n)| {
                    (
                        i as u64 + 2,
                        n.as_str(),
                        def.payloads[i].then_some(Type::U64),
                    )
                })
                .collect()
        } else {
            return Err(s.diagnostic(at, "type", "match requires Option, Result or enum"));
        };
        let mut seen = std::collections::HashSet::new();
        let mut patterns = vec![];
        for arm in &arms {
            let key = &s.text()[arm.pattern.clone()];
            let Some(&(tag, _, binding)) = cases.iter().find(|c| c.1 == key) else {
                return Err(s.diagnostic(arm.pattern.clone(), "pattern", "unknown pattern"));
            };
            if !seen.insert(tag) {
                return Err(s.diagnostic(arm.pattern.clone(), "duplicate", "duplicate pattern"));
            }
            if binding.is_some() != arm.binding.is_some() {
                return Err(s.diagnostic(arm.pattern.clone(), "payload", "wrong pattern payload"));
            }
            patterns.push((tag, binding));
        }
        if let Some((_, name, _)) = cases.iter().find(|c| !seen.contains(&c.0)) {
            return Err(s.diagnostic(at, "exhaustive", &format!("missing pattern {name}")));
        }
        let slot = target
            .as_ref()
            .map(|t| self.push(t.clone(), Type::Unit, Op::Slot));
        let tag = self.push(at.clone(), Type::U64, Op::Tag { value: subject });
        let prior = self.state.clone();
        let mut merged: Option<State> = None;
        let mut jumps = vec![];
        let mut output = None;
        let count = arms.len();
        for (n, (mut arm, (expected, binding))) in arms.into_iter().zip(patterns).enumerate() {
            self.state = prior.clone();
            let last = n + 1 == count;
            let branch = if last {
                None
            } else {
                // 0 = success, 1 = absence, 2 and above = error variants.
                let result = ty.result_parts().is_some();
                let threshold = if result {
                    if expected == 0 { 2 } else { 1 }
                } else {
                    expected
                };
                let rhs = self.push(
                    at.clone(),
                    Type::U64,
                    Op::Integer {
                        decimal: threshold.to_string(),
                    },
                );
                let (predicate, left, right) = match (result, expected) {
                    (true, 0) => (Predicate::Less, tag, rhs),
                    (true, _) => (Predicate::Less, rhs, tag),
                    _ => (Predicate::Equal, tag, rhs),
                };
                let condition = self.push(
                    at.clone(),
                    Type::Bool,
                    Op::Compare {
                        predicate,
                        left,
                        right,
                    },
                );
                Some(self.push(
                    at.clone(),
                    Type::Unit,
                    Op::Branch {
                        condition,
                        otherwise: 0,
                    },
                ))
            };
            let saved = self.bindings.clone();
            if let (Some(span), Some(payload)) = (arm.binding, binding) {
                let name = &s.text()[span.clone()];
                if saved.contains_key(name) {
                    return Err(s.diagnostic(span, "duplicate", "duplicate match binding"));
                }
                let value = if matches!(payload, Type::Enum(_)) {
                    self.push(span.clone(), payload, Op::ErrorValue { value: subject })
                } else {
                    self.with_origins(
                        span.clone(),
                        payload,
                        Op::Success { value: subject },
                        subject,
                    )
                };
                let id = self.with_origins(
                    span,
                    payload,
                    Op::Bind {
                        name: name.into(),
                        mutable: false,
                        value,
                    },
                    value,
                );
                if payload.record_id().is_some() {
                    let since = self.borrowed_at.get(&subject).copied().unwrap_or(subject);
                    self.borrowed_at.insert(id, since);
                }
                self.bindings.insert(name, id);
            }
            let live = if let Some(slot) = slot {
                let Some(Statement::Yield(expr)) = arm.body.pop() else {
                    unreachable!()
                };
                let value = self.expr(expr)?;
                let ty = self.values[value].ty;
                if !matches!(ty, Type::U64 | Type::Bool) {
                    return Err(s.diagnostic(
                        arm.pattern,
                        "profile",
                        "match expression requires scalar arms",
                    ));
                }
                self.require(value, *output.get_or_insert(ty))?;
                self.push(arm.pattern, Type::Unit, Op::Save { slot, value });
                true
            } else {
                self.block(arm.body, self.result)?
            };
            self.bindings = saved;
            if live {
                merged = Some(match merged {
                    None => self.state.clone(),
                    Some(state) => state.merge(self.state.clone(), &prior),
                });
                if !last {
                    jumps.push(self.push(at.clone(), Type::Unit, Op::Jump { target: 0 }));
                }
            }
            if let Some(id) = branch {
                let end = self.values.len();
                if let Op::Branch { otherwise, .. } = &mut self.values[id].op {
                    *otherwise = end;
                }
            }
        }
        for id in jumps {
            self.values[id].op = Op::Jump {
                target: self.values.len(),
            };
        }
        if let (Some(span), Some(slot), Some(ty)) = (target, slot, output) {
            let name = &s.text()[span.clone()];
            if self.bindings.contains_key(name) {
                return Err(s.diagnostic(span, "duplicate", "duplicate local"));
            }
            let value = self.push(span.clone(), ty, Op::Load { slot });
            let id = self.push(
                span,
                ty,
                Op::Bind {
                    name: name.into(),
                    mutable: false,
                    value,
                },
            );
            self.bindings.insert(name, id);
        }
        if let Some(state) = merged {
            self.state = state;
            Ok(true)
        } else {
            Ok(false)
        }
    }
}
impl Scope<'_> {
    pub(super) fn empty_origins(&mut self, id: usize) {
        if let Some(r) = self.values[id].ty.record_id() {
            self.origins
                .insert(id, vec![vec![]; self.signatures.records[r].fields.len()]);
        }
    }
    pub(super) fn view_fallback(&mut self, left: usize, rhs: parse::Expression) -> Checked<usize> {
        let at = self.values[left].span.clone();
        let slot = self.push(at.clone(), Type::View, Op::Slot);
        let condition = self.none_test(left, at.clone(), true)?;
        let branch = self.push(
            at.clone(),
            Type::Unit,
            Op::Branch {
                condition,
                otherwise: 0,
            },
        );
        let value = self.push(at.clone(), Type::View, Op::Success { value: left });
        self.push(at.clone(), Type::Unit, Op::Save { slot, value });
        let jump = self.push(at.clone(), Type::Unit, Op::Jump { target: 0 });
        self.values[branch].op = Op::Branch {
            condition,
            otherwise: self.values.len(),
        };
        let prior = self.state.clone();
        let other = self.borrow_expr(rhs)?;
        self.state = std::mem::take(&mut self.state).merge(prior.clone(), &prior);
        self.push(at.clone(), Type::Unit, Op::Save { slot, value: other });
        self.values[jump].op = Op::Jump {
            target: self.values.len(),
        };
        let mut roots = self.origins[&left][0].clone();
        roots.extend(&self.origins[&other][0]);
        roots.sort_unstable();
        roots.dedup();
        let id = self.push(at, Type::View, Op::Load { slot });
        self.origins.insert(id, vec![roots]);
        Ok(id)
    }
}
