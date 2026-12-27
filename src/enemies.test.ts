import { expect, it } from "vitest";
import { ENEMIES, type EnemyId, type EnemyKind, enemyAt } from "./enemies";

it("keeps enemies as written in the first step", () => {
  for (const id of Object.keys(ENEMIES) as EnemyId[]) {
    expect(enemyAt(id, 1)).toEqual(ENEMIES[id]);
  }
});

it("makes enemies stronger with every step, but not their number of hits", () => {
  const witch: EnemyKind = ENEMIES.witch;
  const [early, late] = [enemyAt("witch", 2), enemyAt("witch", 8)];
  expect(late.health).toBeGreaterThan(early.health);
  // Shields have to keep up with the hero, so they grow as fast as health.
  const growth = late.health / witch.health;
  expect(late.moves[2]?.shield).toBe(Math.round(8 * growth));
  late.moves.forEach((move, index) => {
    expect(move.damage).toBeGreaterThan(early.moves[index]?.damage ?? 0);
    expect(move.hits).toBe(witch.moves[index]?.hits);
  });
});

it("makes every trick grow with the steps", () => {
  const [toad, tree, boar] = (["toad", "tree", "boar"] as const).map(
    (id): readonly [EnemyKind, EnemyKind] => [enemyAt(id, 1), enemyAt(id, 8)],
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
