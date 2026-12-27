# Working on this repository

## Everything stays free

- Do not add a paid service, a trial that turns into billing, or anything that needs a payment card.
- Use only standard GitHub-hosted runners.
- Check a service's current free limits before adding it, and stop with a clear message when a limit is reached.

## Workflow

- Never push to `main` directly. Work on a branch and open a pull request.
- Keep each pull request to one change, and explain what changed and why in plain language.
- Run `npm run check` before pushing. It runs the same checks as CI.
- Fix the cause of a failing check. Do not skip or weaken a test to make it pass.
- Merge a pull request only after at least one review, by Claude or Gemini, has finished on it and found it safe to merge. A review that is missing, still running, stopped or posted nothing does not count. If a review says it isn't safe, fix what it found and get a new review.

## Code

- Game rules and numbers live in plain TypeScript with tests. AI may propose content, and code validates it.
- Never commit API keys or put them in browser code. Everything in the built game is public.
- Reach the AI model through one small interface. Tests use a fake model, because CI has no real one.
- The game needs a model and has no mode without one. When none is reachable, it must still load, lead the player to the setup page, and never lose a run.
