/** A changed file as GitHub's "list pull request files" API returns it. */
export interface ChangedFile {
  filename: string;
  status: string;
  /** Missing for binary files and very large changes. */
  patch?: string;
}

export interface NumberedPatch {
  /** The patch with the new file's line number in front of each line. */
  text: string;
  /** Lines of the new file that GitHub accepts a comment on. */
  lines: Set<number>;
}

export function numberPatch(patch: string): NumberedPatch {
  const lines = new Set<number>();
  let next = 0;
  const text = patch.split("\n").map((line) => {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) {
      next = Number(hunk[1]);
      return line;
    }
    // Removed lines and "\ No newline at end of file" aren't in the new file.
    if (line.startsWith("-") || line.startsWith("\\")) return `     ${line}`;
    lines.add(next);
    return `${String(next++).padStart(4)} ${line}`;
  });
  return { text: text.join("\n"), lines };
}
