import { describe, expect, it } from "vitest";
import { BASE_SKILLS, GUARD } from "./baseSkills";
import { ENEMIES, type EnemyKind, type EnemyMove } from "./enemies";
import {
  canUse,
  endTurn,
  type Fight,
  mixBonus,
  mixBonusType,
  nextMove,
  RAGE_TURN,
  startFight,
  useSkill,
} from "./fight";
import type { Gear } from "./gear";
import type { Effect, EffectType, Skill } from "./skill";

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

/** A free skill with effects that wait, get a boost or have a drawback. */
function special(effects: Effect[], rest: Partial<Skill> = {}): Skill {
  return { ...BASE_SKILLS.fire, cost: 0, effects, ...rest };
}

/** The skills take the first places, and Guard comes last. */
function fightWith(
  skills: Skill[],
  kind = dummy,
  gear: readonly Gear[] = [],
): Fight {
  return startFight({ level: 1, health: 60, skills, gear }, kind);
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
    // 4 damage, and each later one gets 2 more from the one before.
    expect(fight.enemy.health).toBe(84);
    expect(canUse(fight, FIRST)).toBe(false);
    expect(() => useSkill(fight, FIRST)).toThrow(RangeError);
    expect(endTurn(fight).energy).toBe(3);
  });

  it("doesn't save unspent energy", () => {
    expect(endTurn(fightWith([])).energy).toBe(3);
  });

  it.each([
    [1, "every turn"],
    [2, "every other turn"],
    [3, "after two more turns"],
    [4, "after three more turns"],
  ])("makes a cooldown of %i ready again %s", (cooldown) => {
    const start = useSkill(
      fightWith([{ ...skill(["damage", 1]), cooldown }]),
      FIRST,
    );
    expect(canUse(start, FIRST)).toBe(false);
    // The badge on the icon shows this, so it agrees with the card.
    expect(start.cooldowns[FIRST]).toBe(cooldown);
    expect(canUse(endTurns(start, cooldown - 1), FIRST)).toBe(false);
    expect(canUse(endTurns(start, cooldown), FIRST)).toBe(true);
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

  it("makes a frozen enemy skip the move it planned", () => {
    const slam: EnemyKind = {
      name: "Dummy",
      health: 100,
      moves: [
        { name: "Slam", damage: 40, shield: 0 },
        { name: "Poke", damage: 10, shield: 0 },
      ],
    };
    const frozen = useSkill(fightWith([skill(["freeze", 1])], slam), FIRST);
    const thawed = endTurn(frozen);
    expect(thawed.log).toContain("Dummy is frozen and skips Slam.");
    expect(nextMove(thawed).name).toBe("Poke");
    expect(endTurn(thawed).health).toBe(50);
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
    const wolf = ENEMIES.wolf;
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
    const wild = { ...calm.enemy, kind: { ...calm.enemy.kind, rage: 7 } };
    const late = { ...calm, enemy: wild, turn: RAGE_TURN + 1 };
    expect(nextMove(late).damage).toBe(24);
  });

  it("records which skills were ready and used each turn", () => {
    const slow = { ...skill(["damage", 1]), cooldown: 2 };
    const { turns } = endTurn(useSkill(fightWith([slow]), FIRST));
    expect(turns[0]?.used).toEqual([slow]);
    expect(turns[0]?.ready).toContain(slow);
    expect(turns[1]?.ready).not.toContain(slow);
  });

  it("can be won against the first enemy by attacking alone", () => {
    let fight = fightWith([BASE_SKILLS.physical], ENEMIES.wolf);
    while (fight.outcome === "fighting") {
      fight = canUse(fight, FIRST) ? useSkill(fight, FIRST) : endTurn(fight);
    }
    expect(fight.outcome).toBe("won");
  });
});

