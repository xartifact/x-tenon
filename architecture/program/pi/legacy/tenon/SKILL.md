---
name: tenon
description: Write, review and repair Tenon Phase 2F .tenon modules, checking receiver access, static dispatch, ownership and changes to generic or extension bindings.
---

Use the supplied Tenon profile and [subset spec](references/spec.md). Read the reference if it is not already in context.

For each call, identify the actual declaration, including imports and generic bounds. Translate the dot expression to its ordinary argument order privately. Check that the requested access matches the first parameter before considering how concise the source should look. Keep the chosen profile consistent.

Track places through the surrounding statements. Check liveness after each transfer and aliasing while later arguments are evaluated. If a signature changed, decide whether the caller still has permission and needs the value later. Never insert edit or take solely to silence a diagnostic. Report a conflict when the intended behavior needs a different API.

When the workspace and tools are available, run these from x-tenon/architecture/program with the actual entry and dependency files.

- Check with `bun check.ts entry.tenon lib.tenon`. Add `--explicit` before the paths for the explicit profile.
- Inspect effective receiver modes and targets in bindings. Compare a changed entry with `bun review.ts old.tenon new.tenon lib.tenon` when dependencies are unchanged.
- Use `bun read-view.ts entry.tenon lib.tenon` to expand reads for review. Use `--compact` before the paths only for a requested default-read view.
- Run `bun run.ts app.main entry.tenon lib.tenon` for behavioral checks. Check resource drops and returned values as well as acceptance.

When only a response is requested, follow its output format and avoid claiming execution. Keep returned Tenon code free of unrelated changes.
