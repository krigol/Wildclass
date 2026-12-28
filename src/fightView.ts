import { type ActiveSkill, activeSkills } from "./activeSkills";
import { asPlank, asSign, onParchment } from "./art/painted";
import { skillIcon } from "./art/skillIcon";
import { button, create } from "./dom";
import {
  canUse,
  type Enemy,
  energyPerTurn,
  type Fight,
  maxHealth,
  mixBonus,
  mixBonusType,
} from "./fight";
import { paintedGearRow } from "./gearView";
import { type Beat, healthAt } from "./happenings";
import { describePlan, describeTroubles } from "./moveText";
import { paintedCard } from "./paintedView";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";

/** Which sheets of parchment they are. */
const PAPERS = { hero: 60_000, enemy: 61_000, skills: 62_000, active: 70_000 };

interface FightActions {
  readonly onUse: (index: number) => void;
  readonly onEndTurn: () => void;
}

function healthBar(name: string, health: number, max: number): HTMLElement {
  const bar = create("progress", "");
  bar.max = max;
  bar.value = health;
  bar.ariaLabel = `${name}'s health`;
  const text = create("span", "", healthText(health, max));
  return create("div", "health", bar, text);
}

function healthText(health: number, max: number): string {
  return `${health} / ${max} health`;
}