describe("effects that wait", () => {
  it("answers each attack for this turn and the next", () => {
    const thorns = special([{ type: "damage", amount: 5, when: "hit" }]);
    const fight = useSkill(fightWith([thorns]), FIRST);
    expect(fight.enemy.health).toBe(100);
    expect(endTurns(fight, 1).enemy.health).toBe(95);
    expect(endTurns(fight, 3).enemy.health).toBe(90);
  });

  it("starts over when used again, instead of stacking", () => {
    const thorns = special([{ type: "damage", amount: 5, when: "hit" }]);
    const twice = useSkill(useSkill(fightWith([thorns]), FIRST), FIRST);
    expect(endTurn(twice).enemy.health).toBe(95);
  });

  it("adds half for each use to what lasts the whole fight, up to three", () => {
    const wall = special([
      { type: "damage", amount: 10, when: "turn", lasts: "fight" },
    ]);
    const start = fightWith([wall]);
    const dealt = [1, 2, 3, 4].map((uses) => {
      let fight = start;
      for (let use = 0; use < uses; use++) fight = useSkill(fight, FIRST);
      return 100 - endTurn(fight).enemy.health;
    });
    expect(dealt).toEqual([10, 15, 20, 20]);
  });

  it("makes even the smallest effect stronger with each stack", () => {
    const wall = special([
      { type: "damage", amount: 1, when: "turn", lasts: "fight" },
    ]);
    const twice = useSkill(useSkill(fightWith([wall]), FIRST), FIRST);
    expect(endTurn(twice).enemy.health).toBe(98);
    expect(endTurn(useSkill(twice, FIRST)).enemy.health).toBe(97);
  });

  it("keeps its stacks from turn to turn", () => {
    const wall = special([
      { type: "damage", amount: 10, when: "turn", lasts: "fight" },
    ]);
    const once = endTurns(useSkill(fightWith([wall]), FIRST), 2);
    expect(once.enemy.health).toBe(80);
    expect(endTurn(useSkill(once, FIRST)).enemy.health).toBe(65);
  });

  it("starts the short effects of a skill over while the long ones stack", () => {
    const both = special([
      { type: "damage", amount: 10, when: "turn", lasts: "fight" },
      { type: "damage", amount: 4, when: "turn" },
    ]);
    const twice = useSkill(useSkill(fightWith([both]), FIRST), FIRST);
    expect(endTurn(twice).enemy.health).toBe(100 - 15 - 4);
  });

  it("stacks no effect that counts turns or already grows with each use", () => {
    const energy = special([
      { type: "energy", amount: 1, when: "turn", lasts: "fight" },
    ]);
    const charged = useSkill(useSkill(fightWith([energy]), FIRST), FIRST);
    expect(endTurn(charged).energy).toBe(4);
    const growing = special([
      {
        type: "damage",
        amount: 10,
        when: "turn",
        lasts: "fight",
        boost: "ramp",
      },
    ]);
    const twice = useSkill(useSkill(fightWith([growing]), FIRST), FIRST);
    expect(endTurn(twice).enemy.health).toBe(85);
  });

  it("follows other skills of the same type, but not itself", () => {
    const charge = special([{ type: "damage", amount: 5, when: "skill" }]);
    const fire = { ...skill(["damage", 1]), name: "Fire" };
    const frost: Skill = { ...fire, types: ["frost"] };
    const charged = useSkill(fightWith([charge, fire, frost]), 0);
    expect(charged.enemy.health).toBe(100);
    expect(useSkill(charged, 1).enemy.health).toBe(94);
    // Frost gets only the 3 for mixing types.
    expect(useSkill(charged, 2).enemy.health).toBe(96);
  });

  it("waits for a thaw, however long it takes, and happens once", () => {
    const trap = special([{ type: "damage", amount: 20, when: "thaw" }]);
    const waiting = endTurns(
      useSkill(fightWith([trap, skill(["freeze", 1])]), 0),
      3,
    );
    expect(waiting.enemy.health).toBe(100);
    const thawed = endTurn(useSkill(waiting, 1));
    expect(thawed.enemy.health).toBe(80);
    expect(thawed.waiting).toEqual([]);
  });
});

