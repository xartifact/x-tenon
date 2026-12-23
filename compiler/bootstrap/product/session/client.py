"""Synchronous, single-owner client for the draft Tenon session protocol."""

import json
import subprocess


class Session:
    def __init__(self, cli, args, cwd=None, env=None):
        self.tracked = {}
        self.proc = subprocess.Popen(
            [cli, "serve", *args],
            cwd=cwd,
            env=env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
        )
        try:
            self.header = self.read()
            if self.header.get("schema") != "tenon.session/0.2-draft1":
                raise RuntimeError(self.header)
            self.files = self.header["files"]
            self.snapshot = self.header["snapshot"]
        except BaseException:
            self.close()
            raise

    def read(self):
        line = self.proc.stdout.readline()
        if not line:
            raise EOFError("Tenon session ended")
        return json.loads(line)

    def contents(self, *, expected):
        """Export the accepted multi-file draft in the original file order."""
        if expected != self.snapshot:
            raise ValueError("stale local snapshot")
        r = self.send("contents " + expected)
        if r["snapshot"] != expected or len(r["contents"]) != len(self.files):
            raise ValueError("inconsistent session contents")
        return tuple((path, bytes.fromhex(data)) for path,data in zip(self.files,r["contents"]))

    def query(self, sites, brief=False):
        if not 1 <= len(sites) <= 256:
            raise ValueError("expected 1 to 256 sites")
        parts = []
        for path, offset in sites:
            if type(offset) is not int or not 0 <= offset <= 1048576:
                raise ValueError("invalid byte offset")
            parts.append(f"{self.files.index(path) + 1}:{offset}")
        line = ("brief " if brief else "") + " ".join(parts)
        return self.send(line)["symbols"]

    def track(self, name, site):
        self.query([site], brief=True)
        self.tracked[name] = site

    def patch(self, path, start, end, replacement, *, expected, old=None):
        """Apply one byte-range edit to the current in-memory snapshot."""
        if (
            type(start) is not int
            or type(end) is not int
            or not 0 <= start <= end <= 1048576
        ):
            raise ValueError("invalid byte range")
        if expected != self.snapshot:
            raise ValueError("stale local snapshot")
        i = self.files.index(path) + 1
        line = f"patch {expected} {i} {start} {end} {replacement.encode().hex()}"
        if old is not None:
            if not old or len(old.encode()) != end - start:
                raise ValueError("invalid old byte length")
            line = f"replace {expected} {i} {start} {end} {old.encode().hex()} {replacement.encode().hex()}"
        if len(line) > 8191:
            raise ValueError("edit too large")
        response = self.send(line)
        if response["mode"] == "rebase":
            shift = len(replacement.encode()) - (end - start)
            self.tracked = {
                key: (
                    file,
                    offset + shift if file == path and offset >= end else offset,
                )
                for key, (file, offset) in self.tracked.items()
            }
        else:
            self.tracked.clear()
        self._bound = None
        self.snapshot = response["snapshot"]
        return response

    def rename(self, path, byte, name, *, expected):
        if type(byte) is not int or byte < 0:
            raise ValueError("invalid byte")
        return self._commit("intent", expected, f"{self.files.index(path)+1}:{byte} rename {name}")

    def swap(self, path, byte, left, right, *, expected):
        if any(type(i) is not int or i < 0 for i in (byte, left, right)):
            raise ValueError("invalid index")
        return self._commit("intent", expected, f"{self.files.index(path)+1}:{byte} swap {left} {right}")

    def ground(self, text, answer, *, expected):
        """Return a non-executable question or a draft bound to verified evidence."""
        if __package__:
            from .grounding import ground
        else:
            from grounding import ground
        return ground(self, text, answer, expected)

    def bind(self, text, *, expected):
        """Bind a complete user instruction to this session and snapshot."""
        if __package__:
            from .intent_binding import bind
        else:
            from intent_binding import bind
        return bind(self, text, expected=expected)

    def choices(self, names, *, expected):
        if expected != self.snapshot:
            raise ValueError("stale local snapshot")
        if not 1 <= len(names) <= 32 or any(not n or " " in n for n in names):
            raise ValueError("invalid targets")
        options = self.send(f"choices {expected} " + " ".join(names))["choices"]
        self._bound = None
        return options

    def pick(self, selections, *, expected):
        """Use only IDs in the latest successful choices response."""
        if not 1 <= len(selections) <= 32:
            raise ValueError("expected 1 to 32 selections")
        parts = []
        for item in selections:
            if (type(item) not in (list, tuple) or len(item) not in (2, 3)
                    or type(item[0]) is not int or item[0] < 1):
                raise ValueError("invalid selection")
            for value in item[1:]:
                if type(value) is int and value >= 0:
                    continue
                if (type(value) is not str or not value or not value.isascii()
                        or not value.replace("_", "a").isalnum()):
                    raise ValueError("invalid argument")
            parts.append(" ".join(map(str, item)))
        return self._commit("pick", expected, ";".join(parts))

    def compose(self, actions, *, expected):
        """Resolve (path, byte, operation, *arguments) on the initial snapshot."""
        if not 1 <= len(actions) <= 32:
            raise ValueError("expected 1 to 32 intents")
        parts = []
        for path, offset, op, *args in actions:
            if type(offset) is not int or offset < 0:
                raise ValueError("invalid byte")
            if op in ("rename", "extract", "move") and len(args) == 1 and isinstance(args[0], str) and ";" not in args[0]:
                action = f"{op} {args[0]}"
            elif (op == "add-param" and len(args) == 2 and isinstance(args[0], str)
                  and ";" not in args[0] and type(args[1]) is int and args[1] >= 0):
                action = f"add-param {args[0]} {args[1]}"
            elif op == "swap" and len(args) == 2 and all(type(i) is int for i in args):
                action = f"swap {args[0]} {args[1]}"
            else:
                raise ValueError("invalid intent")
            parts.append(f"{self.files.index(path)+1}:{offset} {action}")
        return self._commit("compose", expected, ";".join(parts))

    def transaction(self, edits, *, expected):
        """(path, byte, original, replacement) tuples on one snapshot."""
        parts = []
        for path, start, old, new in edits:
            if type(start) is not int or start < 0:
                raise ValueError("invalid byte")
            parts.append(f"{self.files.index(path)+1} {start} {old.encode().hex() or '-'} {new.encode().hex() or '-'}")
        return self._commit("txn", expected, " ".join(parts))

    def _commit(self, command, expected, args):
        if expected != self.snapshot:
            raise ValueError("stale local snapshot")
        response = self.send(f"{command} {expected} {args}")
        self.tracked.clear()
        self._bound = None
        self.snapshot = response["snapshot"]
        return response

    def send(self, line):
        if any(c in line for c in "\r\n\0") or len(line.encode()) > 8191:
            raise ValueError("invalid frame")
        self.proc.stdin.write((line + "\n").encode())
        self.proc.stdin.flush()
        response = self.read()
        if response["error"] == "H22":
            self.close()
            raise RuntimeError("H22: reopen and resolve new positions")
        if response["error"]:
            raise ValueError(response["error"])
        return response

    def close(self):
        try:
            self.proc.stdin.close()
        except BrokenPipeError:
            pass
        self.proc.stdout.close()
        try:
            return self.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
            raise

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
