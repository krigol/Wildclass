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
  nextMove,
} from "./fight";
import { gearRow } from "./gearView";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";

interface FightActions {
  readonly onUse: (index: number) => void;
  readonly onEndTurn: () => void;
}

function healthBar(name: string, health: number, max: number): HTMLElement {
  const bar = create("progress", "");
  bar.max = max;
  bar.value = health;
  bar.ariaLabel = `${name}'s health`;
  return create("div", "health", bar, `${health} / ${max} health`);
}

function total(effects: readonly { readonly amount: number }[]): number {
  return effects.reduce((sum, effect) => sum + effect.amount, 0);
}

function statusLine(statuses: readonly (string | false)[]): HTMLElement {
  const active = statuses.filter((status) => status !== false);
  return create("p", "statuses", active.join(" · ") || "No effects");
}

function describePlan(fight: Fight): string {
  const { name, damage, hits = 1, shield } = nextMove(fight);
  if (fight.enemy.frozen) return `Frozen: it will skip ${name}.`;
  const times = hits > 1 ? `, ${hits} times` : "";
  const parts = [
    ...(damage > 0 ? [`${damage} damage${times}`] : []),
    ...(shield > 0 ? [`gains ${shield} shield`] : []),
  ];
  return `Next move: ${name} (${parts.join(", ") || "no damage"})`;
}

function enemyPanel(fight: Fight): HTMLElement {
  const enemy: Enemy = fight.enemy;
  return create(
    "section",
    "panel enemy",
    create("h2", "", enemy.kind.name),
    healthBar(enemy.kind.name, enemy.health, enemy.kind.health),
    create("p", "plan", describePlan(fight)),
    statusLine([
      enemy.shield > 0 && `${enemy.shield} shield`,
      enemy.burns.length > 0 && `Burning for ${total(enemy.burns)} a turn`,
      enemy.weakens.length > 0 && `Weakened by ${total(enemy.weakens)}`,
      enemy.curses > 0 &&
        `Cursed for ${enemy.curses} ${enemy.curses === 1 ? "attack" : "attacks"}`,
      enemy.resistsFreeze && "Resists freeze until it acts",
    ]),
  );
}

function heroPanel(fight: Fight, experience: HTMLElement): HTMLElement {
  return create(
    "section",
    "panel hero",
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
        create(
          "p",
          "energy",
          `${fight.energy} of ${energyPerTurn(fight)} energy left`,
        ),
        statusLine([
          fight.shield > 0 &&
            `${fight.shield} shield${fight.keepsShield ? " that holds" : ""}`,
          fight.momentum > 0 && `Momentum +${fight.momentum}`,
          fight.empower > 0 && `Next attack +${fight.empower}`,
          fight.allies.length > 0 && `Allies attack for ${total(fight.allies)}`,
          ...new Set(
            fight.waiting
              .filter(({ fromGear }) => !fromGear)
              .map(({ skill }) => `${skill.name} is active`),
          ),
        ]),
      ),
      ...gearRow(fight.gear, fight.level),
    ),
  );
}

const BONUS_NAMES = { damage: "damage", heal: "healing", shield: "shield" };

function useLabel(fight: Fight, index: number): string {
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
  card.id = `skill-card-${index}`;

  const icon = create(
    "button",
    "icon",
    skillIcon(skill),
    create("span", "cost", `${skill.cost}`),
    ...(wait > 0
      ? [create("span", "wait", Number.isFinite(wait) ? `${wait}` : "✕")]
      : []),
    ...(bonus > 0 ? [create("span", "bonus", `+${bonus}`)] : []),
  );
  icon.type = "button";
  // A disabled button gets no focus, so the keyboard couldn't open its card.
  icon.ariaDisabled = String(!usable);
  icon.dataset.key = `use-${index}`;
  icon.ariaLabel = `${label}: ${skill.name}`;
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

/** The scene is between the numbers and the skills, so a card never hides numbers. */
export function fightView(
  fight: Fight,
  scene: HTMLElement,
  experience: HTMLElement,
  { onUse, onEndTurn }: FightActions,
): HTMLElement[] {
  const slots = fight.skills.map((skill, index) =>
    skillSlot(fight, index, skill, () => onUse(index)),
  );
  const end = button("End turn", onEndTurn);
  end.dataset.key = "end-turn";
  return [
    create("div", "sides", heroPanel(fight, experience), enemyPanel(fight)),
    scene,
    create(
      "div",
      "skill-bar",
      create("div", "slots", ...slots),
      create("div", "turn", end, create("span", "", `Turn ${fight.turn}`)),
    ),
  ];
}
