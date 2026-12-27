import { describe, expect, it } from "vitest";
import { askUntilGood, type Proposal, TRIES } from "./askModel";
import { InvalidSkillError } from "./skill";

/** Answers with each of these in turn, and counts what the player saw. */
async function askWith(...answers: (Error | string)[]) {
  const failures: string[] = [];
  /** How many failures there were each time the player was asked. */
  const waits: number[] = [];
  const left = [...answers];
  const ask = async (): Promise<Proposal> => {
    const answer = left.shift();
    if (answer === undefined) throw new Error("Asked too often");
    if (answer instanceof Error) throw answer;
    return { answer };
  };
  const read = (answer: unknown) => {
    if (answer === "bad") throw new InvalidSkillError("No name");
    return answer;
  };
  const result = await askUntilGood("fits", ask, read, {
    onFailure: ({ goal, problem }) => failures.push(`${goal}: ${problem}`),
    waitForPlayer: async () => {
      waits.push(failures.length);
    },
  });
  return { result, failures, waits };
}

describe("askUntilGood", () => {
  it("returns a good answer at once", async () => {
    const { result, failures, waits } = await askWith("good");
    expect(result.made).toBe("good");
    expect(result.timing.ms).toBeGreaterThanOrEqual(0);
    expect([failures, waits]).toEqual([[], []]);
  });

  it("asks again after a bad answer, without the player", async () => {
    const cutOff = new SyntaxError("Unexpected end");
    const { result, failures, waits } = await askWith("bad", cutOff, "good");
    expect(result.made).toBe("good");
    expect(failures).toEqual([
      "fits: The AI's answer couldn't be used: No name.",
      "fits: The AI's answer couldn't be used: Unexpected end.",
    ]);
    expect(waits).toEqual([]);
  });

  it("asks the player after several bad answers", async () => {
    const bad = Array.from({ length: TRIES * 2 }, () => "bad");
    const { waits } = await askWith(...bad, "good");
    expect(waits).toEqual([TRIES, TRIES * 2]);
  });

  it("counts bad answers anew after the player helped", async () => {
    const gone = new TypeError("Failed to fetch");
    const bad = Array.from({ length: TRIES }, () => "bad");
    const { waits } = await askWith("bad", gone, ...bad, "good");
    expect(waits).toEqual([2, 2 + TRIES]);
  });

  it("waits for the player as soon as the model is gone", async () => {
    const gone = new TypeError("Failed to fetch");
    const { result, failures, waits } = await askWith(gone, gone, "good");
    expect(result.made).toBe("good");
    expect(failures[0]).toContain("didn't answer: Failed to fetch");
    expect(waits).toEqual([1, 2]);
  });
});
