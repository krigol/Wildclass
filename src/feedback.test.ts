import { describe, expect, it } from "vitest";
import {
  type FinishedRun,
  feedbackUrl,
  MAX_URL_LENGTH,
  runReport,
} from "./feedback";
import type { Gear } from "./gear";
import { startRun, startStopFight, travel } from "./run";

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
  story: ["1 Fight: a line"],
  version: "abc1234",
};
const [strike, iceSpike] = run.hero.skills;
if (!strike || !iceSpike) throw new Error("The hero starts with two skills");

describe("the run report", () => {
  it("says how the run ended and with what", () => {
    const lines = runReport(lost);
    expect(lines[0]).toBe(
      `Result: Lost to ${fight.enemy.kind.name} in act 1, step 1 of ${run.path.length}, with ${fight.enemy.health} enemy health left`,
    );
    expect(lines).toContain("Level: 1");
    expect(lines).toContain("1 Fight: a line");
    expect(lines).toContain("AI: not used");
    expect(lines).toContain("Version: abc1234");
    expect(lines.filter((line) => line.startsWith("Skill: "))).toHaveLength(2);
  });

  it("says how much health was left after a win", () => {
    const won = { ...lost, fight: { ...fight, outcome: "won", health: 12 } };
    expect(runReport(won as FinishedRun)[0]).toBe(
      `Result: Won against ${fight.enemy.kind.name} with 12 health left`,
    );
  });

  it("lists the cores after the skills", () => {
    const gear: Gear[] = [
      {
        name: "Iron Tooth",
        flavour: "It turns.",
        types: ["frost"],
        health: 6,
        law: "spark",
        effects: [],
        byAi: true,
      },
    ];
    const hero = { ...run.hero, gear };
    expect(runReport({ ...lost, run: { ...run, hero } })).toContain(
      "Core: Iron Tooth (Frost, by AI): You have 1 more energy every turn. 6 more full health",
    );
  });

  it("marks trained skills and the ones the AI designed", () => {
    const skills = [
      { ...strike, trained: true },
      { ...iceSpike, byAi: true },
    ];
    const report = runReport({
      ...lost,
      run: { ...run, hero: { ...run.hero, skills } },
      aiReady: true,
      timedSkills: [
        { name: "Frozen Echo", level: 2, ms: 2000, used: true },
        { name: "Twist", level: 2, ms: 3000, used: false },
      ],
    }).join("\n");
    expect(report).toContain(
      `${strike.name} (Physical, 1 energy, no cooldown, trained)`,
    );
    expect(report).toContain(
      `${iceSpike.name} (Frost, 1 energy, no cooldown, by AI)`,
    );
    expect(report).toContain("AI: 1 of 2 answers were usable");
    expect(report).toContain("AI time at level 2, Frozen Echo: 2.0 s");
  });

  it("tells a connected AI that was never asked from no AI", () => {
    expect(runReport({ ...lost, aiReady: true })).toContain(
      "AI: connected, but not asked for a skill",
    );
  });
});

/** What the form shows for this link. */
function filledIn(url: string): string {
  return new URL(url).searchParams.get("entry.1426187698") ?? "";
}

describe("the feedback link", () => {
  it("fills in the report, whatever a skill is called", () => {
    const skills = [{ ...strike, name: "Fire & Ice + 100%? #1: лед" }];
    const report = runReport({
      ...lost,
      run: { ...run, hero: { ...run.hero, skills } },
    });
    const url = feedbackUrl(report);
    expect(new URL(url).origin).toBe("https://docs.google.com");
    expect(filledIn(url)).toBe(report.join("\n"));
  });

  it("survives half an emoji in the AI's text", () => {
    expect(filledIn(feedbackUrl(["Ember \ud83d", "Whole 🔥"]))).toBe(
      "Ember \ufffd\nWhole 🔥",
    );
  });

  it("drops the last lines when Google would refuse the link", () => {
    const report = Array.from(
      { length: 200 },
      (_, line) => `${line} ${"é".repeat(40)}`,
    );
    const url = feedbackUrl(report);
    expect(url.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    const lines = filledIn(url).split("\n");
    expect(lines.pop()).toContain("didn't fit");
    expect(lines.length).toBeGreaterThan(10);
    expect(lines).toEqual(report.slice(0, lines.length));
  });
});
