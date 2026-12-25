import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reviewWithBackups } from "./backups.ts";
import { numberPatch } from "./diff.ts";
import { geminiModel } from "./gemini.ts";
import { openRouterModel } from "./openrouter.ts";
import { buildPrompt, MAX_PROMPT_LENGTH } from "./prompt.ts";
import {
  type Finding,
  parseReview,
  type ReviewModel,
  toGitHubReview,
} from "./review.ts";

const patch = [
  "@@ -1,3 +1,3 @@",
  " const a = 1;",
  "-const b = 2;",
  "+const b = 3;",
  " const c = 4;",
  "@@ -20 +20,2 @@ function late() {",
  " return a;",
  "+// end",
  "\\ No newline at end of file",
].join("\n");
const changed = [{ filename: "src/a.ts", status: "modified", patch }];
const finding: Finding = {
  severity: "major",
  file: "src/a.ts",
  line: 2,
  problem: "b is wrong.",
  scenario: "Any call returns 3.",
  fix: "Use 2.",
};

describe("numberPatch", () => {
  it("allows comments only on lines of the new file inside the diff", () => {
    expect([...numberPatch(patch).lines]).toEqual([1, 2, 3, 20, 21]);
  });

  it("numbers added lines and leaves removed lines without a number", () => {
    const { text } = numberPatch(patch);
    expect(text).toContain("   2 +const b = 3;");
    expect(text).toContain("     -const b = 2;");
  });
});

describe("buildPrompt", () => {
  it("shows the change and the rest of the repository", () => {
    const prompt = buildPrompt(changed, [{ path: "src/z.ts", text: "zed()" }]);
    expect(prompt).toContain("+const b = 3;");
    expect(prompt).toContain("zed()");
  });

  it("drops unchanged files before changed ones when space runs out", () => {
    const half = MAX_PROMPT_LENGTH * 0.6;
    const prompt = buildPrompt(changed, [
      { path: "src/z.ts", text: "z".repeat(half) },
      { path: "src/a.ts", text: "a".repeat(half) },
    ]);
    expect(prompt).toContain("aaaa");
    expect(prompt).not.toContain("zzzz");
    expect(prompt).toContain("## src/z.ts\n\n(Left out");
  });

  it("refuses a change that is too large", () => {
    const huge = `@@ -0,0 +1 @@\n+${"x".repeat(MAX_PROMPT_LENGTH)}`;
    expect(() =>
      buildPrompt([{ filename: "big", status: "added", patch: huge }], []),
    ).toThrow("too large");
  });
});

describe("parseReview", () => {
  it("accepts a review with no findings", () => {
    const review = { summary: "Fine.", findings: [] };
    expect(parseReview(review)).toEqual(review);
  });

  it.each([
    null,
    {},
    { summary: "", findings: [] },
    { summary: "Fine." },
    { summary: "Bad.", findings: [{ ...finding, severity: "huge" }] },
    { summary: "Bad.", findings: [{ ...finding, line: "2" }] },
  ])("rejects a malformed answer: %j", (answer) => {
    expect(() => parseReview(answer)).toThrow("not a valid review");
  });
});

describe("toGitHubReview", () => {
  const convert = (findings: Finding[]) =>
    toGitHubReview({ summary: "Ask @kris.", findings }, changed, "abc", "fake");

  it("comments on the line when it is in the diff", () => {
    const { comments, commit_id } = convert([finding]);
    expect(commit_id).toBe("abc");
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({ path: "src/a.ts", line: 2 });
  });

  it.each([
    { ...finding, line: 10 },
    { ...finding, file: "src/other.ts" },
  ])("puts a finding outside the diff in the main text", (outside) => {
    const { body, comments } = convert([outside]);
    expect(comments).toEqual([]);
    expect(body).toContain(`${outside.file}:${outside.line}`);
    expect(body).toContain("b is wrong.");
  });

  it("never comments on a file without a text diff", () => {
    const { comments } = toGitHubReview(
      { summary: "Bad.", findings: [{ ...finding, line: 0 }] },
      [{ filename: "src/a.ts", status: "renamed" }],
      "abc",
      "fake",
    );
    expect(comments).toEqual([]);
  });

  it("does not notify people the model names", () => {
    expect(convert([]).body).not.toContain("@kris");
  });
});

