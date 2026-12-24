import { type Fighter, takeDamage } from "./combat";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("Missing #app element");

let enemy: Fighter = { name: "Training dummy", health: 10 };

const status = document.createElement("p");
const attack = document.createElement("button");
attack.type = "button";
attack.textContent = "Attack";

function render(): void {
  status.textContent = `${enemy.name}: ${enemy.health} health`;
  attack.disabled = enemy.health === 0;
}

attack.addEventListener("click", () => {
  enemy = takeDamage(enemy, 3);
  render();
});

app.append(status, attack);
render();