describe("boosts and combos", () => {
  it("sets off all remaining burn at once, with a bonus", () => {
    const burn = skill(["burn", 4]);
    const detonate = skill(["detonate", 1]);
    const start = useSkill(fightWith([burn, detonate]), 0);
    const set = useSkill(start, 1);
    expect(set.enemy).toMatchObject({ health: 100 - 4 * 3 * 1.5, burns: [] });
    expect(useSkill(set, 1).enemy.health).toBe(set.enemy.health);
  });

  it("doubles damage only if the enemy was already burning", () => {
    const finisher = special([
      { type: "burn", amount: 1 },
      { type: "damage", amount: 10, boost: "burning" },
    ]);
    const once = useSkill(fightWith([finisher]), FIRST);
    expect(once.enemy.health).toBe(90);
    expect(useSkill(once, FIRST).enemy.health).toBe(70);
  });

  it("triples damage against a frozen enemy", () => {
    const shatter = special([{ type: "damage", amount: 10, boost: "frozen" }]);
    const fight = fightWith([skill(["freeze", 1]), shatter]);
    expect(useSkill(fight, 1).enemy.health).toBe(90);
    expect(useSkill(useSkill(fight, 0), 1).enemy.health).toBe(70);
  });

  it("hits once for each skill used this turn", () => {
    const chain = special([{ type: "damage", amount: 4, boost: "chain" }]);
    const fight = fightWith([skill(["shield", 1]), chain]);
    const third = useSkill(useSkill(useSkill(fight, 0), 0), 1);
    expect(third.enemy.health).toBe(88);
    expect(useSkill(endTurn(third), 1).enemy.health).toBe(84);
  });

  it("repeats Lightning Bolt with the damage it just dealt", () => {
    // The same type as Lightning Bolt, so mixing types adds nothing.
    const echo: Skill = { ...skill(["echo", 1]), types: ["storm"] };
    const fight = fightWith([BASE_SKILLS.storm, echo]);
    const used = useSkill(fight, 0);
    const dealt = 100 - used.enemy.health;
    expect(useSkill(used, 1).enemy.health).toBe(100 - 2 * dealt);
  });

  it("repeats the last skill, but never another echo", () => {
    const echo = skill(["echo", 1]);
    const fight = fightWith([skill(["damage", 10]), echo]);
    expect(useSkill(fight, 1).enemy.health).toBe(100);
    const repeated = useSkill(useSkill(fight, 0), 1);
    expect(repeated.enemy.health).toBe(80);
    expect(useSkill(repeated, 1).enemy.health).toBe(70);
  });

  describe("each time you use another Attack skill", () => {
    const listener = special([{ type: "weaken", amount: 1, when: "attack" }]);
    const answers = (...skills: Skill[]) => {
      const start = useSkill(fightWith([listener, ...skills]), FIRST);
      const used = skills.reduce(
        (fight, _, index) => useSkill(fight, index + 1),
        start,
      );
      return used.enemy.weakens.length;
    };

    it("answers direct damage once, whatever the skill looks like", () => {
      const strike = special([{ type: "damage", amount: 2 }], {
        shape: "shield",
      });
      const chain = special([{ type: "damage", amount: 2, boost: "chain" }]);
      expect(answers(strike)).toBe(1);
      expect(answers(chain)).toBe(1);
      expect(answers(skill(["drain", 2]))).toBe(1);
      expect(answers(skill(["damage", 2], ["summon", 2]))).toBe(1);
    });

    it("ignores burn, allies and damage that waits", () => {
      const late = special([{ type: "damage", amount: 2, when: "bloom" }]);
      const thorns = special([{ type: "damage", amount: 2, when: "block" }]);
      expect(answers(skill(["burn", 2], ["detonate", 1]))).toBe(0);
      expect(answers(skill(["summon", 2]))).toBe(0);
      expect(answers(late)).toBe(0);
      expect(answers(thorns)).toBe(0);
    });

    it("counts a repeated attack, but no other repeat", () => {
      const echo = skill(["echo", 1]);
      expect(answers(skill(["damage", 2]), echo)).toBe(2);
      expect(answers(skill(["shield", 2]), echo)).toBe(0);
      expect(answers(echo)).toBe(0);
    });
  });

  it("never lets a waiting skill boost its own damage", () => {
    const blessing = special([
      { type: "empower", amount: 4, when: "skill" },
      { type: "damage", amount: 5, when: "skill" },
    ]);
    const fight = fightWith([blessing, skill(["shield", 1])]);
    const answered = useSkill(useSkill(fight, 0), 1);
    expect(answered).toMatchObject({ empower: 4, enemy: { health: 95 } });
  });

  it("counts an attack that was weakened to nothing, but keeps the curse", () => {
    const thorns = special([{ type: "damage", amount: 5, when: "hit" }]);
    const fight = fightWith([thorns, skill(["weaken", 10], ["curse", 1])]);
    const attacked = endTurn(useSkill(useSkill(fight, 0), 1));
    expect(attacked).toMatchObject({
      health: 60,
      enemy: { health: 95, curses: 1 },
    });
  });

  it("says so when the last skill only has waiting effects", () => {
    const trap = special([{ type: "damage", amount: 5, when: "hit" }]);
    const fight = fightWith([trap, skill(["echo", 1])]);
    const repeated = useSkill(useSkill(fight, 0), 1);
    expect(repeated.log.at(-1)).toContain("has nothing to repeat");
    expect(repeated.waiting).toHaveLength(1);
  });

  it("gives energy back for this turn", () => {
    const fight = useSkill(fightWith([skill(["energy", 1])]), FIRST);
    expect(fight.energy).toBe(4);
    expect(endTurn(fight).energy).toBe(3);
  });
});

describe("drawbacks", () => {
  it("costs health, but never the last point", () => {
    const pact = special([{ type: "damage", amount: 1 }], {
      cost: 2,
      cooldown: 2,
      drawback: "health",
    });
    const fight = fightWith([pact]);
    expect(useSkill(fight, FIRST).health).toBe(52);
    expect(useSkill({ ...fight, health: 3 }, FIRST).health).toBe(1);
  });

  it("can limit a skill to once per fight", () => {
    const once = special([{ type: "damage", amount: 1 }], { drawback: "once" });
    const used = endTurns(useSkill(fightWith([once]), FIRST), 4);
    expect(canUse(used, FIRST)).toBe(false);
  });
});

describe("momentum and counterattacks", () => {
  it("adds momentum to later attacks until a turn without one", () => {
    const rush = skill(["momentum", 3], ["damage", 10]);
    const once = useSkill(fightWith([rush]), FIRST);
    expect(once.enemy.health).toBe(90);
    const next = useSkill(endTurn(once), FIRST);
    expect(next.enemy.health).toBe(77);
    expect(endTurn(next).momentum).toBe(6);
    expect(endTurns(next, 2).momentum).toBe(0);
  });

  it("keeps momentum when a counterattack is the only attack", () => {
    const riposte = special([{ type: "damage", amount: 10, when: "hit" }]);
    const fight = { ...fightWith([riposte]), momentum: 5 };
    const next = endTurn(useSkill(fight, FIRST));
    expect(next).toMatchObject({ momentum: 5, enemy: { health: 100 - 15 } });
  });

  it("keeps momentum when a blooming seed is the only attack", () => {
    const seed = special([{ type: "damage", amount: 10, when: "bloom" }]);
    const planted = endTurns(useSkill(fightWith([seed]), FIRST), 2);
    const next = endTurn({ ...planted, momentum: 5 });
    expect(next).toMatchObject({ momentum: 5, enemy: { health: 100 - 15 } });
    expect(endTurn(next).momentum).toBe(0);
  });

  it("stores a counterattack only when the shield blocks something", () => {
    const stance = special([{ type: "empower", amount: 7, when: "block" }]);
    const fight = useSkill(fightWith([stance, skill(["shield", 4])]), 0);
    expect(endTurn(fight).empower).toBe(0);
    expect(endTurn(useSkill(fight, 1)).empower).toBe(7);
  });

  it("doubles a finisher only below half health", () => {
    const finisher = special([{ type: "damage", amount: 10, boost: "finish" }]);
    const fight = fightWith([finisher]);
    const at = (health: number) =>
      useSkill({ ...fight, enemy: { ...fight.enemy, health } }, FIRST).enemy
        .health;
    expect(at(50)).toBe(40);
    expect(at(49)).toBe(29);
  });
});

