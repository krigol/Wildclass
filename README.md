# Wildclass

A turn-based RPG where AI learns your style and offers new skills built around it. The design is in progress. A run has three acts. Each one is a branching path of fights, elites, rests and events, up to a boss, with its own monsters and tricks. At each level-up you wish for a skill in your own words, or choose one of three offers. Later you can also fuse two skills into one. Powerful monsters have a core, which your slime consumes for good.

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
6. `src/skillMaker.ts` asks again when the answer is bad.

Some offers have no cooldown and cost 1 energy, so they can be used several times a turn, for about 23% less power than other skills of that cost. `src/run.ts` puts one among the offers at every second level, and at any level where the hero has an effect like "each time you use another Fire skill" that it would set off. They are always attacks, and can take the place of the last basic attack. Effects that would lock the enemy or grow without end, such as a freeze, work at most every other turn.

A cooldown counts the turns from one use to the next: 0 is again in the same turn, 1 is once per turn, 2 is every other turn. Skills normally have 2, or 3 if they cost 3 energy. `src/balance.ts` sets this and the power for each turn more or less.

Using a skill again adds half to what it does for the rest of the fight, for up to three uses. `src/balance.ts` sets this. `src/activeSkills.ts` lists what the used skills still do, with the exact numbers of that moment, for the hero's side of the fight screen.

The game can't be played without a model. `src/landingView.ts` comes before the start screen, welcomes new players and leads them through the setup. If the model stops during a run, or gives several bad answers in a row, `src/askModel.ts` lets the run wait until the player tries again. Tests and simulations use `src/fakeModel.ts`.

### Wishes

At a level-up the player can also describe the skill they want, and gets three tries.

1. `src/wishView.ts` shows the wish field and the skills it brings. `src/knownSkillsView.ts` lets the player look up the skills of the run meanwhile.
2. `src/terms.ts` asks the model whether the wish names a cost or a cooldown, or says that the skill works only once. Those are fixed. A cooldown is 4 at most, and only if the wish asks for a long one. Words about a cost or a cooldown at the start or the end of the wish are left out of the next step, because "big cooldown" led a small model to add effects that have to do with waiting.
3. `src/wish.ts` asks the model to turn the wish into effects, triggers and boosts from the game's own list. Code gives it no types or ideas to start from. The model can only answer with combinations that work in the game, so code never has to swap one for another.
4. The same file checks the answer, adds what the wish relies on, such as the ice that has to break, adds a type that an effect needs, such as frost for a freeze, and sets a fair price. A strong wish costs more energy or works once per fight. If the player asked for a cost or a cooldown, the strength is balanced around it instead.
5. A skill is always worth its cost. If the wish is too weak for it, the cost goes down as long as nothing gets weaker. If that isn't enough, or the player asked for that cost, the skill gets one more simple effect. The model picks one that suits the wish, and code uses damage instead if that one can't take all the power.

The small model misreads some wishes, and a wish for something outside the list becomes the nearest effect in it. The card always shows what the skill really does.

### Fusion

Once every skill place was taken, a level-up can also fuse two skills into one. The player picks the two and gets three options: both skills added up, and two new skills by the AI. The result needs only one place, so there is room for a new skill at the next level.

1. `src/fusionView.ts` shows the skills to pick from, and the options for the picked two above them. A pair keeps its options for the whole level-up.
2. `src/fusion.ts` adds the two skills up into the first option, with all effects of both and higher numbers. This needs no AI.
3. For the other two, the same file works out what each skill could set off or strengthen in the other, and asks the model to pick one of those links and build a skill around it. A link is something that neither skill did before, such as a shield that bites whoever hits it. It can also wait for the hero's other attacks or skills, because a skill never sets off its own. There are no recipes. The second version has to use another link than the first.
4. The same file refuses an answer that only adds the two skills up, loses one of them, or brings in something that neither had. The model is then asked again.
5. A fused skill has at least 1.5 times the usual power for its cost, and 2 times if one of the two was fused already. The numbers of the first option are always at least 1.2 times what they were, and the versions by the AI keep up with it, to at most 2.5 times the usual power. The most that one skill may have of an effect still counts, so two very strong skills can gain less. A fused skill is trained if one of the two was.

A hero always keeps a basic attack, so the last one can't be fused.

### Monster cores

