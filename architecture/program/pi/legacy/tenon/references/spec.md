# Tenon Phase 2F · executable subset

Use the selected receiver profile. This document covers the Bun prototype, not a frozen language specification.

- One file starts with `module name`. Follow with `import lib`, then optional `use lib.method`. Ordinary imported functions require `lib.name(args)`. A public non-generic function with first parameter named self is a method in its own module. Another module needs import and use to activate its dot form. use does not grant visibility to private functions.
- Write `fn f(name: mode Type, n: U64) -> U64 { return n }`. Omit the result annotation for Unit. Use val for immutable bindings, var for mutable ones. String literals are owned. U64 arguments pass by value. Statements need no semicolon. No Rust references, let or implicit final returns.
- A read loan shares a live place. edit borrows a mutable place exclusively. take moves an owned live value even from val and invalidates the source. Borrowing a parameter does not grant ownership. Loans stay active across later arguments of the call. Consecutive completed loans can reuse a place. String supports all three modes. Records support read and edit on U64 fields.
- A dot call on a named local supplies argument one. Write the receiver mode before the local. Remaining arguments keep their own modes. Ordinary calls always spell read, edit and take arguments explicitly. Both profiles require explicit edit and take. Explicit profile also requires read. Default-read profile allows omission only on read receivers. Omission never infers edit or take.
- Collect visible local methods, activated extensions and implemented requirements by static type and name. Require a unique target before testing access. No overload selection by mode. Use qualified function calls to disambiguate. When a local and imported module share a name, use an explicit receiver prefix for the local. Bare calls on that name are ambiguous.
- A generic receiver sees only its declared trait requirements. A read projection can return U64 or Code. Error.code uses the same rule. A field read like p.x needs no prefix. A method result may be followed by ? to propagate a compatible Result. No chained receivers.

```tenon
module sample
pub trait Measured { width: U64 }
pub struct Panel { x: U64 }
impl Measured for Panel { width = x }
fn grow(self: edit Panel, n: U64) { self.x = self.x + n }
fn discard(self: take String) {}
fn measure<T: Measured>(p: read T) -> U64 { return read p.width() }
fn main() -> U64 {
    var panel = Panel(4)
    edit panel.grow(3)
    val label = "blue"
    take label.discard()
    return measure(read panel)
}
```

In the default-read profile the generic body can instead say `return p.width()`. The ordinary call remains `measure(read panel)`.