describe("seeds and growing allies", () => {
  const seed = special([{ type: "damage", amount: 20, when: "bloom" }]);

  it("blooms once, at the end of the turn after next", () => {
    const planted = useSkill(fightWith([seed]), FIRST);
    expect(endTurns(planted, 2).enemy.health).toBe(100);
    expect(endTurns(planted, 3).enemy.health).toBe(80);
    expect(endTurns(planted, 5).enemy.health).toBe(80);
  });

  it("keeps a planted seed when another one is planted", () => {
    const first = endTurn(useSkill(fightWith([seed]), FIRST));
    const both = useSkill(first, FIRST);
    expect(endTurns(both, 2).enemy.health).toBe(80);
    expect(endTurns(both, 3).enemy.health).toBe(60);
  });

  it("can win the fight before the enemy acts", () => {
    const planted = useSkill(fightWith([seed]), FIRST);
    const { enemy } = planted;
    const won = endTurns({ ...planted, enemy: { ...enemy, health: 20 } }, 3);
    expect(won).toMatchObject({ outcome: "won", health: 40 });
  });

  it("makes a growing ally stronger each turn", () => {
    const sapling = special([{ type: "summon", amount: 3, boost: "grow" }]);
    const fight = useSkill(fightWith([sapling]), FIRST);
    expect(endTurns(fight, 4).enemy.health).toBe(100 - 6 - 9 - 12);
  });

  it("hits once more for each ally", () => {
    const pack = special([{ type: "damage", amount: 5, boost: "pack" }]);
    const fight = fightWith([pack, skill(["summon", 2])]);
    expect(useSkill(fight, 0).enemy.health).toBe(95);
    const joined = useSkill(useSkill(fight, 1), 1);
    expect(useSkill(joined, 0).enemy.health).toBe(85);
  });
});

describe("bargains", () => {
  it("heals by the health the enemy loses, not by what it blocks", () => {
    const start = { ...fightWith([skill(["drain", 10])]), health: 20 };
    const shielded = { ...start, enemy: { ...start.enemy, shield: 4 } };
    expect(useSkill(shielded, FIRST)).toMatchObject({
      health: 26,
      enemy: { health: 94, shield: 0 },
    });
  });

  it("still heals with the killing blow", () => {
    const start = { ...fightWith([skill(["drain", 10])]), health: 20 };
    const won = useSkill(
      { ...start, enemy: { ...start.enemy, health: 5 } },
      FIRST,
    );
    expect(won).toMatchObject({ outcome: "won", health: 25 });
    expect(won.log.at(-1)).toBe("Dummy falls.");
  });

  it("doubles damage while the hero is below half health", () => {
    const pact = special([{ type: "damage", amount: 10, boost: "wounded" }]);
    const fight = fightWith([pact]);
    expect(useSkill({ ...fight, health: 30 }, FIRST).enemy.health).toBe(90);
    expect(useSkill({ ...fight, health: 29 }, FIRST).enemy.health).toBe(80);
  });

  it("turns the next attack against the enemy, past its shield", () => {
    const cursed = useSkill(fightWith([skill(["curse", 1])]), FIRST);
    const once = endTurn({ ...cursed, enemy: { ...cursed.enemy, shield: 5 } });
    expect(once).toMatchObject({ health: 50, enemy: { health: 90 } });
    expect(endTurn(once).enemy.health).toBe(90);
  });

  it("waits with a curse while the enemy is frozen", () => {
    const both = skill(["curse", 1], ["freeze", 1]);
    const frozen = endTurn(useSkill(fightWith([both]), FIRST));
    expect(frozen.enemy).toMatchObject({ health: 100, curses: 1 });
  });
});

describe("turning healing and shields into strikes", () => {
  it("turns healing above full health into shield", () => {
    const light = special([{ type: "heal", amount: 8, boost: "overflow" }]);
    const fight = { ...fightWith([light]), health: 55 };
    expect(useSkill(fight, FIRST)).toMatchObject({ health: 60, shield: 3 });
  });

  it("keeps a shield for one more turn", () => {
    // More than two attacks can break, so only the rule can take the rest away.
    const fight = fightWith([skill(["shield", 34], ["keep", 1])]);
    const held = endTurn(useSkill(fight, FIRST));
    expect(held.shield).toBe(24);
    expect(endTurn(held).shield).toBe(0);
  });

  it("spends the shield it had, but not the one it gives", () => {
    const judgement = special([
      { type: "shield", amount: 3 },
      { type: "damage", amount: 5, boost: "spend" },
    ]);
    const fight = { ...fightWith([judgement]), shield: 10 };
    expect(useSkill(fight, FIRST)).toMatchObject({
      shield: 3,
      enemy: { health: 75 },
    });
  });
});

