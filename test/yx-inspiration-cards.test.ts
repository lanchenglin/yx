import Fastify, { type FastifyInstance } from "fastify";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  makeInspirationCard,
  registerInspirationRoutes,
} from "../src/daemon/yx-inspiration-cards.js";
import type { InspirationGame } from "../src/daemon/yx-inspiration-source.js";

const time = "2026-12-01T14:00:00.000Z";
const game: InspirationGame = {
  id: "123",
  title: "Fixture Game",
  rank: 4,
  sourceUrl: "https://store.steampowered.com/app/123/",
  genres: ["Strategy"],
  description:
    "fixture-only description, never include verbatim in an original brief",
};
const found = { game, fetchedAt: time };
const search = vi.fn(async (q: string) => ({
  source: "steam-most-played" as const,
  fetchedAt: time,
  stale: false,
  games: q === "missing" ? [] : [game],
}));
const find = vi.fn(async (id: string) => (id === game.id ? found : undefined));
const collection = "/yx/inspiration/cards";
let dir: string, app: FastifyInstance;
function start() {
  const a = Fastify();
  registerInspirationRoutes(a, dir, { search, find });
  return a;
}
const save = (id = game.id) =>
  app.inject({ method: "POST", url: collection, payload: { gameId: id } });
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "yx-card-test-"));
  search.mockClear();
  find.mockClear();
  app = start();
});
afterEach(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

describe("inspiration cards", () => {
  it("separates chart facts from design proposals and makes safe source citations", () => {
    const g = {
      ...game,
      title: "[click](file:///bad)\n<svg>",
      sourceUrl: "javascript:alert(1)",
    };
    const c = makeInspirationCard(g, time, time);
    expect(c.sourceGame.rank).toBe(4);
    expect(c.sourceGame.sourceUrl).toBe(game.sourceUrl);
    expect(c.analysis.basis).toContain("Strategy");
    expect(c.analysis.basis).toContain("不是实玩结论");
    expect(c.markdown).toContain("## 来源事实");
    expect(c.markdown).toContain("可直接使用的原创需求");
    expect(c.markdown).not.toContain("[click](");
    expect(c.markdown).not.toContain("<svg>");
    expect(c.markdown).not.toContain("javascript:");
    expect(c.markdown).not.toContain(game.description);
    expect(c.analysis.originalBrief).not.toContain(g.title);
  });
  it("uses cues rather than popularity rank and explicitly handles missing signals", () => {
    const cooperative = makeInspirationCard(
      {
        ...game,
        genres: [],
        description: "A cooperative exploration experience.",
      },
      time,
    );
    expect(cooperative.analysis.mechanics).toContain("共享目标");
    const empty = makeInspirationCard(
      { ...game, genres: [], description: "" },
      time,
    );
    expect(empty.analysis.basis).toContain("不推断来源游戏的玩法");
    const ranked = makeInspirationCard({ ...game, rank: 99 }, time);
    expect(ranked.analysis).toEqual(makeInspirationCard(game, time).analysis);
  });
  it("saves one stable card under concurrent requests, readable offline after a daemon restart", async () => {
    const results = await Promise.all([save(), save(), save()]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 200, 201]);
    expect(new Set(results.map((r) => r.body)).size).toBe(1);
    const original = results[0].json().card;
    expect(await readdir(path.join(dir, "yx-inspiration", "cards"))).toEqual([
      "steam-123.json",
    ]);
    await app.close();
    app = start();
    find.mockClear();
    expect(
      (await app.inject({ method: "GET", url: collection })).json(),
    ).toEqual({ cards: [original] });
    expect((await save()).json()).toEqual({ card: original });
    expect(find).not.toHaveBeenCalled();
  });
  it("rejects unlisted games and provider failures without creating a card or leaking upstream text", async () => {
    const bad = await save("https://invalid.example");
    expect(bad.statusCode).toBe(400);
    expect(find).not.toHaveBeenCalled();
    expect((await save("456")).statusCode).toBe(404);
    find.mockRejectedValueOnce(new Error("private upstream details"));
    const r = await save();
    expect(r.statusCode).toBe(503);
    expect(r.body).not.toContain("private");
    expect(
      (await app.inject({ method: "GET", url: collection })).json(),
    ).toEqual({ cards: [] });
  });
  it("distinguishes a successful empty search from upstream failure", async () => {
    const prefix = "/yx/inspiration/search?q=";
    expect(
      (await app.inject({ method: "GET", url: prefix + "missing" })).json()
        .games,
    ).toEqual([]);
    expect(
      (await app.inject({ method: "GET", url: prefix + "x".repeat(101) }))
        .statusCode,
    ).toBe(400);
    search.mockRejectedValueOnce(new Error("unavailable"));
    expect((await app.inject({ method: "GET", url: prefix })).statusCode).toBe(
      503,
    );
  });
  it("does not overwrite a newer or damaged card format", async () => {
    await save();
    const file = path.join(dir, "yx-inspiration", "cards", "steam-123.json");
    await writeFile(file, '{"version":42}');
    expect((await save()).statusCode).toBe(500);
    expect(await readFile(file, "utf8")).toBe('{"version":42}');
  });
});
