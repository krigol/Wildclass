import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { env } from "node:process";
import { reviewWithBackups } from "./backups.ts";
import { GEMINI_MODELS, geminiModel } from "./gemini.ts";
import { pullRequest } from "./github.ts";
import { buildPrompt, type SourceFile } from "./prompt.ts";
import { toGitHubReview } from "./review.ts";

const GENERATED = "package-lock.json";

function required(name: string, help = ""): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set. ${help}`);
  return value;
}

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" });
}

function readRepository(): SourceFile[] {
  return (
    git("ls-files", "-z", "--", ".", `:!${GENERATED}`)
      .split("\0")
      .filter(Boolean)
      // A link could point outside the repository, at something secret.
      .filter((path) => lstatSync(path).isFile())
      .map((path) => ({ path, text: readFileSync(path, "utf8") }))
      .filter(({ text }) => !text.includes("\0"))
  ); // Skips binary files.
}

try {
  const apiKey = required(
    "GEMINI_API_KEY",
    "Create a free key at https://aistudio.google.com/apikey and add it as a repository secret named GEMINI_API_KEY.",
  );
  const pull = pullRequest(
    required("GITHUB_REPOSITORY"),
    required("PR_NUMBER"),
    required("GITHUB_TOKEN"),
  );
  const changed = (await pull.changedFiles()).map((file) =>
    file.filename === GENERATED ? { ...file, patch: undefined } : file,
  );
  const { review, modelName } = await reviewWithBackups(
    GEMINI_MODELS.map((name) => geminiModel(name, apiKey)),
    buildPrompt(changed, readRepository()),
  );
  const commit = git("rev-parse", "HEAD").trim();
  await pull.post(toGitHubReview(review, changed, commit, modelName));
  console.log(`Posted a review with ${review.findings.length} findings.`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  // GitHub shows this line on the pull request's checks page.
  console.log(
    `::error title=No independent review::${message.replaceAll("\n", " ")}`,
  );
  process.exitCode = 1;
}
