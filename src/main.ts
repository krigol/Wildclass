import "./style.css";
import "./painted.css";
import "./picking.css";
import "./levelUp.css";
import "./cores.css";
import "./fight.css";
import { actPlan, LAST_ACT } from "./acts";
import { actView } from "./actView";
import { createFightScene, type FightPicture } from "./art/fightScene";
import { levelUpMoment } from "./art/levelUpMoment";
import type { PlaceName } from "./art/places";
import type { Cast } from "./art/scenery";
import type { Rescue } from "./askModel";
import { addPlace, type Collection, keep } from "./collection";
import { connectView } from "./connectView";
import { continueView } from "./continueView";
import { dropView, eatingView, wakingView } from "./coreView";
import { button, byId, create, slideAway } from "./dom";
import { endView } from "./endView";
import { ENEMIES } from "./enemies";
import { EVENTS } from "./events";
import { eventView } from "./eventView";
import { experienceBar } from "./experienceView";
import { runReport } from "./feedback";
import { endTurn, type Fight, useSkill } from "./fight";
import { fightView, playHealth } from "./fightView";
import { type ForgedGear, forgeGear, type GearGoal } from "./forge";
import { fuseAllWays } from "./fusion";
import { fusionInvite, fusionPanels } from "./fusionView";
import { paintedGearRow } from "./gearView";
import { beatsOf, type Happening, lastBlowSeconds } from "./happenings";
import { keepView } from "./keepView";
import { knownSkillsButton } from "./knownSkillsView";
import { landingView } from "./landingView";
import {
  CHOICE_TITLES,
  levelUpPage,
  offersView,
  replaceView,
} from "./levelUpView";
import { ollamaModel, warmUp } from "./ollama";
import { paintedNote, paintedTitle, signs } from "./paintedView";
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
  type Fusion,
  finishFight,
  fuse,
  fusionProblem,
  fusionRequest,
  hasFusion,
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
import { skillOfKey } from "./skillKeys";
import { slimeLook } from "./slimeLook";
import { startView } from "./startView";
import { stayAwake } from "./stayAwake";
import {
  forgetRun,
  loadCollection,
  loadRun,
  saveCollection,
  saveRun,
  wasConnected,
} from "./storage";
import type { TimedSkill } from "./timing";
import { grantWish } from "./wish";
import { wishPanel } from "./wishView";

const GEAR_TITLES: Readonly<Record<GearGoal, string>> = {
  fits: "Monster core",
  wild: "Monster core",
};

const screen = byId("screen", HTMLElement);
const log = byId("log", HTMLElement);
const saveProblem = byId("save-problem", HTMLParagraphElement);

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

/** The number keys use the skills of a fight. Other screens have none of these buttons. */
document.addEventListener("keydown", (event) => {
  const index = skillOfKey(event);
  const icon = screen.querySelector<HTMLElement>(`[data-key="use-${index}"]`);
  if (!icon || icon.ariaDisabled === "true") return;
  event.preventDefault();
  // Enter then ends the turn, instead of using whichever skill was clicked last.
  screen
    .querySelector<HTMLElement>('[data-key="end-turn"]')
    ?.focus({ preventScroll: true });
  icon.click();
});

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
    startView(
      loadCollection(),
      (picks) => {
        const run = startRun(picks, Math.random);
        timedSkills = [];
        story = [startLine(run, picks)];
        showPath(run);
      },
      continueView(loadRun(), resume),
    ),
  );
}

/** Where the hero is outside of the hardest fights. */
function placeOf(run: Run): PlaceName {
  return actPlan(run.act).places.fight;
}

/** Where the fight of this step is. Elites and the boss wait in their own place. */
function fightPlaceOf(run: Run): PlaceName {
  const { places } = actPlan(run.act);
  return currentStop(run)?.place === "fight" ? places.fight : places.elite;
}

function castOf({ hero, usage }: Run): Cast {
  return { hero: slimeLook(hero.level, usage) };
}

