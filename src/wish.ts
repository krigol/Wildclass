import {
  balance,
  budgetFor,
  cooldownFor,
  type WeightedEffect,
} from "./balance";
import { describeSkill } from "./describe";
import {
  type Boost,
  DRAWBACKS,
  type Drawback,
  type Effect,
  type EffectPlan,
  type EffectType,
  InvalidSkillError,
  isHonest,
  isRecord,
  MAX_COST,
  MAX_EFFECTS,
  MAX_FLAVOUR_LENGTH,
  MAX_NAME_LENGTH,
  MAX_WEIGHT,
  pick,
  readFlavour,
  SHAPES,
  type Shape,
  type Skill,
  SPELL_CLASSES,
  type SpellClass,
  type Trigger,
  text,
  wholeNumber,
} from "./skill";
import type { Proposal } from "./skillMaker";
import type { ModelWork, SkillTiming } from "./timing";

/**
 * A skill the player asks for in their own words. Unlike the other choices, code
 * picks no types, idea or cost. The model turns the wish into rules, and code only
 * checks that they can work and sets the numbers.
 */
export interface WishRequest {
  readonly wish: string;
  /** What the hero can do now, so a wish can build on it. */
  readonly skills: readonly Skill[];
  readonly level: number;
  /** How the last fight went, in one line. */
  readonly lastFight?: string;
}

export const MAX_WISH_LENGTH = 200;
const MAX_TYPES = 3;
const MAX_PLAN_LENGTH = 200;
const MAX_ALLIES = 3;

const TYPE_MEANINGS: Readonly<Record<SpellClass, string>> = {
  physical: "weapons, steel, strength",
  fire: "flames, heat",
  frost: "ice, cold",
  storm: "lightning, wind, speed",
  nature: "plants, beasts, growth",
  shadow: "darkness, blood, curses",
  holy: "light, blessings, protection",
};

/**
 * The model reads and writes these words instead of the game's own, because a small
 * model understands "each_time_ally_attacks" much better than "ally".
 */
type Word<T extends string> = readonly [value: T, meaning: string];
type Words<T extends string> = Readonly<Record<string, Word<T>>>;

const EFFECT_WORDS = {
  hurt_enemy: ["damage", "hits the enemy"],
  burn_enemy: ["burn", "hurts the enemy a little every turn: fire, poison"],
  freeze_enemy: ["freeze", "the enemy skips its next move: ice, sleep, stun"],
  weaken_enemy: ["weaken", "the enemy hits less hard"],
  curse_enemy: ["curse", "the enemy's own attack hurts the enemy"],
  break_enemy_armour: ["strip", "destroys the enemy's shield"],
  double_the_burn: ["stoke", "makes the burn on the enemy twice as strong"],
  explode_the_burn: ["detonate", "all burn on the enemy explodes at once"],
  steal_life: ["drain", "hits the enemy and heals the hero by as much"],
  heal_hero: ["heal", "gives the hero health"],
  shield_hero: ["shield", "blocks damage: armour, hiding, protection"],
  keep_shield: ["keep", "the hero's shield stays one more turn"],
  summon_ally: [
    "horde",
    "creatures fight beside the hero for a few turns: wolves, skeletons, a tree, a pet",
  ],
  make_allies_stronger: ["rally", "all allies hit harder for the whole fight"],
  make_allies_stay_longer: ["prolong", "allies fight for more turns"],
  enemy_loses_what_hero_loses: [
    "mirror",
    "each point of health the hero loses is also lost by the enemy",
  ],
  all_attacks_heal_hero: [
    "leech",
    "all damage the hero deals comes back as health",
  ],
  strengthen_next_attack: ["empower", "the next attack hits harder"],
  strengthen_all_attacks: ["momentum", "all attacks hit harder from now on"],
  repeat_last_skill: ["echo", "the skill used before this one happens again"],
  ready_all_skills: ["refresh", "all other skills can be used again"],
  give_energy: ["energy", "the hero can use more skills: speed, extra time"],
} as const satisfies Words<EffectType>;

/** The one word that isn't an effect of its own. */
const STAYING_ALLY = "summon_permanent_ally";
const EFFECT_NAMES = {
  ...EFFECT_WORDS,
  [STAYING_ALLY]: [
    "horde",
    "creatures that stay until the fight ends: permanent, forever, until killed",
  ],
} as const satisfies Words<EffectType>;

