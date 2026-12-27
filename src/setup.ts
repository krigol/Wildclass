import "./style.css";
import "./painted.css";
import "./setup.css";
import { asSign, onParchment } from "./art/painted";
import { scenery } from "./art/scenery";
import { CONNECTION_MESSAGES, connect } from "./connection";
import { byId } from "./dom";

const check = byId("check", HTMLButtonElement);
const status = byId("status", HTMLParagraphElement);

document.querySelector("main")?.prepend(scenery("twilight"));
document
  .querySelectorAll<HTMLElement>(".parchment")
  .forEach((section, index) => {
    onParchment(section, 16_000 + index * 1000);
  });
for (const sign of [
  check,
  byId("download", HTMLAnchorElement),
  byId("back", HTMLAnchorElement),
]) {
  asSign(sign);
}

check.addEventListener("click", async () => {
  check.disabled = true;
  status.textContent = "Checking…";
  status.textContent = CONNECTION_MESSAGES[await connect()];
  check.disabled = false;
});
