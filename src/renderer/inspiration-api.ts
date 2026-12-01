import { request } from "./api.js";

interface SourceGame {
  id: string;
  title: string;
  rank: number;
  sourceUrl: string;
}

export interface InspirationGame extends SourceGame {
  genres: string[];
  description: string;
}

export interface InspirationRanking {
  source: "steam-most-played";
  fetchedAt: string;
  stale: boolean;
  games: InspirationGame[];
}

export interface InspirationCard {
  id: string;
  title: string;
  createdAt: string;
  sourceGame: SourceGame;
  fetchedAt: string;
  analysis: {
    basis: string;
    loop: string[];
    mechanics: string[];
    originalBrief: string;
    artDirection: string;
    playtest: string[];
  };
  markdown: string;
}

const base = "/yx/inspiration";
const cacheKey = "ohmygame:inspiration-cards";
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object";
const text = (value: unknown): value is string => typeof value === "string";
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(text);
const timestamp = (value: unknown): value is string => text(value) && Number.isFinite(Date.parse(value));

function sourceGame(value: unknown): value is SourceGame {
  return record(value) && text(value.id) && /^\d+$/.test(value.id) && text(value.title) && typeof value.rank === "number" && Number.isSafeInteger(value.rank)
    && value.rank > 0 && value.sourceUrl === `https://store.steampowered.com/app/${value.id}/`;
}

function card(value: unknown): value is InspirationCard {
  if (!record(value) || !record(value.analysis)) return false;
  const a = value.analysis;
  return text(value.id) && text(value.title) && timestamp(value.createdAt) && timestamp(value.fetchedAt) && sourceGame(value.sourceGame)
    && text(value.markdown) && text(a.basis) && strings(a.loop) && strings(a.mechanics) && text(a.originalBrief) && text(a.artDirection) && strings(a.playtest);
}

function cardList(value: unknown): value is { cards: InspirationCard[] } {
  return record(value) && Array.isArray(value.cards) && value.cards.every(card);
}

export async function searchInspiration(query: string, signal?: AbortSignal): Promise<InspirationRanking> {
  const result = await request<InspirationRanking>(`${base}/search?${new URLSearchParams({ q: query })}`, { signal });
  if (result?.source !== "steam-most-played" || !timestamp(result.fetchedAt) || typeof result.stale !== "boolean" || !Array.isArray(result.games)
    || !result.games.every(g => sourceGame(g) && strings(g.genres) && text(g.description))) throw new Error("Invalid Steam ranking");
  return result;
}

export async function listInspirationCards(signal?: AbortSignal): Promise<InspirationCard[]> {
  const result = await request<unknown>(`${base}/cards`, { signal });
  if (!cardList(result)) throw new Error("Invalid inspiration card list");
  return result.cards;
}

export async function saveInspirationCard(gameId: string): Promise<InspirationCard> {
  const result = await request<{ card: InspirationCard }>(`${base}/cards`, { method: "POST", body: JSON.stringify({ gameId }) });
  if (!card(result?.card) || result.card.sourceGame.id !== gameId) throw new Error("Invalid inspiration card");
  return result.card;
}

// Only cards have an offline copy. Never present an old ranking as a live search result.
function readCache(): InspirationCard[] {
  const raw = localStorage.getItem(cacheKey);
  if (raw === null) return [];
  const saved: unknown = JSON.parse(raw);
  if (!record(saved) || saved.version !== 1 || !cardList(saved)) throw new Error("Unreadable inspiration cache");
  return saved.cards;
}

export function offlineCards(): InspirationCard[] {
  try { return readCache(); } catch { return []; }
}

export function cacheCards(cards: InspirationCard[]): boolean {
  try {
    readCache(); // Do not overwrite an unreadable or newer store.
    localStorage.setItem(cacheKey, JSON.stringify({ version: 1, cards }));
    return true;
  } catch { return false; }
}
