import "./style.css";
import { actPlan, LAST_ACT } from "./acts";
import { actView } from "./actView";
import { createFightScene } from "./art/fightScene";
import { levelUpMoment } from "./art/levelUpMoment";
import { addPlace, type Collection, keep } from "./collection";
import { CONCEPTS } from "./concepts";
import { CONNECTION_MESSAGES, connect, wasConnected } from "./connection";
import { continueView } from "./continueView";
import { capitalise } from "./describe";
import { button, byId, create } from "./dom";
import { ENEMIES } from "./enemies";
import { EVENTS } from "./events";
import { eventView } from "./eventView";
import { experienceBar } from "./experienceView";
import { feedbackUrl, runReport } from "./feedback";
import { endTurn, type Fight, useSkill } from "./fight";
import { fightView } from "./fightView";
import { type ForgedGear, forgeGear } from "./forge";
import { dropTitle, dropView, eatingView, gearCard, gearRow } from "./gearView";
import { keepView } from "./keepView";
import { ollamaModel, warmUp } from "./ollama";
import { EXPERIENCE } from "./path";
import { pathView } from "./pathView";
import { restView, trainingView } from "./restView";
import {
  applyResult,
  type Choice,
  canLevelUp,
  canReplace,
  currentStop,
  dropsGear,
  finishFight,
  isActDone,
  levelUp,
  levelUpChoices,
  MAX_SKILLS,
  nextAct,
  type Run,
  rest,
  rollResult,
  startRun,
  startStopFight,
  swallow,
  train,
  travel,
} from "./run";
import {
  fightLine,
  gearLine,
  levelUpLine,
  startLine,
  stopLine,
} from "./runLog";
import {
  type Action,
  type Offers,
  replay,
  type SavedRun,
  type Stage,
} from "./savedRun";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";
import { slimeLook } from "./slimeLook";
import { startView } from "./startView";
import { stayAwake } from "./stayAwake";
import {
  forgetRun,
  loadCollection,
  loadRun,
  saveCollection,
  saveRun,
} from "./storage";
import { inSeconds, type TimedSkill } from "./timing";
import { grantWish } from "./wish";
import { wishPanel } from "./wishView";

const CHOICE_TITLES: Readonly<Record<Choice["kind"], string>> = {
  strengthen: "Strengthen",
  twist: "Twist",
  new: "Something new",
};
const CHOICE_HINTS: Readonly<Record<Choice["kind"], string>> = {
  strengthen: "Built on what you use most.",
  twist: "Your style, taken somewhere unexpected.",
  new: "A type you don't have yet, mixed with your favourite.",
};

const connectButton = byId("connect", HTMLButtonElement);
const aiStatus = byId("ai-status", HTMLParagraphElement);
const screen = byId("screen", HTMLElement);
const log = byId("log", HTMLElement);
const saveProblem = byId("save-problem", HTMLParagraphElement);

let aiReady = false;
const wakeAi = stayAwake(warmUp);
/** Every skill the AI was asked for in this run. */
let timedSkills: TimedSkill[] = [];
/** What happened in this run, for the report at its end. */
let story: string[] = [];

const scene = createFightScene();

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
  const next =
    same?.disabled || same?.ariaDisabled === "true"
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

/** Keeps the run in the browser, so that it survives closing the page. */
function save(run: Run, stage: Stage): void {
  saveProblem.hidden = saveRun({ run, stage, story, timedSkills });
}

/** Goes on exactly where the saved run was left. */
function resume({ run, stage, ...saved }: SavedRun): void {
  story = [...saved.story];
  timedSkills = [...saved.timedSkills];
  switch (stage.at) {
    case "stop":
      showStop(run, stage.actions);
      return;
    case "drop":
      void showDrop(run, [], 0, stage.forged);
      return;
    case "training":
      showTraining(run, []);
      return;
    case "done":
      if (stage.kept) showNextAct(run, []);
      else continueRun(run, [], 0, stage.offers);
      return;
    case "won":
      showWon(run, {
        ...startStopFight(run),
        outcome: "won",
        health: stage.health,
      });
  }
}

