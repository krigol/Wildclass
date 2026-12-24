export const ACTIONS = ["strike", "frost", "guard"] as const;
export type Action = (typeof ACTIONS)[number];

/** How often the player used each action. */
export type Style = Readonly<Record<Action, number>>;

export const NEW_STYLE: Style = { strike: 0, frost: 0, guard: 0 };

export function recordAction(style: Style, action: Action): Style {
  return { ...style, [action]: style[action] + 1 };
}

export function actionCount(style: Style): number {
  return ACTIONS.reduce((sum, action) => sum + style[action], 0);
}

/** The most used action. Ties go to the one listed first. */
export function favouriteAction(style: Style): Action {
  return ACTIONS.reduce((best, action) =>
    style[action] > style[best] ? action : best,
  );
}
