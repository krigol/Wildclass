import "./style.css";
import { type Fighter, takeDamage } from "./combat";
import { CONNECTION_MESSAGES, connect, wasConnected } from "./connection";
import { byId } from "./dom";
import { ollamaModel, warmUp } from "./ollama";
import { describeEffect, type Skill } from "./skill";
import { type MadeSkill, makeSkill } from "./skillMaker";
import {
  ACTIONS,
  type Action,
  actionCount,
  NEW_STYLE,
  recordAction,
} from "./style";

const ACTIONS_TO_LEVEL = 5;
const NAMES_TO_AVOID = 5;
const DAMAGE: Readonly<Record<Action, number>> = {
  strike: 3,
  frost: 2,
  guard: 0,
};
const DUMMY: Fighter = { name: "Training dummy", health: 20 };

const enemyStatus = byId("enemy", HTMLParagraphElement);
const progress = byId("progress", HTMLParagraphElement);
const levelUp = byId("level-up", HTMLButtonElement);
const connectButton = byId("connect", HTMLButtonElement);
const aiStatus = byId("ai-status", HTMLParagraphElement);
const result = byId("result", HTMLElement);

let enemy = DUMMY;
let style = NEW_STYLE;
let aiReady = false;
let making = false;
let recentNames: readonly string[] = [];

function render(): void {
  enemyStatus.textContent = `${enemy.name}: ${enemy.health} health`;
  const remaining = ACTIONS_TO_LEVEL - actionCount(style);
  progress.textContent =
    remaining > 0
      ? `Fight ${remaining} more ${remaining === 1 ? "turn" : "turns"} to level up.`
      : `Your style: strike ${style.strike}, frost ${style.frost}, guard ${style.guard}.`;
  levelUp.disabled = making || remaining > 0;
  levelUp.textContent = making ? "Making your skill…" : "Create a skill";
}

function act(action: Action): void {
  style = recordAction(style, action);
  enemy = takeDamage(enemy, DAMAGE[action]);
  if (enemy.health === 0) enemy = DUMMY; // The dummy stands up again.
  render();
}

function paragraph(text: string, className: string): HTMLParagraphElement {
  const element = document.createElement("p");
  element.className = className;
  element.textContent = text;
  return element;
}

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function describeKind({ types, shape, cost, cooldown }: Skill): string {
  return `Type: ${types.map(capitalise).join(" with ")} · Shape: ${capitalise(shape)} · Cost: ${cost} energy · Cooldown: ${cooldown} ${cooldown === 1 ? "turn" : "turns"}`;
}

function showSkill(made: MadeSkill, seconds: number): void {
  const { skill, source, problem } = made;
  const card = document.createElement("article");
  card.className = "skill";
  card.dataset.class = skill.types[0];
  card.dataset.accent = skill.types[1] ?? skill.types[0];

  const title = document.createElement("h2");
  title.textContent = skill.name;
  const effects = document.createElement("ul");
  for (const effect of skill.effects) {
    const item = document.createElement("li");
    item.textContent = describeEffect(effect);
    effects.append(item);
  }
  card.append(
    title,
    paragraph(describeKind(skill), "kind"),
    effects,
    paragraph(skill.flavour, "flavour"),
  );

  const origin =
    source === "ai"
      ? `Made by AI on this computer in ${seconds.toFixed(1)} seconds.`
      : "Hand-made skill.";
  result.replaceChildren(card, paragraph(origin, "origin"));
  if (problem) result.append(paragraph(problem, "problem"));
}

async function createSkill(): Promise<void> {
  making = true;
  render();
  const started = performance.now();
  const made = await makeSkill(
    { style, avoidNames: recentNames },
    aiReady ? ollamaModel : null,
  );
  recentNames = [...recentNames, made.skill.name].slice(-NAMES_TO_AVOID);
  showSkill(made, (performance.now() - started) / 1000);
  making = false;
  render();
}

async function connectAi(): Promise<void> {
  connectButton.disabled = true;
  aiStatus.textContent = "Looking for the AI on this computer…";
  const connection = await connect();
  if (connection === "connected") {
    aiStatus.textContent =
      "Waking up the AI. This can take a few minutes, so keep fighting. Until it's ready, you get hand-made skills.";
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

for (const action of ACTIONS) {
  byId(action, HTMLButtonElement).addEventListener("click", () => act(action));
}
levelUp.addEventListener("click", () => void createSkill());
connectButton.addEventListener("click", () => void connectAi());

render();
if (wasConnected()) void connectAi();
