"""Trusted session adapter. Only plain selection text crosses the model boundary."""
from dataclasses import dataclass, field
import re

if __package__:
    from .constraints import Clarify, extract
else:
    from constraints import Clarify, extract


@dataclass(frozen=True)
class Option:
    number: int
    target: str
    op: str
    arity: int


@dataclass(frozen=True)
class BoundRequest:
    text: str
    revision: str
    options: tuple
    evidence: tuple
    _session: object = field(repr=False, compare=False)

    def _selections(self):
        items = {(o.target, o.op): o for o in self.options}
        required = {}
        for c in self.evidence:
            option = items.get((c.target, c.op))
            if option is None:
                raise Clarify("operation unavailable for target")
            if c.op == "swap" and c.args[1] > option.arity:
                raise Clarify("parameter position outside signature")
            if option.number in required:
                raise Clarify("duplicate binding")
            required[option.number] = c.args
        return required

    def submit(self, answer):
        """Consume one response. The caller retains the object, never the model."""
        s = self._session
        if getattr(s, "_bound", None) is not self or self.revision != s.snapshot:
            raise Clarify("stale binding")
        if not isinstance(answer, str) or len(answer) > 512:
            raise Clarify("invalid selection")
        answer = answer.strip()
        if answer == "?":
            s._bound = None
            raise Clarify("request clarification")
        if not re.fullmatch(r"[1-9][0-9]{0,6}(?: [1-9][0-9]{0,6}){0,31}", answer):
            raise Clarify("expected only operation IDs")
        selected = list(map(int, answer.split(" ")))
        required = self._selections()
        if len(selected) != len(required) or set(selected) != required.keys():
            raise Clarify("selection differs from the explicit request")
        result = s.pick([(i, *required[i]) for i in selected], expected=self.revision)
        s._bound = None
        return result


def bind(session, text, *, expected):
    # A second user request supersedes the first, even on the same revision.
    session._bound = None
    if expected != session.snapshot:
        raise Clarify("stale snapshot")
    return _bind(session, text, expected, extract(text))


def _bind(session, text, expected, constraints):
    targets = list(dict.fromkeys(c.target for c in constraints))
    try:
        menu = session.choices(targets, expected=expected)
    except ValueError as exc:
        if str(exc) in ("H24", "H25"):
            raise Clarify("unknown, ambiguous or unavailable target") from exc
        raise
    options = tuple(Option(x["id"], x["target"], x["op"], x["arity"]) for x in menu)
    request = BoundRequest(text, expected, options, constraints, session)
    request._selections()
    session._bound = request
    return request
