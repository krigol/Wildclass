import { expect, it, vi } from "vitest";
import { stayAwake, WAKE_AFTER_MS } from "./stayAwake";

it("wakes the model at the first sign of play and after a break", () => {
  let time = 0;
  const wake = vi.fn(async () => {});
  const played = stayAwake(wake, () => time);
  played();
  time = WAKE_AFTER_MS - 1;
  played();
  expect(wake).toHaveBeenCalledTimes(1);
  time = WAKE_AFTER_MS * 10;
  played();
  played();
  expect(wake).toHaveBeenCalledTimes(2);
});

it("doesn't disturb the fight when the model can't be reached", async () => {
  const wake = vi.fn(() => Promise.reject(new Error("Ollama isn't running")));
  expect(stayAwake(wake)).not.toThrow();
  await expect(wake.mock.results[0]?.value).rejects.toThrow();
});
