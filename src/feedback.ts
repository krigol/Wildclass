import { capitalise, describeCooldown, describeSkill } from "./describe";
import type { Fight } from "./fight";
import { describeGear } from "./gear";
import type { Run } from "./run";
import { type TimedSkill, timingReport } from "./timing";

/** A Google Form in the owner's account. Players don't need an account for it. */
const FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSdDcqK1K8HABe2cck6BHETfwS_boOgMhnDg_tVGfqaIQpxT9w/viewform";
/** The form's question that holds the run. Deleting that question breaks this. */
const RUN_FIELD = "entry.1426187698";
/** Google refuses longer addresses. 7,500 characters worked and 10,000 didn't. */
export const MAX_URL_LENGTH = 7500;
const CUT = "The rest didn't fit in the link.";

export interface FinishedRun {
  readonly run: Run;
  /** The fight that ended the run. */
  readonly fight: Fight;
  /** Whether the AI was ready when the run ended. */
  readonly aiReady: boolean;
  /** Every skill the AI was asked for in this run. */
  readonly timedSkills: readonly TimedSkill[];
  /** What happened, one line for each stop and level-up. */
  readonly story: readonly string[];
  readonly version: string;
}

function describeResult({ run, fight }: FinishedRun): string {
  const enemy = fight.enemy.kind.name;
  if (fight.outcome === "won") {
    return `Won against ${enemy} with ${fight.health} health left`;
  }
  return `Lost to ${enemy} in act ${run.act}, step ${run.route.length} of ${run.path.length}, with ${fight.enemy.health} enemy health left`;
}

function describeAi({ aiReady, timedSkills }: FinishedRun): string {
  if (timedSkills.length === 0) {
    return aiReady ? "connected, but not asked for a skill" : "not used";
  }
  const usable = timedSkills.filter(({ used }) => used).length;
  return `${usable} of ${timedSkills.length} answers were usable`;
}

/**
 * Everything worth knowing about the run. The most important lines come first,
 * because a link that is too long loses its last ones.
 */
export function runReport(finished: FinishedRun): string[] {
  const { hero } = finished.run;
  return [
    `Result: ${describeResult(finished)}`,
    `Version: ${finished.version}`,
    `Level: ${hero.level}`,
    `AI: ${describeAi(finished)}`,
    ...hero.skills.map((skill) => {
      const about = [
        skill.types.map(capitalise).join(" + "),
        `${skill.cost} energy`,
        describeCooldown(skill),
        ...(skill.byAi ? ["by AI"] : []),
        ...(skill.trained ? ["trained"] : []),
      ];
      return `Skill: ${skill.name} (${about.join(", ")}): ${describeSkill(skill, hero.level).join(". ")}`;
    }),
    ...hero.gear.map(
      (piece) =>
        `Core: ${piece.name} (${piece.types.map(capitalise).join(" + ")}${piece.byAi ? ", by AI" : ""}): ${describeGear(piece, hero.level).join(". ")}`,
    ),
    ...finished.story,
    ...timingReport(finished.timedSkills),
  ];
}

/**
 * Commas and colons are fine in an address, and leaving them saves space. AI text
 * can hold half an emoji, which encodeURIComponent would throw on.
 */
function encode(text: string): string {
  return encodeURIComponent(text.replace(/\p{Surrogate}/gu, "\ufffd"))
    .replaceAll("%20", "+")
    .replaceAll("%2C", ",")
    .replaceAll("%3A", ":");
}

/** The form's address, with the run already filled in. */
export function feedbackUrl(report: readonly string[]): string {
  const urlFor = (lines: readonly string[]) =>
    `${FORM_URL}?usp=pp_url&${RUN_FIELD}=${encode(lines.join("\n"))}`;
  let url = urlFor(report);
  for (let kept = report.length - 1; url.length > MAX_URL_LENGTH; kept--) {
    url = urlFor([...report.slice(0, kept), CUT]);
  }
  return url;
}
