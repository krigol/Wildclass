import "./style.css";
import { mixDamage } from "./balance";
import { CONCEPTS } from "./concepts";
import { CONNECTION_MESSAGES, connect, wasConnected } from "./connection";
import { capitalise } from "./describe";
import { button, byId, create } from "./dom";
import { ENEMIES } from "./enemies";
import { endTurn, type Fight, useSkill } from "./fight";
import { fightView } from "./fightView";
import { ollamaModel, warmUp } from "./ollama";
import {
  type Choice,
  finishFight,
  isLastFight,
  levelUp,
  levelUpChoices,
  nextFight,
  type Run,
  STARTING_SKILLS,
  startRun,
} from "./run";
import { type Skill, SPELL_CLASSES, type SpellClass } from "./skill";
import { skillCard, typeCard } from "./skillCard";
import { stayAwake } from "./stayAwake";
import { inSeconds, type TimedSkill, timingReport } from "./timing";

const CHOICE_TITLES: Readonly<Record<Choice["kind"], string>> = {
  strengthen: "Strengthen",
  twist: "Twist",
  new: "Something new",
};
const CHOICE_HINTS: Readonly<Record<Choice["kind"], string>> = {
  strengthen: "Built on what you use most.",
  twist: "Your style, taken somewhere unexpected.",
  new: "A simple skill of a type you don't have yet.",
};

const connectButton = byId("connect", HTMLButtonElement);
const aiStatus = byId("ai-status", HTMLParagraphElement);
const screen = byId("screen", HTMLElement);
const log = byId("log", HTMLElement);

let aiReady = false;
const wakeAi = stayAwake(warmUp);
/** Every skill the AI was asked for in this run. */
let timedSkills: TimedSkill[] = [];

/**
 * Replaces the screen, and keeps the keyboard focus on the same control. If that
 * control is gone, the focus moves to the new screen's heading.
 */
function show(...content: HTMLElement[]): void {
  const focused = document.activeElement;
  const hadFocus = screen.contains(focused);
  const key = focused instanceof HTMLElement ? focused.dataset.key : undefined;
  screen.replaceChildren(...content);
  if (!hadFocus) return;
  const same = key
    ? screen.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)
    : null;
  const next = same?.disabled
    ? screen.querySelector<HTMLButtonElement>('[data-key="end-turn"]')
    : same;
  if (next) {
    next.focus();
    return;
  }
  const heading = screen.querySelector("h2");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus();
}

function showLog(lines: readonly string[]): void {
  log.replaceChildren(...lines.map((line) => create("p", "", line)));
}

function showStart(picked: readonly SpellClass[] = []): void {
  showLog([]);
  const cards = SPELL_CLASSES.map((type) => {
    const isPicked = picked.includes(type);
    const pick = button(
      isPicked ? "Picked" : "Pick",
      () =>
        showStart(
          isPicked
            ? picked.filter((other) => other !== type)
            : [...picked, type],
        ),
      isPicked || picked.length < STARTING_SKILLS,
    );
    pick.dataset.key = `pick-${type}`;
    pick.ariaPressed = String(isPicked);
    pick.ariaLabel = `Pick ${capitalise(type)}`;
    return typeCard(type, pick);
  });
  const begin = button(
    "Start the run",
    () => {
      timedSkills = [];
      showFight(startRun(picked));
    },
    picked.length === STARTING_SKILLS,
  );
  show(
    create("h2", "", `Pick ${STARTING_SKILLS} types to mix`),
    create(
      "p",
      "",
      `You fight ${ENEMIES.length} enemies in a row. After each win you learn a skill shaped by how you fought. Every type starts with a simple attack for 1 energy that hints at how it plays. In a fight, switching to another type within a turn deals ${mixDamage(1)} extra damage.`,
    ),
    create("div", "cards", ...cards),
    create("div", "actions", begin),
  );
}

function showFight(run: Run, fight: Fight = nextFight(run)): void {
  showLog(fight.log);
  if (fight.outcome !== "fighting") {
    const finished = finishFight(run, fight);
    if (fight.outcome === "won" && !isLastFight(run)) {
      void showLevelUp(finished, fight.enemy.kind.name);
    } else {
      showEnd(finished, fight);
    }
    return;
  }
  if (aiReady) wakeAi();
  show(
    ...fightView(fight, {
      onUse: (index) => showFight(run, useSkill(fight, index)),
      onEndTurn: () => showFight(run, endTurn(fight)),
    }),
  );
}

