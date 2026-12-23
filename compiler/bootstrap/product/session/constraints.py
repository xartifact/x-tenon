"""Conservative, whole-request recognizer. No compiler, file or model access."""
import re
from dataclasses import dataclass


class Clarify(ValueError):
    """The host cannot safely bind the entire request."""


@dataclass(frozen=True)
class Constraint:
    target: str
    op: str
    args: tuple
    # UTF-8 byte ranges for target and arguments, in that order.
    spans: tuple


_IDENT = r"[a-z][a-zA-Z0-9_]{0,127}"
_TARGET = rf"(?P<target>{_IDENT}(?:\.{_IDENT})?)"
_NAME = rf"(?P<name>{_IDENT})"
_VALUE = r"(?P<value>0|[1-9][0-9]{0,18})"
_LEFT = r"(?P<left>[1-9][0-9]{0,5})"
_RIGHT = r"(?P<right>[1-9][0-9]{0,5})"
_RESERVED = frozenset(("module import use pub fn val var let if else while return match read edit take try catch "
                       "panic true false some none ok err struct enum trait impl for from view start arg len slice "
                       "zeros stdout stderr byte setByte moveBytes").split())
_FIELDS = {"rename": ("name",), "move": ("name",), "extract": ("name",),
           "swap": ("left", "right"), "add-param": ("name", "value")}
_RULES = (
    ("rename", rf"[Rr]ename (?:the original )?{_TARGET} to {_NAME}"),
    ("rename", rf"(?:把|将) *{_TARGET} *(?:改名|重命名)为 *{_NAME}"),
    ("move", rf"(?:[Mm]ove|[Rr]elocate) {_TARGET} to {_NAME}"),
    ("move", rf"(?:把|将) *{_TARGET} *移(?:动)?到 *{_NAME}(?: *模块)?"),
    ("extract", rf"[Ee]xtract (?:helper )?{_NAME} from {_TARGET}"),
    ("extract", rf"从 *{_TARGET} *提取(?:辅助)?函数 *{_NAME}"),
    ("swap", rf"[Ss]wap parameters {_LEFT} and {_RIGHT} of {_TARGET}"),
    ("swap", rf"交换 *{_TARGET} *的第 *{_LEFT} *和第 *{_RIGHT} *个参数"),
    ("add-param", rf"(?:[Aa]dd|[Aa]ppend) U64 parameter {_NAME} to {_TARGET} with argument {_VALUE}"),
    ("add-param", rf"给 *{_TARGET} *追加 *U64 *参数 *{_NAME} *[，,] *调用时传入 *{_VALUE}"),
)
_PATTERNS = tuple((op, re.compile(pattern)) for op, pattern in _RULES)


def extract(text):
    """Recognize explicit clauses separated by ; or ；. Never salvage a prefix."""
    if not isinstance(text, str) or not text or len(text.encode()) > 8191:
        raise Clarify("empty or oversized request")
    if any(ord(c) < 32 for c in text):
        raise Clarify("control character")
    clauses = re.split("[;；]", text)
    if len(clauses) > 32:
        raise Clarify("too many clauses")
    offset = 0
    found = []
    seen = set()
    introduced = set()
    for i, raw in enumerate(clauses):
        clause = raw.strip(" ")
        if i == len(clauses)-1 and clause.endswith((".", "。")):
            clause = clause[:-1]
        start = offset + len(raw) - len(raw.lstrip(" "))
        offset += len(raw) + 1
        for op, pattern in _PATTERNS:
            match = pattern.fullmatch(clause)
            if match:
                break
        else:
            raise Clarify(f"unclear or unsupported clause {i+1}")
        target = match["target"]
        if target in ("it", "this", "that", "them") or any(t in _RESERVED for t in target.split(".")):
            raise Clarify("target must be an explicit function")
        if (target, op) in seen:
            raise Clarify("duplicate operation")
        seen.add((target, op))
        args = tuple(match[f] if f == "name" else int(match[f]) for f in _FIELDS[op])
        if op == "swap":
            if not args[0] < args[1]:
                raise Clarify("positions must increase")
        elif args[0] in _RESERVED:
            raise Clarify("reserved name")
        if op in ("rename", "extract"):
            module, _, symbol = target.rpartition(".")
            if symbol == args[0] or (module, args[0]) in introduced:
                raise Clarify("conflicting name")
            introduced.add((module, args[0]))
        spans = tuple(tuple(len(text[:start+p].encode()) for p in match.span(field))
                      for field in ("target", *_FIELDS[op]))
        found.append(Constraint(target, op, args, spans))
    return tuple(found)