const WHEN_WORDS = {
  at_once: ["now", "when the skill is used"],
  when_ice_breaks: ["thaw", "when a frozen enemy thaws"],
  each_time_enemy_hits_hero: ["hit", "revenge, thorns, striking back"],
  each_time_shield_blocks: ["block", "when the hero's shield stops a hit"],
  each_time_hero_attacks: ["attack", "with every other attack of the hero"],
  each_time_hero_uses_same_type: [
    "skill",
    "with every other skill that shares a type with this one",
  ],
  each_time_ally_attacks: ["ally", "when a summoned creature bites or hits"],
  each_time_enemy_burns: ["burn", "when burn hurts the enemy"],
  each_time_hero_heals: ["heal", "when the hero gets health back"],
  every_turn: ["turn", "at the end of every turn"],
  every_second_turn: ["other-turn", "every other turn"],
  two_turns_later: [
    "bloom",
    "once, after a delay: a bomb, a trap, a slow heavy blow",
  ],
} as const satisfies Words<Trigger | "now">;

const BOOST_WORDS = {
  none: ["none", "always the same"],
  double_if_enemy_burns: ["burning", ""],
  triple_if_enemy_frozen: ["frozen", ""],
  double_if_enemy_nearly_dead: ["finish", ""],
  double_if_hero_nearly_dead: ["wounded", ""],
  more_the_less_health_hero_has: ["missing", ""],
  more_each_time_it_is_used: ["ramp", "grows during the fight"],
  more_for_each_ally: ["pack", ""],
  more_for_each_skill_this_turn: ["chain", ""],
  more_from_hero_shield: ["spend", "uses up the shield to hit harder"],
  ally_grows_each_turn: ["grow", "only for summon_ally"],
  extra_healing_becomes_shield: ["overflow", "only for heal_hero"],
} as const satisfies Words<Boost | "none">;

/** The order matters: the model plans first, and names the skill last. */
export const WISH_SCHEMA = {
  type: "object",
  properties: {
    plan: { type: "string", maxLength: MAX_PLAN_LENGTH },
    types: {
      type: "array",
      minItems: 1,
      maxItems: MAX_TYPES,
      items: { enum: SPELL_CLASSES },
    },
    cost: { type: "integer", minimum: 1, maximum: MAX_COST },
    drawback: { enum: ["none", ...DRAWBACKS] },
    effects: {
      type: "array",
      minItems: 1,
      maxItems: MAX_EFFECTS,
      items: {
        type: "object",
        properties: {
          when: { enum: Object.keys(WHEN_WORDS) },
          effect: { enum: Object.keys(EFFECT_NAMES) },
          how_many: { type: "integer", minimum: 1, maximum: MAX_ALLIES },
          boost: { enum: Object.keys(BOOST_WORDS) },
          lasts: { enum: ["few_turns", "whole_fight"] },
          weight: { type: "integer", minimum: 1, maximum: MAX_WEIGHT },
        },
        required: ["when", "effect", "how_many", "boost", "lasts", "weight"],
      },
    },
    shape: { enum: SHAPES },
    name: { type: "string", maxLength: MAX_NAME_LENGTH },
    flavour: { type: "string", maxLength: MAX_FLAVOUR_LENGTH },
  },
  required: [
    "plan",
    "types",
    "cost",
    "drawback",
    "effects",
    "shape",
    "name",
    "flavour",
  ],
} as const;

/** Turns the model's word into the game's own. */
function fromWord<T extends string>(
  words: Words<T>,
  value: unknown,
  field: string,
): T {
  return (words[pick(value, Object.keys(words), field)] as Word<T>)[0];
}

const DRAWBACK_MEANINGS: Readonly<Record<Drawback, string>> = {
  health: "the hero pays health for more power",
  once: "works once per fight, but much stronger",
};

function meanings(
  title: string,
  words: Readonly<Record<string, Word<string> | string>>,
): string[] {
  const lines = Object.entries(words).map(([word, about]) => {
    const meaning = typeof about === "string" ? about : about[1];
    return meaning ? `- ${word}: ${meaning}` : `- ${word}`;
  });
  return [title, ...lines];
}

interface ExampleEffect {
  readonly when: keyof typeof WHEN_WORDS;
  readonly effect: keyof typeof EFFECT_NAMES;
  readonly how_many?: number;
  readonly boost?: keyof typeof BOOST_WORDS;
  readonly lasts?: "whole_fight";
}

