import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { gemini } from "../src/server/gemini";

const sdk = vi.hoisted(() => ({ connect: vi.fn(), generate: vi.fn() }));
vi.mock("@google/genai", () => ({ GoogleGenAI: class {
  models = { generateContent: sdk.generate };
  constructor(options: unknown) { sdk.connect(options); }
} }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("GEMINI_MODEL", "test-model");
});
afterEach(() => vi.unstubAllEnvs());

it("uses the configured SDK model and JSON schema", async () => {
  sdk.generate.mockResolvedValueOnce({ text: '{"answer":42}' });
  const schema = { type: "object" };
  await expect(gemini()("prompt", schema)).resolves.toEqual({ answer: 42 });
  expect(sdk.connect).toHaveBeenCalledWith({ apiKey: "test-key", httpOptions: { timeout: 20_000, retryOptions: { attempts: 1 } } });
  expect(sdk.generate).toHaveBeenCalledWith({ model: "test-model", contents: "prompt",
    config: { responseMimeType: "application/json", responseJsonSchema: schema } });
});

it("returns recoverable adapter failures for missing credentials, invalid replies and timeouts", async () => {
  const generate = gemini();
  sdk.generate.mockResolvedValueOnce({}).mockResolvedValueOnce({ text: "not JSON" })
    .mockRejectedValueOnce(new Error("provider failure"))
    .mockRejectedValueOnce(new DOMException("aborted", "TimeoutError"));
  for (const status of [502, 502, 502, 504]) {
    await expect(generate("prompt", {})).rejects.toMatchObject({ status });
  }
  vi.stubEnv("GEMINI_MODEL", "");
  expect(() => gemini()).toThrow(expect.objectContaining({ status: 503 }));
});
