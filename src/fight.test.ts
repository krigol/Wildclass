import { describe, expect, it } from "vitest";
import { BASE_SKILLS } from "./baseSkills";
import { ENEMIES, type EnemyKind } from "./enemies";
import {
  canUse,
  endTurn,
  type Fight,
  maxHealth,
  nextMove,
  RAGE_TURN,
  startFight,
  useSkill,
} from "./fight";
import type { EffectType, Skill } from "./skill";

const dummy: EnemyKind = {
  name: "Dummy",
  health: 100,
  moves: [{ name: "Poke", damage: 10, shield: 0 }],
};
const FIRST = 0;

/** A free skill with exactly these effects. */
function skill(...effects: [EffectType, number][]): Skill {
  return {
    ...BASE_SKILLS.fire,
    cost: 0,
    effects: effects.map(([type, amount]) => ({ type, amount })),
  };
}

/** The skills take the first places, and Guard comes last. */
function fightWith(skills: Skill[], kind = dummy): Fight {
  return startFight({ level: 1, health: maxHealth(1), skills }, kind);
}

function endTurns(fight: Fight, count: number): Fight {
  return Array.from({ length: count }).reduce<Fight>(
    (state) => endTurn(state),
    fight,
  );
}

describe("energy and cooldowns", () => {
  it("lets a base skill repeat until the energy is gone", () => {
    let fight = fightWith([BASE_SKILLS.physical]);
    for (let use = 0; use < 3; use++) fight = useSkill(fight, FIRST);
    expect(fight.enemy.health).toBe(82);
    expect(canUse(fight, FIRST)).toBe(false);
    expect(() => useSkill(fight, FIRST)).toThrow(RangeError);
    expect(endTurn(fight).energy).toBe(3);
  });

  it("doesn't save unspent energy", () => {
    expect(endTurn(fightWith([])).energy).toBe(3);
  });

  it.each([
    [1, 2],
    [2, 3],
  ])("makes a cooldown of %i ready again every %i turns", (cooldown, every) => {
    const start = useSkill(
      fightWith([{ ...skill(["damage", 1]), cooldown }]),
      FIRST,
    );
    expect(canUse(start, FIRST)).toBe(false);
    expect(canUse(endTurns(start, every - 1), FIRST)).toBe(false);
    expect(canUse(endTurns(start, every), FIRST)).toBe(true);
  });
});

describe("effects", () => {
  it("blocks with a shield that lasts until the next turn", () => {
    const fight = endTurn(useSkill(fightWith([skill(["shield", 6])]), FIRST));
    expect(fight.health).toBe(56);
    expect(fight.shield).toBe(0);
  });

  it("burns for three turns", () => {
    const burning = useSkill(fightWith([skill(["burn", 4])]), FIRST);
    expect(endTurns(burning, 1).enemy.health).toBe(96);
    expect(endTurns(burning, 5).enemy.health).toBe(88);
  });

  it("burns through a shield without removing it", () => {
    const start = fightWith([skill(["burn", 4], ["freeze", 1])]);
    const shielded = { ...start, enemy: { ...start.enemy, shield: 9 } };
    const { enemy } = endTurn(useSkill(shielded, FIRST));
    expect(enemy).toMatchObject({ health: 96, shield: 9 });
  });

  it("makes a frozen enemy miss a turn, then act before it can freeze again", () => {
    const freeze = skill(["freeze", 1]);
    const thawed = endTurn(useSkill(fightWith([freeze]), FIRST));
    expect(thawed.health).toBe(60);
    const resisted = endTurn(useSkill(thawed, FIRST));
    expect(resisted.health).toBe(50);
    expect(endTurn(useSkill(resisted, FIRST)).health).toBe(50);
  });

  it("weakens the enemy for two turns", () => {
    const weakened = useSkill(fightWith([skill(["weaken", 4])]), FIRST);
    expect(nextMove(weakened).damage).toBe(6);
    expect(endTurns(weakened, 2).health).toBe(48);
    expect(endTurns(weakened, 3).health).toBe(38);
  });

  it("says so when a weakened attack does nothing", () => {
    const weakened = useSkill(fightWith([skill(["weaken", 10])]), FIRST);
    expect(endTurn(weakened).log).toEqual(["Dummy uses Poke: no effect."]);
    expect(endTurn(fightWith([])).log).toEqual([
      "Dummy uses Poke: 10 damage, 0 blocked, 10 health lost.",
    ]);
  });

  it("adds empower to the next attack only, even inside one skill", () => {
    const both = skill(["empower", 5], ["damage", 10]);
    const once = useSkill(fightWith([both]), FIRST);
    expect(once.enemy.health).toBe(90);
    expect(useSkill(once, FIRST).enemy.health).toBe(75);
  });

  it("never heals above full health", () => {
    const heal = skill(["heal", 8]);
    expect(useSkill(fightWith([heal]), FIRST).health).toBe(60);
    const hurt = endTurn(fightWith([heal]));
    expect(useSkill(hurt, FIRST).health).toBe(58);
  });

  it("summons an ally that attacks for its number of turns", () => {
    const fight = useSkill(fightWith([skill(["summon", 2])]), FIRST);
    expect(endTurns(fight, 4).enemy.health).toBe(88);
  });

  it("uses up an enemy's shield before its health", () => {
    const kind: EnemyKind = {
      ...dummy,
      moves: [{ name: "Brace", damage: 0, shield: 8 }],
    };
    const fight = endTurn(fightWith([skill(["damage", 10])], kind));
    expect(useSkill(fight, FIRST).enemy).toMatchObject({
      shield: 0,
      health: 98,
    });
  });
});

describe("how a fight goes", () => {
  it("follows the enemy's shown moves in order", () => {
    const wolf = ENEMIES[0] as EnemyKind;
    let fight = fightWith([], wolf);
    const shown = [0, 1, 2, 3].map(() => {
      const move = nextMove(fight);
      fight = { ...endTurn(fight), health: 60 };
      return move.name;
    });
    expect(shown).toEqual(["Bite", "Bite", "Lunge", "Bite"]);
  });

  it("ends when the enemy falls, before it can act", () => {
    const won = useSkill(fightWith([skill(["damage", 100])]), FIRST);
    expect(won).toMatchObject({ outcome: "won", health: 60 });
    expect(() => endTurn(won)).toThrow(RangeError);
    const burned = endTurn(useSkill(fightWith([skill(["burn", 100])]), FIRST));
    expect(burned).toMatchObject({ outcome: "won", health: 60 });
  });

  it("is lost when health runs out", () => {
    expect(endTurns(fightWith([]), 6).outcome).toBe("lost");
  });

  it("makes long fights more dangerous", () => {
    const calm = fightWith([]);
    expect(nextMove({ ...calm, turn: RAGE_TURN - 1 }).damage).toBe(10);
    expect(nextMove({ ...calm, turn: RAGE_TURN + 1 }).damage).toBe(16);
  });

  it("records which skills were ready and used each turn", () => {
    const slow = { ...skill(["damage", 1]), cooldown: 1 };
    const { turns } = endTurn(useSkill(fightWith([slow]), FIRST));
    expect(turns[0]?.used).toEqual([slow]);
    expect(turns[0]?.ready).toContain(slow);
    expect(turns[1]?.ready).not.toContain(slow);
  });

  it("can be won against the first enemy by attacking alone", () => {
    let fight = fightWith([BASE_SKILLS.physical], ENEMIES[0]);
    while (fight.outcome === "fighting") {
      fight = canUse(fight, FIRST) ? useSkill(fight, FIRST) : endTurn(fight);
    }
    expect(fight.outcome).toBe("won");
  });
});
