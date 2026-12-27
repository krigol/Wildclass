import { InvalidSkillError } from "./skill";
import type { ModelWork, SkillTiming } from "./timing";

/** Bad answers in a row before the player is asked. Small models often do better the next time. */
export const TRIES = 3;

export interface Proposal {
  /** Untrusted, until the game has checked it. */
  readonly answer: unknown;
  readonly work?: ModelWork;
}

export interface FailedAnswer<Goal> {
  readonly goal: Goal;
  readonly problem: string;
  readonly timing: SkillTiming;
}

/** What happens when the model fails. The game has nothing to offer without it. */
export interface Rescue<Goal> {
  /** Called for every failure, for the report. */
  readonly onFailure: (failure: FailedAnswer<Goal>) => void;
  /** Resolves when it is worth asking the model again. */
  readonly waitForPlayer: (problem: string) => Promise<void>;
}

/** The model answered, but with something the game can't use. */
function isBadAnswer(error: unknown): boolean {
  // An answer that was cut off isn't valid JSON.
  return error instanceof InvalidSkillError || error instanceof SyntaxError;
}

/**
 * Asks until the model gives an answer that `read` accepts. A bad answer is asked
 * for again right away. A model that is gone needs the player's help first.
 */
export async function askUntilGood<Made, Goal>(
  goal: Goal,
  ask: () => Promise<Proposal>,
  read: (answer: unknown) => Made,
  { onFailure, waitForPlayer }: Rescue<Goal>,
): Promise<{ readonly made: Made; readonly timing: SkillTiming }> {
  let badInARow = 0;
  for (;;) {
    const start = performance.now();
    let work: ModelWork | undefined;
    const timing = (): SkillTiming => ({
      ms: performance.now() - start,
      ...(work ? { work } : {}),
    });
    try {
      const proposal = await ask();
      work = proposal.work;
      return { made: read(proposal.answer), timing: timing() };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const isBad = isBadAnswer(error);
      const problem = isBad
        ? `The AI's answer couldn't be used: ${reason}.`
        : `The AI didn't answer: ${reason}.`;
      onFailure({ goal, problem, timing: timing() });
      if (isBad) badInARow++;
      if (isBad && badInARow < TRIES) continue;
      await waitForPlayer(problem);
      badInARow = 0;
    }
  }
}
