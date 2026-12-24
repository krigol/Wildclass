import "./style.css";
import { CONNECTION_MESSAGES, connect } from "./connection";
import { byId } from "./dom";

const check = byId("check", HTMLButtonElement);
const status = byId("status", HTMLParagraphElement);

check.addEventListener("click", async () => {
  check.disabled = true;
  status.textContent = "Checking…";
  status.textContent = CONNECTION_MESSAGES[await connect()];
  check.disabled = false;
});
