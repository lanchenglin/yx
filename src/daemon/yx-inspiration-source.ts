import { constants } from "node:fs";
import { mkdir, open } from "node:fs/promises";
import path from "node:path";
import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import { ProxyAgent } from "undici/index.js";
import { writeAtomically } from "./checkpoint-objects.js";

export type InspirationGame = {
  id: string;
  title: string;
  rank: number;
  sourceUrl: string;
  genres: string[];
  description: string;
};
export type InspirationSearch = {
  source: "steam-most-played";
  /** Steam's chart rollup_date, not when the daemon last checked the endpoint. */
  fetchedAt: string;
  stale: boolean;
  games: InspirationGame[];
};

const CHART =
  "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/";
const STORE = "https://store.steampowered.com";
const SOURCE = "steam-most-played";
const TOP = 8,
  WORKERS = 2;
const HOUR = 3_600_000,
  TTL = 6 * HOUR,
  RETRY = 60_000;
const STALE_ROLLUP = 72 * HOUR,
  MAX_AGE = 30 * 24 * HOUR;
const CACHE_BYTES = 32 * 1024;
const FILE = "steam-most-played-v1.json";
const titleLimit = 120,
  genreLimit = 40,
  maxGenres = 6,
  descriptionLimit = 160;
const storePage = (id: string) => `${STORE}/app/${id}/`;
const detailsUrl = (id: string) =>
  `${STORE}/api/appdetails?appids=${id}&l=english&cc=us&filters=basic,genres`;
const validId = (v: unknown): v is string =>
  typeof v === "string" && /^[1-9]\d{0,9}$/.test(v) && Number(v) <= 0xffffffff;
const validRank = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= TOP;
const record = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const unavailable = () => new Error("Steam chart unavailable");

type Snapshot = Pick<InspirationSearch, "fetchedAt" | "games"> & {
  checkedAt: number;
};
type Rank = Pick<InspirationGame, "id" | "title" | "rank">;

/** Store strings are untrusted markup. Parse inertly; no attributes, links, media, or long descriptions are retained. */
function text(value: unknown, limit: number): string {
  if (typeof value !== "string") return "";
  const parts: string[] = [];
  function visit(node: DefaultTreeAdapterMap["childNode"]) {
    if ("value" in node) parts.push(node.value);
    else if (
      "tagName" in node &&
      !["style", "script", "template", "noscript"].includes(node.tagName)
    ) {
      if (node.tagName === "br" || node.tagName === "p") parts.push(" ");
      node.childNodes.forEach(visit);
    }
  }
  parseFragment(value.slice(0, 2048)).childNodes.forEach(visit);
  return parts
    .join("")
    .replace(/[\s\p{Cc}\p{Cf}<>]+/gu, " ")
    .trim()
    .slice(0, limit)
    .replace(/[\uD800-\uDBFF]$/u, "")
    .trimEnd();
}

function validTime(ms: number, now: number): boolean {
  return Number.isSafeInteger(ms) && ms <= now && ms >= now - MAX_AGE;
}

function ranking(raw: unknown, now: number) {
  const { rollup_date, ranks } = record(record(raw).response);
  const ms =
    typeof rollup_date === "number" && Number.isInteger(rollup_date)
      ? rollup_date * 1000
      : NaN;
  if (!validTime(ms, now) || !Array.isArray(ranks)) throw unavailable();
  const results: Rank[] = [];
  for (const rawRank of ranks) {
    const { appid, rank, name } = record(rawRank);
    if (
      !validRank(rank) ||
      typeof appid !== "number" ||
      !Number.isInteger(appid) ||
      !validId(String(appid))
    )
      continue;
    const id = String(appid);
    if (results.some((r) => r.id === id || r.rank === rank)) continue;
    results.push({ rank, id, title: text(name, titleLimit) });
  }
  if (!results.length) throw unavailable();
  return {
    fetchedAt: new Date(ms).toISOString(),
    ranks: results.sort((a, b) => a.rank - b.rank),
  };
}