describe("geminiModel", () => {
  const fakeFetch = vi.fn<typeof fetch>();
  beforeEach(() => vi.stubGlobal("fetch", fakeFetch));
  afterEach(() => fakeFetch.mockReset());
  const answer = (text: string, finishReason = "STOP") =>
    Response.json({
      candidates: [
        {
          finishReason,
          content: { parts: [{ text: "hmm", thought: true }, { text }] },
        },
      ],
    });

  it("returns the answer without the model's thoughts", async () => {
    fakeFetch.mockResolvedValueOnce(answer('{"summary":"Fine."}'));
    expect(await geminiModel("gemini-test", "key").review("code")).toEqual({
      summary: "Fine.",
    });
    expect(fakeFetch.mock.calls[0]?.[0]).toContain(
      "/models/gemini-test:generateContent",
    );
  });

  it("explains when the free limit is used up", async () => {
    fakeFetch.mockResolvedValueOnce(new Response("quota", { status: 429 }));
    await expect(
      geminiModel("gemini-test", "key").review("code"),
    ).rejects.toThrow("free limit is used up");
  });

  it("rejects an answer that was cut off", async () => {
    fakeFetch.mockResolvedValueOnce(answer("{}", "MAX_TOKENS"));
    await expect(
      geminiModel("gemini-test", "key").review("code"),
    ).rejects.toThrow("MAX_TOKENS");
  });
});

describe("openRouterModel", () => {
  const fakeFetch = vi.fn<typeof fetch>();
  beforeEach(() => vi.stubGlobal("fetch", fakeFetch));
  afterEach(() => fakeFetch.mockReset());
  const review = () => openRouterModel("maker/test:free", "key").review("code");

  it("asks the named model and finds the JSON after other text", async () => {
    const content =
      'The `{ ...a }` and {"b":1} are fine.\n```json\n{"summary":"Fine."}\n```';
    fakeFetch.mockResolvedValueOnce(
      Response.json({
        choices: [{ finish_reason: "stop", message: { content } }],
      }),
    );
    expect(await review()).toEqual({ summary: "Fine." });
    const sent = String(fakeFetch.mock.calls[0]?.[1]?.body);
    expect(JSON.parse(sent)).toMatchObject({ model: "maker/test:free" });
  });

  it.each([
    [{ error: { message: "provider down" } }, "provider down"],
    [
      { choices: [{ finish_reason: "stop", message: { content: "{ no" } }] },
      "no JSON",
    ],
    [{ choices: [{ finish_reason: "length" }] }, "length"],
    [{}, "no answer"],
  ])("rejects an unfinished answer: %j", async (body, reason) => {
    fakeFetch.mockResolvedValueOnce(Response.json(body));
    await expect(review()).rejects.toThrow(reason);
  });
});

describe("reviewWithBackups", () => {
  const clean = { summary: "Fine.", findings: [] };
  const fakeModel = (name: string) => ({
    name,
    review: vi.fn<ReviewModel["review"]>(),
  });
  vi.spyOn(console, "log").mockImplementation(() => {});

  it("does not use a backup when the first model answers", async () => {
    const [first, backup] = [fakeModel("first"), fakeModel("backup")];
    first.review.mockResolvedValue(clean);
    expect(await reviewWithBackups([first, backup], "code", [0])).toEqual({
      review: clean,
      modelName: "first",
    });
    expect(backup.review).not.toHaveBeenCalled();
  });

  it("moves on after one failure or malformed answer", async () => {
    const models = ["busy", "confused", "backup"].map(fakeModel);
    const [busy, confused, backup] = models;
    busy?.review.mockRejectedValue(new Error("503"));
    confused?.review.mockResolvedValue({});
    backup?.review.mockResolvedValue(clean);
    const { modelName } = await reviewWithBackups(models, "code", [0]);
    expect(modelName).toBe("backup");
    expect(busy?.review).toHaveBeenCalledTimes(1);
  });

  it("tries every model twice, then says why each one failed", async () => {
    const models = ["one", "two"].map(fakeModel);
    for (const { name, review } of models) {
      review.mockRejectedValue(new Error(`${name} is busy`));
    }
    await expect(reviewWithBackups(models, "code", [0])).rejects.toThrow(
      /one is busy.*two is busy/,
    );
    for (const { review } of models) expect(review).toHaveBeenCalledTimes(2);
  });
});
