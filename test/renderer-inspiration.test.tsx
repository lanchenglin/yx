// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import InspirationPage from "../src/renderer/inspiration-page.js";
import { cacheCards, listInspirationCards, offlineCards, searchInspiration, type InspirationCard, type InspirationRanking } from "../src/renderer/inspiration-api.js";

const fetchedAt = "2026-12-01T08:00:00Z";
const source = { id: "17", title: "<b>Garden</b>", rank: 3, sourceUrl: "https://store.steampowered.com/app/17/" };
const ranking: InspirationRanking = { source: "steam-most-played", stale: true, fetchedAt, games: [{ ...source, genres: ["Strategy"], description: "A garden." }] };
const card: InspirationCard = { id: "card-17", title: "Garden · 策划", createdAt: fetchedAt, fetchedAt, sourceGame: source,
  analysis: { basis: "从类型取材", loop: ["选择"], mechanics: ["有限步数"], originalBrief: "设计一个三步浇水原型。", artDirection: "原创图形", playtest: ["重开还原"] },
  markdown: "# 原创需求\n\n<script>literal text</script>" };
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const get = (label: string) => [...container.querySelectorAll("button")].find(b => b.textContent === label)!;
const tab = (index: number) => container.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index]!;
const click = (button: HTMLButtonElement) => act(async () => button.click());
const render = () => act(async () => root.render(<InspirationPage />));
const query = (url: string) => new URL(url, "https://workbench.invalid").searchParams.get("q");

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetcher);
  localStorage.clear();
  container = document.createElement("div"); document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  localStorage.clear(); fetcher.mockReset(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

it("uses the existing desktop transport and encodes the entire search term", async () => {
  vi.stubGlobal("ohMyGameDesktop", { runtime: { daemonUrl: "http://127.0.0.1:7654", token: "test-runtime" } });
  fetcher.mockResolvedValue(Response.json(ranking));
  await searchInspiration("花 & ?");
  expect(fetcher).toHaveBeenCalledWith("http://127.0.0.1:7654/yx/inspiration/search?q=%E8%8A%B1+%26+%3F", expect.objectContaining({ headers: { authorization: "Bearer test-runtime" } }));
});

it("shows source facts as text, filters by genre, and recovers from empty and failed searches", async () => {
  let fail = false;
  fetcher.mockImplementation(async url => {
    if (url === "/api/yx/inspiration/cards") return Response.json({ cards: [] });
    if (fail) throw new TypeError("offline");
    return Response.json(query(url) ? { ...ranking, games: [] } : ranking);
  });
  await render();
  expect(container.textContent).toContain("top 8");
  expect(container.textContent).toContain("Cached ranking");
  expect(container.querySelector("h2")?.textContent).toBe(source.title);
  expect(container.querySelector("h2 b")).toBeNull();
  expect(container.querySelector("time")?.dateTime).toBe(fetchedAt);
  expect(container.querySelector("a")?.href).toBe(source.sourceUrl);
  await click(get("Strategy"));
  expect(fetcher).toHaveBeenCalledWith("/api/yx/inspiration/search?q=Strategy", expect.anything());
  expect(container.textContent).toContain("No matches in this ranking");
  fail = true; await click(get("Show full ranking"));
  expect(container.textContent).toContain("Couldn’t load the Steam ranking");
  fail = false; await click(get("Retry"));
  expect(container.querySelector("h2")?.textContent).toBe(source.title);
  await click(tab(1)); expect(container.textContent).toContain("No cards saved yet");
});

it.each([200, 201])("opens the returned card once after HTTP %i, even if a slower initial list arrives afterwards", async status => {
  let finishList!: (value: Response) => void;
  const list = new Promise<Response>(resolve => { finishList = resolve; });
  let finishSave!: (value: Response) => void;
  const post = new Promise<Response>(resolve => { finishSave = resolve; });
  fetcher.mockImplementation(async (url, init) => init?.method === "POST" ? post : url.endsWith("/cards") ? list : Response.json(ranking));
  await render();
  const save = get("Save design card");
  await act(async () => { save.click(); save.click(); });
  expect(get("Saving card…").disabled).toBe(true);
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  expect(fetcher).toHaveBeenCalledWith("/api/yx/inspiration/cards", expect.objectContaining({ body: JSON.stringify({ gameId: source.id }) }));
  await act(async () => finishSave(Response.json({ card }, { status })));
  await act(async () => finishList(Response.json({ cards: [] })));
  expect(container.textContent).toContain("Source facts"); expect(container.textContent).toContain("Design template");
  expect(container.textContent).toContain(card.analysis.originalBrief); expect(offlineCards()).toEqual([card]);
  await click(tab(0)); await click(get("Open saved card"));
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
});

it("keeps offline cards readable, copies the brief and selects the exact Markdown if clipboard access fails", async () => {
  expect(cacheCards([card])).toBe(true);
  fetcher.mockRejectedValue(new TypeError("unreachable"));
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  await render(); await click(tab(1));
  expect(container.textContent).toContain("Showing the cards available on this device");
  await click(get("Copy brief"));
  expect(writeText).toHaveBeenCalledWith(card.analysis.originalBrief);
  writeText.mockRejectedValue(new Error("Permission denied"));
  await click(get("Copy Markdown"));
  const manual = container.querySelector("textarea")!;
  expect(manual.value).toBe(card.markdown); expect(manual.selectionStart).toBe(0); expect(manual.selectionEnd).toBe(card.markdown.length);
  expect(container.querySelector("script")).toBeNull();
  fetcher.mockImplementation(async () => Response.json({ cards: [card] }));
  await click(get("Retry"));
  expect(container.textContent).not.toContain("Couldn’t refresh saved cards");
});

it("preserves an unreadable local store and refuses unexpected source URLs", async () => {
  const original = JSON.stringify({ version: 2, cards: [] });
  localStorage.setItem("ohmygame:inspiration-cards", original);
  expect(cacheCards([card])).toBe(false);
  expect(localStorage.getItem("ohmygame:inspiration-cards")).toBe(original);
  fetcher.mockResolvedValue(Response.json({ cards: [{ ...card, sourceGame: { ...source, sourceUrl: "javascript:void(0)" } }] }));
  await expect(listInspirationCards()).rejects.toThrow();
});