function gameFrom(row: Rank, raw: unknown): InspirationGame | undefined {
  const entry = record(record(raw)[row.id]);
  const data = entry.success === true ? record(entry.data) : {};
  // A failed/mismatched detail must not attach another game's metadata to this rank.
  const details = data.steam_appid === Number(row.id) ? data : {};
  if (details.type && details.type !== "game") return;
  const title = row.title || text(details.name, titleLimit);
  if (!title) return;
  const genres = Array.isArray(details.genres)
    ? details.genres
        .slice(0, maxGenres)
        .map((g) => text(record(g).description, genreLimit))
        .filter(Boolean)
    : [];
  return {
    id: row.id,
    rank: row.rank,
    title,
    sourceUrl: storePage(row.id),
    genres: [...new Set(genres)],
    description: text(details.short_description, descriptionLimit),
  };
}

const plain = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length <= max && !/[<>\p{Cc}\p{Cf}]/u.test(v);
function stored(raw: unknown, now: number): Snapshot | undefined {
  const { checkedAt, fetchedAt, games, source, version } = record(raw);
  if (
    version !== 1 ||
    source !== SOURCE ||
    typeof checkedAt !== "number" ||
    !validTime(checkedAt, now) ||
    typeof fetchedAt !== "string"
  )
    return;
  const rollup = Date.parse(fetchedAt);
  if (
    !validTime(rollup, now) ||
    rollup > checkedAt ||
    new Date(rollup).toISOString() !== fetchedAt ||
    !Array.isArray(games) ||
    !games.length ||
    games.length > TOP
  )
    return;
  const valid: InspirationGame[] = [];
  for (const item of games) {
    const { id, rank, title, genres, description, sourceUrl } = record(item);
    if (
      !validId(id) ||
      !validRank(rank) ||
      sourceUrl !== storePage(id) ||
      !plain(title, titleLimit) ||
      !title.trim() ||
      !plain(description, descriptionLimit) ||
      !Array.isArray(genres) ||
      genres.length > maxGenres ||
      !genres.every((g) => plain(g, genreLimit) && g.trim()) ||
      valid.some((g) => g.id === id || g.rank >= rank)
    )
      return;
    valid.push({ id, rank, sourceUrl, title, genres, description });
  }
  return { checkedAt, fetchedAt, games: valid };
}

