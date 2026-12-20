// Phase 2F acceptance uses a fixed pi route even if the interactive default changes.
export const provider = "x-herald";
export const model = "Small";
export const thinking = "high";
export const route = ["--provider", provider, "--model", model];
export function checkRoute(r: { provider: string; model: string }) {
  if (r.provider !== provider || r.model !== model)
    throw Error("Unexpected pi route. Keep model runs in separate files.");
}