function showLog(lines: readonly string[]): void {
  log.replaceChildren(...lines.map((line) => create("p", "", line)));
}

function showStart(): void {
  showLog([]);
  show(
    ...continueView(loadRun(), resume),
    ...startView(loadCollection(), (picks) => {
      const run = startRun(picks, Math.random);
      timedSkills = [];
      story = [startLine(run, picks)];
      showPath(run);
    }),
  );
}

function showPath(run: Run, news: readonly string[] = [], gained = 0): void {
  save(run, { at: "done" });
  showLog(news);
  show(...pathView(run, gained, (index) => showStop(travel(run, index))));
}

function showStop(run: Run, actions: readonly Action[] = []): void {
  save(run, { at: "stop", actions });
  showLog([]);
  const stop = currentStop(run);
  switch (stop?.place) {
    case "rest":
      showRest(run);
      return;
    case "event": {
      const event = EVENTS[stop.event];
      show(
        experienceBar(run),
        ...eventView(event, run.hero, (choice) => {
          const result = rollResult(choice, Math.random);
          const after = applyResult(run, result);
          const news = whatChanged(run, after);
          story.push(stopLine(run, `${event.title}, ${choice.label}`, news));
          if (result.training) {
            save(after, { at: "training" });
            showTraining(after, news);
          } else continueRun(after, news, after.experience - run.experience);
        }),
      );
      return;
    }
    default: {
      const start = startStopFight(run);
      const fight = replay(start, actions);
      if (fight) showFight(run, fight, actions);
      else showFight(run, start);
    }
  }
}

function showRest(run: Run): void {
  show(
    ...restView(run.hero, {
      onRest: () => {
        const rested = rest(run);
        const news = whatChanged(run, rested);
        story.push(stopLine(run, "Rested", news));
        continueRun(rested, news);
      },
      onTrain: () => showTraining(run, [], () => showRest(run)),
    }),
  );
}

/** Going back is only possible before anything was paid for. */
function showTraining(
  run: Run,
  news: readonly string[],
  onBack?: () => void,
): void {
  showLog(news);
  show(
    ...trainingView(run.hero, {
      onTrain: (index) => {
        const name = run.hero.skills[index]?.name;
        story.push(stopLine(run, `Trained ${name}`));
        continueRun(train(run, index), [...news, `${name} is now stronger.`]);
      },
      onSkip: onBack ?? (() => continueRun(run, news)),
      skipLabel: onBack ? "Back" : "Train nothing",
    }),
  );
}

/** Says what a rest, an event or a won fight did. */
function whatChanged(before: Run, after: Run): string[] {
  const health = after.hero.health - before.hero.health;
  const experience = after.experience - before.experience;
  return [
    ...(health > 0 ? [`You recover ${health} health.`] : []),
    ...(health < 0 ? [`You lose ${-health} health.`] : []),
    ...(experience > 0 ? [`You gain ${experience} experience.`] : []),
  ];
}

/**
 * Level-ups come first, then the path. The path only shows the experience just
 * gained when there was no level-up, because a level-up already celebrates it.
 */
function continueRun(
  run: Run,
  news: readonly string[],
  gained = 0,
  offers?: Offers,
): void {
  save(run, { at: "done", ...(offers ? { offers } : {}) });
  if (canLevelUp(run)) void showLevelUp(run, news, offers);
  else if (isActDone(run)) {
    showKeep(run, loadCollection(), news, () => {
      save(run, { at: "done", kept: true });
      showNextAct(run, []);
    });
  } else showPath(run, news, gained);
}