/** Shows the model that a wish can need one effect or several, and how they join. */
function example(
  wish: string,
  plan: string,
  types: readonly SpellClass[],
  effects: readonly ExampleEffect[],
  [shape, name, flavour]: readonly [Shape, string, string],
  { cost = 2, drawback = "none" }: { cost?: number; drawback?: string } = {},
): string[] {
  const answer = {
    plan,
    types,
    cost,
    drawback,
    effects: effects.map(
      ({ when, effect, how_many = 1, boost = "none", lasts }) => ({
        when,
        effect,
        how_many,
        boost,
        lasts: lasts ?? "few_turns",
        weight: 2,
      }),
    ),
    shape,
    name,
    flavour,
  };
  return [`Wish: ${JSON.stringify(wish)}`, JSON.stringify(answer), ""];
}

const WISH_EXAMPLES = [
  ...example(
    "my ghosts should steal life for me",
    "Summon a ghost. Each time an ally attacks, steal life.",
    ["shadow"],
    [
      { when: "at_once", effect: "summon_ally" },
      { when: "each_time_ally_attacks", effect: "steal_life" },
    ],
    [
      "summon",
      "Choir of the Hungry",
      "Pale hands reach out of the mist and come back glowing.",
    ],
  ),
  ...example(
    "two loyal hounds that never leave, and a new pup every other turn",
    "Summon 2 permanent hounds. Every second turn, summon a pup, for the whole fight.",
    ["nature"],
    [
      { when: "at_once", effect: "summon_permanent_ally", how_many: 2 },
      {
        when: "every_second_turn",
        effect: "summon_ally",
        lasts: "whole_fight",
      },
    ],
    ["summon", "The Faithful Kennel", "Two grey hounds sit down at your side."],
    { cost: 3 },
  ),
  ...example(
    "a horn that drives my hounds wild",
    "Make all allies stronger at once.",
    ["physical", "nature"],
    [{ when: "at_once", effect: "make_allies_stronger" }],
    ["burst", "Horn of the Hunt", "A brass horn howls and the dogs answer."],
  ),
  ...example(
    "thorns on my armour",
    "Each time the enemy hits the hero, hurt the enemy, for the whole fight.",
    ["nature", "physical"],
    [
      {
        when: "each_time_enemy_hits_hero",
        effect: "hurt_enemy",
        lasts: "whole_fight",
      },
    ],
    ["shield", "Bramble Mail", "Black thorns curl out between steel plates."],
  ),
  ...example(
    "a punch that hurts more when I'm angry and wounded",
    "Hurt the enemy, with more damage the less health the hero has.",
    ["physical"],
    [
      {
        when: "at_once",
        effect: "hurt_enemy",
        boost: "more_the_less_health_hero_has",
      },
    ],
    ["slash", "Red Knuckles", "A bloodied fist swings out of the dust."],
    { cost: 1 },
  ),
  ...example(
    "cover him in snow until he sleeps, then wake him with a bang",
    "Freeze the enemy. When the ice breaks, hurt the enemy.",
    ["frost", "storm"],
    [
      { when: "at_once", effect: "freeze_enemy" },
      { when: "when_ice_breaks", effect: "hurt_enemy" },
    ],
    ["rain", "Rude Awakening", "Soft snow piles up, then a thunderclap."],
  ),
  ...example(
    "a deal with the devil: one huge heal, but only once",
    "Heal the hero a lot, once per fight.",
    ["shadow"],
    [{ when: "at_once", effect: "heal_hero" }],
    ["burst", "The Devil's Loan", "A smiling shadow signs in red."],
    { cost: 3, drawback: "once" },
  ),
  ...example(
    "a clock that gives me more time every turn",
    "At the end of every turn, give energy for the next turn.",
    ["storm"],
    [{ when: "every_turn", effect: "give_energy" }],
    ["burst", "Stolen Minutes", "Brass hands spin backwards in blue sparks."],
  ),
];

