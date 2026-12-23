"""Read-only questions with exact source roles. No draft, execution or authorization."""
from dataclasses import dataclass
import re
if __package__:
    from .constraints import Clarify
else:
    from constraints import Clarify

_name = r"[a-z][A-Za-z0-9_]{0,127}"
_target = rf"{_name}\.{_name}"
_patterns = (
    ("rename", rf"Rename ({_target}) to ({_name}) or ({_name})[.?]?"),
    ("rename", rf"Should ({_target}) be called ({_name}) or ({_name})\?"),
    ("rename", rf"({_target}) *改叫 *({_name}) *还是 *({_name}) *[？?]"),
    ("move", rf"Should we move ({_target}) into ({_name}) or ({_name})\?"),
    ("move", rf"把 *({_target}) *移到 *({_name}) *还是 *({_name}) *[？?]"),
)


@dataclass(frozen=True)
class ChoiceQuestion:
    operation: str
    target: str
    alternatives: tuple
    spans: tuple


def question(session, text, answer, *, expected):
    """An Agent may quote a target and two alternatives, but never choose for the user."""
    session._bound = None
    if expected != session.snapshot:
        raise Clarify("stale question")
    if not isinstance(text,str) or not isinstance(answer,str) or len(text.encode())>8191 or len(answer)>512:
        raise Clarify("invalid question")
    for op,pattern in _patterns:
        m = re.fullmatch(pattern,text)
        if not m:
            continue
        target,first,second = m.groups()
        if first==second or answer.strip()!=f"? {target} {first} {second}":
            raise Clarify("question evidence differs")
        try:
            menu = session.choices([target],expected=expected)
        except ValueError as exc:
            raise Clarify("unknown target") from exc
        if not any(o["op"]==op and o["target"]==target for o in menu):
            raise Clarify("operation unavailable")
        spans = tuple(tuple(len(text[:p].encode()) for p in m.span(i)) for i in (1,2,3))
        return ChoiceQuestion(op,target,(first,second),spans)
    raise Clarify("ask for the complete instruction")
