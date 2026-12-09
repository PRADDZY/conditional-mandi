import { CommandError } from "./session";

export function requireJsonOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expected = process.env.APP_ORIGIN;
  const allowed = !origin || (expected ? origin === expected
    : /^https?:\/\//.test(origin) && new URL(origin).host === request.headers.get("host"));
  if (!allowed || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new CommandError(403, "Use the workspace from its own origin.");
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new CommandError(415, "Use JSON for this request.");
  }
}
