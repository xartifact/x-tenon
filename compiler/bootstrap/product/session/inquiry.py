"""Compiler-backed facts for reviewable single-function rename requests."""
from dataclasses import dataclass
from pathlib import Path
import re
import json

from .client import Session
from .constraints import Clarify, extract
from .preview import inputs,sha
from .approval import Review,encode
from .grounding import recognize,proposal

WORD=r"[a-z][a-zA-Z0-9_]{0,127}"
TOKEN=re.compile(rf"(?<![\w.]){WORD}(?:\.{WORD})?(?!\w)",re.ASCII)
ALTERNATIVE=re.compile(r"\b(?:or|either|versus|vs)\b|还是|或者",re.I)
NEGATIVE=re.compile(r"\b(?:not|never|avoid|don't|undo|revert|instead of)\b|不要|别改|撤销",re.I)
MOVE=re.compile(r"\b(?:move|moving|relocate)\b|移到|移动到",re.I)
RENAME=re.compile(r"\b(?:rename|renaming|renamed|call it|change the name)\b|改名|改叫|重命名",re.I)
FILLER=set("the a an name function method this it that to as into new old something better another rename move module and or please more instead with from".split())


@dataclass(frozen=True)
class Facts:
    snapshot: str
    text: str
    choices: tuple
    modules: tuple
    known: tuple
    missing: tuple
    evidence: tuple
    name_options: tuple

    def value(self,field):
        return dict(self.known).get(field)


def name_ok(word):
    if not re.fullmatch(WORD,word) or word.lower() in FILLER:
        return False
    try:
        extract("Rename probe.oldName to "+word)
    except Clarify:
        return False
    return True


def inventory(s):
    # Lexical spelling only seeds lookups. Only compiler-confirmed candidates count.
    symbols={}
    modules=set()
    for _,raw in s.contents(expected=s.snapshot):
        src=raw.decode()
        module=re.search(rf"\bmodule\s+({WORD})\b",src)
        if not module:
            raise Clarify("module unavailable")
        mod=module[1]
        modules.add(mod)
        for n in re.findall(rf"\bfn\s+({WORD})\s*\(",src):
            key=mod+"."+n
            if key in symbols or n=="start":
                continue
            try:
                menu=s.choices([key],expected=s.snapshot)
            except ValueError as e:
                if str(e) not in ("H24","H25"):
                    raise
                continue
            ops=tuple(o["op"] for o in menu if o["target"]==key)
            if "rename" in ops:
                symbols[key]=ops
    return symbols,modules


def span(text,start,end):
    return len(text[:start].encode()),len(text[:end].encode())


def inspect(cli,root,names,entry,text):
    if not isinstance(text,str) or not text.strip() or len(text.encode())>8191 or NEGATIVE.search(text):
        raise Clarify("unsupported or negated request")
    if not RENAME.search(text):
        raise Clarify("need an explicit rename request")
    root=Path(root).resolve()
    inputs(root,names)
    with Session(str(Path(cli).resolve()),[*names,"--entry",entry],root) as s:
        symbols,modules=inventory(s)
        revision=s.snapshot
    tokens=list(TOKEN.finditer(text))
    moving=bool(MOVE.search(text))
    known={}
    evidence=[]
    def bind(field,value,match):
        known[field]=value
        evidence.append((field,*span(text,*match.span())))
    hits={}
    for m in tokens:
        for key in symbols:
            if m[0] in (key,key.split(".")[1]):
                hits[key]=m
    if not hits:
        raise Clarify("no original symbol in request")
    if len(hits)==1:
        key,match=next(iter(hits.items()))
        bind("target",key,match)
        if moving and "move" not in symbols[key]:
            raise Clarify("compiler does not offer move")
    fields=["target"]
    if moving:
        fields.append("module")
        dest={t[0]:t for t in tokens if t[0] in modules}
        if len(dest)==1:
            bind("module",*next(iter(dest.items())))
    fields.append("name")
    existing={part for key in symbols for part in key.split(".")}
    options={}
    for t in tokens:
        word=t[0]
        if word in existing or word in modules or not name_ok(word):
            continue
        left,right=text[:t.start()],text[t.end():]
        quoted=bool(left and right and left[-1] in "`'\"" and left[-1]==right[0])
        marked=bool(re.search(r"(?:\bto|\bas|\bcall it|改叫|改名为|重命名为|->)\s*[`'\"]?$",left,re.I))
        if quoted or marked or "_" in word or any(c.isupper() for c in word):
            options[word]=(t,marked)
    # A marked name at a clause boundary is evidence; alternatives never are.
    marked=[(w,t) for w,(t,flag) in options.items() if flag and
            re.fullmatch(r"(?:\(\))?[`'\"]?\s*[.。!?]?",text[t.end():])]
    # A trailing English infinitive may express purpose. For free prose a
    # lowercase word alone is not sufficient evidence for a new identifier.
    if len(marked)==1:
        word,token=marked[0]
        if (word.isalpha() and word.islower()
                and re.search(r"\bto\s+$",text[:token.start()],re.I)
                and not re.fullmatch(rf"(?i:rename) {WORD}(?:\.{WORD})? to {WORD}[.]?",text)):
            options={}
            marked=[]
    if len(marked)==1 and not ALTERNATIVE.search(text):
        bind("name",*marked[0])
    if ALTERNATIVE.search(text) and "target" in known and not moving and len(options)<2:
        options={}
    return Facts(revision,text,tuple(sorted((k,symbols[k]) for k in hits)),tuple(sorted(modules)),
                 tuple(known.items()),tuple(f for f in fields if f not in known),tuple(evidence),
                 tuple((w,*span(text,*t.span())) for w,(t,_) in options.items()))