describe("base skills", () => {
  it("makes Lightning Bolt stronger with each skill used before it", () => {
    let fight = fightWith([BASE_SKILLS.storm]);
    for (let use = 0; use < 3; use++) fight = useSkill(fight, FIRST);
    expect(fight.enemy.health).toBe(100 - 5 - 6 - 7);
    expect(useSkill(endTurn(fight), FIRST).enemy.health).toBe(82 - 5);
  });

  it("makes Shadow Pact take a little health and give it back", () => {
    const fight = { ...fightWith([BASE_SKILLS.shadow]), health: 50 };
    const used = useSkill(fight, FIRST);
    expect(used).toMatchObject({ health: 50, enemy: { health: 94 } });
    expect(used.log[0]).toBe("Shadow Pact costs you 2 health.");
  });
});

describe("an attack with several hits", () => {
  const flurry: EnemyKind = {
    name: "Dummy",
    health: 100,
    moves: [{ name: "Flurry", damage: 5, hits: 3, shield: 0 }],
  };

  it("is weakened on every hit", () => {
    const fight = fightWith([skill(["weaken", 2])], flurry);
    expect(endTurn(fight).health).toBe(60 - 15);
    expect(endTurn(useSkill(fight, FIRST)).health).toBe(60 - 9);
  });

  it("uses up the shield hit by hit", () => {
    const fight = fightWith([skill(["shield", 7])], flurry);
    const { health, log } = endTurn(useSkill(fight, FIRST));
    expect(health).toBe(60 - 8);
    expect(log).toEqual([
      "Dummy uses Flurry: 5 damage, 5 blocked, 0 health lost.",
      "Dummy uses Flurry: 5 damage, 2 blocked, 3 health lost.",
      "Dummy uses Flurry: 5 damage, 0 blocked, 5 health lost.",
    ]);
  });

  it("sets off counterattacks on every hit, but a curse only once", () => {
    const thorns = special([{ type: "damage", amount: 4, when: "hit" }]);
    const fight = fightWith([thorns, skill(["curse", 2])], flurry);
    const { enemy } = endTurn(useSkill(useSkill(fight, 0), 1));
    expect(enemy).toMatchObject({ health: 100 - 12 - 15, curses: 1 });
  });

  it("stops as soon as someone falls", () => {
    const thorns = special([{ type: "damage", amount: 4, when: "hit" }]);
    const start = useSkill(fightWith([thorns], flurry), FIRST);
    const won = endTurn({ ...start, enemy: { ...start.enemy, health: 4 } });
    expect(won).toMatchObject({ outcome: "won", health: 55 });
    const lost = endTurn({ ...start, health: 5 });
    expect(lost).toMatchObject({ outcome: "lost", enemy: { health: 100 } });
  });

  it("gets weaker right after a counterattack weakens it", () => {
    const chill = special([{ type: "weaken", amount: 2, when: "hit" }]);
    const fight = fightWith([chill, skill(["curse", 1])], flurry);
    const { health, enemy } = endTurn(useSkill(useSkill(fight, 0), 1));
    expect(health).toBe(60 - 5 - 3 - 1);
    expect(enemy.health).toBe(100 - 9);
  });

  it("finishes the attack when a counterattack freezes it, then misses a turn", () => {
    const ice = special([{ type: "freeze", amount: 1, when: "hit" }]);
    const struck = endTurn(useSkill(fightWith([ice], flurry), FIRST));
    expect(struck).toMatchObject({ health: 60 - 15, enemy: { frozen: true } });
    expect(struck.log.filter((line) => line.includes("resists"))).toEqual([]);
    expect(endTurn(struck).health).toBe(60 - 15);
  });

  it("reports its shield with the first hit, when it gets it", () => {
    const guarded: EnemyKind = {
      ...flurry,
      moves: [{ name: "Flurry", damage: 5, hits: 2, shield: 6 }],
    };
    expect(endTurn(fightWith([], guarded)).log).toEqual([
      "Dummy uses Flurry: 5 damage, 0 blocked, 5 health lost, 6 shield.",
      "Dummy uses Flurry: 5 damage, 0 blocked, 5 health lost.",
    ]);
  });

  it("splits its rage between the hits", () => {
    const fight = { ...fightWith([], flurry), turn: RAGE_TURN + 1 };
    expect(nextMove(fight).damage).toBe(5 + 2);
  });
});