/** A beaten boss lets the player save a skill, in one of the places there are now. */
function showKeep(
  run: Run,
  collection: Collection,
  news: readonly string[],
  onDone: () => void,
): void {
  const stop = currentStop(run);
  if (stop?.place !== "boss") return;
  const isWon = isRunWon(run);
  // Another tab may have saved something since this screen appeared.
  const latest = () => (isWon ? addPlace(loadCollection()) : loadCollection());
  const finish = (changed: Collection): void => {
    // Without saving, the game still goes on, and the note says what is lost.
    saveProblem.hidden = saveCollection(changed);
    onDone();
  };
  showLog(news);
  show(
    keepView(ENEMIES[stop.enemy].name, run.hero, collection, isWon, {
      onKeep: (skill, replaced) => {
        const now = latest();
        let changed: Collection;
        try {
          changed = keep(now, skill, replaced);
        } catch {
          // Another tab took the place, so the player chooses again.
          showKeep(run, now, news, onDone);
          return;
        }
        story.push(
          `Saved ${skill.name} for later runs${replaced ? `, instead of ${replaced.name}` : ""}.`,
        );
        finish(changed);
      },
      onSkip: () => finish(latest()),
    }),
  );
}

/** The last boss brings one more place for saved skills, then the run ends. */
function showWon(run: Run, fight: Fight): void {
  save(run, { at: "won", health: fight.health });
  showKeep(run, addPlace(loadCollection()), fight.log, () =>
    showEnd(run, fight),
  );
}

/** Between two acts, the hero rests and hears where the road leads. */
function showNextAct(run: Run, news: readonly string[]): void {
  const next = nextAct(run, Math.random);
  const plan = actPlan(next.act);
  showLog(news);
  show(
    ...actView(next.act, plan, () => {
      story.push(`Act ${next.act}: ${plan.name}, with full health.`);
      showPath(next);
    }),
  );
}

/** Whether the last boss is beaten, once the fight at this stop is won. */
function isRunWon(run: Run): boolean {
  return currentStop(run)?.place === "boss" && run.act === LAST_ACT;
}

function showFight(
  run: Run,
  fight: Fight,
  actions: readonly Action[] = [],
): void {
  showLog(fight.log);
  if (fight.outcome !== "fighting") {
    story.push(fightLine(run, fight));
    if (fight.outcome === "lost") {
      showEnd(run, fight);
      return;
    }
    if (isRunWon(run)) {
      showWon(run, fight);
      return;
    }
    const finished = finishFight(run, fight);
    const left = { ...run, hero: { ...run.hero, health: fight.health } };
    const news = [...fight.log, ...whatChanged(left, finished)];
    const gained = finished.experience - run.experience;
    if (dropsGear(finished)) void showDrop(finished, news, gained);
    else continueRun(finished, news, gained);
    return;
  }
  save(run, { at: "stop", actions });
  if (aiReady) wakeAi();
  const stop = currentStop(run);
  if (stop && "enemy" in stop) {
    const { places } = actPlan(run.act);
    scene.update({
      place: places[stop.place === "fight" ? "fight" : "elite"],
      enemy: stop.enemy,
      hero: slimeLook(run.hero.level, run.usage),
    });
  }
  const offered = stop ? EXPERIENCE[stop.place] : 0;
  show(
    ...fightView(fight, scene.element, experienceBar(run, { offered }), {
      onUse: (index) =>
        showFight(run, useSkill(fight, index), [...actions, index]),
      onEndTurn: () => showFight(run, endTurn(fight), [...actions, "end"]),
    }),
  );
}

/** Remembers how long the AI took for each piece, for the report. */
function timeGear(forged: readonly ForgedGear[], level: number): void {
  for (const { gear, timing, problem } of forged) {
    if (!timing) continue;
    timedSkills.push({
      ...timing,
      name: gear.byAi ? gear.name : "Gear",
      level,
      isGear: true,
      used: gear.byAi === true,
      ...(problem ? { problem } : {}),
    });
  }
}

