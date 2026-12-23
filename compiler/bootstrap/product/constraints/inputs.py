"""Evaluation inputs only. No expected edits or host selections."""
from pathlib import Path

modules = "lexer header names tree expr exports blocks bindings links scalars emit".split()
compiler = {n + ".tenon": (Path("bootstrap") / ("" if i == 0 else n) / (n + ".ten")).read_text()
            for i, n in enumerate(modules)}
package = {
    "main": "module app import shop import fees pub fn start()->U64{return shop.price(4) + shop.price(9)}",
    "store": "module shop pub fn price(n: U64)->U64{return n + 6} fn idle()->U64{return 1}",
    "rates": "module fees pub fn other()->U64{return 2}",
}
jobs = [
    (compiler, "emit.start", "Rename expr.node to append; swap parameters 3 and 4 of expr.node; rename expr.append to parseUnit."),
    (package, "app.start", "把 shop.price 移到 fees；将 shop.price 改名为 chargeItem。"),
    (package, "app.start", "Add U64 parameter regionCode to shop.price with argument 43; rename shop.price to quoteTotal; extract helper plusSix from shop.price."),
    (package, "app.start", "Rename shop.price to wholesale or retail."),
]
