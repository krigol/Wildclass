# Wildclass

A turn-based RPG where AI learns your style and offers new skills built around it. The design is in progress. So far you can fight a training dummy and get one skill based on how you fought.

    npm install
    npm run dev      # play locally
    npm run check    # lint, types, tests and build

Every pull request runs the checks. Merging to `main` publishes the game to GitHub Pages.

## How AI skills work

1. `src/style.ts` counts how the player fights.
2. `src/ollama.ts` asks a model running on the player's own computer, through [Ollama](https://ollama.com), for a skill.
3. `src/skill.ts` checks the answer and sets all the numbers from a power budget. The AI never sets them.
4. `src/skillMaker.ts` uses a hand-made skill when there is no model or the answer is bad.

Players set up the AI from the game's "Set up AI" page. For local development, install Ollama and run `ollama pull qwen3.5:4b`. Ollama allows pages on `localhost` by default.
