import { describe, expect, it } from "vitest";
import { mixDamage } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import type { EnemyKind } from "./enemies";
import {
  canUse,
  endTurn,
  type Fight,
  maxHealth,
  mixBonus,
  startFight,
  useSkill,
} from "./fight";
import { describeGear, type Gear, type Law } from "./gear";
import type { Effect, EffectType, Skill } from "./skill";

const dummy: EnemyKind = {
  name: "Dummy",
  health: 500,
  moves: [{ name: "Poke", damage: 10, shield: 0 }],
};

const piece = (more: Partial<Gear>): Gear => ({
  name: "Odd Tooth",
  flavour: "It hums.",
  types: ["fire"],
  health: 0,
  effects: [],
  ...more,
});
const law = (name: Law) => piece({ law: name });
const doing = (...effects: Effect[]) => piece({ effects });

const skill = (effects: Effect[], more: Partial<Skill> = {}): Skill => ({
  ...BASE_SKILLS.fire,
  cost: 0,
  effects,
  ...more,
});
const hit = skill([{ type: "damage", amount: 10 }]);

function fightWith(gear: Gear[], skills: Skill[] = [hit], kind = dummy): Fight {
  return startFight({ level: 1, health: 60, skills, gear }, kind);
}
const lost = (fight: Fight) => fight.enemy.kind.health - fight.enemy.health;

describe("gear that waits", () => {
  it("works in every turn without running out", () => {
    let fight = fightWith([doing({ type: "damage", amount: 3, when: "turn" })]);
    for (let turn = 0; turn < 5; turn++) fight = endTurn(fight);
    expect(lost(fight)).toBe(15);
  });

  it("works before the first turn", () => {
    const fight = fightWith([
      doing({ type: "damage", amount: 20, when: "start" }),
    ]);
    expect(lost(fight)).toBe(20);
    expect(lost(endTurn(fight))).toBe(20);
  });

  it("answers only skills that share its type", () => {
    const gear = doing({ type: "damage", amount: 3, when: "skill" });
    const frost = { ...hit, types: ["frost"] as const };
    const fight = fightWith([gear], [hit, frost]);
    expect(lost(useSkill(fight, 0))).toBe(13);
    expect(lost(useSkill(fight, 1))).toBe(10);
  });

  it("answers every thaw, and not only the first", () => {
    const freeze = skill([{ type: "freeze", amount: 1 }]);
    let fight = fightWith(
      [doing({ type: "damage", amount: 5, when: "thaw" })],
      [freeze],
    );
    fight = endTurn(useSkill(fight, 0));
    expect(lost(fight)).toBe(5);
    fight = endTurn(useSkill(endTurn(fight), 0));
    expect(lost(fight)).toBe(10);
  });

  it("grows with the hero's level, like skills do", () => {
    const gear = [doing({ type: "damage", amount: 10, when: "start" })];
    const hero = { level: 3, health: 60, skills: [], gear };
    expect(lost(startFight(hero, dummy))).toBe(13);
  });

  it("stacks", () => {
    const gear = doing({ type: "damage", amount: 3, when: "turn" });
    expect(lost(endTurn(fightWith([gear, { ...gear }])))).toBe(6);
  });
});