/** Lets the health bars follow what happens in the scene, instead of jumping ahead. */
export function playHealth(view: HTMLElement, beats: readonly Beat[]): void {
  const end = beats.at(-1);
  if (!end || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const begin = performance.now();
  const step = () => {
    const time = (performance.now() - begin) / 1000;
    for (const who of ["hero", "enemy"] as const) {
      const health = healthAt(beats, who, time);
      const bar = view.querySelector<HTMLProgressElement>(`.${who} progress`);
      if (health === undefined || !bar?.nextElementSibling) continue;
      bar.value = health;
      bar.nextElementSibling.textContent = healthText(health, bar.max);
    }
    // The next action brings new bars.
    if (time < end.at + 1 && view.isConnected) requestAnimationFrame(step);
  };
  step();
}

function total(effects: readonly { readonly amount: number }[]): number {
  return effects.reduce((sum, effect) => sum + effect.amount, 0);
}

function statusLine(
  statuses: readonly (string | false)[],
  ifNone = "No effects",
): HTMLElement {
  const active = statuses.filter((status) => status !== false);
  return create("p", "statuses", active.join(" · ") || ifNone);
}

/** The name of a skill that still does something. Pointing at it shows the exact numbers. */
function activeSlot(
  { skill, stacks, stackNote, lines }: ActiveSkill,
  index: number,
): HTMLElement {
  const [main, accent = main] = skill.types;
  const card = create(
    "article",
    "skill",
    create("h3", "", skill.name),
    ...(stackNote ? [create("p", "kind", stackNote)] : []),
    create("ul", "", ...lines.map((line) => create("li", "", line))),
    create("p", "flavour", "This is what it would do right now."),
  );
  if (main) card.dataset.class = main;
  if (accent) card.dataset.accent = accent;
  paintedCard(card, skill.types, PAPERS.active + index * 700);
  card.id = `active-card-${index}`;

  const name = create(
    "button",
    "active-name",
    stacks > 1 ? `${skill.name} ×${stacks}` : skill.name,
  );
  name.type = "button";
  name.dataset.key = `active-${skill.name}`;
  name.setAttribute("aria-describedby", card.id);
  return create("div", "active-slot", name, card);
}

function activeRow(active: readonly ActiveSkill[]): HTMLElement[] {
  if (active.length === 0) return [];
  return [
    create(
      "div",
      "active-row",
      create("span", "", "Active:"),
      ...active.map(activeSlot),
    ),
  ];
}

function enemyPanel(fight: Fight): HTMLElement {
  const enemy: Enemy = fight.enemy;
  return create(
    "section",
    "enemy",
    create("h2", "", enemy.kind.name),
    healthBar(enemy.kind.name, enemy.health, enemy.kind.health),
    create(
      "p",
      "plan",
      fight.outcome === "fighting" ? describePlan(fight) : "The fight is over",
    ),
    statusLine([
      enemy.shield > 0 &&
        `${enemy.shield} shield${enemy.kind.hardShell ? " that never fades" : ""}`,
      enemy.burns.length > 0 && `Burning for ${total(enemy.burns)} a turn`,
      enemy.weakens.length > 0 && `Weakened by ${total(enemy.weakens)}`,
      enemy.curses > 0 &&
        `Cursed for ${enemy.curses} ${enemy.curses === 1 ? "attack" : "attacks"}`,
      enemy.fury > 0 && `Hits ${enemy.fury} harder`,
      enemy.kind.rises !== undefined &&
        !enemy.risen &&
        "Stands up once after its first fall",
      enemy.resistsFreeze && "Resists freeze until it acts",
    ]),
  );
}

function heroPanel(fight: Fight, experience: HTMLElement): HTMLElement {
  const active = activeSkills(fight);
  return create(
    "section",
    "hero",
    create(
      "div",
      "hero-title",
      create("h2", "", `You, level ${fight.level}`),
      experience,
    ),
    healthBar("Your hero", fight.health, maxHealth(fight)),
    create(
      "div",
      "hero-state",
      create(
        "div",
        "",
        statusLine(
          [
            fight.shield > 0 &&
              `${fight.shield} shield${fight.keepsShield ? " that holds" : ""}`,
            fight.momentum > 0 && `Momentum +${fight.momentum}`,
            fight.empower > 0 && `Next hit +${fight.empower}`,
            ...describeTroubles(fight),
            fight.allies.length > 0 && `Allies hit for ${total(fight.allies)}`,
          ],
          active.length > 0 ? "" : undefined,
        ),
        ...activeRow(active),
      ),
      ...paintedGearRow(fight.gear, fight.level),
    ),
  );
}

/** A glowing orb for each energy left, and a dark one for each that is missing. */
function energyOrbs(fight: Fight): HTMLElement {
  const { energy } = fight;
  // Skills and cores can give more energy than a turn begins with.
  const total = Math.max(energy, energyPerTurn(fight));
  const orbs = create(
    "div",
    "orbs",
    ...Array.from({ length: total }, (_, index) =>
      create("span", index < energy ? "orb" : "orb spent"),
    ),
  );
  // They share one square, so that the skills beside them never move.
  orbs.style.setProperty("--columns", `${Math.ceil(Math.sqrt(total))}`);
  const element = create(
    "div",
    "energy-left",
    create("strong", "", `${energy}`),
    orbs,
    create("span", "name", "Energy"),
  );
  element.role = "img";
  element.ariaLabel = `${energy} of ${total} energy left`;
  return element;
}

const BONUS_NAMES = { damage: "damage", heal: "healing", shield: "shield" };

function useLabel(fight: Fight, index: number): string {
  if (fight.outcome !== "fighting") return "The fight is over";
  const wait = fight.cooldowns[index] ?? 0;
  if (wait === Number.POSITIVE_INFINITY) return "Used up for this fight";
  if (wait > 0) return `Ready in ${wait} ${wait === 1 ? "turn" : "turns"}`;
  if (!canUse(fight, index)) return "Not enough energy";
  const skill = fight.skills[index];
  const bonus = skill ? mixBonus(fight, skill) : 0;
  return skill && bonus > 0
    ? `Use, +${bonus} ${BONUS_NAMES[mixBonusType(skill)]} for mixing`
    : "Use";
}

/** An icon that uses its skill. Pointing at it shows the skill's card. */
function skillSlot(
  fight: Fight,
  index: number,
  skill: Skill,
  onUse: () => void,
): HTMLElement {
  const label = useLabel(fight, index);
  const usable = canUse(fight, index);
  const wait = fight.cooldowns[index] ?? 0;
  const bonus = usable ? mixBonus(fight, skill) : 0;

  const card = skillCard(
    skill,
    fight.level,
    create("p", "use", label),
    ...(usable ? [create("p", "tap-hint", "Tap again to use")] : []),
  );
  paintedCard(card, skill.types, PAPERS.skills + index * 700);
  card.id = `skill-card-${index}`;

  const icon = create(
    "button",
    "icon",
    skillIcon(skill),
    create("span", "cost orb", `${skill.cost}`),
    ...(wait > 0
      ? [create("span", "wait", Number.isFinite(wait) ? `${wait}` : "✕")]
      : []),
    ...(bonus > 0 ? [create("span", "bonus", `+${bonus}`)] : []),
    create("span", "key", `${index + 1}`),
  );
  icon.type = "button";
  // A disabled button gets no focus, so the keyboard couldn't open its card.
  icon.ariaDisabled = String(!usable);
  icon.dataset.key = `use-${index}`;
  icon.ariaLabel = `${label}: ${skill.name}`;
  icon.ariaKeyShortcuts = `${index + 1}`;
  icon.setAttribute("aria-describedby", card.id);
  const [main, accent = main] = skill.types;
  if (main) icon.dataset.class = main;
  if (accent) icon.dataset.accent = accent;

  const slot = create(
    "div",
    "slot",
    icon,
    create("span", "name", skill.name),
    card,
  );
  icon.addEventListener("click", (event) => {
    // A finger can't point without tapping, so its first tap opens the card.
    const isTouch =
      event instanceof PointerEvent && event.pointerType === "touch";
    if (isTouch && !slot.classList.contains("open")) {
      slot.parentElement?.querySelector(".open")?.classList.remove("open");
      slot.classList.add("open");
    } else if (usable) {
      onUse();
    } else {
      slot.classList.remove("open");
    }
  });
  return slot;
}

/** The scene fills the window. The numbers are at its top, and the skills at its bottom. */
export function fightView(
  fight: Fight,
  scene: HTMLElement,
  experience: HTMLElement,
  { onUse, onEndTurn }: FightActions,
): HTMLElement {
  const slots = fight.skills.map((skill, index) =>
    skillSlot(fight, index, skill, () => onUse(index)),
  );
  const end = button("End turn", onEndTurn);
  end.dataset.key = "end-turn";
  asSign(end);
  return create(
    "div",
    "painted fighting",
    scene,
    create(
      "div",
      "sides",
      onParchment(heroPanel(fight, experience), PAPERS.hero),
      onParchment(enemyPanel(fight), PAPERS.enemy),
    ),
    create(
      "div",
      "skill-bar",
      asPlank(create("div", "slots", energyOrbs(fight), ...slots)),
      create("div", "turn", create("span", "", `Turn ${fight.turn}`), end),
    ),
  );
}
