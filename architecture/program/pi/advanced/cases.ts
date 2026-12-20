export type Files = Record<string, string>;
export type Case = {
  name: string;
  files: Files;
  editable: string[];
  goal: string;
  broken?: boolean;
};
const bank = `module bank
pub struct Wallet { n: U64 }
pub fn credit(self: edit Wallet, x: U64) { self.n = self.n + x }
pub fn balance(self: read Wallet) -> U64 { return self.n }`;
const billing = `module billing
import bank
use bank.credit
pub fn bill(w: edit Wallet, delta: U64) { edit w.credit(delta) }`;
const shop = `module shop
import bank
import billing
use bank.credit
use bank.balance
pub fn quote(start: U64, fee: U64) -> U64 {
    var w = Wallet(start)
    billing.bill(edit w, fee)
    edit w.credit(2)
    return w.balance()
}`;
const audit = `module audit
pub fn inspect(self: read String, n: U64) -> U64 { return n + 1 }
pub fn archive(self: take String, n: U64) -> U64 { return n + 2 }`;
export const cases: Case[] = [
  {
    name: "refactor",
    files: { bank, billing, shop },
    editable: ["bank", "billing", "shop"],
    goal: "Rename bank.credit to deposit, including both activation lists and both dot callers. Remove the old API entirely. Keep billing.bill and shop.quote public signatures unchanged and preserve behavior for arbitrary inputs. Keep bill in the call path.",
  },
  {
    name: "transfer",
    files: {
      audit,
      desk: `module desk
import audit
use audit.inspect
pub fn process(doc: read String, n: U64) -> U64 { return doc.inspect(n) }`,
      app: `module app
import desk
import audit
use audit.archive
pub fn submit(n: U64) -> U64 {
    val paper = "invoice"
    val v = desk.process(read paper, n)
    return take paper.archive(v)
}`,
    },
    editable: ["desk", "app"],
    goal: "Move responsibility for archiving into desk.process. Its doc parameter must now own the original paper. In desk inspect once then archive once using dot syntax, passing the inspection result to archive. app.submit must delegate ownership, keep its public signature and invoice literal, and no longer import audit. Do not allocate another String.",
  },
  {
    name: "evolution",
    broken: true,
    files: {
      legacy: `module legacy
pub fn rank(self: read String, n: U64) -> U64 { return n + 3 }`,
      fresh: `module fresh
pub fn rank(self: read String, n: U64) -> U64 { return n + 11 }
pub fn record(self: edit String) {}`,
      app: `module app
import legacy
import fresh
use legacy.rank
use fresh.rank
use fresh.record
pub fn score(n: U64) -> U64 {
    val item = "batch"
    val base = item.rank(n)
    item.record()
    return item.rank(base)
}`,
    },
    editable: ["app"],
    goal: "After dependency upgrade both libraries expose rank, and record now mutates. Preserve all imports and use lines for other callers. In score, get the legacy rank first, then use a dot call to record on that same item, then return fresh rank of the legacy result on that item. Keep public signature, literal and exactly one allocation.",
  },
  {
    name: "repair",
    broken: true,
    files: {
      audit,
      tools: `module tools
pub fn merge(self: read String, target: edit String) {}`,
      app: `module app
import tools
import audit
use tools.merge
use audit.inspect
use audit.archive
pub fn finish(n: U64) -> U64 {
    val source = "invoice"
    var dest = "ledger"
    source.merge(edit source)
    val saved = take source.archive(n)
    return source.inspect(saved)
}`,
    },
    editable: ["app"],
    goal: "Repair finish without changing its public signature. Use exactly the two existing resources. Merge source into dest, inspect the original source with n while it is live, then archive the same source with the inspection result and return the archive result. Preserve all three dot calls and their order as specified. Do not modify the libraries.",
  },
];