describe("gear that bends rules", () => {
  it("encore repeats only the first skill of each turn", () => {
    const start = fightWith([law("encore")]);
    const first = useSkill(start, 0);
    expect(lost(first)).toBe(20);
    expect(lost(useSkill(first, 0))).toBe(30);
    expect(lost(useSkill(endTurn(first), 0))).toBe(40);
  });

  it("encore never makes skills ready twice, and costs no extra energy", () => {
    const refresh = skill([{ type: "refresh", amount: 1 }], { cost: 1 });
    const fight = useSkill(fightWith([law("encore")], [refresh]), 0);
    expect(fight.energy).toBe(2);
    expect(
      fight.log.filter((line) => line.includes("ready again")),
    ).toHaveLength(1);
  });

  it("spark gives energy in every turn", () => {
    const fight = fightWith([law("spark")]);
    expect(fight.energy).toBe(4);
    expect(endTurn(fight).energy).toBe(4);
  });

  it("bulwark keeps the shield", () => {
    const guard = skill([{ type: "shield", amount: 25 }]);
    const without = endTurn(useSkill(fightWith([], [guard]), 0));
    const fight = endTurn(useSkill(fightWith([law("bulwark")], [guard]), 0));
    expect(without.shield).toBe(0);
    expect(fight.shield).toBe(15);
  });

  it("haste shortens a cooldown, but never to twice in a turn", () => {
    const slow = { ...hit, cooldown: 2 };
    for (const cooldown of [1, 2]) {
      const hasty = { ...hit, cooldown };
      const used = useSkill(fightWith([law("haste")], [hasty]), 0);
      expect(canUse(used, 0)).toBe(false);
      expect(canUse(endTurn(used), 0)).toBe(true);
    }
    const once = { ...slow, drawback: "once" as const };
    const spent = useSkill(fightWith([law("haste")], [once]), 0);
    expect(canUse(endTurn(spent), 0)).toBe(false);
  });

  it("wildfire and pack add turns", () => {
    const burn = skill([{ type: "burn", amount: 1 }]);
    const call = skill([{ type: "summon", amount: 1 }]);
    const fight = fightWith([law("wildfire"), law("pack")], [burn, call]);
    const { enemy, allies } = useSkill(useSkill(fight, 0), 1);
    expect(enemy.burns[0]?.turns).toBe(5);
    expect(allies[0]?.turns).toBe(3);
  });

  it("blend makes mixing pay three times as much", () => {
    const frost = { ...hit, types: ["frost"] as const };
    const fight = useSkill(fightWith([law("blend")], [hit, frost]), 0);
    expect(mixBonus(fight, frost)).toBe(3 * mixDamage(1));
    expect(mixBonus(fight, hit)).toBe(0);
  });

  it("undying saves the hero once in each fight", () => {
    const brute: EnemyKind = {
      ...dummy,
      moves: [{ name: "Crush", damage: 999, shield: 0 }],
    };
    const saved = endTurn(fightWith([law("undying")], [hit], brute));
    expect(saved.outcome).toBe("fighting");
    expect(saved.health).toBe(18);
    expect(endTurn(saved).outcome).toBe("lost");
    expect(endTurn(fightWith([], [hit], brute)).outcome).toBe("lost");
  });
});

it("adds to full health, which healing then respects", () => {
  const gear = [piece({ health: 12 })];
  expect(maxHealth({ level: 1, gear })).toBe(72);
  const heal = skill([{ type: "heal", amount: 50 }]);
  expect(useSkill(fightWith(gear, [heal]), 0).health).toBe(72);
});

it("says what a piece does without naming a time", () => {
  const gear = piece({
    law: "spark",
    health: 6,
    effects: [
      { type: "damage", amount: 4, when: "hit", lasts: "fight" },
      { type: "heal", amount: 2, when: "skill", lasts: "fight" },
      { type: "burn", amount: 2, when: "start" },
    ],
  });
  expect(describeGear(gear, 1)).toEqual([
    "You have 1 more energy every turn",
    "Each time the enemy hits: deal 4 damage",
    "Each time you use a Fire skill: heal 2 health",
    "When the fight begins: burn for 2 damage a turn, for 3 turns",
    "6 more full health",
  ]);
});

it("shows what a rule and a power do together", () => {
  const card = (law: Law, type: EffectType) =>
    describeGear(
      piece({ law, effects: [{ type, amount: 4, when: "start" }] }),
      1,
    )[1];
  expect(card("bulwark", "shield")).toBe(
    "When the fight begins: gain 4 shield",
  );
  expect(card("wildfire", "burn")).toContain("for 5 turns");
  expect(card("pack", "summon")).toContain("for 6 turns");
});