/** The rules come first and never change, so Ollama can reuse its work on them. */
export function wishPrompt({
  wish,
  skills,
  level,
  lastFight,
}: WishRequest): string {
  const known = skills.map(
    (skill) =>
      `- ${skill.name} (${skill.types.join(", ")}): ${describeSkill(skill, level).join(". ")}.`,
  );
  return [
    "You turn a player's wish into one new skill for a turn-based RPG on a dark fantasy frontier. Follow the wish as closely as the rules allow, even if it is strange. Never add an effect the wish doesn't ask for or need.",
    "",
    ...meanings("types, one to three:", TYPE_MEANINGS),
    "",
    ...meanings("effect:", EFFECT_NAMES),
    "",
    ...meanings("when:", WHEN_WORDS),
    "",
    ...meanings("boost:", BOOST_WORDS),
    "",
    ...meanings("drawback, or none:", DRAWBACK_MEANINGS),
    "",
    "Answer with JSON:",
    "- plan: first say in one short sentence what happens and when, using the words above. Every effect must come from the plan.",
    "- types: the types that fit the wish, the most important one first.",
    "- cost: 1 for a small skill, 2 for a medium one, 3 for a huge one.",
    "- drawback: none, unless the wish asks for a price, a sacrifice or a one-time skill.",
    "- effects: as few as the wish needs. lasts is whole_fight only if the wish is about the whole fight or forever. how_many is the number of creatures, and 1 for everything else. weight is 1 to 3 for its importance.",
    "- If the wish asks for a lot, or for something huge, use cost 3 and few effects.",
    "- If the wish is about the allies, change the allies and not the hero's attacks.",
    "- shape: how it looks: bolt, beam, burst, rain, slash, shield or summon. summon is only for creatures.",
    `- name: an evocative name of 2 to 4 words, at most ${MAX_NAME_LENGTH} characters.`,
    "- flavour: one short sentence, at most 15 words, on what the player sees. It shows the things the wish names. No numbers and no rules.",
    "",
    ...WISH_EXAMPLES,
    "The hero's skills:",
    ...known,
    ...(lastFight ? ["", `The last fight: ${lastFight}`] : []),
    "",
    `Wish: ${JSON.stringify(wish)}`,
  ].join("\n");
}

/** Effects that belong to certain types. A wish for one brings the type with it. */
const OWNERS: Readonly<Partial<Record<EffectType, readonly SpellClass[]>>> = {
  burn: ["fire", "nature", "shadow"], // Poison burns too.
  detonate: ["fire"],
  stoke: ["fire"],
  freeze: ["frost"],
  heal: ["holy", "nature", "shadow"],
  drain: ["shadow"],
  mirror: ["shadow"],
  leech: ["shadow"],
  curse: ["shadow"],
  energy: ["storm"],
  echo: ["storm"],
};

function readTypes(
  value: unknown,
  effects: readonly { readonly type: EffectType }[],
): SpellClass[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new InvalidSkillError("The skill has no type");
  }
  const wanted = new Set(
    value.map((type: unknown) => pick(type, SPELL_CLASSES, "type")),
  );
  const needed: SpellClass[] = [];
  for (const { type } of effects) {
    const owners = OWNERS[type];
    const has = (owner: SpellClass) =>
      wanted.has(owner) || needed.includes(owner);
    if (owners?.[0] && !owners.some(has)) needed.push(owners[0]);
  }
  const kept = [...wanted].slice(0, Math.max(0, MAX_TYPES - needed.length));
  return [...kept, ...needed];
}

/** What only works at once, because repeating it would break the game. */
const ONLY_NOW: ReadonlySet<EffectType> = new Set([
  "echo",
  "refresh",
  "keep",
  "mirror",
  "leech",
]);
/** These last on their own, without waiting for anything. */
const LASTING: ReadonlySet<EffectType> = new Set(["mirror", "leech"]);
const ONLY_ONCE: ReadonlySet<EffectType> = new Set(["stoke", "detonate"]);
const NEVER_CHAINED: ReadonlySet<EffectType> = new Set(["energy", "freeze"]);
const ONCE: ReadonlySet<Trigger> = new Set(["thaw", "bloom"]);
/** These work once or not at all, so nothing can make them stronger. */
const NO_BOOST: ReadonlySet<EffectType> = new Set([
  "freeze",
  "detonate",
  "echo",
  "energy",
  "curse",
  "keep",
  "strip",
  "stoke",
  "refresh",
  "prolong",
  "mirror",
  "leech",
]);

function allowedTrigger(
  type: EffectType,
  when: Trigger | undefined,
): Trigger | undefined {
  if (!when || ONLY_NOW.has(type)) return undefined;
  if (ONLY_ONCE.has(type) && !ONCE.has(when)) return undefined;
  if (NEVER_CHAINED.has(type) && ["skill", "attack", "heal"].includes(when)) {
    return undefined;
  }
  if (type === "freeze" && when === "thaw") return undefined;
  // It would wait for what it brings itself.
  if ((type === "heal" || type === "drain") && when === "heal") {
    return undefined;
  }
  if (type === "horde" && when === "ally") return undefined;
  if (type === "burn" && when === "burn") return undefined;
  // A shield gained after the enemy's hit would be gone before the next one.
  if (type === "shield" && ["hit", "block", "thaw", "burn"].includes(when)) {
    return "turn";
  }
  return when;
}

