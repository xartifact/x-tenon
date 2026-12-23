"""Optional host verifier for literal Agent proposals. No model or filesystem access."""
from dataclasses import dataclass
import re

if __package__:
    from .constraints import Clarify, Constraint, extract
else:
    from constraints import Clarify, Constraint, extract

# Capture original roles. Reuse the explicit recognizer for identifier, integer,
# conflict and reserved-word policy. An unknown suffix invalidates the whole plan.
_RULES = (
    (r"Please change the name of {t} to {n}", ("rename",)),
    (r"{t} *改叫 *{n}", ("rename",)),
    (r"在 *{t} *末尾增加参数 *{n}，给所有调用点传 *{v}", ("add-param",)),
    (r"Can you move the function {t} into {n}", ("move",)),
    (r"Relocate {t} to {m} under the new name {n} with all callers migrated", ("move","rename")),
    (r"Append the U64 parameter {n} with argument {v} at every call, rename {t} to {r}, and extract its original body to a private helper {h}", ("add-param","rename","extract")),
    (r"Pull the body of {t} into a helper called {h}", ("extract",)),
    (r"对调 *{t} *第 *{a} *和第 *{b} *个参数", ("swap",)),
)
word = r"[a-z][A-Za-z0-9_]{0,127}"
fields = {k: f"(?P<{k}>{word})" for k in "nmrh"}
fields["t"] = rf"(?P<t>{word}(?:\.{word})?)"
fields.update({k: rf"(?P<{k}>[0-9]{{1,19}})" for k in "vab"})
patterns = [(re.compile(fmt.format(**fields)), ops) for fmt, ops in _RULES]


def render(row):
    op, t, *args = row
    return {"rename":"Rename {0} to {1}", "move":"Move {0} to {1}",
            "add-param":"Add U64 parameter {1} to {0} with argument {2}",
            "extract":"Extract helper {1} from {0}",
            "swap":"Swap parameters {1} and {2} of {0}"}[op].format(t, *args)


def recognize(text):
    try:
        return extract(text)
    except Clarify:
        if not isinstance(text, str) or len(text.encode()) > 8191:
            raise
    rows, spans = [], []
    for pattern, ops in patterns:
        match = pattern.fullmatch(text.removesuffix("?") if pattern.pattern.startswith("Can ")
                                  else re.sub(r"[。.]\Z", "", text))
        if not match:
            continue
        for op in ops:
            roles = {"move":"m" if "m" in match.groupdict() else "n",
                     "rename":"r" if "r" in match.groupdict() else "n",
                     "add-param":"nv", "swap":"ab", "extract":"h"}[op]
            keys = "t" + roles
            rows.append((op, *map(match.group, keys)))
            spans.append(tuple(tuple(len(text[:p].encode()) for p in match.span(k)) for k in keys))
        break
    if not rows:
        raise Clarify("unsupported or ambiguous request")
    checked = extract("; ".join(map(render, rows)))
    return tuple(Constraint(c.target, c.op, c.args, evidence) for c,evidence in zip(checked, spans))


def proposal(constraints):
    return ";".join(" ".join(map(str, (c.op, c.target, *c.args))) for c in constraints)


@dataclass(frozen=True)
class Question:
    field: str
    alternatives: tuple


def verify(text, answer):
    """Return a verified plan or a non-executable clarification. Never infer missing values."""
    if not isinstance(answer, str) or len(answer) > 8192 or not isinstance(text, str) or len(text.encode()) > 8191:
        raise Clarify("invalid reply or request")
    answer = answer.strip()
    if answer == "?":
        return Question("request", ())
    if answer.startswith("? "):
        match = re.fullmatch(rf"Rename ({fields['t']}) to ({word}) or ({word})[.]?", text)
        if match:
            left,right = match.groups()[-2:]
            if left != right and answer == f"? name {left} {right}":
                return Question("name", (left,right))
        raise Clarify("unsupported question evidence")
    checked = recognize(text)
    if answer != proposal(checked):
        raise Clarify("proposal does not cover the original roles")
    return checked


def ground(session, text, answer, expected):
    if __package__:
        from .intent_binding import _bind
    else:
        from intent_binding import _bind
    session._bound = None
    if session.snapshot != expected:
        raise Clarify("stale snapshot")
    checked = verify(text, answer)
    if isinstance(checked, Question):
        return checked
    return _bind(session, text, expected, checked)


def apply_verified(request):
    """For an authorized draft only. No further call to the model."""
    return request.submit(" ".join(map(str, request._selections())))
