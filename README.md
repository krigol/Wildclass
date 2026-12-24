# Wildclass

A turn-based RPG where AI learns your style and offers new skills built around it. The design is in progress. So far you can fight a training dummy and get one skill based on how you fought.

    npm install
    npm run dev      # play locally
    npm run check    # lint, types, tests and build

Every pull request runs the checks. Merging to `main` publishes the game to GitHub Pages.

## How AI skills work

1. `src/style.ts` counts how the player fights.
2. `src/ollama.ts` asks a model running on the player's own computer, through [Ollama](https://ollama.com), for a skill.
3. `src/direction.ts` decides which type, shapes and effects fit that style, and `src/skill.ts` checks the answer and sets all the numbers. The AI never sets them.
4. `src/skillMaker.ts` uses a hand-made skill when there is no model or the answer is bad.

Players set up the AI from the game's "Set up AI" page. For local development, install Ollama and run `ollama pull qwen3.5:4b`. Ollama allows pages on `localhost` by default.

## Independent review

`reviewer/` asks Google's Gemini to review every new pull request, and `.github/workflows/review.yml` runs it. The reviewer sees the code but not the pull request's description, and it is told to assume the author is not very good. It only comments, so it never blocks a merge.

- It needs a free [Gemini API key](https://aistudio.google.com/apikey) saved as the repository secret `GEMINI_API_KEY`. Leave billing off for that key's project, so that reaching the free limit stops the review instead of costing money.
- To review a pull request again after pushing fixes, re-run its "Independent review" check.
- Pull requests from forks are skipped, because GitHub doesn't give them the key.