Every elite, the bosses of the first two acts and one normal fight in each act have a monster core, and the slime consumes it in one of two forms. In Act 1, that is the first normal fight without a level-up, so the two don't come at once. Every route has one. In Acts 2 and 3, it is the fight in step 2. A core works by itself, has no slot and stacks for the whole run. One form builds on the hero's skills, and the other bends a rule of the game, such as "your shield no longer fades". The code calls cores "gear".

1. `src/gear.ts` holds what a core is and the rules it can bend. `src/fight.ts` makes them true.
2. `src/forge.ts` picks which options the AI sees, asks it to make a core from the beaten monster, the fight and the hero's skills, then checks the answer and sets the numbers. Every core is worth about the same.
3. `src/art/core.ts` colours the white core paintings with the core's types, up to three, which flow into each other.
4. `src/art/slimeMoment.ts` plays short scenes with the living slime, and `src/art/eating.ts` is the one in which it consumes a core.

Cores make heroes far stronger than the monsters on the way. The bosses are tuned to beat most of them anyway.

Players set up the AI from the "Set up AI" page, which the game links to. For local development, install Ollama and run `ollama pull qwen3.5:4b`. Ollama allows pages on `localhost` by default.

## Saved runs and skills

The game saves the run in the browser after every step, so it goes on exactly where it was, even in the middle of a fight. The save stays in that one browser, and clearing the site's data removes it.

- `src/savedRun.ts` says what is saved, and checks a save before the game trusts it. A fight is saved as the list of things the player did, because nothing in a fight is random.
- `src/collection.ts` holds the skills saved for later runs, and their search. Beating a boss lets the player save one. There are 2 places at first, and winning a run adds one, without a limit. A run starts with 2 picks, and each can be a type or a saved skill.
- `src/storage.ts` puts both into the browser's local storage.
- After an update that a saved run can't survive, such as a removed monster, the start screen says so. Raise `FORMAT` in `src/savedRun.ts` if old saves would load but no longer make sense.

## Playtest feedback

Every run ends with one report: the result, the game version, the hero's skills, a line for each stop and level-up, how long the AI took on average, and why any of its answers couldn't be used. `src/runLog.ts` writes the lines during the run and `src/feedback.ts` puts the report together.

- **Give feedback** opens a Google Form in the owner's account with the report filled in. The report is part of the link, so opening the form already sends it to Google. No answer is saved until the player submits it, and they don't need an account.
- **Copy the report** copies the same text, to paste into a chat.

Google refuses links longer than about 8,000 characters. A longer report loses its last lines in the form, but never when it is copied.

The form's questions can be changed freely in Google Forms, except the last one. The game fills it in by its id, so deleting it means updating `RUN_FIELD`.

## Independent review

`reviewer/` asks Google's Gemini to review every new pull request, and `.github/workflows/review.yml` runs it. The reviewer sees the code but not the pull request's description, and it is told to assume the author is not very good. It only comments, so GitHub never blocks a merge because of it. The rule in `CLAUDE.md` does: at least one review, by Claude or Gemini, has to pass first.

- It needs a free [Gemini API key](https://aistudio.google.com/apikey) saved as the repository secret `GEMINI_API_KEY`. Leave billing off for that key's project, so that reaching the free limit stops the review instead of costing money.
- When a model is overloaded or its free daily limit is used up, the next one in `GEMINI_MODELS` takes over. Each has its own limit of about 20 requests a day.
- When every model fails, the reviewer goes round again after 1 minute and after 20 more minutes.
- To review a pull request again after pushing fixes, re-run its "Independent review" check. To review an older or merged one, run the "Independent review" workflow by hand with its number.
- Pull requests from forks are only reviewed by hand, because GitHub doesn't give them the key.

### Claude's review

A Claude scheduled task also reviews every new pull request by the owner, following `.claude/review-task.md` and the brief in `.claude/agents/critical-reviewer.md`. It starts without any context, and unlike Gemini it runs the code to prove what it reports. Gemini is the second opinion, so a pull request can go ahead without it when Claude's review has passed.

- The task is set up at [claude.ai/code/routines](https://claude.ai/code/routines), and its reviews appear under the owner's GitHub name.
- It uses the normal limits of the owner's Claude subscription. Keep usage credits off, so that reaching a limit skips the review instead of costing money.
- To get a review where the newest commit has no Claude review, choose **Run now** on the task. It takes the oldest open pull request like that.
