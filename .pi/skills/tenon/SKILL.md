---
name: tenon
description: Write, review and repair Tenon modules against the versioned language draft. Trace access, borrowed fields, error exits and exhaustive matches.
---

Use [Tenon SPEC](../../../SPEC.md) as the language reference. Read it when tools are available unless the same revision is already in context. With tools disabled, use the supplied draft. Do not silently import syntax from another language or from the historical receiver benchmark.

Resolve declarations, visible extensions and result types before editing. Track places through the surrounding statements. For each branch check the roots that are still needed, the owners that have moved, and the remaining cleanup duties. Check interface changes against every supplied caller. Preserve requested behavior and output format.

For local validation, run `bun frontend/check.ts entry.tenon lib.tenon` from x-tenon/architecture/program with all input modules. Consult [front-end coverage](../../../architecture/types/frontend.md). Report missing implementation support separately from diagnosed program errors. Do not claim execution when tools are disabled.