function showPath(run: Run, news: readonly string[] = [], gained = 0): void {
  save(run, { at: "done" });
  showLog(news);
  show(pathView(run, gained, (index) => showStop(travel(run, index))));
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
        eventView(
          placeOf(run),
          castOf(run),
          event,
          run.hero,
          experienceBar(run),
          (choice) => {
            const result = rollResult(choice, Math.random);
            const after = applyResult(run, result);
            const news = whatChanged(run, after);
            story.push(stopLine(run, `${event.title}, ${choice.label}`, news));
            if (result.training) {
              save(after, { at: "training" });
              showTraining(after, news);
            } else continueRun(after, news, after.experience - run.experience);
          },
        ),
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
    restView(placeOf(run), castOf(run), run.hero, {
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
  showLog([]);
  show(
    trainingView(placeOf(run), run.hero, news, {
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
    keepView(
      fightPlaceOf(run),
      ENEMIES[stop.enemy].name,
      run.hero,
      collection,
      isWon,
      {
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
      },
    ),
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
    actView(next.act, plan, castOf(next), () => {
      story.push(`Act ${next.act}: ${plan.name}, with full health.`);
      showPath(next);
    }),
  );
}

/** Whether the last boss is beaten, once the fight at this stop is won. */
function isRunWon(run: Run): boolean {
  return currentStop(run)?.place === "boss" && run.act === LAST_ACT;
}

/** Lets the loser fall before the game goes on. A key or a click skips the rest. */
function showLastBlow(
  fight: Fight,
  picture: FightPicture | undefined,
  experience: HTMLElement,
  onDone: () => void,
): void {
  // Loading the page now must not bring back a hero who has fallen. A won fight is
  // still saved as it was before the last action, so that nothing is lost.
  if (fight.outcome === "lost") forgetRun();
  showLog(fight.log);
  if (picture) scene.update(picture, fight.happenings);
  const nothing = () => {};
  const view = fightView(fight, scene.element, experience, {
    onUse: nothing,
    onEndTurn: nothing,
  });
  show(view);
  log.scrollTop = log.scrollHeight;
  const beats = beatsOf(fight.happenings);
  playHealth(view, beats);

  const finish = () => {
    clearTimeout(timer);
    document.removeEventListener("keydown", skip, { capture: true });
    onDone();
  };
  const skip = (event: KeyboardEvent) => {
    // Keys like Alt+Enter belong to the browser or the computer.
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const isEnter = event.key === "Enter" || event.key === " ";
    if (!isEnter && skillOfKey(event) === undefined) return;
    // The key must not also press a button of the next screen.
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) finish();
  };
  const timer = setTimeout(finish, lastBlowSeconds(beats) * 1000);
  document.addEventListener("keydown", skip, { capture: true });
  view.addEventListener("click", finish);
}

function showFight(
  run: Run,
  fight: Fight,
  actions: readonly Action[] = [],
  /** What to play. Left out if the player did nothing yet, as after loading a run. */
  happenings?: readonly Happening[],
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
  wakeAi();
  const stop = currentStop(run);
  const picture: FightPicture | undefined =
    stop && "enemy" in stop
      ? {
          place: fightPlaceOf(run),
          enemy: stop.enemy,
          hero: slimeLook(run.hero.level, run.usage),
        }
      : undefined;
  if (picture) scene.update(picture, happenings);
  const offered = stop ? EXPERIENCE[stop.place] : 0;
  const act = (next: Fight, action: Action) => {
    const goOn = () =>
      showFight(run, next, [...actions, action], next.happenings);
    if (next.outcome === "fighting") goOn();
    else showLastBlow(next, picture, experienceBar(run, { offered }), goOn);
  };
  const view = fightView(
    fight,
    scene.element,
    experienceBar(run, { offered }),
    {
      onUse: (index) => act(useSkill(fight, index), index),
      onEndTurn: () => act(endTurn(fight), "end"),
    },
  );
  show(view);
  playHealth(view, beatsOf(happenings ?? []));
  // In the small box of a fight, the newest lines are the ones to see.
  log.scrollTop = log.scrollHeight;
}

/** Reports a failed answer, and keeps the run waiting while the AI is gone. */
function rescue<Goal extends string>(
  level: number,
  titles: Readonly<Record<Goal, string>>,
  place: (panel: HTMLElement) => void,
  /** False once the player moved on, because this may then be another run. */
  isWanted: () => boolean = () => true,
): Rescue<Goal> {
  return {
    onFailure: ({ goal, problem, timing }) => {
      if (!isWanted()) return;
      timedSkills.push({
        ...timing,
        name: titles[goal],
        level,
        isGear: goal in GEAR_TITLES,
        used: false,
        problem,
      });
    },
    waitForPlayer: (problem) =>
      new Promise((resolve) => {
        const text = `${problem} Your run waits here until it works.`;
        const goOn = () => {
          place(create("p", "", "The AI is back, and goes on…"));
          resolve();
        };
        place(connectView({ label: "Try again", text }, goOn));
      }),
  };
}

/** Remembers how long the AI took for each piece, for the report. */
function timeGear(forged: readonly ForgedGear[], level: number): void {
  for (const { gear, timing } of forged) {
    if (!timing) continue;
    timedSkills.push({
      ...timing,
      name: gear.name,
      level,
      isGear: true,
      used: true,
    });
  }
}

/** The beaten monster had a core, and the slime consumes one of its two forms. */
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
      wakingView(
        name,
        create(
          "p",
          "",
          "The AI looks at how you fought, and wakes the essence inside the core…",
        ),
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
      ollamaModel,
      Math.random,
      rescue(hero.level, GEAR_TITLES, (panel) => show(wakingView(name, panel))),
    );
    timeGear(made, hero.level);
    save(run, { at: "drop", forged: made });
  }
  const forged = made;
  show(
    dropView(
      name,
      hero.level,
      hero.gear,
      forged,
      knownSkillsButton(hero.skills, hero.level),
      (gear) => {
        story.push(gearLine(forged, gear, hero.level));
        showLog([]);
        const after = swallow(run, gear);
        save(after, { at: "done" });
        show(
          eatingView(gear, slimeLook(hero.level, run.usage), hero.level, () =>
            continueRun(after, news, gained),
          ),
        );
      },
    ),
  );
}

async function showLevelUp(
  run: Run,
  news: readonly string[],
  offers?: Offers,
): Promise<void> {
  showLog(news);
  const level = run.hero.level + 1;
  const title = paintedTitle(`You reach level ${level}!`);
  const wished: Skill[] = [...(offers?.wished ?? [])];
  let choices: readonly Choice[] = offers?.choices ?? [];
  let isFinished = false;
  const fusions: Fusion[] = [...(offers?.fusions ?? [])];
  const goOn = (after: Run, taken?: Skill, forgotten?: Skill): void => {
    isFinished = true;
    const named = fusions.map(({ pair, skill }) => ({
      parts: pair.map((index) => run.hero.skills[index]?.name ?? ""),
      skill,
    }));
    story.push(
      levelUpLine(level, { choices, taken, forgotten, wished, fusions: named }),
    );
    continueRun(after, []);
  };
  const finish = (skill?: Skill, replaced?: number): void => {
    const forgotten =
      replaced === undefined ? undefined : run.hero.skills[replaced];
    goOn(levelUp(run, skill, replaced), skill, forgotten);
  };
  const isFull = run.hero.skills.length >= MAX_SKILLS;
  const area = create("div", "");
  const showNote = (content: HTMLElement): void =>
    area.replaceChildren(paintedNote(content, 15_000));
  showNote(create("p", "", "The AI is designing your choices…"));
  const choose = (skill: Skill): void => {
    if (!isFull) {
      finish(skill);
      return;
    }
    show(
      replaceView(
        skill,
        run.hero.skills,
        level,
        (index) => canReplace(run, index, skill),
        (index) => finish(skill, index),
        showAll,
      ),
    );
  };
  const saveOffers = () =>
    save(run, { at: "done", offers: { choices, wished, fusions } });
  let offersReady = (): void => {};
  const offered = new Promise<void>((resolve) => {
    offersReady = resolve;
  });
  const lastFight = story.findLast((line) =>
    /^[\d.]+ (Fight|Elite|Boss)/.test(line),
  );
  const lookUp = () => knownSkillsButton(run.hero.skills, level);
  const wishes = wishPanel(level, {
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
    lookUp: lookUp(),
  });
  const fusing = hasFusion(run)
    ? fusionPanels(run.hero.skills, level, {
        problemWith: (pair) => fusionProblem(run, pair),
        // It doesn't wait for the offers. If the AI needs help with those, the player
        // wouldn't see it from here.
        onFuse: (pair, made, onMade) => {
          const request = fusionRequest(run, pair);
          if (!request) throw new RangeError("There is no such pair");
          return fuseAllWays(request, ollamaModel, {
            made,
            onMade: (skill, timing) => {
              if (timing) {
                timedSkills.push({
                  ...timing,
                  name: skill.name,
                  level,
                  used: true,
                });
              }
              fusions.push({ pair, skill });
              saveOffers();
              onMade(skill);
            },
            onFailure: ({ problem, timing }) => {
              if (isFinished) return;
              const name = "Fusion";
              timedSkills.push({
                ...timing,
                name,
                level,
                used: false,
                problem,
              });
            },
            // The player can move on, and then this may already be another run.
            isWanted: () => !isFinished,
          });
        },
        onChoose: ({ pair, skill }) => goOn(fuse(run, pair, skill), skill),
        onBack: () => showAll(),
        made: fusions,
      })
    : undefined;
  // The screen stays while the offers arrive, so a wish can be typed meanwhile.
  const everything = () => [
    ...paintedGearRow(run.hero.gear, level),
    ...(fusing ? [fusionInvite(() => show(levelUpPage(...fusing)))] : []),
    wishes,
    area,
    // The offers can be a long way below the first button.
    signs(lookUp()),
  ];
  const showAll = (): void => show(levelUpPage(title, ...everything()));
  // The slime has the screen to itself first, while the offers are being made.
  const { element: slime, finished } = levelUpMoment(run.hero, run.usage);
  const skip = button("Skip", () => slime.click());
  const scene = create("div", "slide", slime);
  const skipping = signs(skip);
  skipping.classList.add("skip");
  show(levelUpPage(title, scene, skipping));
  void finished.then(() => {
    const hadFocus = document.activeElement === skip;
    skipping.replaceWith(...everything());
    slideAway(scene);
    if (!hadFocus) return;
    title.tabIndex = -1;
    title.focus();
  });
  // A fusion can be saved before the offers are there.
  if (choices.length === 0) {
    choices = await levelUpChoices(
      run,
      ollamaModel,
      Math.random,
      rescue(level, CHOICE_TITLES, showNote, () => !isFinished),
      () => !isFinished,
    );
    // The player already took a fusion, so the run went on.
    if (isFinished) return;
    for (const { made } of choices) {
      const { skill, timing } = made;
      if (timing) {
        timedSkills.push({ ...timing, name: skill.name, level, used: true });
      }
    }
    saveOffers();
  }
  area.replaceChildren(
    ...offersView(
      choices,
      level,
      choose,
      isFull,
      isFull || fusing ? () => finish() : undefined,
    ),
  );
  offersReady();
}

function showEnd(run: Run, fight: Fight): void {
  forgetRun();
  const report = runReport({
    run,
    fight,
    timedSkills,
    story,
    // Set when the game is published.
    version: import.meta.env.VITE_VERSION ?? "local",
  });
  const stop = currentStop(run);
  // Whoever won the last fight stands there.
  const isLost = fight.outcome === "lost" && stop && "enemy" in stop;
  show(
    endView(
      fightPlaceOf(run),
      isLost ? { enemy: stop.enemy } : castOf(run),
      run,
      fight,
      loadCollection().places,
      report,
      showStart,
    ),
  );
}

show(
  ...landingView(wasConnected(), () => {
    showStart();
    // The button to get here is far down the page.
    window.scrollTo(0, 0);
  }),
);
