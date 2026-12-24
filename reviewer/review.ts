import { type ChangedFile, numberPatch } from "./diff.ts";

/** Any AI model that answers a prompt with JSON matching REVIEW_SCHEMA. */
export interface ReviewModel {
  name: string;
  review(prompt: string): Promise<unknown>;
}

export const MAX_FINDINGS = 15;
const SEVERITIES = ["blocker", "major", "minor"] as const;

export interface Finding {
  severity: (typeof SEVERITIES)[number];
  file: string;
  line: number;
  problem: string;
  scenario: string;
  fix: string;
}

export interface Review {
  summary: string;
  findings: Finding[];
}

export const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    findings: {
      type: "array",
      maxItems: MAX_FINDINGS,
      items: {
        type: "object",
        properties: {
          severity: { type: "string", enum: SEVERITIES },
          file: { type: "string" },
          line: { type: "integer" },
          problem: { type: "string" },
          scenario: { type: "string" },
          fix: { type: "string" },
        },
        required: ["severity", "file", "line", "problem", "scenario", "fix"],
      },
    },
  },
  required: ["summary", "findings"],
} as const;

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isFinding(value: unknown): value is Finding {
  if (typeof value !== "object" || value === null) return false;
  const finding = value as Record<string, unknown>;
  return (
    SEVERITIES.some((severity) => severity === finding.severity) &&
    Number.isInteger(finding.line) &&
    [finding.file, finding.problem, finding.scenario, finding.fix].every(isText)
  );
}

/** Rejects a malformed answer, so that a broken review never looks like a clean one. */
export function parseReview(answer: unknown): Review {
  const { summary, findings } = (answer ?? {}) as Partial<
    Record<keyof Review, unknown>
  >;
  if (
    !isText(summary) ||
    !Array.isArray(findings) ||
    !findings.every(isFinding)
  ) {
    throw new Error("The model's answer is not a valid review.");
  }
  return { summary, findings: findings.slice(0, MAX_FINDINGS) };
}

export interface GitHubReview {
  commit_id: string;
  event: "COMMENT";
  body: string;
  comments: { path: string; line: number; side: "RIGHT"; body: string }[];
}

/** Keeps a model's "@name" from notifying a real GitHub user. */
function withoutMentions(text: string): string {
  return text.replaceAll("@", "@\u200b");
}

function describe({ severity, problem, scenario, fix }: Finding): string {
  return `**${severity.toUpperCase()}:** ${problem}\n\n**When:** ${scenario}\n\n**Fix:** ${fix}`;
}

export function toGitHubReview(
  { summary, findings }: Review,
  changed: ChangedFile[],
  commit: string,
  modelName: string,
): GitHubReview {
  const commentable = new Map(
    changed.map(({ filename, patch }) => [
      filename,
      patch === undefined ? new Set<number>() : numberPatch(patch).lines,
    ]),
  );
  const comments: GitHubReview["comments"] = [];
  const elsewhere: string[] = [];
  for (const finding of findings) {
    const { file, line } = finding;
    // GitHub refuses the whole review if one comment is outside the diff.
    if (commentable.get(file)?.has(line)) {
      comments.push({
        path: file,
        line,
        side: "RIGHT",
        body: withoutMentions(describe(finding)),
      });
    } else {
      elsewhere.push(`\`${file}:${line}\`\n\n${describe(finding)}`);
    }
  }
  const count =
    findings.length === 1 ? "1 finding" : `${findings.length} findings`;
  const body = [
    `### Independent review: ${count}`,
    summary,
    ...elsewhere,
    `_Reviewed by ${modelName}, which saw only the code and not the pull request's description. It can be wrong, so check a finding before acting on it._`,
  ].join("\n\n");
  return {
    commit_id: commit,
    event: "COMMENT",
    body: withoutMentions(body),
    comments,
  };
}
