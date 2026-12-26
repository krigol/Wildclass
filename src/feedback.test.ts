import { describe, expect, it } from "vitest";
import { type FinishedRun, feedbackUrl, runReport } from "./feedback";
import { MAX_SKILLS, startRun, startStopFight, travel } from "./run";
import { MAX_FLAVOUR_LENGTH, MAX_NAME_LENGTH } from "./skill";

const run = travel(
  startRun(["physical", "frost"], () => 0),
  0,
);
const fight = startStopFight(run);
const lost: FinishedRun = {
  run,
  fight: { ...fight, outcome: "lost", health: 0 },
  aiReady: false,
  timedSkills: [],
  version: "abc1234",
};
const [strike, iceSpike] = run.hero.skills;
if (!strike || !iceSpike) throw new Error("The hero starts with two skills");

describe("the run report", () => {
  it("says how the run ended and with what", () => {
    const lines = runReport(lost).split("\n");
    expect(lines[0]).toBe(
      `Result: Lost to ${fight.enemy.kind.name} in step 1 of ${run.path.length}, with ${fight.enemy.health} enemy health left`,
    );
    expect(lines).toContain("Level: 1");
    expect(lines).toContain("Path: fight");
    expect(lines).toContain("AI: not used");
    expect(lines).toContain("Version: abc1234");
    expect(lines.filter((line) => line.startsWith("Skill: "))).toHaveLength(2);
  });

  it("says how much health was left after a win", () => {
    const won = { ...lost, fight: { ...fight, outcome: "won", health: 12 } };
    expect(runReport(won as FinishedRun)).toContain(
      `Won against ${fight.enemy.kind.name} with 12 health left`,
    );
  });

  it("marks trained skills and the ones the AI designed", () => {
    const skills = [{ ...strike, trained: true }, iceSpike];
    const report = runReport({
      ...lost,
      run: { ...run, hero: { ...run.hero, skills } },
      aiReady: true,
      timedSkills: [
        { name: iceSpike.name, level: 2, ms: 2000, used: true },
        { name: "Twist", level: 2, ms: 3000, used: false },
      ],
    });
    expect(report).toContain(`${strike.name} (Physical, trained)`);
    expect(report).toContain(`${iceSpike.name} (Frost, by AI)`);
    expect(report).toContain("AI: 1 of 2 answers were usable");
  });

  it("tells a connected AI that was never asked from no AI", () => {
    expect(runReport({ ...lost, aiReady: true })).toContain(
      "AI: connected, but not asked for a skill",
    );
  });
});

describe("the feedback link", () => {
  it("fills in the run, whatever a skill is called", () => {
    const skills = [{ ...strike, name: "Fire & Ice = 100%? #1 лед" }];
    const odd = { ...lost, run: { ...run, hero: { ...run.hero, skills } } };
    const url = new URL(feedbackUrl(odd));
    expect(url.origin).toBe("https://docs.google.com");
    expect(url.searchParams.get("entry.92291061")).toBe(runReport(odd));
  });

  it("stays short enough to open with full skill slots", () => {
    const skill = {
      ...strike,
      name: "W".repeat(MAX_NAME_LENGTH),
      flavour: "W".repeat(MAX_FLAVOUR_LENGTH),
      effects: Array.from({ length: 3 }, () => ({
        type: "summon" as const,
        amount: 3,
        when: "skill" as const,
        boost: "burning" as const,
      })),
    };
    const skills = Array.from({ length: MAX_SKILLS }, () => skill);
    const long = { ...lost, run: { ...run, hero: { ...run.hero, skills } } };
    expect(feedbackUrl(long).length).toBeLessThan(8000);
  });
});
