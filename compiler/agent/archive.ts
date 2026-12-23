import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spec } from "../../architecture/program/conformance/tasks";
import { revision } from "../../architecture/program/frontend/tasks";

const archived = readFileSync(import.meta.dir + "/pre-m850.md", "utf8");
const draft = createHash("sha256").update(archived).digest("hex");
assert.equal(
  draft,
  "a02d68ac192792b4afbbba0adf51664a6fb82cfc4fc855021764a6467e232298",
);

const previous = readFileSync(import.meta.dir + "/pre-iteration.md", "utf8");
const previousDraft = createHash("sha256").update(previous).digest("hex");
assert.equal(
  previousDraft,
  "65bb8076546f539cea27e0092df379432abcba80bcf268417c2fd585b8f72d18",
);
// Archived SPEC snapshots retain their exact grammar and skill checks.
export function replayPrompt(recorded: typeof revision, prompt = "") {
  if (recorded.draft === draft || recorded.draft === previousDraft) {
    assert.deepEqual(recorded, { ...revision, draft: recorded.draft });
    return prompt.replace(spec, () =>
      recorded.draft === draft ? archived : previous,
    );
  }
  assert.deepEqual(recorded, revision);
  return prompt;
}
