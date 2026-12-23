// Explicit pi extension for the experiment only. No change to user defaults.
export default function limit(pi: any) {
  let sent = false;
  pi.on("before_provider_request", (event: any, ctx: any) => {
    const p = event.payload;
    const cap = Number(process.env.TENON_RESPONSE_LIMIT);
    if (
      sent ||
      !Number.isInteger(cap) ||
      cap < 1 ||
      (cap > 1024 && cap !== 4096) ||
      ctx.model?.provider !== "x-herald" ||
      ctx.model.id !== "Small" ||
      ctx.model.api !== "openai-completions" ||
      !Number.isInteger(p.max_completion_tokens) ||
      p.max_completion_tokens < 1
    )
      process.exit(86);
    sent = true;
    const max_completion_tokens = Math.min(p.max_completion_tokens, cap);
    process.stderr.write("tenon-limit=" + max_completion_tokens + "\n");
    return { ...p, max_completion_tokens };
  });
}
