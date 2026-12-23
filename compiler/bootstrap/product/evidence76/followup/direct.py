"""Read-only local baseline. Propose literal terms without labels or model completion."""
import re
from session.clarification import question, Clarify


def local_question(session, text, expected):
    if not isinstance(text, str) or len(text.encode())>8191:
        raise Clarify("invalid request")
    word = r"[a-z][a-zA-Z0-9_]{0,127}"
    targets = re.findall(rf"{word}\.{word}",text)
    pairs = re.findall(rf"({word}) *(?: or |还是) *({word})",text)
    if len(targets)!=1 or len(pairs)!=1:
        raise Clarify("ask for explicit instruction")
    answer = " ".join(["?",targets[0],*pairs[0]])
    return question(session,text,answer,expected=expected)