class StoreDenied extends Error {}
async function getJson(
  fetcher: typeof fetch,
  url: string,
  maxBytes: number,
  signal: AbortSignal,
): Promise<unknown> {
  signal.throwIfAborted();
  const response = await fetcher(url, {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    headers: { Accept: "application/json" },
    signal,
  });
  if (
    !response.ok ||
    response.redirected ||
    (response.url && response.url !== url) ||
    !/^application\/json(?:\s*;|$)/i.test(
      response.headers.get("content-type") ?? "",
    ) ||
    Number(response.headers.get("content-length")) > maxBytes
  ) {
    await response.body?.cancel();
    if ([401, 403, 429].includes(response.status)) throw new StoreDenied();
    throw unavailable();
  }
  const reader = response.body?.getReader();
  if (!reader) throw unavailable();
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw unavailable();
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks, bytes).toString("utf8"));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class InspirationSource {
  private readonly folder: string;
  private proxy?: ProxyAgent;
  private snapshot?: Snapshot;
  private loaded = false;
  private pending?: Promise<InspirationSearch>;
  private retryAt = 0;

  constructor(
    dataDirectory: string,
    private readonly fetcher?: typeof fetch,
  ) {
    this.folder = path.join(dataDirectory, "yx-inspiration");
  }

  async close(): Promise<void> {
    await this.proxy?.close();
  }

  async search(q: string): Promise<InspirationSearch> {
    const result = await this.current();
    const query = q.trim().toLowerCase();
    return {
      ...result,
      games: structuredClone(
        result.games.filter(
          (g) =>
            !query ||
            g.id === query ||
            [g.title, ...g.genres, g.description].some((s) =>
              s.toLowerCase().includes(query),
            ),
        ),
      ),
    };
  }

  async find(
    id: string,
  ): Promise<{ game: InspirationGame; fetchedAt: string } | undefined> {
    if (!validId(id)) return;
    const { games, fetchedAt } = await this.current();
    const game = games.find((g) => g.id === id);
    if (game) return { game: structuredClone(game), fetchedAt };
  }

  private current(): Promise<InspirationSearch> {
    return (this.pending ??= this.resolve().finally(() => {
      this.pending = undefined;
    }));
  }

  private async resolve(): Promise<InspirationSearch> {
    if (!this.loaded) {
      this.snapshot = await this.load();
      this.loaded = true;
    }
    const now = Date.now();
    if (
      this.snapshot &&
      (!validTime(this.snapshot.checkedAt, now) ||
        !validTime(Date.parse(this.snapshot.fetchedAt), now))
    )
      this.snapshot = undefined;
    if (
      (!this.snapshot || now - this.snapshot.checkedAt >= TTL) &&
      now >= this.retryAt
    ) {
      try {
        const fresh = await this.refresh();
        this.snapshot = fresh;
        this.retryAt = 0;
        // A read-only data directory must not discard a verified live result.
        await this.save(fresh).catch(() => {});
      } catch {
        this.retryAt = Date.now() + RETRY;
      }
    }
    if (!this.snapshot) throw unavailable();
    const { games, fetchedAt } = this.snapshot;
    return {
      games,
      fetchedAt,
      source: SOURCE,
      stale:
        this.retryAt > 0 || Date.now() - Date.parse(fetchedAt) >= STALE_ROLLUP,
    };
  }

  private async refresh(): Promise<Snapshot> {
    // Only a trusted operator may set this per-connector transport. Never change Node's global dispatcher.
    const proxyUrl = this.fetcher
      ? undefined
      : process.env.YX_STEAM_HTTPS_PROXY;
    if (proxyUrl && !this.proxy) {
      const url = new URL(proxyUrl);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.search ||
        url.hash ||
        url.pathname !== "/"
      )
        throw unavailable();
      this.proxy = new ProxyAgent(url.href);
    }
    const request: typeof fetch =
      this.fetcher ??
      ((url, init) => {
        const options = {
          ...init,
          ...(this.proxy ? { dispatcher: this.proxy } : {}),
        };
        return fetch(url, options);
      });
    const deadline = AbortSignal.timeout(18_000);
    const signal = () =>
      AbortSignal.any([deadline, AbortSignal.timeout(6_000)]);
    const { fetchedAt, ranks } = ranking(
      await getJson(request, CHART, 48 * 1024, signal()),
      Date.now(),
    );
    if (this.snapshot && fetchedAt < this.snapshot.fetchedAt)
      throw unavailable();
    const previous =
      this.snapshot?.fetchedAt === fetchedAt ? this.snapshot.games : [];
    let next = 0,
      denied = false;
    const games: InspirationGame[] = [];
    const worker = async () => {
      while (next < ranks.length) {
        const row = ranks[next++];
        const cached = previous.find(
          (g) => g.id === row.id && g.rank === row.rank,
        );
        if (cached) {
          games.push(cached);
          continue;
        }
        let raw: unknown;
        if (!denied && !deadline.aborted) {
          try {
            raw = await getJson(
              request,
              detailsUrl(row.id),
              96 * 1024,
              signal(),
            );
          } catch (e) {
            if (e instanceof StoreDenied) denied = true;
          }
        }
        const game = gameFrom(row, raw);
        if (game) games.push(game);
      }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));
    if (!games.length) throw unavailable();
    return {
      checkedAt: Date.now(),
      fetchedAt,
      games: games.sort((a, b) => a.rank - b.rank),
    };
  }

  private async load(): Promise<Snapshot | undefined> {
    try {
      const file = await open(
        path.join(this.folder, FILE),
        constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
      );
      try {
        const info = await file.stat();
        if (!info.isFile() || !info.size || info.size > CACHE_BYTES) return;
        const buffer = Buffer.alloc(info.size);
        const { bytesRead } = await file.read(buffer);
        if (bytesRead === info.size)
          return stored(JSON.parse(buffer.toString("utf8")), Date.now());
      } finally {
        await file.close();
      }
    } catch {
      /* Missing or invalid cache is not evidence of a ranking. */
    }
  }

  private async save(snapshot: Snapshot): Promise<void> {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    await writeAtomically(
      this.folder,
      path.join(this.folder, FILE),
      JSON.stringify({ version: 1, source: SOURCE, ...snapshot }),
    );
  }
}