function allowedBoost(type: EffectType, boost: Boost): boolean {
  if (NO_BOOST.has(type)) return false;
  if (type === "horde") return boost === "grow";
  if (boost === "grow") return false;
  if (boost === "overflow") return type === "heal";
  if (boost === "spend" || boost === "combo") return type === "damage";
  return true;
}

function readEffects(value: unknown): WeightedEffect[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_EFFECTS
  ) {
    throw new InvalidSkillError(`The effects must be 1 to ${MAX_EFFECTS}`);
  }
  const effects = value.map((effect: unknown): WeightedEffect => {
    if (!isRecord(effect)) throw new InvalidSkillError("Invalid effect");
    const type = fromWord<EffectType>(EFFECT_NAMES, effect.effect, "effect");
    const wanted = fromWord<Trigger | "now">(WHEN_WORDS, effect.when, "time");
    const boost = fromWord<Boost | "none">(BOOST_WORDS, effect.boost, "boost");
    // A shield or a poison for the whole fight has to come back every turn.
    const isRenewed =
      wanted === "now" &&
      effect.lasts === "whole_fight" &&
      (type === "shield" || type === "burn");
    const when = isRenewed
      ? "turn"
      : allowedTrigger(type, wanted === "now" ? undefined : wanted);
    const lasts =
      effect.lasts === "whole_fight" &&
      (when ? !ONCE.has(when) && type !== "freeze" : LASTING.has(type));
    return {
      type,
      weight: wholeNumber(effect.weight, MAX_WEIGHT, "Effect weight"),
      core: true,
      ...(type === "horde"
        ? { count: wholeNumber(effect.how_many, MAX_ALLIES, "Allies") }
        : {}),
      ...(effect.effect === STAYING_ALLY ||
      (type === "horde" && !when && effect.lasts === "whole_fight")
        ? { stays: true }
        : {}),
      ...(when ? { when } : {}),
      ...(boost !== "none" && allowedBoost(type, boost) ? { boost } : {}),
      ...(lasts ? { lasts: "fight" as const } : {}),
    };
  });
  const keys = effects.map(({ type, when }) => `${type} ${when}`);
  return effects.filter(
    (_, index) => keys.indexOf(keys[index] ?? "") === index,
  );
}

/** What has to be there before an effect can do anything. */
function setupFor({
  type,
  when,
  boost,
}: WeightedEffect): EffectType | undefined {
  if (when === "thaw" || boost === "frozen") return "freeze";
  if (when === "heal") return "heal";
  if (type === "rally" || type === "prolong") return "horde";
  if (when === "ally" || boost === "pack") return "horde";
  if (when === "burn" || boost === "burning") return "burn";
  if (type === "stoke" || type === "detonate") return "burn";
  if (when === "block" || boost === "spend") return "shield";
  return undefined;
}

/**
 * Adds what the wish silently relies on, such as the ice that has to break. If the
 * hero already has a skill for that, the wish builds on it instead.
 */
function withSetup(
  effects: readonly WeightedEffect[],
  skills: readonly Skill[],
): WeightedEffect[] {
  const setups = effects.flatMap((effect): WeightedEffect[] => {
    const type = setupFor(effect);
    const isThere = (list: readonly EffectPlan[]) =>
      list.some(
        (other) =>
          other.type === type || (type === "horde" && other.type === "summon"),
      );
    return !type ||
      isThere(effects) ||
      skills.some((skill) => isThere(skill.effects))
      ? []
      : [{ type, weight: 1, core: true }];
  });
  const [setup] = setups;
  return setup ? [setup, ...effects].slice(0, MAX_EFFECTS) : [...effects];
}

interface Priced {
  readonly cost: number;
  readonly drawback: Drawback | undefined;
  readonly effects: readonly Effect[];
  /** What the player didn't ask for, or didn't get, in plain words. */
  readonly notes: readonly string[];
}

/**
 * Finds the price of the wish. If it is too big for its cost, it gets a higher
 * cost, then works only once per fight, then lasts a few turns instead of the whole
 * fight, and only then loses its least important effect. The player should get what they asked for, and pay for it.
 */