class Inquiry:
    """Single-owner UI adapter. Only prompt() and suggest() touch the model."""
    def __init__(self,cli,root,names,entry,text,*,trusted_sample=False):
        self._args=(str(Path(cli).resolve()),Path(root).resolve(),tuple(names),entry)
        self.facts=inspect(*self._args,text)
        self._review=Review(*self._args,trusted_sample=trusted_sample)
        self._values=dict(self.facts.known)
        self._answers=[]
        self._asked=False
        self._closed=False

    def field(self):
        return next((k for k in self.facts.missing if k not in self._values),None)

    def _check(self):
        if self._closed:
            raise Clarify("closed inquiry")
        cli,root,names,entry=self._args
        with Session(cli,[*names,"--entry",entry],root) as s:
            if s.snapshot!=self.facts.snapshot:
                self.reject()
                raise Clarify("stale inquiry")

    def options(self):
        key=self.field()
        if key=="target":
            return tuple(k for k,_ in self.facts.choices)
        if key=="module":
            original=self._values["target"].split(".")[0]
            return tuple(k for k in self.facts.modules if k!=original)
        if key=="name":
            return tuple(k for k,_,_ in self.facts.name_options)
        return ()

    def prompt(self):
        # Only ask the model to classify wording. A choice between real
        # alternatives, a missing value, or an unknown target belongs to the user.
        if (self._closed or self._asked or self.field()!="name" or not self.options()
                or ALTERNATIVE.search(self.facts.text)):
            return None
        return ("Which literal is the requested new function name? Reply only with one exact "
                "identifier from the list or ? if unclear. Do not supply any other field.\n"
                "Candidates: "+" ".join(self.options())+"\nRequest: "+self.facts.text)

    def suggest(self,word):
        self._check()
        if self.prompt() is None:
            raise Clarify("no field open to model")
        self._asked=True
        if word=="?":
            return
        if word not in self.options():
            raise Clarify("unsupported name evidence")
        self._fill("name",word,"agent")

    def answer(self,field,value):
        self._check()
        self._fill(field,value,"user")

    def _fill(self,key,value,origin):
        if not key or key!=self.field() or not isinstance(value,str):
            raise Clarify("not the requested field")
        if key=="name":
            if not name_ok(value) or value==self._values["target"].split(".")[1]:
                raise Clarify("invalid new name")
        elif value not in self.options():
            raise Clarify("value outside compiler candidates")
        if key=="target" and MOVE.search(self.facts.text) and "move" not in dict(self.facts.choices)[value]:
            raise Clarify("unsupported target")
        self._values[key]=value
        self._answers.append((origin,key,value))

    def preview(self):
        self._check()
        if self.field():
            raise Clarify("incomplete inquiry")
        values=self._values
        target=values["target"]
        answer="rename "+target+" "+values["name"]
        if "module" in values:
            answer+=";move "+target+" "+values["module"]
        text=self.facts.text
        # A recognized short name may have been qualified by the compiler.
        try:
            explicit=recognize(text)
        except Clarify:
            explicit=()
        if explicit:
            rows=[]
            for c in explicit:
                if c.target not in (target,target.split(".")[1]):
                    raise Clarify("conflicting source target")
                rows.append(" ".join(map(str,(c.op,target,*c.args))))
            if sorted(rows)!=sorted(answer.split(";")):
                raise Clarify("conflicting source fields")
            if all(c.target==target for c in explicit):
                answer=proposal(explicit)
            else:
                text+="\nResolved function: "+target
        for who,field,value in self._answers:
            if who=="user":
                text+=f"\nUser {field}: {value}"
        doc=self._review.propose(text,answer)
        _,_,plan,tool=self._review._pending
        self._review.reject()
        if doc["snapshots"][0]!=self.facts.snapshot:
            self.reject()
            raise Clarify("preview no longer current")
        doc.pop("approvalId")
        doc["facts"]=dict(original=self.facts.text,known=self.facts.known,evidence=self.facts.evidence,
                          options=self.facts.name_options,answers=self._answers)
        key=sha(encode(doc))
        doc["approvalId"]=key
        data=encode(doc)
        self._review._pending=key,data,plan,tool
        return json.loads(data)

    def reject(self):
        self._closed=True
        self._review.reject()

    def approve(self,key,doc):
        self._closed=True
        return self._review.approve(key,doc)