describe("tricks of enemies", () => {
  const withMove = (move: Partial<EnemyMove>): EnemyKind => ({
    ...dummy,
    moves: [{ name: "Trick", damage: 10, shield: 0, ...move }],
  });
  const hurt = (fight: Fight, health: number): Fight => ({
    ...fight,
    enemy: { ...fight.enemy, health },
  });
  const poison = withMove({ ailment: { name: "poison", amount: 4 } });

  it("poisons for three turns, past the shield", () => {
    const bitten = endTurn(fightWith([], poison));
    expect(bitten.health).toBe(50);
    const calm = {
      ...bitten,
      enemy: { ...bitten.enemy, kind: withMove({ damage: 0 }) },
    };
    const guarded = useSkill(calm, FIRST);
    expect(endTurn(guarded).health).toBe(46);
    expect(endTurns(calm, 3).health).toBe(38);
    expect(endTurns(calm, 5).health).toBe(38);
  });

  it("doesn't poison a hero who blocked everything", () => {
    const guarded = useSkill(fightWith([skill(["shield", 10])], poison), FIRST);
    expect(endTurn(guarded).ailments).toEqual([]);
  });

  it("can fell the hero with poison, before the enemy acts", () => {
    const weak = { ...endTurn(fightWith([], poison)), health: 4 };
    const { outcome, log } = endTurn(weak);
    expect(outcome).toBe("lost");
    expect(log).toEqual(["Poison: you lose 4 health.", "You fall."]);
  });

  it("gives gear a chance against deadly poison", () => {
    const coin: Gear = {
      name: "Coin",
      flavour: "",
      types: ["shadow"],
      health: 0,
      law: "undying",
      effects: [],
    };
    const weak = { ...endTurn(fightWith([], poison, [coin])), health: 4 };
    expect(endTurn(weak)).toMatchObject({ outcome: "fighting", revived: true });
  });

  it("drinks only the health that the hero loses", () => {
    const bat = withMove({ drains: true });
    const start = hurt(fightWith([skill(["shield", 6])], bat), 50);
    expect(endTurn(start).enemy.health).toBe(60);
    expect(endTurn(useSkill(start, FIRST)).enemy.health).toBe(54);
    expect(endTurn(hurt(start, 95)).enemy.health).toBe(100);
  });

  it("saps attacks for two turns", () => {
    const sapping = withMove({ damage: 0, saps: true });
    const sapped = endTurn(fightWith([skill(["damage", 10])], sapping));
    const calm = {
      ...sapped,
      enemy: { ...sapped.enemy, kind: withMove({ damage: 0 }) },
    };
    const dealt = (fight: Fight) =>
      fight.enemy.health - useSkill(fight, FIRST).enemy.health;
    expect(dealt(calm)).toBe(7);
    expect(dealt(endTurn(calm))).toBe(7);
    expect(dealt(endTurns(calm, 2))).toBe(10);
  });

  it("costs energy next turn if it gets through", () => {
    const start = fightWith([skill(["shield", 10])], withMove({ tires: 1 }));
    const tired = endTurn(start);
    expect(tired.energy).toBe(2);
    expect(endTurn(useSkill(tired, FIRST)).energy).toBe(3);
    expect(endTurn(fightWith([], withMove({ tires: 9 }))).energy).toBe(1);
  });

  it("seals the last skill for one turn, but never Guard", () => {
    const [first, second] = [skill(["damage", 1]), skill(["damage", 2])];
    const start = fightWith([first, second], withMove({ seals: true }));
    const guard = 2;
    const used = [0, 1, guard].reduce(useSkill, start);
    const sealed = endTurn(used);
    expect([0, 1, guard].map((index) => canUse(sealed, index))).toEqual([
      true,
      false,
      true,
    ]);
    expect(canUse(endTurn(sealed), 1)).toBe(true);
  });

  it("seals the skill before one that is used up for the fight", () => {
    const [first, second] = [skill(["damage", 1]), skill(["damage", 2])];
    const start = fightWith([first, second], withMove({ seals: true }));
    const used = [0, 1].reduce(useSkill, start);
    const [ready = 0] = used.cooldowns;
    const spent = { ...used, cooldowns: [ready, Number.POSITIVE_INFINITY] };
    const sealed = endTurn(spent);
    expect(sealed.log).toContain(`${first.name} is sealed for a turn.`);
    expect(canUse(sealed, 0)).toBe(false);
  });

  it("keeps a hard shell until it is broken", () => {
    const crawler = {
      ...withMove({ damage: 0, shield: 8 }),
      hardShell: true,
    };
    const start = fightWith([skill(["strip", 1])], crawler);
    const thick = endTurns(start, 3);
    expect(thick.enemy.shield).toBe(24);
    expect(useSkill(thick, FIRST).enemy.shield).toBe(0);
    const soft = fightWith([], withMove({ damage: 0, shield: 8 }));
    expect(endTurns(soft, 3).enemy.shield).toBe(8);
  });

  it("fights differently below half health, from its first new move on", () => {
    const boss: EnemyKind = {
      ...withMove({ damage: 1 }),
      secondPhase: {
        text: "It cracks open!",
        moves: [
          { name: "Spit", damage: 2, shield: 0 },
          { name: "Bite", damage: 3, shield: 0 },
        ],
      },
    };
    const start = endTurn(fightWith([skill(["damage", 25])], boss));
    const half = useSkill(useSkill(start, FIRST), FIRST);
    expect(nextMove(half).damage).toBe(1);
    const cracked = useSkill(half, FIRST);
    expect(cracked.log.at(-1)).toBe("It cracks open!");
    expect(nextMove(cracked).damage).toBe(2);
    expect(nextMove(endTurn(cracked)).damage).toBe(3);
    // It doesn't start again when it is hit once more.
    const later = endTurn(cracked);
    expect(nextMove(useSkill(later, FIRST)).damage).toBe(3);
    expect(nextMove(endTurn(later)).damage).toBe(2);
  });

  it("still makes the announced move when burning begins the second phase", () => {
    const boss: EnemyKind = {
      ...withMove({ damage: 1 }),
      secondPhase: {
        text: "It cracks open!",
        moves: [
          { name: "Spit", damage: 20, shield: 0 },
          { name: "Bite", damage: 3, shield: 0 },
        ],
      },
    };
    const start = fightWith([], boss);
    const burning = {
      ...start,
      enemy: { ...start.enemy, health: 52, burns: [{ amount: 5, turns: 1 }] },
    };
    expect(nextMove(burning).damage).toBe(1);
    const cracked = endTurn(burning);
    expect(cracked.log).toContain("It cracks open!");
    expect(cracked.health).toBe(start.health - 1);
    expect(nextMove(cracked).damage).toBe(20);
    expect(nextMove(endTurn(cracked)).damage).toBe(3);
  });

  it("pierces the shield without breaking it", () => {
    const start = fightWith(
      [special([{ type: "keep", amount: 1 }]), skill(["shield", 8])],
      withMove({ pierces: true, tires: 1 }),
    );
    const hit = endTurn([0, 1].reduce(useSkill, start));
    expect(hit).toMatchObject({ health: 50, shield: 8, energy: 2 });
  });

  it("stands up once after its fall, without its burns", () => {
    const bones: EnemyKind = { ...withMove({ damage: 0 }), rises: 0.4 };
    const start = fightWith(
      [skill(["damage", 100]), skill(["burn", 5])],
      bones,
    );
    const risen = useSkill(useSkill(start, 1), FIRST);
    expect(risen.outcome).toBe("fighting");
    expect(risen.enemy).toMatchObject({ health: 40, burns: [], risen: true });
    expect(useSkill(risen, FIRST).outcome).toBe("won");
  });

  it("also stands up without burns when burning made it fall", () => {
    const bones: EnemyKind = { ...withMove({ damage: 0 }), rises: 0.4 };
    const burning = useSkill(fightWith([skill(["burn", 100])], bones), FIRST);
    const risen = endTurn({
      ...burning,
      enemy: { ...burning.enemy, shield: 68 },
    });
    expect(risen.enemy).toMatchObject({
      health: 40,
      shield: 0,
      burns: [],
      risen: true,
    });
    expect(endTurn(risen).enemy.health).toBe(40);
  });

  it("feeds a draining hero only what an enemy lost before it stood up", () => {
    const bones: EnemyKind = { ...dummy, health: 12, rises: 0.5 };
    const start = { ...fightWith([skill(["drain", 30])], bones), health: 20 };
    expect(useSkill(start, FIRST)).toMatchObject({
      health: 32,
      enemy: { health: 6 },
    });
  });

  it("heals itself, but not above full health", () => {
    const tree = withMove({ damage: 0, heals: 12 });
    expect(endTurn(hurt(fightWith([], tree), 50)).enemy.health).toBe(62);
    expect(endTurn(hurt(fightWith([], tree), 95)).enemy.health).toBe(100);
  });

  it("hits harder after growing, split between the hits of an attack", () => {
    const boar = withMove({ damage: 0, grows: 4 });
    const grown = endTurns(fightWith([], boar), 2);
    const damageWith = (hits: number) =>
      nextMove({
        ...grown,
        enemy: { ...grown.enemy, kind: withMove({ hits }) },
      }).damage;
    expect(damageWith(1)).toBe(18);
    expect(damageWith(2)).toBe(14);
    expect(nextMove(grown).damage).toBe(0);
  });
});

