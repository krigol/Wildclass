import { afterEach, describe, expect, it, vi } from "vitest";
import { BASE_SKILLS } from "./baseSkills";
import { directionFor } from "./direction";
import { gearRequest } from "./forge";
import { IDEAS } from "./ideas";
import {
  buildPrompt,
  checkConnection,
  MODEL_NAME,
  ollamaModel,
  warmUp,
} from "./ollama";
import type { SpellClass } from "./skill";
import type { SkillRequest } from "./skillMaker";

const request: SkillRequest = {
  goal: "strengthen",
  direction: directionFor(["frost", "storm"]),
  avoidNames: ["Frost Nova"],
};
const fakeFetch = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fakeFetch);
afterEach(() => fakeFetch.mockReset());

describe("checkConnection", () => {
  it("is connected when the model is installed", async () => {
    fakeFetch.mockResolvedValueOnce(
      Response.json({ models: [{ name: MODEL_NAME }] }),
    );
    expect(await checkConnection()).toBe("connected");
  });

  it("reports a missing model", async () => {
    fakeFetch.mockResolvedValueOnce(Response.json({ models: [] }));
    expect(await checkConnection()).toBe("model-missing");
  });

  it("reports a blocked website when Ollama runs but refuses the page", async () => {
    fakeFetch
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response());
    expect(await checkConnection()).toBe("origin-blocked");
  });

  it("reports when nothing answers", async () => {
    fakeFetch.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await checkConnection()).toBe("unreachable");
  });
});

describe("ollamaModel", () => {
  it("returns the parsed proposal", async () => {
    fakeFetch.mockResolvedValueOnce(
      Response.json({ response: '{"name":"Rime Lance"}' }),
    );
    expect(await ollamaModel.propose(request)).toEqual({
      answer: { name: "Rime Lance" },
    });
  });

  it("asks for gear with only the options the hero has", async () => {
    fakeFetch.mockResolvedValueOnce(Response.json({ response: "{}" }));
    const gear = gearRequest(
      {
        enemy: "ogre",
        enemyName: "Ironbound Ogre",
        skills: [BASE_SKILLS.fire],
        gear: [],
        level: 2,
        lastFight: "Won.",
      },
      "wild",
      () => 0,
    );
    expect(await ollamaModel.forge(gear)).toEqual({ answer: {} });
    const body = JSON.parse(String(fakeFetch.mock.calls[0]?.[1]?.body));
    expect(body.format.properties.types.items.enum).toEqual(["fire"]);
    expect(body.format.properties.rule.enum).toHaveLength(3);
  });

  it("reports where the time went, in milliseconds", async () => {
    fakeFetch.mockResolvedValueOnce(
      Response.json({
        response: "{}",
        load_duration: 90_000_000,
        prompt_eval_count: 600,
        prompt_eval_duration: 400_000_000,
        eval_count: 120,
        eval_duration: 1_500_000_000,
      }),
    );
    expect((await ollamaModel.propose(request)).work).toEqual({
      loadMs: 90,
      readMs: 400,
      writeMs: 1500,
      tokensRead: 600,
      tokensWritten: 120,
    });
  });

  it("fails on an error status", async () => {
    fakeFetch.mockResolvedValueOnce(new Response("", { status: 500 }));
    await expect(ollamaModel.propose(request)).rejects.toThrow("500");
  });
});

it("wakes the model with the options a real skill uses", async () => {
  // Different options, such as the context size, make Ollama load the model
  // again. A different `format` doesn't, so it may follow the direction.
  fakeFetch
    .mockResolvedValueOnce(Response.json({ response: "{" }))
    .mockResolvedValueOnce(Response.json({ response: "{}" }));
  await warmUp();
  await ollamaModel.propose(request);
  const [wake, skill] = fakeFetch.mock.calls.map(([, init]) =>
    JSON.parse(String(init?.body)),
  );
  expect(wake.model).toBe(skill.model);
  expect(wake.options).toEqual({ ...skill.options, num_predict: 1 });
});

it("lets the model choose the effects before it describes them", async () => {
  fakeFetch.mockResolvedValueOnce(Response.json({ response: "{}" }));
  await ollamaModel.propose(request);
  const { format } = JSON.parse(String(fakeFetch.mock.calls[0]?.[1]?.body));
  expect(Object.keys(format.properties)).toEqual([
    "shape",
    "drawback",
    "effects",
    "name",
    "flavour",
  ]);
});

it("tells the model the themes and what to avoid", () => {
  const prompt = buildPrompt(request);
  expect(prompt).toContain("frost magic");
  expect(prompt).toContain("storm magic");
  expect(prompt).toContain("Frost Nova");
});

it("builds the request around the idea", async () => {
  const idea = IDEAS.find(({ id }) => id === "thunderclap");
  const direction = directionFor(["storm"], { idea });
  expect(buildPrompt({ ...request, direction })).toContain(idea?.pitch);
  fakeFetch.mockResolvedValueOnce(Response.json({ response: "{}" }));
  await ollamaModel.propose({ ...request, direction });
  const { format } = JSON.parse(String(fakeFetch.mock.calls[0]?.[1]?.body));
  expect(format.properties.effects.maxItems).toBe(2);
});

it("mentions healing only when the skill can heal", () => {
  const promptFor = (type: SpellClass) =>
    buildPrompt({ ...request, direction: directionFor([type]) });
  expect(promptFor("physical")).not.toMatch(/heals|healing/);
  expect(promptFor("storm")).not.toMatch(/heals|healing/);
  expect(promptFor("holy")).toContain("shields and healing help the hero");
  expect(promptFor("shadow")).toContain("healing helps the hero");
});

it("tells the model how strong the skill should feel", () => {
  const sized = (cost: number) =>
    buildPrompt({ ...request, direction: directionFor(["frost"], { cost }) });
  expect(sized(1)).toContain("small, quick");
  expect(sized(2)).toContain("medium strength");
  expect(sized(3)).toContain("big, powerful");
});

it("asks for something different when the goal is a twist", () => {
  expect(buildPrompt({ ...request, goal: "twist" })).toContain("surprising");
});

it("doesn't mention magic outside the direction", () => {
  const direction = directionFor(["physical"]);
  const prompt = buildPrompt({ ...request, direction, avoidNames: [] });
  expect(prompt).not.toMatch(/frost|freeze|ice/i);
});

it("keeps the setup files and page on the model the game uses", () => {
  const files = import.meta.glob<string>(["/public/*.cmd", "/setup.html"], {
    query: "?raw",
    import: "default",
    eager: true,
  });
  expect(Object.keys(files)).toHaveLength(3);
  for (const file of Object.values(files)) expect(file).toContain(MODEL_NAME);
});
