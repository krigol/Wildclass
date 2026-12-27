import { capitalise, describeSkill } from "./describe";
import type { Fight } from "./fight";
import type { ForgedGear } from "./forge";
import { describeGear, type Gear } from "./gear";
import { type Choice, currentStop, type Run, type StartingPick } from "./run";
import type { Skill } from "./skill";

/** Saved skills make a run easier, so the report has to show them. */
export function startLine(run: Run, picks: readonly StartingPick[]): string {
  const names = run.hero.skills.map((skill) =>
    picks.includes(skill) ? `${skill.name} (saved)` : skill.name,
  );
  return `Start: ${names.join(", ")}.`;
}

/** One line for each fight, with what the player used in it. */
export function fightLine(run: Run, fight: Fight): string {
  const uses = new Map<string, number>();
  for (const { name } of fight.turns.flatMap(({ used }) => used)) {
    uses.set(name, (uses.get(name) ?? 0) + 1);
  }
  const used = [...uses].map(([name, times]) => `${name} ${times}`);
  const enemy = fight.enemy.kind.name;
  const result =
    fight.outcome === "won"
      ? `won in turn ${fight.turn}`
      : `lost in turn ${fight.turn}, enemy had ${fight.enemy.health} left`;
  return stopLine(
    run,
    `${enemy}, ${result}, health ${run.hero.health} to ${fight.health}. Used ${used.join(", ") || "nothing"}`,
  );
}

/** What the player did at a stop, and what came of it. */
export function stopLine(
  run: Run,
  what: string,
  changes: readonly string[] = [],
): string {
  const place = capitalise(currentStop(run)?.place ?? "start");
  return [`${run.act}.${run.route.length} ${place}: ${what}.`, ...changes].join(
    " ",
  );
}

function describePiece(gear: Gear, level: number): string {
  const types = gear.types.map(capitalise).join("/");
  return `${gear.name} (${types}${gear.byAi ? ", by AI" : ""}): ${describeGear(gear, level).join(". ")}`;
}

/** Both pieces, because the one left behind shows what the AI came up with too. */
export function gearLine(
  forged: readonly ForgedGear[],
  taken: Gear,
  level: number,
): string {
  const others = forged.filter(({ gear }) => gear !== taken);
  return [
    `Gear: swallowed ${describePiece(taken, level)}`,
    ...others.map(({ gear }) => `Left ${describePiece(gear, level)}`),
  ].join(". ");
}

function describeOffer({ kind, made: { skill } }: Choice): string {
  const types = skill.types.map(capitalise).join("/");
  return `${kind} ${skill.name} (${types}${skill.byAi ? ", by AI" : ""})`;
}

/** Wishes show whether the AI understood what the player wanted. */
function describeWish(skill: Skill): string {
  const types = skill.types.map(capitalise).join("/");
  return `. Wished "${skill.wish}", got ${skill.name} (${types}): ${describeSkill(skill, 1).join(". ")}`;
}

/** What was offered matters as much as what was taken. */
export function levelUpLine(
  level: number,
  choices: readonly Choice[],
  taken?: Skill,
  forgotten?: Skill,
  wished: readonly Skill[] = [],
): string {
  const result = taken ? `took ${taken.name}` : "took nothing";
  const swap = forgotten ? `, forgot ${forgotten.name}` : "";
  return `Level ${level}: ${result}${swap}. Offered ${choices.map(describeOffer).join(", ")}${wished.map(describeWish).join("")}`;
}
