/** What the model spent its time on, as it reports it. */
export interface ModelWork {
  readonly loadMs: number;
  readonly readMs: number;
  readonly writeMs: number;
  /** Tokens are the word pieces a model reads and writes. */
  readonly tokensRead: number;
  readonly tokensWritten: number;
}

/** The work on two answers that the player waited for together. */
export function addWork(
  one?: ModelWork,
  other?: ModelWork,
): ModelWork | undefined {
  if (!one || !other) return one ?? other;
  return {
    loadMs: one.loadMs + other.loadMs,
    readMs: one.readMs + other.readMs,
    writeMs: one.writeMs + other.writeMs,
    tokensRead: one.tokensRead + other.tokensRead,
    tokensWritten: one.tokensWritten + other.tokensWritten,
  };
}

/** How long the player waited for one skill from the model. */
export interface SkillTiming {
  readonly ms: number;
  readonly work?: ModelWork;
}

/** One skill or piece of gear that the model was asked for. */
export interface TimedSkill extends SkillTiming {
  /** The skill's name, or which choice it was for if the answer wasn't usable. */
  readonly name: string;
  /** The level the hero reached with this level-up. */
  readonly level: number;
  /** Set for gear, which comes between level-ups. */
  readonly isGear?: boolean;
  /** False if the answer couldn't be used, so the player got a hand-made skill. */
  readonly used: boolean;
  /** Why the answer couldn't be used. */
  readonly problem?: string;
}

export function inSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function describeWork({ work }: SkillTiming): string {
  if (!work) return "";
  const { loadMs, readMs, writeMs, tokensRead, tokensWritten } = work;
  const parts = [
    `loading ${inSeconds(loadMs)}`,
    `reading ${inSeconds(readMs)} for ${tokensRead} tokens`,
    `writing ${inSeconds(writeMs)} for ${tokensWritten} tokens`,
  ];
  return ` (${parts.join(", ")})`;
}

/** Plain lines, so the report can be read on screen and pasted anywhere. */
export function timingReport(skills: readonly TimedSkill[]): string[] {
  if (skills.length === 0) return [];
  const times = skills.map(({ ms }) => ms);
  // The skills of one level-up are made one after the other.
  const waits = new Map<number, number>();
  for (const { level, ms, isGear } of skills) {
    if (isGear) continue;
    waits.set(level, (waits.get(level) ?? 0) + ms);
  }
  const levelUps = [...waits.values()];
  return [
    `AI time per answer: ${inSeconds(average(times))} on average, ${inSeconds(Math.max(...times))} at most.`,
    ...(levelUps.length > 0
      ? [
          `AI time per level-up: ${inSeconds(average(levelUps))} on average, ${inSeconds(Math.max(...levelUps))} at most.`,
        ]
      : []),
    ...skills.map(
      (skill) =>
        `AI time at level ${skill.level}, ${skill.name}: ${inSeconds(skill.ms)}${describeWork(skill)}${skill.used ? "" : `, but the answer wasn't usable${skill.problem ? `. ${skill.problem}` : ""}`}`,
    ),
  ];
}
