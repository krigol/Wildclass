import { LAST_ACT } from "./acts";
import { urlOf } from "./art/images";
import { asSign, onParchment } from "./art/painted";
import { splash } from "./art/splash";
import { connectView } from "./connectView";
import { button, create } from "./dom";
import { coreIcon } from "./gearView";

function painting(name: Parameters<typeof urlOf>[0]): HTMLElement {
  const image = create("img", "");
  image.src = urlOf(name);
  image.alt = "";
  return image;
}

/** What the game is about, in three pictures. */
function intro(): HTMLElement {
  const cards = [
    [
      painting("body-1-plain"),
      "You are a slime",
      "Pick two types of magic to mix, such as fire and frost, and fight your way in turns. Your slime grows and changes its look with how you play.",
    ],
    [
      painting("fire-orb"),
      "An AI makes your skills",
      "At each level-up, wish for a skill in your own words, or take one that the AI built around your style. No two runs give you the same ones.",
    ],
    [
      coreIcon({ name: "Heart", types: ["storm", "frost", "shadow"] }),
      "Eat what you beat",
      `Powerful monsters have a core, and swallowing it changes what you can do. You will need it: there are ${LAST_ACT} acts, each with its own boss.`,
    ],
  ] as const;
  return create(
    "div",
    "cards",
    ...cards.map(([picture, title, text], index) =>
      onParchment(
        create(
          "section",
          "",
          picture,
          create("h2", "", title),
          create("p", "", text),
        ),
        index * 700 + 10,
      ),
    ),
  );
}

function linkTo(text: string, href: string): HTMLAnchorElement {
  const link = create("a", "", text);
  link.href = href;
  return link;
}

/** What someone without the AI has to do, in short. The setup page has the details. */
function steps(): HTMLElement[] {
  const ollama = linkTo("Install Ollama", "https://ollama.com/download");
  ollama.target = "_blank";
  ollama.rel = "noopener";
  const file = linkTo("the setup file", "./wildclass-ai-setup.cmd");
  file.download = "";
  const details = linkTo("The setup page", "./setup.html");
  details.target = "_blank";
  return [
    create("h2", "", "Before your first run"),
    create(
      "p",
      "",
      "The AI runs on your own computer, so it's free and needs no account. You set it up once, and there is no game without it. It needs about 4 GB of disk space. A graphics card with 8 GB of its own memory is fastest, but less works too, and you just wait a bit longer for each new skill.",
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
  ];
}

/** A button at the bottom of the first view, so that nobody misses what is below. */
function leadDown(label: string, target: HTMLElement): HTMLButtonElement {
  const isStill = matchMedia("(prefers-reduced-motion: reduce)");
  const more = button(label, () =>
    target.scrollIntoView({ behavior: isStill.matches ? "auto" : "smooth" }),
  );
  more.classList.add("more");
  return more;
}

/** Welcomes the player, and goes on once the AI works. */
export function landingView(
  isReturning: boolean,
  onReady: () => void,
): HTMLElement[] {
  const label = "Connect the AI and play";
  const connect = connectView(
    isReturning
      ? { label, text: "", connectNow: "Play" }
      : { label, text: "All set? Then your slime is waiting." },
    onReady,
  );
  connect.querySelectorAll("button").forEach(asSign);
  const title = create(
    "header",
    "",
    create("h2", "", "Wildclass"),
    create("p", "", "Fight your way, and your class grows from how you fight."),
  );
  const about = intro();
  if (isReturning) {
    // Whoever has played before knows the way, and wants to get on.
    const start = onParchment(create("section", "start", connect), 5000);
    const more = leadDown("About the game", about);
    const first = create("div", "first-view", title, start, more);
    return [create("div", "landing returning", splash(), first, about)];
  }
  const setup = onParchment(create("section", "", ...steps(), connect), 6000);
  const more = leadDown("How to start", setup);
  asSign(more);
  const first = create("div", "first-view", title, about, more);
  return [create("div", "landing", splash(), first, setup)];
}