/** The beaten enemy leaves two pieces of gear, and the slime eats one. */
async function showDrop(
  run: Run,
  news: readonly string[],
  gained: number,
  made?: readonly ForgedGear[],
): Promise<void> {
  const stop = currentStop(run);
  if (!stop || !("enemy" in stop)) return;
  const { hero } = run;
  const { name } = ENEMIES[stop.enemy];
  showLog(news);
  if (!made) {
    save(run, { at: "drop" });
    show(
      dropTitle(name),
      create(
        "p",
        "",
        aiReady
          ? "The AI looks at how you fought, and makes something out of the remains…"
          : "Something in the remains still glows…",
      ),
    );
    made = await forgeGear(
      {
        enemy: stop.enemy,
        enemyName: name,
        skills: hero.skills,
        gear: hero.gear,
        level: hero.level,
        lastFight: story.at(-1) ?? "",
      },
      aiReady ? ollamaModel : null,
      Math.random,
    );
    timeGear(made, hero.level);
    save(run, { at: "drop", forged: made });
  }
  const forged = made;
  show(
    ...dropView(name, hero.level, forged, (gear) => {
      story.push(gearLine(forged, gear, hero.level));
      showLog([]);
      const after = swallow(run, gear);
      save(after, { at: "done" });
      show(
        ...eatingView(gear, slimeLook(hero.level, run.usage), hero.level, () =>
          continueRun(after, news, gained),
        ),
      );
    }),
    ...gearRow(hero.gear, hero.level),
  );
}

async function showLevelUp(
  run: Run,
  news: readonly string[],
  offers?: Offers,
): Promise<void> {
  showLog(news);
  const level = run.hero.level + 1;
  const title = create("h2", "", `You reach level ${level}!`);
  const status = aiReady
    ? "The AI is designing your choices…"
    : "Preparing your choices…";
  const wished: Skill[] = [...(offers?.wished ?? [])];
  let choices: readonly Choice[] = offers?.choices ?? [];
  let isFinished = false;
  const finish = (skill?: Skill, replaced?: number): void => {
    isFinished = true;
    const forgotten =
      replaced === undefined ? undefined : run.hero.skills[replaced];
    story.push(levelUpLine(level, choices, skill, forgotten, wished));
    continueRun(levelUp(run, skill, replaced), []);
  };
  const isFull = run.hero.skills.length >= MAX_SKILLS;
  const area = create("div", "", create("p", "", status));
  const choose = (skill: Skill): void => {
    if (isFull) showReplace(run, skill, finish, showAll);
    else finish(skill);
  };
  const saveOffers = () =>
    save(run, { at: "done", offers: { choices, wished } });
  let offersReady = (): void => {};
  const offered = new Promise<void>((resolve) => {
    offersReady = resolve;
  });
  const lastFight = story.findLast((line) =>
    /^[\d.]+ (Fight|Elite|Boss)/.test(line),
  );
  // After a reload, the AI can take minutes to wake up, and granted wishes don't need it.
  const wishes =
    aiReady || wished.length > 0
      ? wishPanel(level, {
          onWish: async (wish) => {
            await offered;
            const result = await grantWish(
              {
                wish,
                skills: run.hero.skills,
                gear: run.hero.gear,
                level,
                ...(lastFight ? { lastFight } : {}),
              },
              ollamaModel,
            );
            // The player moved on, and this may already be another run.
            if (isFinished) return result;
            const failed = "problem" in result;
            if (!failed) wished.push(result.skill);
            timedSkills.push({
              ...result.timing,
              name: failed ? `Wish "${wish}"` : result.skill.name,
              level,
              used: !failed,
              ...(failed ? { problem: result.problem } : {}),
            });
            saveOffers();
            return result;
          },
          onChoose: choose,
          granted: wished,
          canWish: aiReady,
        })
      : create("p", "", "Connect the AI to make a wish at your next level-up.");
  // The screen stays while the offers arrive, so a wish can be typed meanwhile.
  const everything = () => [...gearRow(run.hero.gear, level), wishes, area];
  // A picture that left the page stands still, so coming back needs a new one.
  const showAll = (): void => {
    const { element } = levelUpMoment(run.hero, run.usage);
    element.classList.add("over");
    element.click();
    show(title, element, ...everything());
  };
  // The slime has the screen to itself first, while the offers are being made.
  const { element: slime, finished } = levelUpMoment(run.hero, run.usage);
  const skip = button("Skip", () => slime.click());
  show(title, slime, create("div", "actions", skip));
  void finished.then(() => {
    const hadFocus = document.activeElement === skip;
    slime.classList.add("over");
    skip.parentElement?.replaceWith(...everything());
    if (!hadFocus) return;
    title.tabIndex = -1;
    title.focus();
  });
  if (!offers) {
    choices = await levelUpChoices(
      run,
      aiReady ? ollamaModel : null,
      Math.random,
    );
    for (const { kind, made } of choices) {
      const { skill, source, timing, problem } = made;
      if (timing) {
        timedSkills.push({
          ...timing,
          // The hand-made skill's name would hide that the AI's answer failed.
          name: source === "ai" ? skill.name : CHOICE_TITLES[kind],
          level,
          used: source === "ai",
          ...(problem ? { problem } : {}),
        });
      }
    }
    saveOffers();
  }
  const cards = choices.map((choice) => choiceCard(choice, level, choose));
  const keep = button("Keep your skills", () => finish());
  area.replaceChildren(
    create(
      "p",
      "",
      isFull
        ? `Or choose one of these. You already know ${MAX_SKILLS} skills, so a new one replaces another.`
        : "Or choose one of these.",
    ),
    create("div", "cards", ...cards),
    ...(isFull ? [create("div", "actions", keep)] : []),
  );
  offersReady();
}

