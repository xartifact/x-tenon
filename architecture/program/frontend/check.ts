import * as comparisons from "../comparisons";
import { readModule, type Module, type Stmt, type Expr } from "../parse";
import { Fault, printFn } from "../../syntax/parse";
import { compile } from "../check";
import { build } from "../views/model";
import { link, type BranchCall } from "../linking/link";
import { recognize } from "./grammar";

type Status = "ok" | "invalid" | "unsupported";
type Warning = { file: string; code: string; fn: string; replacement: string };
type Diagnostic = {
  file?: string;
  module?: string;
  code: string;
  line?: number;
  column?: number;
  message: string;
};
type Report = {
  status: Status;
  engine: string;
  warnings: Warning[];
  error?: Diagnostic;
  interfaces?: unknown;
  signatures?: Record<string, string>;
  invokeBranch?: BranchCall;
  invoke?: Extract<ReturnType<typeof build>, { accepted: true }>["invoke"];
};
const limits = new Set([
  "profile",
  "combination",
  "guard",
  "recursive",
  "budget",
  "unsupported",
  "expression",
  "scalar",
  "record_argument",
  "whole_value",
]);
function features(m: Module) {
  let borrowed = [...m.data.values()].some((d) => d.borrowed);
  let branches = false,
    match = false,
    ordinary = !!(m.extensions.size || m.protocols.size || m.implementations.length);
  function expression(e: Expr) {
    if (["?.", "?:"].includes(e.op ?? "")) borrowed = true;
    if ((e.op === "!=" && !comparisons.full) || (["==", "!="].includes(e.op ?? "") && e.args?.[1]?.name === "none")) branches = true;
    for (const child of e.args ?? []) expression(child);
    if (e.base) expression(e.base);
  }
  function block(stmts: Stmt[]) {
    for (const s of stmts) {
      if (s.kind === "match_val") branches = true;
      if (s.kind === "match") match = true;
      expression(s.value);
      for (const arm of s.arms ?? []) block(arm.body);
    }
  }
  for (const f of m.functions.values()) {
    if (f.viewResult || f.params.some((p) => p.type === "Bytes")) borrowed = true;
    block(f.block);
  }
  return { borrowed, branches, match, ordinary };
}
export function checkFiles(files: Record<string, string>): Report {
  const signatures: Record<string, string> = Object.create(null);
  const parsed = new Map<string, Module>(),
    names = new Map<string, string>(),
    warnings: Warning[] = [];
  let file = "",
    engine = "syntax";
  const fail = (status: Exclude<Status, "ok">, error: Diagnostic): Report => ({
    status,
    engine,
    warnings,
    error,
  });
  try {
    if (!Object.keys(files).length)
      return fail("invalid", { code: "empty", message: "provide at least one module" });
    for (const [path, source] of Object.entries(files)) {
      file = path;
      // The EBNF validates the token sequence. All semantic consumers share one AST.
      try {
        recognize(source);
      } catch (e) {
        // Historical extensions have independent experiments. They are outside the core grammar.
        if (
          e instanceof Fault &&
          e.code === "grammar" &&
          /^(error|errors|map|protocol)\b/.test(source.slice(e.at))
        )
          return fail("unsupported", { file, ...e.report(source), code: "extension" });
        throw e;
      }
      let m: Module;
      try {
        m = readModule(source, true, true, true, true, true);
      } catch (e) {
        if (
          e instanceof Fault &&
          ["data", "expected", "error_type", "requirement_type", "type", "binding"].includes(e.code)
        )
          return fail("unsupported", { file, ...e.report(source) });
        throw e;
      }
      if (parsed.has(m.name)) throw new Fault("duplicate", 0, m.name);
      parsed.set(m.name, m);
      names.set(m.name, path);
    }
    engine = "resolve";
    const units = [...parsed.values()];
    for (const m of units) {
      file = names.get(m.name)!;
      for (const [dep, at] of m.imports) if (!parsed.has(dep)) throw new Fault("import", at, dep);
      for (const d of m.data.values())
        if (new Set(d.fields.map((x) => x.name)).size !== d.fields.length)
          throw new Fault("duplicate", d.at, d.name);
      for (const f of m.functions.values()) {
        if (new Set(f.params.map((p) => p.name)).size !== f.params.length)
          throw new Fault("duplicate", f.at, f.name);
        const data = m.data.get(f.out);
        const imported = [...m.imports.keys()].filter(
          (dep) => parsed.get(dep)?.data.get(f.out)?.borrowed,
        );
        if (imported.length > 0) {
          if (data || imported.length > 1) throw new Fault("ambiguous", f.at, f.out);
          return fail("unsupported", {
            file,
            code: "foreign_record",
            message: "return of a view record defined outside the current module",
          });
        }
        if (data?.borrowed) {
          if (f.viewResult)
            warnings.push({
              file,
              code: "redundant_view",
              fn: m.name + "." + f.name,
              replacement: "-> " + f.out,
            });
          f.viewResult = true;
        } else if (f.viewResult && f.out !== "Bytes") throw new Fault("view_type", f.at, f.out);
        if (!f.viewResult && (f.from.length || f.fieldFrom) && !/[?<>]/.test(f.out))
          throw new Fault("source", f.at, "ordinary result cannot declare borrowed origins");
        if (f.out === "Bytes" && !f.viewResult)
          return fail("unsupported", {
            file,
            code: "owned_bytes",
            message: "owned Bytes return is outside this prototype",
          });
        const signature = printFn(f, "typed");
        signatures[m.name + "." + f.name] = data?.borrowed
          ? signature.replace(" -> view ", " -> ")
          : signature;
      }
    }
    const flags = new Map(units.map((m) => [m.name, features(m)]));
    // Modules that use a borrowed API inherit its checking requirements.
    const usesViews = new Set(units.filter((m) => flags.get(m.name)!.borrowed).map((m) => m.name));
    for (const dep of usesViews)
      for (const m of units) if (m.imports.has(dep)) usesViews.add(m.name);
    const groups = units.map((module) => {
      const f = flags.get(module.name)!;
      const views = usesViews.has(module.name);
      const role =
        f.branches || (views && f.match)
          ? ("consumer" as const)
          : views
            ? ("producer" as const)
            : ("ordinary" as const);
      return { module, role };
    });
    const branch = groups.some((g) => g.role === "consumer");
    const borrowed = usesViews.size > 0;
    const unsupported = (message: string) => fail("unsupported", { code: "combination", message });
    const sources = Object.fromEntries(units.map((m) => [m.name, m.src]));
    const diagnostic = (error: Diagnostic) => {
      const mod = error.file ?? error.module;
      const name = mod && names.get(mod);
      const limit =
        limits.has(error.code) ||
        (engine !== "ordinary" &&
          ["module", "signature", "api", "issue", "parameter"].includes(error.code));
      return fail(limit ? "unsupported" : "invalid", { ...error, file: name ?? mod });
    };
    if (groups.some((g) => g.role !== "ordinary" && flags.get(g.module.name)!.ordinary))
      return unsupported("trait and extension declarations in a view or branch module");
    if (branch || (borrowed && groups.some((g) => g.role === "ordinary"))) {
      engine = groups.some((g) => g.role === "ordinary") ? "linked" : "branches";
      const c = link(groups, parsed);
      if (!c.accepted) return diagnostic(c.error);
      return {
        status: "ok",
        engine,
        warnings,
        signatures,
        interfaces: c.interfaces,
        invokeBranch: c.invokeBranch,
        invoke: c.invoke,
      };
    }
    if (borrowed) {
      engine = "borrow";
      const c = build(sources, "unified", parsed);
      if (!c.accepted) return diagnostic(c.error);
      return {
        status: "ok",
        engine,
        warnings,
        signatures,
        interfaces: c.summaries,
        invoke: c.invoke,
      };
    }
    engine = "ordinary";
    const c = compile(sources, "concise", parsed);
    if (!c.accepted) return diagnostic(c.error);
    return { status: "ok", engine, warnings, signatures, interfaces: c.reports };
  } catch (e) {
    if (e instanceof Fault) return fail("invalid", { file, ...e.report(files[file] ?? "") });
    if (e instanceof RangeError)
      return fail("unsupported", { file, code: "depth", message: "prototype recursion limit" });
    throw e;
  }
}
export async function cli(paths: string[]) {
  const files: Record<string, string> = Object.create(null);
  try {
    for (const file of paths)
      files[file] = new TextDecoder("utf-8", { fatal: true }).decode(
        await Bun.file(file).arrayBuffer(),
      );
  } catch (e) {
    console.error(JSON.stringify({ status: "input_error", message: String(e) }));
    process.exitCode = 3;
    return;
  }
  const r = checkFiles(files);
  console.log(JSON.stringify(r, null, 2));
  process.exitCode = { ok: 0, invalid: 1, unsupported: 2 }[r.status];
}
if (import.meta.main) await cli(Bun.argv.slice(2));