function price(
  wanted: readonly WeightedEffect[],
  cost: number,
  drawback: Drawback | undefined,
  notes: readonly string[] = [],
): Priced {
  for (const bargain of new Set<Drawback | undefined>([drawback, "once"])) {
    for (let energy = cost; energy <= MAX_COST; energy++) {
      const budget = budgetFor(energy, bargain);
      try {
        const effects = balance(wanted, budget, false);
        const isBargain = bargain !== drawback;
        return {
          cost: energy,
          drawback: bargain,
          effects,
          notes: isBargain
            ? [...notes, "It is so strong that it works only once per fight."]
            : notes,
        };
      } catch (error) {
        if (!(error instanceof InvalidSkillError)) throw error;
      }
    }
  }
  if (wanted.some(({ lasts }) => lasts)) {
    const shorter = wanted.map(({ lasts: _, ...effect }) => effect);
    return price(shorter, cost, drawback, [
      ...notes,
      "It was too strong to last the whole fight.",
    ]);
  }
  if (wanted.some(({ stays }) => stays)) {
    const leaving = wanted.map(({ stays: _, ...effect }) => effect);
    return price(leaving, cost, drawback, [
      ...notes,
      "It was too strong for allies that stay until the fight ends.",
    ]);
  }
  const least = Math.min(...wanted.map(({ weight }) => weight));
  const index = wanted.findLastIndex(({ weight }) => weight === least);
  const rest = wanted.filter((_, other) => other !== index);
  if (rest.length === 0) throw new InvalidSkillError("The wish is too big");
  return price(rest, cost, drawback, [
    ...notes,
    "It was too strong, so one of its effects is missing.",
  ]);
}

/** Turns the model's reading of a wish into a balanced skill. */
export function buildWish(proposal: unknown, request: WishRequest): Skill {
  return readWish(proposal, request).skill;
}

function readWish(
  proposal: unknown,
  { wish, skills }: WishRequest,
): { skill: Skill; notes: readonly string[] } {
  if (!isRecord(proposal)) {
    throw new InvalidSkillError("The proposal is not an object");
  }
  const wanted = withSetup(readEffects(proposal.effects), skills);
  const asked =
    proposal.drawback === "none"
      ? undefined
      : pick(proposal.drawback, DRAWBACKS, "drawback");
  const { cost, drawback, effects, notes } = price(
    wanted,
    wholeNumber(proposal.cost, MAX_COST, "Cost"),
    asked,
  );
  const name = text(proposal.name, MAX_NAME_LENGTH, "Name");
  if (skills.some((skill) => skill.name.toLowerCase() === name.toLowerCase())) {
    throw new InvalidSkillError("The name is already taken");
  }
  const flavour = readFlavour(proposal.flavour);
  const now = effects.some(({ type, when }) => type === "horde" && !when);
  const skill: Skill = {
    name,
    // A sentence that promises too much would confuse, and the wish is on the card.
    flavour: isHonest(flavour, effects) ? flavour : "Your words took shape.",
    types: readTypes(proposal.types, effects),
    shape: now ? "summon" : pick(proposal.shape, SHAPES, "shape"),
    cost,
    cooldown: cooldownFor(cost),
    ...(drawback ? { drawback } : {}),
    wish,
    byAi: true,
    effects,
  };
  return { skill, notes };
}

/** The only way a wish reaches an AI model. */
export interface WishModel {
  grant(request: WishRequest): Promise<Proposal>;
}

export interface GrantedWish {
  readonly skill: Skill;
  readonly notes: readonly string[];
  /** How the model understood the wish. It is only the model's own words. */
  readonly plan: string;
  readonly timing: SkillTiming;
}

export interface FailedWish {
  readonly problem: string;
  readonly timing: SkillTiming;
}

/** There is no hand-made wish, so a bad answer is reported instead of hidden. */
export async function grantWish(
  request: WishRequest,
  model: WishModel,
): Promise<GrantedWish | FailedWish> {
  const start = performance.now();
  let work: ModelWork | undefined;
  const timing = (): SkillTiming => ({
    ms: performance.now() - start,
    ...(work ? { work } : {}),
  });
  try {
    const proposal = await model.grant(request);
    work = proposal.work;
    const { answer } = proposal;
    const { skill, notes } = readWish(answer, request);
    const plan =
      isRecord(answer) && typeof answer.plan === "string" ? answer.plan : "";
    return { skill, notes, plan: plan.trim(), timing: timing() };
  } catch (error) {
    return {
      problem: error instanceof Error ? error.message : String(error),
      timing: timing(),
    };
  }
}