describe("mixing types", () => {
  const plain: Effect[] = [{ type: "damage", amount: 6 }];
  const fire: Skill = { ...BASE_SKILLS.fire, effects: plain };
  const frost: Skill = { ...BASE_SKILLS.frost, effects: plain };
  const both: Skill = { ...fire, name: "Both", types: ["fire", "frost"] };

  it("adds damage when a skill brings a type the last one didn't have", () => {
    const fight = useSkill(fightWith([fire, frost]), 0);
    expect(mixBonus(fight, fire)).toBe(0);
    expect(mixBonus(fight, frost)).toBe(3);
    expect(useSkill(fight, 1).enemy.health).toBe(100 - 6 - 6 - 3);
  });

  it("counts a mixed skill after a single type, but not the other way", () => {
    const fight = fightWith([fire, both]);
    expect(mixBonus(useSkill(fight, 0), both)).toBe(3);
    expect(mixBonus(useSkill(fight, 1), fire)).toBe(0);
  });

  it("grows with the hero's level", () => {
    const fight = useSkill(fightWith([fire, frost]), 0);
    expect(mixBonus({ ...fight, level: 5 }, frost)).toBe(5);
  });

  it.each<[string, Effect["type"][], string]>([
    ["damage", ["damage"], "damage"],
    ["burn before healing", ["heal", "burn"], "damage"],
    ["drain before healing", ["heal", "drain"], "damage"],
    ["detonate before shield", ["shield", "detonate"], "damage"],
    ["damage before healing", ["heal", "damage"], "damage"],
    ["healing before shield", ["shield", "heal"], "heal"],
    ["shield before the rest", ["empower", "shield"], "shield"],
    ["damage for the rest", ["summon"], "damage"],
  ])("fits what the skill does: %s", (_, types, expected) => {
    const effects = types.map((type): Effect => ({ type, amount: 5 }));
    expect(mixBonusType({ ...frost, effects })).toBe(expected);
  });

  it("heals more with a healing skill, and leaves the enemy alone", () => {
    const mend = { ...frost, effects: [{ type: "heal", amount: 5 } as const] };
    const fight = { ...useSkill(fightWith([fire, mend]), 0), health: 10 };
    const next = useSkill(fight, 1);
    expect(next).toMatchObject({ health: 10 + 5 + 3, enemy: fight.enemy });
  });

  it("turns extra healing into shield when the skill does", () => {
    const effects: Effect[] = [{ type: "heal", amount: 5, boost: "overflow" }];
    const fight = useSkill(fightWith([fire, { ...frost, effects }]), 0);
    expect(useSkill(fight, 1).shield).toBe(5 + 3);
  });

  it("heals right away with a skill that heals later", () => {
    const effects: Effect[] = [{ type: "heal", amount: 5, when: "bloom" }];
    const fight = useSkill(fightWith([fire, { ...frost, effects }]), 0);
    expect(useSkill({ ...fight, health: 10 }, 1).health).toBe(10 + 3);
  });

  it("shields more with a shield skill", () => {
    const wall = {
      ...frost,
      effects: [{ type: "shield", amount: 5 } as const],
    };
    const fight = useSkill(fightWith([fire, wall]), 0);
    const next = useSkill(fight, 1);
    expect(next).toMatchObject({ shield: 5 + 3, enemy: fight.enemy });
  });

  it("adds nothing once the skill itself has won the fight", () => {
    const fight = useSkill(fightWith([fire, frost]), 0);
    const won = useSkill(
      { ...fight, enemy: { ...fight.enemy, health: 6 }, log: [] },
      1,
    );
    expect(won.log).toEqual(["Ice Spike: 6 damage.", "Dummy falls."]);
  });

  it("looks past Guard, and starts over each turn", () => {
    const guarded = useSkill(useSkill(fightWith([fire, frost]), 0), 2);
    expect(mixBonus(guarded, frost)).toBe(3);
    expect(mixBonus(guarded, GUARD)).toBe(0);
    expect(mixBonus(endTurn(guarded), frost)).toBe(0);
  });
});

