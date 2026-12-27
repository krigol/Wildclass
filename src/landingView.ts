import { LAST_ACT } from "./acts";
import { splash } from "./art/splash";
import { connectView } from "./connectView";
import { create } from "./dom";

const INTRO: readonly (readonly [title: string, text: string])[] = [
  [
    "You are a slime",
    "Pick two types of magic to mix, such as fire and frost, and fight your way in turns. Your slime grows and changes its look with how you play.",
  ],
  [
    "An AI makes your skills",
    "At each level-up, wish for a skill in your own words, or take one that the AI built around your style. No two runs give you the same ones.",
  ],
  [
    "Eat what you beat",
    `Powerful monsters have a core, and swallowing it changes what you can do. You will need it: there are ${LAST_ACT} acts, each with its own boss.`,
  ],
];

function linkTo(text: string, href: string): HTMLAnchorElement {
  const link = create("a", "", text);
  link.href = href;
  return link;
}

/** What someone without the AI has to do, in short. The setup page has the details. */
function steps(): HTMLElement {
  const ollama = linkTo("Install Ollama", "https://ollama.com/download");
  ollama.target = "_blank";
  ollama.rel = "noopener";
  const file = linkTo("the setup file", "./wildclass-ai-setup.cmd");
  file.download = "";
  const details = linkTo("The setup page", "./setup.html");
  details.target = "_blank";
  return create(
    "section",
    "",
    create("h2", "", "Before your first run"),
    create(
      "p",
      "",
      "The AI runs on your own computer, so it's free and needs no account. You set it up once, and there is no game without it. It needs about 4 GB of disk space, and works best with a graphics card with 8 GB of memory.",
    ),
    create(
      "ol",
      "steps",
      create("li", "", ollama, ", the free program that runs the AI."),
      create(
        "li",
        "",
        "On Windows, download and open ",
        file,
        ". It lets this website use Ollama, and downloads the AI. ",
        details,
        " says exactly what it changes, and what to do on Mac or Linux.",
      ),
      create(
        "li",
        "",
        "Connect below. If your browser asks to reach this computer or your local network, choose Allow.",
      ),
    ),
  );
}

/** Welcomes the player, and goes on once the AI works. */
export function landingView(
  isReturning: boolean,
  onReady: () => void,
): HTMLElement[] {
  const label = "Connect the AI and play";
  return [
    create(
      "div",
      "splash",
      splash(),
      create(
        "div",
        "",
        create("h2", "", "Wildclass"),
        create(
          "p",
          "",
          "Fight your way, and your class grows from how you fight.",
        ),
      ),
    ),
    create(
      "div",
      "cards",
      ...INTRO.map(([title, text]) =>
        create(
          "section",
          "panel",
          create("h2", "", title),
          create("p", "", text),
        ),
      ),
    ),
    // Whoever has played before knows the way, and wants to get on.
    ...(isReturning ? [] : [steps()]),
    connectView(
      isReturning
        ? { label, text: "", connectNow: "Play" }
        : { label, text: "All set? Then your slime is waiting." },
      onReady,
    ),
  ];
}
