"""Single-owner review of a fixed set of project files. Keep this object in the trusted UI."""
import json
import secrets
from pathlib import Path
from .preview import preview, inputs, sha


def encode(value):
    return json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()


class Review:
    """A proposal can replace the pending preview, never approve itself."""
    def __init__(self,cli,root,names,entry,*,trusted_sample=False):
        self._cli = Path(cli).resolve()
        self._root = Path(root).resolve()
        self._names = tuple(names)
        self._entry = entry
        self._sample = trusted_sample
        self._pending = None

    def propose(self,request,answer):
        # Even a failed replacement retires stale consent.
        self._pending = None
        # Never let a model override a fully understood original request.
        from .grounding import recognize, proposal, Clarify
        if not isinstance(request,str) or not isinstance(answer,str):
            raise Clarify("invalid proposal")
        try:
            explicit = recognize(request)
        except Clarify:
            # A supported two-way question cannot authorize either choice alone.
            from .clarification import _patterns
            import re
            if any(re.fullmatch(pattern,request) for _,pattern in _patterns):
                raise Clarify("resolve alternatives before review")
        else:
            if proposal(explicit)!=answer.strip():
                raise Clarify("proposal conflicts with explicit request")
        tool = sha(self._cli.read_bytes())
        plan = preview(self._cli,self._root,self._names,self._entry,request,answer,
                       trusted_sample=self._sample)
        if self._current()!= (tool,plan.before):
            raise ValueError("inputs changed during review")
        body = dict(plan.report(),compiler=tool,nonce=secrets.token_hex(16))
        key = sha(encode(body))
        document = encode(dict(body,approvalId=key))
        self._pending = key,document,plan,tool
        return json.loads(document)

    def _current(self):
        return sha(self._cli.read_bytes()),inputs(self._root,self._names)

    def reject(self):
        self._pending = None

    def approve(self,approval_id,displayed):
        """Call only on a separate explicit UI event. Return immutable reviewed bytes."""
        pending,self._pending = self._pending,None
        if not pending:
            raise ValueError("no pending review")
        key,document,plan,tool = pending
        if approval_id!=key or encode(displayed)!=document:
            raise ValueError("wrong approval or reviewed document")
        if self._current()!=(tool,plan.before):
            raise ValueError("stale project or toolchain")
        if plan.observations and plan.observations[0]!=plan.observations[1]:
            raise ValueError("sample behavior differs")
        return plan.after
