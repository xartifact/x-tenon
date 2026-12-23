"""Closed, source-grounded review of a final function name or location."""
import json
import re
from dataclasses import dataclass

from .approval import Review,encode
from .client import Session
from .constraints import Clarify,extract
from .grounding import recognize,proposal
from .preview import sha

_word=r"[a-z][a-zA-Z0-9_]{0,127}"
_fields={"t":rf"(?P<t>{_word}\.{_word})","m":rf"(?P<m>{_word})","n":rf"(?P<n>{_word})"}
_patterns=tuple(re.compile(p.format(**_fields)) for p in (
    r"Move {t} (?:over )?to {m} and (?:call it|rename it to) {n}(?: there)?(?:\. Keep callers working)?[.]?",
    r"Relocate {t} to {m} under the new name {n} with all callers migrated[.]?",
    r"Rename {t} to {n} and move it to {m}[.]?",
    r"把 *{t} *移(?:动)?到 *{m} *[，,] *并改名为 *{n}。?",
    r"将 *{t} *改名为 *{n} *[，,] *再移到 *{m}。?",
    r"I want {t} to go by {n} now[.]?",
    r"Rename {t} to {n}[.]?",
    r"以后大家管 *{t} *叫 *{n} *吧，调用方一起改。",
    r"{t} *这个名字换成 *{n} *吧。",
    r"把 *{t} *换个名字叫 *{n}。?",
))


@dataclass(frozen=True)
class Goal:
    original: str
    module: str
    name: str
    spans: dict

    @property
    def destination(self):
        return self.module+"."+self.name if self.module else self.name

    def check(self,answer):
        if not isinstance(answer,str) or answer.strip()!=self.original+" "+self.destination:
            raise Clarify("target, destination or name conflicts with request")


def parse_goal(text):
    if not isinstance(text,str) or len(text.encode())>8191:
        raise Clarify("invalid request")
    for pattern in _patterns:
        match=pattern.fullmatch(text)
        if match:
            t=match["t"]
            m=match.groupdict().get("m","")
            n=match["n"]
            if m==t.split(".")[0] or n==t.split(".")[1]:
                raise Clarify("unchanged module or name")
            extract(f"Rename {t} to {n}"+(f"; Move {t} to {m}" if m else ""))
            spans={k:[len(text[:p].encode()) for p in match.span(v)]
                   for k,v in (("original","t"),("module","m"),("name","n")) if v in match.groupdict()}
            return Goal(t,m,n,spans)
    raise Clarify("ambiguous or unsupported request")


class MigrationReview(Review):
    """Call propose with the original text and 'module.original destination.name' fields."""
    def propose(self,request,answer):
        self.reject()
        goal=parse_goal(request)
        goal.check(answer)
        origin=goal.original
        proof=dict(fields=goal.spans,original=origin,destination=goal.destination)
        operations=f"rename {origin} {goal.name}"
        if goal.module:
            args=[*self._names,"--entry",self._entry]
            with Session(str(self._cli),args,self._root) as s:
                candidate=s.send(f"migration {s.snapshot} {origin} {goal.module} {goal.name}")
                if candidate["snapshot"]!=s.snapshot or candidate["target"]!=origin:
                    raise Clarify("inconsistent declaration")
            steps=candidate["steps"]
            if len(steps)!=2 or {x["op"]:x["value"] for x in steps}!={"rename":goal.name,"move":goal.module}:
                raise Clarify("inconsistent migration")
            proof.update(candidate=candidate)
            operations=";".join(f'{x["op"]} {origin} {x["value"]}' for x in steps)
            # An older explicit rule can require source order in the review.
            # The compiler still determines the execution order.
            try:
                stated=recognize(request)
            except Clarify:
                pass
            else:
                if sorted(proposal(stated).split(";"))!=sorted(operations.split(";")):
                    raise Clarify("inconsistent source roles")
                operations=proposal(stated)
        doc=super().propose(request,operations)
        _,_,plan,tool=self._pending
        self.reject()
        if goal.module and doc["snapshots"]!=[candidate["snapshot"],candidate["result"]]:
            raise Clarify("proposal and isolated preview diverged")
        del doc["approvalId"]
        doc["intent"]=proof
        key=sha(encode(doc))
        doc["approvalId"]=key
        document=encode(doc)
        self._pending=key,document,plan,tool
        return json.loads(document)
