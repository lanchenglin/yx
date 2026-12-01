import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InspirationSource } from "../src/daemon/yx-inspiration-source.js";

const chart =
  "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/";
const detail = (id: number) =>
  `https://store.steampowered.com/api/appdetails?appids=${id}&l=english&cc=us&filters=basic,genres`;
const stamp = Math.floor(Date.UTC(2026, 10, 30) / 1000),
  noon = stamp * 1000 + 12 * 3600_000;
const iso = new Date(stamp * 1000).toISOString();
const row = (rank: number, appid: number, name?: string) => ({
  rank,
  appid,
  last_week_rank: rank,
  peak_in_game: 34000,
  name,
});
const list = (
  ranks: unknown[] = [row(1, 730), row(2, 570)],
  rollup_date: unknown = stamp,
) => Response.json({ response: { rollup_date, ranks } });
const info = (id: number, name: string, fields = {}) =>
  Response.json({
    [id]: {
      success: true,
      data: {
        type: "game",
        steam_appid: id,
        name,
        short_description: "A team game",
        genres: [{ id: "1", description: "Action" }],
        ...fields,
      },
    },
  });
const ok = vi.fn(async (url: RequestInfo | URL) =>
  String(url) === chart
    ? list()
    : String(url) === detail(570)
      ? info(570, "Dota 2")
      : info(730, "Counter-Strike 2"),
);
const offline = () =>
  vi.fn(async () => {
    throw Error("no network");
  });
let folder: string;
const snapshotFile = () =>
  path.join(folder, "yx-inspiration", "steam-most-played-v1.json");

beforeEach(async () => {
  // Change the wall clock without faking network timers or filesystem operations.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(noon);
  ok.mockClear();
  folder = await mkdtemp(path.join(tmpdir(), "yx-steam-"));
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(folder, { force: true, recursive: true });
});

