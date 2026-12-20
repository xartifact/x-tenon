import { explain } from "./check";
import { tasks } from "./tasks";
console.log(
  JSON.stringify(
    tasks.map((t) => ({ id: t.id, diagnostics: explain(t) })),
    null,
    2,
  ),
);
