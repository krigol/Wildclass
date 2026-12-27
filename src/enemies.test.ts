import { expect, it } from "vitest";
import { actPlan } from "./acts";
import { ENEMIES, type EnemyId, type EnemyKind, enemyAt } from "./enemies";

const { growth } = actPlan(1);

it("keeps enemies as written in the first step", () => {
  for (const id of Object.keys(ENEMIES) as EnemyId[]) {
    expect(enemyAt(id, 1, growth)).toEqual(ENEMIES[id]);
  }
});

it("makes enemies stronger with every step, but not their number of hits", () => {
  const witch: EnemyKind = ENEMIES.witch;
  const [early, late] = [
    enemyAt("witch", 2, growth),
    enemyAt("witch", 8, growth),
  ];
  expect(late.health).toBeGreaterThan(early.health);
  // Shields have to keep up with the hero, so they grow as fast as health.
  const tougher = late.health / witch.health;
  expect(late.moves[2]?.shield).toBe(Math.round(8 * tougher));
  late.moves.forEach((move, index) => {
    expect(move.damage).toBeGreaterThan(early.moves[index]?.damage ?? 0);
    expect(move.hits).toBe(witch.moves[index]?.hits);
  });
});

it("makes every trick grow with the steps", () => {
  const [toad, tree, boar] = (["toad", "tree", "boar"] as const).map(
    (id): readonly [EnemyKind, EnemyKind] => [
      enemyAt(id, 1, growth),
      enemyAt(id, 8, growth),
    ],
  );
  expect(toad?.[1].moves[1]?.ailment?.amount).toBeGreaterThan(
    toad?.[0].moves[1]?.ailment?.amount ?? 0,
  );
  expect(tree?.[1].moves[1]?.heals).toBeGreaterThan(
    tree?.[0].moves[1]?.heals ?? 0,
  );
  expect(boar?.[1].moves[1]?.grows).toBeGreaterThan(
    boar?.[0].moves[1]?.grows ?? 0,
  );
});

it("gives the enemies of later acts more rage and a second phase that grows", () => {
  const mines = actPlan(2).growth;
  const early: EnemyKind = enemyAt("wyrm", 1, mines);
  const late: EnemyKind = enemyAt("wyrm", 8, mines);
  expect(early.rage).toBe(mines.rage);
  expect(enemyAt("reeve", 10, growth)).not.toHaveProperty("rage");
  expect(early.secondPhase?.moves).toEqual(ENEMIES.wyrm.secondPhase.moves);
  late.secondPhase?.moves.forEach((move, index) => {
    const before = early.secondPhase?.moves[index];
    expect(move.damage + move.shield).toBeGreaterThan(
      (before?.damage ?? 0) + (before?.shield ?? 0),
    );
  });
});