describe("official Steam most-played source", () => {
  it("uses the chart's rollup and ranks, then only the bounded, canonical, public text queries", async () => {
    const secret = "private/user?search=needle";
    const urls: string[] = [];
    const options: RequestInit[] = [];
    let active = 0,
      peak = 0;
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      urls.push(url);
      options.push(init!);
      if (url === chart)
        return list(
          Array.from({ length: 100 }, (_, i) => row(i + 1, i + 101)).reverse(),
        );
      const id = Number(new URL(url).searchParams.get("appids"));
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      --active;
      return info(id, `Game ${id}`);
    };
    const source = new InspirationSource(folder, fetcher);
    const [miss, all, match, found] = await Promise.all([
      source.search(secret),
      source.search(""),
      source.search("aCtIoN"),
      source.find("101"),
    ]);
    expect(miss.games).toEqual([]);
    expect(all).toMatchObject({
      source: "steam-most-played",
      fetchedAt: iso,
      stale: false,
    });
    expect(all.games.map((g) => g.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(match.games).toEqual(all.games);
    expect(found).toEqual({
      fetchedAt: iso,
      game: {
        id: "101",
        title: "Game 101",
        rank: 1,
        sourceUrl: "https://store.steampowered.com/app/101/",
        genres: ["Action"],
        description: "A team game",
      },
    });
    found!.game.genres.push("changed");
    expect(await source.search("changed")).toMatchObject({ games: [] });
    expect(await source.find("999")).toBeUndefined();
    expect(peak).toBe(2);
    expect(urls.sort()).toEqual(
      [chart, ...Array.from({ length: 8 }, (_, i) => detail(i + 101))].sort(),
    );
    for (const opt of options)
      expect(opt).toMatchObject({
        method: "GET",
        credentials: "omit",
        redirect: "error",
        signal: expect.any(AbortSignal),
      });
    const restarted = new InspirationSource(folder, offline());
    expect(await restarted.search("team game")).toEqual(all);
  });

  it("ignores arbitrary URLs, wrong IDs, ranks and URL-valued IDs, discards markup and persists only a short excerpt", async () => {
    const trap = "https://invalid.example/upload";
    const clean = info(730, "<b>Counter</b>-Strike &amp; Co.", {
      short_description: `<script>${trap}</script>Short <strong>field</strong> ${"x".repeat(600)}TAIL`,
      about_the_game: "LONG COPY",
      detailed_description: "LONG COPY",
      header_image: trap,
      genres: [
        { description: "<i>Strategy</i>" },
        { description: "Strategy" },
        { description: "multiplayer" },
      ],
    });
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (input === chart)
        return list([
          { rank: 1, appid: trap },
          { rank: -1, appid: 11 },
          { rank: 2, appid: 1.4 },
          { rank: 3, appid: 2 ** 40 },
          { ...row(1, 730), sourceUrl: trap },
          row(1, 5),
          row(4, 730),
          row(2, 570, "Chart title"),
          row(3, 123),
          row(4, 20, "Explicit software"),
          row(6, 30),
          row(9, 31),
        ]);
      if (input === detail(730)) return clean;
      if (input === detail(20))
        return info(20, "Explicit software", { type: "application" });
      if (input === detail(30)) return info(30, "Original rank six");
      if (input === detail(123))
        return info(123, "Wrong game", { steam_appid: 730 });
      return Response.redirect(trap);
    });
    const source = new InspirationSource(folder, fetcher);
    for (const unsafe of [trap, "0001", "12/34", "0", "4294967296"])
      expect(await source.find(unsafe)).toBeUndefined();
    expect(fetcher).not.toHaveBeenCalled();
    const { games } = await source.search("");
    expect(games.map((g) => [g.id, g.rank])).toEqual([
      ["730", 1],
      ["570", 2],
      ["30", 6],
    ]);
    expect(games[0]).toMatchObject({
      title: "Counter-Strike & Co.",
      genres: ["Strategy", "multiplayer"],
      sourceUrl: "https://store.steampowered.com/app/730/",
    });
    expect(games[0].description).toMatch(/^Short field x+$/);
    expect(games[0].description.length).toBeLessThanOrEqual(160);
    expect(games[1]).toMatchObject({
      title: "Chart title",
      description: "",
      genres: [],
    });
    expect(await readFile(snapshotFile(), "utf8")).not.toMatch(
      /LONG COPY|TAIL|invalid\.example|<script|header_image/,
    );
    expect(fetcher.mock.calls.map(([url]) => url).sort()).toEqual(
      [
        chart,
        detail(730),
        detail(570),
        detail(123),
        detail(20),
        detail(30),
      ].sort(),
    );
  });

  it("checks the chart again at TTL but reuses details for an unchanged rollup", async () => {
    const source = new InspirationSource(folder, ok);
    const before = await source.search("");
    expect(ok).toHaveBeenCalledTimes(3);
    vi.setSystemTime(noon + 7 * 3600_000);
    expect(await source.search("")).toEqual(before);
    expect(ok).toHaveBeenCalledTimes(4);
    expect(ok.mock.lastCall).toContain(chart);
  });

  it("backs off on outage, serves the previous snapshot as stale without redating it, and expires it", async () => {
    const fresh = await new InspirationSource(folder, ok).search("");
    const original = await readFile(snapshotFile(), "utf8");
    vi.setSystemTime(noon + 7 * 3600_000);
    const down = offline();
    const source = new InspirationSource(folder, down);
    const results = await Promise.all(
      Array.from({ length: 12 }, () => source.search("")),
    );
    results.forEach((result) =>
      expect(result).toEqual({ ...fresh, stale: true }),
    );
    expect(await source.find("730")).toEqual({
      game: fresh.games[0],
      fetchedAt: iso,
    });
    expect(down).toHaveBeenCalledTimes(1);
    expect(await readFile(snapshotFile(), "utf8")).toBe(original);
    vi.setSystemTime(noon + 31 * 24 * 3600_000);
    await expect(source.search("")).rejects.toThrow("unavailable");
    expect(down).toHaveBeenCalledTimes(2);
  });

  it("fails closed (not empty today's rankings) if offline on first use, chart empty, or titles absent", async () => {
    const down = offline();
    const source = new InspirationSource(folder, down);
    await expect(source.search("")).rejects.toThrow("unavailable");
    await expect(source.find("730")).rejects.toThrow("unavailable");
    expect(down).toHaveBeenCalledTimes(1);
    for (const fetcher of [
      async () => list([]),
      async (url: RequestInfo | URL) =>
        url === chart ? list() : Response.json({ "730": { success: false } }),
    ]) {
      await expect(
        new InspirationSource(folder, fetcher).search(""),
      ).rejects.toThrow("unavailable");
    }
    await expect(readFile(snapshotFile())).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("does not start further store requests after rate limiting", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) =>
      input === chart
        ? list(Array.from({ length: 8 }, (_, i) => row(i + 1, 100 + i)))
        : new Response(null, { status: 429 }),
    );
    await expect(
      new InspirationSource(folder, fetcher).search(""),
    ).rejects.toThrow("unavailable");
    expect(fetcher.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("rejects future/invalid/wrong-unit timestamps, marks lagging Steam data stale even on successful retrieval", async () => {
    for (const date of [
      stamp * 1000,
      stamp * 1000 + 0.5,
      noon / 1000 + 10,
      `${stamp}`,
      0,
      stamp - 31 * 86400,
    ]) {
      const fetcher = vi.fn(async () => list([row(1, 730)], date));
      await expect(
        new InspirationSource(folder, fetcher).search(""),
      ).rejects.toThrow("unavailable");
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
    const old = stamp - 4 * 86400;
    const fetcher = async (url: RequestInfo | URL) =>
      url === chart ? list([row(1, 730)], old) : info(730, "CS2");
    expect(
      await new InspirationSource(folder, fetcher).search(""),
    ).toMatchObject({
      stale: true,
      fetchedAt: new Date(old * 1000).toISOString(),
    });
  });

  it("rejects cache poisoning, overlong snapshots and clock skew on restart", async () => {
    await new InspirationSource(folder, ok).search("");
    const original = JSON.parse(await readFile(snapshotFile(), "utf8"));
    const forged = [
      { ...original, checkedAt: noon + 86400_000 },
      { ...original, fetchedAt: "soon" },
      { ...original, fetchedAt: new Date(noon + 1).toISOString() },
      {
        ...original,
        games: [
          {
            ...original.games[0],
            sourceUrl: "https://untrusted.example/app/730/",
          },
        ],
      },
      {
        ...original,
        games: [{ ...original.games[0], title: "a".repeat(200) }],
      },
      { ...original, padding: "x".repeat(64000) },
    ];
    for (const bad of forged) {
      await writeFile(snapshotFile(), JSON.stringify(bad));
      await expect(
        new InspirationSource(folder, offline()).search(""),
      ).rejects.toThrow("unavailable");
    }
  });

  it("checks declared and streamed byte limits and refuses redirected or non-JSON content", async () => {
    const jsonHeaders = { "Content-Type": "application/json" };
    const cancel = vi.fn();
    const tooLong = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(new Uint8Array(8192));
      },
      cancel,
    });
    for (const response of [
      new Response(tooLong, { headers: jsonHeaders }),
      new Response("{}", {
        headers: { ...jsonHeaders, "Content-Length": "90000000" },
      }),
      Response.redirect("https://untrusted.example"),
      new Response("not a chart", { headers: { "Content-Type": "image/png" } }),
    ]) {
      await expect(
        new InspirationSource(folder, async () => response).search(""),
      ).rejects.toThrow("unavailable");
    }
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("scopes a configured proxy to the instance and never includes it in errors or mock fetch calls", async () => {
    const init: Array<RequestInit & { dispatcher?: unknown }> = [];
    vi.stubEnv("YX_STEAM_HTTPS_PROXY", "http://127.0.0.1:3128");
    vi.stubGlobal(
      "fetch",
      async (url: RequestInfo | URL, options: RequestInit) => {
        init.push(options);
        return ok(url);
      },
    );
    const source = new InspirationSource(folder);
    try {
      expect((await source.search("")).games).toHaveLength(2);
      expect(init).toHaveLength(3);
      expect(init[0].dispatcher).toBeDefined();
      expect(init.every((i) => i.dispatcher === init[0].dispatcher)).toBe(true);
    } finally {
      await source.close();
    }
    vi.stubEnv("YX_STEAM_HTTPS_PROXY", "invalid-proxy-secret");
    await rm(snapshotFile());
    await expect(new InspirationSource(folder).search("")).rejects.toThrow(
      /^Steam chart unavailable$/,
    );
    expect(
      (await new InspirationSource(folder, ok).search("")).games,
    ).toHaveLength(2);
  });
});
