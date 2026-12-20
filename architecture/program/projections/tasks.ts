import { pair } from "../records/tasks";
export const rules = `Experimental Tenon source profile, no tools. Return ONLY strict JSON mapping requested module names to complete source strings. Keep signatures except required from clauses. Keep names, imports, literals and instruction counts unless explicitly asked. No semicolons. No added functions, owner copies, other syntax, or comments.
A pub view struct Pair has borrowed Bytes fields head and tail. Construct Pair(h, t) only in lib. A read Pair parameter p must have ALL fields live at call time even if only one field is used. A public Bytes view returned from p requires a path, e.g. -> view Bytes from p.head. When returning a record from multiple candidate roots, list each field's possible sources e.g. -> view Pair from (head: p.tail, tail: p.head | p.tail). A from p shorthand on a Pair return means identity per field, never a swap. An if flag { return ... } followed by a final return combines possible sources per output field. On an early return no later statements execute. val { tail } = p borrows only p.tail as local tail, no implicit take. release(take a) consumes permanently. A root may be released after its last use, including uses via projected fields and child slices. slice(x, lo, hi) uses half-open offsets, byte(x, i) returns U64. Only call named functions positionally without read, val for bindings.`;
const base = `module app
import lib
pub fn run(flag: Bool) -> U64 {
 val a = "abcd"
 val b = "wxyz"
 val p = lib.make(b, a)
`;
const getter = `pub fn cut(p: read Pair) -> view Bytes from p.tail {
 return slice(p.tail, 1, 3)
}`;
const route = `pub fn route(p: read Pair, flag: Bool) -> view Pair from (head: p.head | p.tail, tail: p.tail) {
 if flag { return Pair(p.head, p.tail) }
 return Pair(p.tail, p.tail)
}`;
const useRoute =
  base +
  ` val q = lib.route(p, flag)
 release(take b)
 val { tail } = q
 val n = byte(tail, 0)
 release(take a)
 return n
}`;
export const tasks = [
  {
    id: "call",
    goal: "Return lib and app. Replace cut's wrong root with its exact source. Only reorder run statements. Call cut before releasing b, but release b immediately after cut and before reading c. Preserve the argument reversal.",
    files: {
      lib: pair + "\n" + getter.replace("from p.tail", "from p.head"),
      app:
        base +
        ` release(take b)
 val c = lib.cut(p)
 release(take a)
 val n = byte(c, 0)
 return n
}`,
    },
  },
  {
    id: "join",
    goal: "Return lib and app. Change ONLY the route return contract to the smallest safe field mapping for both branches. In run replace val part = q.tail with named single-field destructuring to bind tail and adapt byte. Move release of b immediately AFTER route and BEFORE destructuring. Preserve both calls and release a after the final read.",
    files: {
      lib: pair + "\n" + route.replace("from (head: p.head | p.tail, tail: p.tail)", "from p"),
      app: useRoute
        .replace(" release(take b)\n val { tail } = q", " val part = q.tail\n release(take b)")
        .replace("byte(tail", "byte(part"),
    },
  },
  {
    id: "evolve",
    goal: "Return ONLY app. New route may swap fields. Preserve every existing statement, only reorder. Repair the conflict. Release b before a and retain the destructuring, save the scalar before both releases.",
    files: {
      lib:
        pair +
        "\n" +
        route
          .replace("tail: p.tail)", "tail: p.head | p.tail)")
          .replace("Pair(p.tail, p.tail)", "Pair(p.tail, p.head)"),
      app: useRoute,
    },
  },
];
export const prompt = (i: number) => rules + "\n" + JSON.stringify(tasks[i]);
