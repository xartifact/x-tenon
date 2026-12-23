"""Decimal edit adapter. A menu belongs to one resolved function and snapshot."""

from dataclasses import dataclass
import json
import re


class Rejected(ValueError):
    def __init__(self, code, choices):
        self.feedback = {
            "error": code,
            "choices": choices,
            "expected": {"site": "1-based index", "new": "U64"},
        }
        super().__init__(code)


def unique(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError("duplicate key")
    return dict(pairs)


def u64(n):
    return type(n) is int and 0 <= n < 1 << 64


@dataclass(frozen=True)
class Menu:
    snapshot: str
    path: str
    tokens: tuple

    @classmethod
    def from_body(cls, pin, path, start, body):
        # Scan from an already resolved function boundary. The draft lexer has
        # line comments, no escaped quotes, and ASCII identifier continuations.
        matches = re.finditer(
            rb'//[^\n]*|"[^"\r\n]*"|[a-zA-Z_][a-zA-Z_0-9]*|[0-9]+', body
        )
        tokens = tuple(
            (start + m.start(), m[0].decode("ascii"))
            for m in matches
            if m[0][:1].isdigit()
        )
        return cls(pin, path, tokens)

    def choices(self):
        return [
            {"site": i, "old": value} for i, (_, value) in enumerate(self.tokens, 1)
        ]

    def select(self, answer):
        def reject(code):
            raise Rejected(code, self.choices())

        if not isinstance(answer, str) or len(answer) > 1024:
            reject("format")
        try:
            obj = json.loads(answer, object_pairs_hook=unique)
        except (ValueError, RecursionError):
            reject("format")
        if isinstance(obj, list) and len(obj) == 2:
            obj = dict(old=obj[0], new=obj[1])
        if not isinstance(obj, dict) or set(obj) not in (
            {"site", "new"},
            {"old", "new"},
        ):
            reject("format")
        if not u64(obj["new"]):
            reject("range")
        if "site" in obj:
            index = obj["site"]
            if not u64(index) or not 1 <= index <= len(self.tokens):
                reject("unknown_site")
        else:
            if not u64(obj["old"]):
                reject("range")
            found = [
                i for i, (_, v) in enumerate(self.tokens, 1) if v == str(obj["old"])
            ]
            if not found:
                reject("missing_old")
            if len(found) > 1:
                reject("ambiguous_old")
            index = found[0]
        pos, old = self.tokens[index - 1]
        if str(obj["new"]) == old:
            reject("unchanged")
        return pos, old, str(obj["new"])

    def apply(self, session, answer):
        pos, old, new = self.select(answer)
        return session.patch(
            self.path, pos, pos + len(old), new, expected=self.snapshot, old=old
        )
