import { capitalise } from "./describe";
import type { EnemyMove } from "./enemies";
import {
  AILMENT_TURNS,
  type Fight,
  nextMove,
  SAP_SHARE,
  SAP_TURNS,
} from "./fight";

/** What the move does, so that every trick can be seen coming. */
export function describeMove(move: EnemyMove): string {
  const { damage, hits = 1, shield, heals, drains, saps, grows } = move;
  const { ailment, tires = 0, seals, pierces } = move;
  // These need an attack that takes health, so a weakened one can lose them.
  const through = [
    ...(ailment
      ? [
          `${ailment.name} for ${ailment.amount} a turn over ${AILMENT_TURNS} turns`,
        ]
      : []),
    ...(tires > 0 ? [`you have ${tires} less energy next turn`] : []),
    ...(seals ? ["your last skill is sealed for a turn"] : []),
  ];
  const isStopped = damage <= 0 && (drains || through.length > 0);
  const parts = [
    ...(damage > 0
      ? [`${damage} damage${hits > 1 ? `, ${hits} times` : ""}`]
      : []),
    ...(isStopped ? ["no damage"] : []),
    ...(pierces && damage > 0 ? ["ignores your shield"] : []),
    ...(drains && !isStopped ? ["heals by the health you lose"] : []),
    ...(through.length > 0 && !isStopped
      ? [
          `${through.join(" and ")}${pierces ? "" : " if it gets through your shield"}`,
        ]
      : []),
    ...(saps
      ? [
          `your attacks deal ${Math.round(SAP_SHARE * 100)}% less for ${SAP_TURNS} turns`,
        ]
      : []),
    ...(shield > 0 ? [`gains ${shield} shield`] : []),
    ...(heals ? [`recovers ${heals} health`] : []),
    ...(grows ? [`hits ${grows} harder from then on`] : []),
  ];
  return parts.join(", ") || "no damage";
}

export function describePlan(fight: Fight): string {
  const move = nextMove(fight);
  return fight.enemy.frozen
    ? `Frozen: it will skip ${move.name}.`
    : `Next move: ${move.name} (${describeMove(move)})`;
}

/** What the enemy did to the hero that still lasts. */
export function describeTroubles({ ailments, sappedTurns }: Fight): string[] {
  const names = [...new Set(ailments.map(({ name }) => name))];
  return [
    ...names.map((name) => {
      const amount = ailments
        .filter((ailment) => ailment.name === name)
        .reduce((sum, ailment) => sum + ailment.amount, 0);
      return `${capitalise(name)} takes ${amount} a turn`;
    }),
    ...(sappedTurns > 0
      ? [
          `Attacks ${Math.round(SAP_SHARE * 100)}% weaker for ${sappedTurns} ${sappedTurns === 1 ? "turn" : "turns"}`,
        ]
      : []),
  ];
}