describe("what there is to see", () => {
  const strike = skill(["damage", 7]);

  it("shows only what the last action did", () => {
    const once = useSkill(fightWith([strike]), FIRST);
    const twice = useSkill(once, FIRST);
    expect(twice.log).toHaveLength(2);
    expect(twice.happenings).toEqual([
      {
        kind: "hit",
        who: "enemy",
        from: 93,
        to: 86,
        blocked: 0,
        skill: strike,
      },
    ]);
  });

  it("says which skill did it, also when one waited for another", () => {
    const thorns = special([{ type: "shield", amount: 4, when: "attack" }]);
    const ready = useSkill(fightWith([strike, thorns]), 1);
    expect(ready.happenings).toMatchObject([{ kind: "boost", skill: thorns }]);
    expect(useSkill(ready, FIRST).happenings).toMatchObject([
      { kind: "hit", who: "enemy", skill: strike },
      { kind: "gain", who: "hero", skill: thorns },
    ]);
  });

  it("shows an echo as the skill that it repeats", () => {
    const echo = skill(["echo", 1]);
    const once = useSkill(fightWith([strike, echo]), FIRST);
    const [again] = useSkill(once, 1).happenings;
    expect(again?.skill).toBe(strike);

    const { physical } = BASE_SKILLS;
    const boosted = useSkill(fightWith([physical, echo]), FIRST);
    // The echo has another type, so a bonus for mixing follows.
    expect(useSkill(boosted, 1).happenings.slice(0, 2)).toMatchObject([
      { kind: "boost", skill: physical },
      { kind: "hit", skill: physical },
    ]);
  });

  it("shows burning before the enemy's attack, and what the shield took", () => {
    const setUp = skill(["burn", 5], ["shield", 4]);
    const fight = endTurn(useSkill(fightWith([setUp]), FIRST));
    expect(fight.happenings).toEqual([
      {
        kind: "hit",
        who: "enemy",
        from: 100,
        to: 95,
        blocked: 0,
        cause: "Burning",
      },
      { kind: "hit", who: "hero", from: 60, to: 54, blocked: 4 },
    ]);
  });

  it("shows each hit of an attack, and what the enemy gains", () => {
    const kind: EnemyKind = {
      ...dummy,
      moves: [{ name: "Flurry", damage: 3, hits: 2, shield: 8 }],
    };
    expect(endTurn(fightWith([], kind)).happenings).toEqual([
      { kind: "gain", who: "enemy", from: 100, to: 100, shield: 8 },
      { kind: "hit", who: "hero", from: 60, to: 57, blocked: 0 },
      { kind: "hit", who: "hero", from: 57, to: 54, blocked: 0 },
    ]);
  });

  it("shows an enemy that stands up again", () => {
    const fight = useSkill(
      fightWith([skill(["damage", 100])], { ...dummy, rises: 0.4 }),
      FIRST,
    );
    expect(fight.happenings.map(({ from, to }) => [from, to])).toEqual([
      [100, 0],
      [0, 40],
    ]);
  });
});
