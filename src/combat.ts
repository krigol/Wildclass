export interface Fighter {
  readonly name: string;
  readonly health: number;
}

/** Returns the fighter after taking damage. Health never drops below zero. */
export function takeDamage(fighter: Fighter, amount: number): Fighter {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError(`Damage must be zero or more, got ${amount}`);
  }
  return { ...fighter, health: Math.max(0, fighter.health - amount) };
}
