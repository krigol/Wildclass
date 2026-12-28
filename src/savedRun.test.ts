import { describe, expect, it } from "vitest";
import { fakeModel, NO_RESCUE } from "./fakeModel";
import { canUse, endTurn, type Fight, useSkill } from "./fight";
import { forgeGear } from "./forge";
import type { Path } from "./path";
import {
  currentStop,
  finishFight,
  levelUp,
  levelUpChoices,
  nextStops,
  type Run,
  startRun,
  startStopFight,
  swallow,
  train,
  travel,
} from "./run";
import {
  type Action,
  readRun,
  replay,
  type SavedRun,
  type Stage,
  writeRun,
} from "./savedRun";

/** The same numbers in every test run, but not always the same one. */
function dice(): () => number {
  let seed = 7;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

const random = dice();
const model = fakeModel(random);
const start = startRun(["fire", "frost"], random);
const fighting = travel(start, 0);

/** Uses every skill it can, each turn, for a few turns. */
function play(run: Run): { fight: Fight; actions: Action[] } {
  let fight = startStopFight(run);
  const actions: Action[] = [];
  for (let turn = 0; turn < 3; turn++) {
    fight.skills.forEach((_, index) => {
      if (fight.outcome !== "fighting" || !canUse(fight, index)) return;
      fight = useSkill(fight, index);
      actions.push(index);
    });
    if (fight.outcome !== "fighting") break;
    fight = endTurn(fight);
    actions.push("end");
  }
  return { fight, actions };
}

const afterFight = finishFight(fighting, play(fighting).fight);

const saved = (run: Run, stage: Stage = { at: "done" }): SavedRun => ({
  run,
  stage,
  story: ["1.1 Fight: something happened."],
  timedSkills: [{ name: "Ember Wish", level: 2, ms: 1200, used: true }],
});

/** Changes one part of a saved run, as an old version or a person could have. */
function tampered(change: (saved: { run: Run }) => unknown): string {
  const copy = JSON.parse(writeRun(saved(afterFight)));
  return JSON.stringify({ ...copy, ...(change(copy) as object) });
}

describe("a saved run", () => {
  it("comes back the same before the first stop", () => {
    expect(readRun(writeRun(saved(start)))).toMatchObject(saved(start));
  });

  it("comes back with its skills, training, gear and offers", async () => {
    const choices = await levelUpChoices(afterFight, model, random, NO_RESCUE);
    const [first, second] = choices.map(({ made }) => made.skill);
    if (!first || !second) throw new Error("There are too few choices");
    const stop = currentStop(afterFight);
    if (!stop || !("enemy" in stop))
      throw new Error("The run starts elsewhere");
    const forged = await forgeGear(
      { ...afterFight.hero, enemy: stop.enemy, enemyName: "", lastFight: "" },
      model,
      random,
      NO_RESCUE,
    );
    const learned = swallow(
      train(levelUp(afterFight, first), 2),
      forged[1].gear,
    );
    const stages: Stage[] = [
      { at: "done", offers: { choices, wished: [second] } },
      { at: "drop" },
      { at: "drop", forged },
    ];
    for (const stage of stages) {
      const before = saved(learned, stage);
      expect(readRun(writeRun(before))).toMatchObject(before);
    }
  });

  it("comes back with its fusions, and still loads without any", async () => {
    const choices = await levelUpChoices(afterFight, model, random, NO_RESCUE);
    const [skill] = afterFight.hero.skills;
    const [third] = choices.map(({ made }) => made.skill);
    if (!skill || !third) throw new Error("There are too few skills");
    const three = levelUp(afterFight, third);
    const run: Run = { ...three, fusing: true };
    const fused = { ...third, name: "Steam", fused: 1 } as const;
    const stageWith = (first: number, second: number): Stage => {
      const fusions = [{ pair: [first, second], skill: fused } as const];
      return { at: "done", offers: { choices, wished: [], fusions } };
    };
    const before = saved(run, stageWith(1, 2));
    expect(readRun(writeRun(before))).toMatchObject(before);
    // A pair that the hero doesn't have.
    expect(readRun(writeRun(saved(run, stageWith(1, 9))))).toBeUndefined();
    const old = saved(three, { at: "done", offers: { choices, wished: [] } });
    expect(readRun(writeRun(old))).toMatchObject(old);
  });

  it("goes on in the middle of a fight", () => {
    const { fight, actions } = play(fighting);
    expect(fight.outcome).toBe("fighting");
    const read = readRun(writeRun(saved(fighting, { at: "stop", actions })));
    if (read?.stage.at !== "stop") throw new Error("The fight is lost");
    const again = replay(startStopFight(read.run), read.stage.actions);
    expect(again).toEqual(fight);
  });

  it("starts the fight over if the actions no longer fit", () => {
    const fresh = startStopFight(fighting);
    expect(replay(fresh, [99])).toBeUndefined();
    const forever = Array.from({ length: 200 }, (): Action => "end");
    expect(replay(fresh, forever)).toBeUndefined();
  });

  it("is refused if the game can't continue it", () => {
    expect(readRun(tampered(() => ({})))).toBeDefined();
    const { hero, path, route } = afterFight;
    const [skill] = hero.skills;
    const broken: Record<string, unknown>[] = [
      { act: 9 },
      { hero: { ...hero, health: null } },
      { hero: { ...hero, skills: [{ ...skill, shape: "spiral" }] } },
      {
        hero: { ...hero, skills: [{ ...skill, effects: [{ type: "stun" }] }] },
      },
      { usage: {} },
      { path: [[{ place: "fight", enemy: "unicorn", next: [] }]] },
      { path: [[{ place: "event", event: "toString", next: [] }]] },
      { path: path.slice(0, 1) },
      { route: [...route, { step: 1, index: 9 }] },
    ];
    for (const part of broken) {
      const text = tampered(({ run }) => ({ run: { ...run, ...part } }));
      expect(readRun(text), JSON.stringify(part)).toBeUndefined();
    }
    for (const text of ["", "null", "{}", tampered(() => ({ format: 0 }))]) {
      expect(readRun(text), text).toBeUndefined();
    }
  });

  it("remembers a beaten last boss", () => {
    const path: Path = [[{ place: "boss", enemy: "king", next: [] }]];
    const won = travel({ ...start, act: 3, path }, 0);
    const before = saved(won, { at: "won", health: 12 });
    expect(readRun(writeRun(before))).toMatchObject(before);
    for (const early of [fighting, { ...won, act: 2 }]) {
      const text = writeRun(saved(early, { at: "won", health: 12 }));
      expect(readRun(text)).toBeUndefined();
    }
  });

  it("remembers that a skill was saved after a boss", () => {
    const path: Path = [[{ place: "boss", enemy: "wyrm", next: [] }]];
    const beaten = travel({ ...start, act: 2, path }, 0);
    const before = saved(beaten, { at: "done", kept: true });
    expect(readRun(writeRun(before))).toMatchObject(before);
    const early = writeRun(saved(afterFight, { at: "done", kept: true }));
    expect(readRun(early)).toBeUndefined();
  });

  it("remembers the training that an event brought", () => {
    const path: Path = [[{ place: "event", event: "shrine", next: [] }]];
    const before = saved(travel({ ...start, path }, 0), { at: "training" });
    expect(readRun(writeRun(before))).toMatchObject(before);
  });

  it("is refused if its stage doesn't fit the stop", () => {
    for (const stage of [
      { at: "stop", actions: [] },
      { at: "drop" },
      { at: "training" },
      { at: "nowhere" },
    ]) {
      const text = JSON.stringify({
        ...JSON.parse(writeRun(saved(start))),
        stage,
      });
      expect(readRun(text), stage.at).toBeUndefined();
    }
  });

  it("can be read at every stop of a path", () => {
    let run = start;
    while (nextStops(run).length > 0) {
      const [next] = nextStops(run);
      run = travel(run, next?.index ?? 0);
      const before = saved(run, { at: "stop", actions: [] });
      expect(readRun(writeRun(before))).toMatchObject(before);
    }
  });
});

describe("a save from when cooldowns were counted lower", () => {
  /** Endless Ember is a real skill that got a longer cooldown than any does now. */
  const lower = (
    name: string,
    cooldown: number,
  ): Run["hero"]["skills"][number] => ({
    name,
    flavour: "It glows.",
    types: ["fire"],
    shape: "bolt",
    cost: 1,
    cooldown,
    byAi: true,
    effects: [{ type: "damage", amount: 1 }],
  });

  it("keeps the timing of every skill", () => {
    const skills = [lower("Rising Inferno", 1), lower("Endless Ember", 5)];
    const run: Run = {
      ...fighting,
      hero: { ...fighting.hero, skills: [...fighting.hero.skills, ...skills] },
    };
    const [offered, wished] = [lower("Offered", 2), lower("Wished", 0)];
    const old = JSON.stringify({
      format: 1,
      run,
      stage: {
        at: "done",
        offers: {
          choices: [{ kind: "new", made: { skill: offered } }],
          wished: [wished],
        },
      },
      story: [],
      timedSkills: [],
    });
    const read = readRun(old);
    const cooldowns = read?.run.hero.skills.map(({ cooldown }) => cooldown);
    expect(cooldowns).toEqual([0, 0, 2, 6]);
    expect(read?.stage).toMatchObject({
      offers: {
        choices: [{ made: { skill: { cooldown: 3 } } }],
        wished: [{ cooldown: 0 }],
      },
    });
    // Once written, they aren't counted up again.
    expect(read && readRun(writeRun(read))).toEqual(read);
  });
});
