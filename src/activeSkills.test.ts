import { expect, it } from "vitest";
import { activeSkills } from "./activeSkills";
import { BASE_SKILLS } from "./baseSkills";
import type { EnemyKind } from "./enemies";
import { endTurn, type Fight, startFight, useSkill } from "./fight";
import type { Gear } from "./gear";
import type { Effect, Skill } from "./skill";

const dummy: EnemyKind = {
  name: "Dummy",
  health: 100,
  moves: [{ name: "Rest", damage: 0, shield: 0 }],
};

function special(effects: Effect[], rest: Partial<Skill> = {}): Skill {
  return { ...BASE_SKILLS.nature, cost: 0, effects, ...rest };
}

/** The hero has 60 health at most. */
function fightWith(
  skills: Skill[],
  health = 60,
  gear: readonly Gear[] = [],
): Fight {
  return startFight({ level: 1, health, skills, gear }, dummy);
}

function linesOf(fight: Fight): (readonly string[])[] {
  return activeSkills(fight).map(({ lines }) => lines);
}

const bastion = special([
  {
    type: "shield",
    amount: 10,
    when: "turn",
    lasts: "fight",
    boost: "missing",
  },
]);

it("shows nothing before a skill is used, and nothing of the cores", () => {
  const core: Gear = {
    name: "Core",
    flavour: "",
    types: ["nature"],
    health: 0,
    effects: [{ type: "heal", amount: 2, when: "turn", lasts: "fight" }],
  };
  expect(activeSkills(fightWith([bastion], 60, [core]))).toEqual([]);
});

it("shows the number with every stack and the health that is missing now", () => {
  const once = useSkill(fightWith([bastion], 30), 0);
  expect(activeSkills(once)).toEqual([
    {
      skill: bastion,
      stacks: 1,
      stackNote: "Stack 1 of 3. Using it again adds half.",
      lines: [
        "For the rest of the fight, when your turn ends: gain 15 shield until your next turn",
      ],
    },
  ]);
  const thrice = useSkill(useSkill(once, 0), 0);
  expect(activeSkills(thrice)).toMatchObject([
    {
      stacks: 3,
      stackNote: "Stack 3 of 3. It can't get stronger.",
      lines: [expect.stringContaining("gain 30 shield")],
    },
  ]);
});

it("shows the shield that the turn's end then really gives", () => {
  const used = useSkill(useSkill(fightWith([bastion], 47), 0), 0);
  const [shown] = linesOf(used).flat().join().match(/\d+/) ?? [];
  const { log } = endTurn(used);
  expect(log).toContain(`${bastion.name}: ${shown} shield.`);
});

it("counts momentum and a sapped hero in hits", () => {
  const thorns = special([
    { type: "damage", amount: 10, when: "hit", lasts: "fight" },
  ]);
  const used = useSkill(fightWith([thorns]), 0);
  expect(linesOf({ ...used, momentum: 10 }).join()).toContain("deal 20 damage");
  expect(linesOf({ ...used, momentum: 10, sappedTurns: 1 }).join()).toContain(
    "deal 14 damage",
  );
});

it("says how often an effect hits", () => {
  const pack = special([
    { type: "damage", amount: 5, when: "hit", boost: "pack" },
  ]);
  const used = useSkill(fightWith([pack]), 0);
  const ally = { amount: 6, turns: 2 };
  expect(linesOf({ ...used, allies: [ally, ally] })).toEqual([
    ["For 2 turns, each time the enemy hits: deal 5 damage, 3 times"],
  ]);
});

it("counts down the turns that are left", () => {
  const seed = special([
    { type: "heal", amount: 5, when: "bloom" },
    { type: "damage", amount: 5, when: "hit" },
  ]);
  const used = useSkill(fightWith([seed]), 0);
  expect(linesOf(used)).toEqual([
    [
      "In 2 turns, when your turn ends: heal 5 health",
      "For 2 turns, each time the enemy hits: deal 5 damage",
    ],
  ]);
  expect(linesOf(endTurn(used))).toEqual([
    [
      "When your next turn ends: heal 5 health",
      "This turn, each time the enemy hits: deal 5 damage",
    ],
  ]);
  expect(linesOf(endTurn(endTurn(used)))).toEqual([
    ["When this turn ends: heal 5 health"],
  ]);
});

it("says nothing about stacks if the skill can't stack", () => {
  const once = { ...bastion, drawback: "once" as const };
  const [active] = activeSkills(useSkill(fightWith([once]), 0));
  expect(active?.stackNote).toBeUndefined();
});

it("counts no stacks for an effect that can't stack", () => {
  const spark = special([
    { type: "energy", amount: 1, when: "turn", lasts: "fight" },
  ]);
  const twice = useSkill(useSkill(fightWith([spark]), 0), 0);
  expect(activeSkills(twice)).toMatchObject([{ stacks: 1 }]);
});

it("counts the next skill if that is what sets the effect off", () => {
  const chain = special([
    { type: "damage", amount: 5, when: "attack", boost: "chain" },
  ]);
  const hit = { ...special([{ type: "damage", amount: 1 }]), name: "Hit" };
  const used = endTurn(useSkill(fightWith([chain, hit]), 0));
  const line = "This turn, each time you use another Attack skill: deal 5";
  expect(linesOf(used)).toEqual([[`${line} damage`]]);
  const once = useSkill(used, 1);
  expect(used.enemy.health - once.enemy.health).toBe(1 + 5);
  expect(linesOf(once)).toEqual([[`${line} damage, 2 times`]]);
  expect(once.enemy.health - useSkill(once, 1).enemy.health).toBe(1 + 10);
});

it("says that an effect uses up the shield", () => {
  const slam = special([
    { type: "damage", amount: 4, when: "turn", lasts: "fight", boost: "spend" },
  ]);
  const used = { ...useSkill(fightWith([slam]), 0), shield: 5 };
  expect(linesOf(used)).toEqual([
    [
      "For the rest of the fight, when your turn ends: deal 14 damage, and your shield is used up",
    ],
  ]);
});
