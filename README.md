# Wildclass

A turn-based RPG where AI learns your style and offers new skills built around it. The design is in progress. So far you can play a short run: five fights, with a choice of three skills after each win.

    npm install
    npm run dev      # play locally
    npm run check    # lint, types, tests and build

Every pull request runs the checks. Merging to `main` publishes the game to GitHub Pages.

## How AI skills work

1. `src/fight.ts` plays the fights and records which skills were ready and used each turn.
2. `src/usage.ts` turns that into a score for each type, and `src/levelUp.ts` picks the types for each level-up choice.
3. `src/direction.ts` lists the shapes and effects that fit those types, and `src/ideas.ts` picks what the skill is about, such as an ice trap or an echo.
4. `src/ollama.ts` asks a model running on the player's own computer, through [Ollama](https://ollama.com), to design a skill within them.
5. `src/skill.ts` checks the answer, and `src/balance.ts` sets all the numbers. The AI never sets them.
6. `src/skillMaker.ts` uses a hand-made skill from `src/handmade.ts` when there is no model or the answer is bad.

Players set up the AI from the game's "Set up AI" page. For local development, install Ollama and run `ollama pull qwen3.5:4b`. Ollama allows pages on `localhost` by default.

## Independent review

`reviewer/` asks Google's Gemini to review every new pull request, and `.github/workflows/review.yml` runs it. The reviewer sees the code but not the pull request's description, and it is told to assume the author is not very good. It only comments, so it never blocks a merge.

- It needs a free [Gemini API key](https://aistudio.google.com/apikey) saved as the repository secret `GEMINI_API_KEY`. Leave billing off for that key's project, so that reaching the free limit stops the review instead of costing money.
- When a model is overloaded or its free daily limit is used up, the next one in `GEMINI_MODELS` takes over. Each has its own limit of about 20 requests a day.
- When every model fails, the reviewer goes round again after 1 minute and after 20 more minutes.
- To review a pull request again after pushing fixes, re-run its "Independent review" check. To review an older or merged one, run the "Independent review" workflow by hand with its number.
- Pull requests from forks are only reviewed by hand, because GitHub doesn't give them the key.

`.claude/agents/critical-reviewer.md` is a second, deeper reviewer for big changes. In Claude Code, ask for a review with the critical-reviewer agent. It starts without any context, and unlike Gemini it runs the code to prove what it reports. It uses the normal limits of a Claude subscription, so keep usage credits off and save it for big pull requests.
