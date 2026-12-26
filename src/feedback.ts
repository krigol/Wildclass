import { capitalise, describeSkill } from "./describe";
import type { Fight } from "./fight";
import type { Run } from "./run";
import type { Skill } from "./skill";
import type { TimedSkill } from "./timing";

/** A Google Form in the owner's account. Players don't need an account for it. */
const FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSf1RA0of94iJAnnN1ZFvbtDnyeZZuUFNjp9A3xJKjQTF6Wfug/viewform";
/** The form's question that holds the run. Deleting that question breaks this. */
const RUN_FIELD = "entry.92291061";

export interface FinishedRun {
  readonly run: Run;
  /** The fight that ended the run. */
  readonly fight: Fight;
  /** Whether the AI was ready when the run ended. */
  readonly aiReady: boolean;
  /** Every skill the AI was asked for in this run. */
  readonly timedSkills: readonly TimedSkill[];
  readonly version: string;
}

function describeResult({ run, fight }: FinishedRun): string {
  const enemy = fight.enemy.kind.name;
  if (fight.outcome === "won") {
    return `Won against ${enemy} with ${fight.health} health left`;
  }
  return `Lost to ${enemy} in step ${run.route.length} of ${run.path.length}, with ${fight.enemy.health} enemy health left`;
}

function describeAi({ aiReady, timedSkills }: FinishedRun): string {
  if (timedSkills.length === 0) {
    return aiReady ? "connected, but not asked for a skill" : "not used";
  }
  const usable = timedSkills.filter(({ used }) => used).length;
  return `${usable} of ${timedSkills.length} answers were usable`;
}

/** Plain lines about the run, for the form's last question. */
export function runReport(finished: FinishedRun): string {
  const { run, timedSkills, version } = finished;
  const { hero, path, route } = run;
  const places = route.map(({ step, index }) => path[step]?.[index]?.place);
  const isFromAi = (skill: Skill) =>
    timedSkills.some(({ name, used }) => used && name === skill.name);
  return [
    `Result: ${describeResult(finished)}`,
    `Level: ${hero.level}`,
    `Path: ${places.join(", ")}`,
    `AI: ${describeAi(finished)}`,
    ...hero.skills.map((skill) => {
      const about = [
        skill.types.map(capitalise).join(" + "),
        ...(isFromAi(skill) ? ["by AI"] : []),
        ...(skill.trained ? ["trained"] : []),
      ];
      return `Skill: ${skill.name} (${about.join(", ")}): ${describeSkill(skill, hero.level).join(". ")}`;
    }),
    `Version: ${version}`,
  ].join("\n");
}

/** The form's address, with the run already filled in. */
export function feedbackUrl(finished: FinishedRun): string {
  const url = new URL(FORM_URL);
  url.searchParams.set("usp", "pp_url");
  url.searchParams.set(RUN_FIELD, runReport(finished));
  return url.href;
}