/** Asks which skill makes room for the new one. */
function showReplace(
  run: Run,
  skill: Skill,
  onReplace: (skill: Skill, replaced: number) => void,
  onBack: () => void,
): void {
  const level = run.hero.level + 1;
  const cards = run.hero.skills.map((known, index) => {
    const allowed = canReplace(run, index, skill);
    const forget = button(
      allowed ? "Forget this one" : "Your only skill without a cooldown",
      () => onReplace(skill, index),
      allowed,
    );
    forget.ariaLabel = `${forget.textContent}: ${known.name}`;
    return skillCard(known, level, forget);
  });
  show(
    create("h2", "", `Which skill makes room for ${skill.name}?`),
    create("div", "cards", ...cards),
    create("div", "actions", button("Back", onBack)),
  );
}

function describeOrigin({ made }: Choice): string {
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

/** Opens in a new tab, so the run's end screen stays. */
function feedbackLink(report: readonly string[]): HTMLElement {
  const link = create("a", "button", "Give feedback");
  link.href = feedbackUrl(report);
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

function showEnd(run: Run, fight: Fight): void {
  const { act, hero, route, path } = run;
  forgetRun();
  const won = fight.outcome === "won";
  const report = runReport({
    run,
    fight,
    aiReady,
    timedSkills,
    story,
    // Set when the game is published.
    version: import.meta.env.VITE_VERSION ?? "local",
  });
  show(
    create("h2", "", won ? "You won the run!" : "Your hero has fallen"),
    create(
      "p",
      "",
      won
        ? `${fight.enemy.kind.name} is defeated, and you have ${fight.health} health left. You now have ${loadCollection().places} places for saved skills.`
        : `${fight.enemy.kind.name} won in act ${act}, step ${route.length} of ${path.length}, with ${fight.enemy.health} health left.`,
    ),
    create(
      "div",
      "actions",
      button("New run", () => showStart()),
      feedbackLink(report),
      copyButton(report),
    ),
    create(
      "p",
      "",
      "Feedback opens a short Google Form with the report of this run filled in. You don't need an account. You can also copy the report and paste it anywhere.",
    ),
    create(
      "details",
      "panel",
      create("summary", "", "See the report"),
      ...report.map((line) => create("p", "", line)),
    ),
    create("h2", "", "Your hero's skills"),
    create(
      "div",
      "cards",
      ...hero.skills.map((skill) => skillCard(skill, hero.level)),
    ),
    ...(hero.gear.length > 0
      ? [
          create("h2", "", "What your slime swallowed"),
          create(
            "div",
            "cards",
            ...hero.gear.map((piece) => gearCard(piece, hero.level)),
          ),
        ]
      : []),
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

function copyButton(report: readonly string[]): HTMLElement {
  const copy = button("Copy the report", () => {
    void copyText(report.join("\n")).then((copied) => {
      copy.textContent = copied
        ? "Copied"
        : "Copying failed, so open the report and select the text";
    });
  });
  return copy;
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
