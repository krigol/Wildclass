import { describe, expect, it } from "vitest";
import { BASE_SKILLS } from "./baseSkills";
import {
  addPlace,
  type Collection,
  canKeep,
  FIRST_PLACES,
  isFull,
  keep,
  NO_COLLECTION,
  readCollection,
  search,
  writeCollection,
} from "./collection";
import type { Skill } from "./skill";

const pyre: Skill = {
  name: "Winter Pyre",
  flavour: "Cold flames climb the walls.",
  types: ["fire", "frost"],
  shape: "burst",
  cost: 2,
  cooldown: 2,
  wish: "burn them while they sleep",
  effects: [
    { type: "burn", amount: 4 },
    { type: "freeze", amount: 1 },
  ],
};
const wolves: Skill = {
  ...pyre,
  name: "Wolf Call",
  types: ["nature"],
  cost: 1,
  shape: "summon",
  flavour: "Eyes light up between the trees.",
  wish: undefined,
  effects: [{ type: "summon", amount: 2 }],
};
const vow: Skill = { ...wolves, name: "Iron Vow", types: ["physical"] };
const both = keep(keep(NO_COLLECTION, pyre), wolves);

describe("saving skills", () => {
  it("fills the places with the newest first", () => {
    expect(isFull(NO_COLLECTION)).toBe(false);
    expect(both.skills).toEqual([wolves, pyre]);
    expect(isFull(both)).toBe(true);
  });

  it("needs a skill to make room once it is full, or a new place", () => {
    expect(() => keep(both, vow)).toThrow(RangeError);
    expect(keep(both, vow, pyre).skills).toEqual([vow, wolves]);
    const more = keep(addPlace(both), vow);
    expect(more.skills).toEqual([vow, wolves, pyre]);
    expect(more.places).toBe(FIRST_PLACES + 1);
  });

  it("saves designed skills without a cooldown, but no basic attack", () => {
    expect(canKeep(NO_COLLECTION, { ...pyre, cooldown: 0 })).toBe(true);
    const offered: Skill = { ...wolves, cooldown: 0, byAi: true };
    expect(canKeep(NO_COLLECTION, offered)).toBe(true);
    expect(canKeep(NO_COLLECTION, BASE_SKILLS.fire)).toBe(false);
  });

  it("forgets the training", () => {
    const trained = keep(NO_COLLECTION, { ...pyre, trained: true });
    expect(trained.skills).toEqual([pyre]);
    expect(trained.skills[0]).not.toHaveProperty("trained");
  });

  it("refuses basic attacks and skills that are already saved", () => {
    expect(canKeep(NO_COLLECTION, BASE_SKILLS.fire)).toBe(false);
    expect(canKeep(both, { ...pyre, trained: true })).toBe(false);
    expect(() => keep(addPlace(both), pyre)).toThrow(RangeError);
    // The same name with other effects is another skill.
    expect(canKeep(both, { ...pyre, effects: vow.effects })).toBe(true);
  });
});

describe("searching", () => {
  const names = (query: string) =>
    search(both.skills, query).map(({ name }) => name);

  it("finds names, types, effects, costs and wishes", () => {
    expect(names("wolf")).toEqual(["Wolf Call"]);
    expect(names("FROST")).toEqual(["Winter Pyre"]);
    expect(names("summon an ally")).toEqual(["Wolf Call"]);
    expect(names("2 energy")).toEqual(["Winter Pyre"]);
    expect(names("they sleep")).toEqual(["Winter Pyre"]);
  });

  it("needs every word, and shows everything without one", () => {
    expect(names("frost wolf")).toEqual([]);
    expect(names("  ")).toEqual(["Wolf Call", "Winter Pyre"]);
  });
});

describe("reading saved skills", () => {
  it("brings them back the same", () => {
    const read = readCollection(writeCollection(addPlace(both)));
    expect(read).toEqual({ collection: addPlace(both), isWhole: true });
  });

  it("keeps the rest if one skill can't be read", () => {
    const odd = { ...vow, shape: "spiral" };
    const text = writeCollection({ places: 5, skills: [odd as Skill, pyre] });
    const { collection, isWhole } = readCollection(text);
    expect(collection).toEqual({ places: 5, skills: [pyre] });
    expect(isWhole).toBe(false);
  });

  it("keeps the timing of skills from when cooldowns were counted lower", () => {
    const ember: Skill = { ...wolves, name: "Endless Ember", cooldown: 5 };
    const text = JSON.stringify({
      places: 3,
      skills: [{ ...pyre, cooldown: 1 }, { ...vow, cooldown: 0 }, ember],
    });
    const { collection, isWhole } = readCollection(text);
    expect(collection.skills.map(({ cooldown }) => cooldown)).toEqual([
      2, 0, 6,
    ]);
    expect(isWhole).toBe(true);
    // Once written, they aren't counted up again.
    expect(readCollection(writeCollection(collection))).toEqual({
      collection,
      isWhole,
    });
  });

  it("never has fewer places than skills", () => {
    const skills = [vow, wolves, pyre];
    const places = (saved: object): Collection =>
      readCollection(JSON.stringify(saved)).collection;
    expect(places({ skills }).places).toBe(3);
    expect(places({ places: -1, skills: [] }).places).toBe(FIRST_PLACES);
  });

  it("starts over if nothing can be read", () => {
    for (const text of ["", "null", "[]", '{"places":4}']) {
      expect(readCollection(text)).toEqual({
        collection: NO_COLLECTION,
        isWhole: false,
      });
    }
  });
});
