import type { ChangedFile } from "./diff.ts";
import type { GitHubReview } from "./review.ts";

const PAGE_SIZE = 100;

export function pullRequest(repository: string, number: string, token: string) {
  async function call(path: string, init: RequestInit = {}): Promise<unknown> {
    const response = await fetch(
      `https://api.github.com/repos/${repository}/pulls/${number}${path}`,
      {
        ...init,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
        },
      },
    );
    if (!response.ok) {
      throw new Error(
        `GitHub returned status ${response.status}: ${await response.text()}`,
      );
    }
    return response.json();
  }

  return {
    async changedFiles(): Promise<ChangedFile[]> {
      const files: ChangedFile[] = [];
      for (let page = 1; ; page++) {
        const batch = (await call(
          `/files?per_page=${PAGE_SIZE}&page=${page}`,
        )) as ChangedFile[];
        files.push(...batch);
        if (batch.length < PAGE_SIZE) return files;
      }
    },
    async post(review: GitHubReview): Promise<void> {
      await call("/reviews", { method: "POST", body: JSON.stringify(review) });
    },
  };
}