async function showLevelUp(run: Run, defeated: string): Promise<void> {
  const title = create("h2", "", `${defeated} is defeated. Level up!`);
  const status = aiReady
    ? "The AI is designing your choices…"
    : "Preparing your choices…";
  show(title, create("p", "", status));
  const choices = await levelUpChoices(
    run,
    aiReady ? ollamaModel : null,
    Math.random,
  );
  const level = run.hero.level + 1;
  for (const { kind, made } of choices) {
    const { skill, source, timing } = made;
    if (timing) {
      timedSkills.push({
        ...timing,
        // The hand-made skill's name would hide that the AI's answer failed.
        name: source === "ai" ? skill.name : CHOICE_TITLES[kind],
        level,
        used: source === "ai",
      });
    }
  }
  const cards = choices.map((choice) =>
    choiceCard(choice, level, (skill) => showFight(levelUp(run, skill))),
  );
  show(
    title,
    create("p", "", "Choose one skill. You also recover some health."),
    create("div", "cards", ...cards),
  );
}

function describeOrigin({ kind, made }: Choice): string {
  if (kind === "new") return "Base skill.";
  if (made.source === "handmade") return "Hand-made skill.";
  const time = made.timing ? ` in ${inSeconds(made.timing.ms)}` : "";
  return `Designed by AI on this computer${time}.`;
}

/** A new type is a new way to play, so the hint says which one. */
function describeChoice({ kind, made }: Choice): string {
  const [type] = made.skill.types;
  const hint = CHOICE_HINTS[kind];
  return kind === "new" && type
    ? `${hint} ${capitalise(type)}: ${CONCEPTS[type].text}`
    : hint;
}

function choiceCard(
  choice: Choice,
  level: number,
  onChoose: (skill: Skill) => void,
): HTMLElement {
  const { skill, problem } = choice.made;
  const choose = button("Choose", () => onChoose(skill));
  choose.ariaLabel = `Choose ${skill.name}`;
  return create(
    "section",
    "choice",
    create("h2", "", CHOICE_TITLES[choice.kind]),
    create("p", "", describeChoice(choice)),
    skillCard(skill, level, choose),
    create("p", "origin", describeOrigin(choice)),
    ...(problem ? [create("p", "problem", problem)] : []),
  );
}

function showEnd({ hero }: Run, fight: Fight): void {
  const won = fight.outcome === "won";
  show(
    create("h2", "", won ? "You won the run!" : "Your hero has fallen"),
    create(
      "p",
      "",
      won
        ? `${fight.enemy.kind.name} is defeated, and you have ${hero.health} health left.`
        : `${fight.enemy.kind.name} won in turn ${fight.turn}, with ${fight.enemy.health} health left.`,
    ),
    create(
      "div",
      "actions",
      button("New run", () => showStart()),
    ),
    create("h2", "", "Your hero's skills"),
    create(
      "div",
      "cards",
      ...hero.skills.map((skill) => skillCard(skill, hero.level)),
    ),
    ...timingPanel(),
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    // Without HTTPS there is no clipboard, so this throws.
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Shows how long the AI took in this run, for testing. */
function timingPanel(): HTMLElement[] {
  const report = timingReport(timedSkills);
  if (report.length === 0) return [];
  const copy = button("Copy the report", () => {
    void copyText(report.join("\n")).then((copied) => {
      copy.textContent = copied
        ? "Copied"
        : "Copying failed, so select the text instead";
    });
  });
  return [
    create(
      "section",
      "panel",
      create("h2", "", "How long the AI took"),
      ...report.map((line) => create("p", "", line)),
      copy,
    ),
  ];
}

async function connectAi(): Promise<void> {
  connectButton.disabled = true;
  aiStatus.textContent = "Looking for the AI on this computer…";
  const connection = await connect();
  if (connection === "connected") {
    aiStatus.textContent =
      "Waking up the AI. This can take a few minutes, so keep playing. Until it's ready, you get hand-made skills.";
    aiReady = await warmUp().then(
      () => true,
      () => false,
    );
    aiStatus.textContent = aiReady
      ? "The AI is ready"
      : "The AI was found, but it didn't wake up. Try connecting again.";
  } else {
    aiStatus.textContent = CONNECTION_MESSAGES[connection];
  }
  connectButton.hidden = aiReady;
  connectButton.disabled = false;
}

connectButton.addEventListener("click", () => void connectAi());
showStart();
if (wasConnected()) void connectAi();
