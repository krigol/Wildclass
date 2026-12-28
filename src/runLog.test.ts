import { expect, it } from "vitest";
import { BASE_SKILLS, GUARD } from "./baseSkills";
import { type Choice, startRun, startStopFight, travel } from "./run";
import { fightLine, levelUpLine, stopLine } from "./runLog";

const run = travel(
  startRun(["fire", "frost"], () => 0),
  0,
);
const { fire, frost, holy } = BASE_SKILLS;
const fight = startStopFight(run);
const enemy = fight.enemy.kind.name;
const turns = [[fire, fire, frost], [fire, GUARD], []].map((used) => ({
  ready: fight.skills,
  used,
}));
const { health } = run.hero;

it("counts what was used in a won fight", () => {
  const won = { ...fight, outcome: "won", turn: 3, health: 21, turns } as const;
  expect(fightLine(run, won)).toBe(
    `1.1 Fight: ${enemy}, won in turn 3, health ${health} to 21. Used ${fire.name} 3, ${frost.name} 1, ${GUARD.name} 1.`,
  );
});

it("says how close a lost fight was", () => {
  const lost = { ...fight, outcome: "lost", turn: 2, health: 0 } as const;
  expect(fightLine(run, lost)).toBe(
    `1.1 Fight: ${enemy}, lost in turn 2, enemy had ${fight.enemy.health} left, health ${health} to 0. Used nothing.`,
  );
});

it("says what came of a stop", () => {
  const changes = ["You lose 6 health.", "You gain 1 experience."];
  expect(stopLine(run, "Follow the tracks", changes)).toBe(
    "1.1 Fight: Follow the tracks. You lose 6 health. You gain 1 experience.",
  );
  expect(stopLine(run, "Rested")).toBe("1.1 Fight: Rested.");
});

it("lists what a level-up offered, not only what was taken", () => {
  const embers = { ...fire, name: "Embers", byAi: true };
  const choices: Choice[] = [
    { kind: "strengthen", made: { skill: embers } },
    { kind: "new", made: { skill: holy } },
  ];
  const offered = `Offered strengthen Embers (Fire, by AI), new ${holy.name} (Holy)`;
  expect(levelUpLine(2, { choices, taken: embers })).toBe(
    `Level 2: took Embers. ${offered}`,
  );
  expect(levelUpLine(6, { choices, taken: embers, forgotten: frost })).toBe(
    `Level 6: took Embers, forgot ${frost.name}. ${offered}`,
  );
  expect(levelUpLine(6, { choices })).toBe(`Level 6: took nothing. ${offered}`);
});

it("names both skills of a fusion, because they are gone afterwards", () => {
  const skill = { ...fire, name: "Steam", fused: 1 } as const;
  const other = { ...fire, name: "Slush" };
  const fusions = [skill, other].map((made) => ({
    parts: [fire.name, frost.name],
    skill: made,
  }));
  const both = `${fire.name} + ${frost.name}`;
  const line = levelUpLine(8, { choices: [], taken: skill, fusions });
  expect(line).toContain(`Level 8: fused ${both} into Steam.`);
  expect(line).toContain(`${both} could become Slush (Fire, 1 energy)`);
});
