import { useEffect, useMemo, useRef, useState } from "react";
import { Book, Check, Compass, Copy, ExternalLink, Plus, RefreshCw, Search } from "./icons.js";
import { cacheCards, listInspirationCards, offlineCards, saveInspirationCard, searchInspiration, type InspirationCard, type InspirationGame, type InspirationRanking } from "./inspiration-api.js";
import { language, t } from "./i18n.js";
import { useReadyRuntimeGeneration } from "./runtime-connection.js";
import { SidebarPageHeader } from "./sidebar-page.js";
import { Alert, Button, Empty, Loading, SearchInput, Tabs } from "./ui/index.js";
import "./inspiration.css";

type View = "chart" | "collection";
type Phase = "loading" | "ready" | "error";
const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

function SteamLink({ url }: { url: string }) {
  return <a className="inspiration-link" href={url} target="_blank" rel="noopener noreferrer">{t("inspiration.store")} <ExternalLink size="xs" /></a>;
}

function Snapshot({ date }: { date: string }) {
  return <time dateTime={date} title={date}>{t("inspiration.fetched", { date: dateFormat.format(new Date(date)) })}</time>;
}

function CopyActions({ card }: { card: InspirationCard }) {
  const [feedback, setFeedback] = useState<{ kind: "brief" | "markdown"; success: boolean }>();
  const manual = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (feedback && !feedback.success) { manual.current?.focus(); manual.current?.select(); }
  }, [feedback]);
  const content = (kind: "brief" | "markdown") => kind === "brief" ? card.analysis.originalBrief : card.markdown;
  async function copy(kind: "brief" | "markdown") {
    try { await navigator.clipboard.writeText(content(kind)); setFeedback({ kind, success: true }); }
    catch { setFeedback({ kind, success: false }); }
  }
  return <div className="inspiration-copy">
    <div className="inspiration-actions">
      <Button icon={<Copy size="sm" />} onClick={() => void copy("markdown")}>{t("inspiration.copyMarkdown")}</Button>
      <Button variant="ghost" onClick={() => void copy("brief")}>{t("inspiration.copyBrief")}</Button>
    </div>
    {feedback?.success ? <span role="status">{t("common.copied")}</span> : feedback ? <label>
      {t("inspiration.manual")}<textarea ref={manual} readOnly rows={6} value={content(feedback.kind)} />
    </label> : null}
  </div>;
}

function CardDetail({ card }: { card: InspirationCard }) {
  const { analysis, sourceGame } = card;
  return <article className="inspiration-detail">
    <h2>{card.title}</h2>
    <section className="inspiration-facts">
      <h3>{t("inspiration.facts")}</h3>
      <strong>{sourceGame.title}</strong>
      <div className="inspiration-meta"><span>{t("inspiration.chart")} · {t("inspiration.rank", { rank: sourceGame.rank })}</span>
        <Snapshot date={card.fetchedAt} /><SteamLink url={sourceGame.sourceUrl} /></div>
    </section>
    <section className="inspiration-design">
      <h3>{t("inspiration.design")}</h3><p>{t("inspiration.note")}</p>
      <h4>{t("inspiration.basis")}</h4><p>{analysis.basis}</p>
      <div className="inspiration-brief"><h4>{t("inspiration.originalBrief")}</h4><p>{analysis.originalBrief}</p></div>
      <h4>{t("inspiration.loop")}</h4><ol>{analysis.loop.map((step, i) => <li key={i}>{step}</li>)}</ol>
      <h4>{t("inspiration.mechanics")}</h4><ul>{analysis.mechanics.map((s, i) => <li key={i}>{s}</li>)}</ul>
      <h4>{t("inspiration.art")}</h4><p>{analysis.artDirection}</p>
      <h4>{t("inspiration.playtest")}</h4><ul>{analysis.playtest.map((s, i) => <li key={i}>{s}</li>)}</ul>
    </section>
    <CopyActions card={card} />
  </article>;
}

export default function InspirationPage() {
  const generation = useReadyRuntimeGeneration();
  const [online, setOnline] = useState(navigator.onLine !== false);
  const [view, setView] = useState<View>("chart");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState({ q: "" });
  const [ranking, setRanking] = useState<InspirationRanking>();
  const [chartPhase, setChartPhase] = useState<Phase>("loading");
  const [cardsPhase, setCardsPhase] = useState<Phase>("loading");
  const [refresh, setRefresh] = useState(0);
  const [listed, setListed] = useState(offlineCards);
  const [synced, setSynced] = useState(false);
  const [added, setAdded] = useState<InspirationCard[]>([]);
  const [cacheFailed, setCacheFailed] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [saving, setSaving] = useState<string>();
  const pending = useRef(false);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setChartPhase("loading"); setRanking(undefined); setSaveError(undefined);
    void searchInspiration(search.q, controller.signal).then(result => {
      if (!controller.signal.aborted) { setRanking(result); setChartPhase("ready"); }
    }, () => { if (!controller.signal.aborted) setChartPhase("error"); });
    return () => controller.abort();
  }, [search, generation]);
  useEffect(() => {
    const controller = new AbortController();
    setCardsPhase("loading");
    void listInspirationCards(controller.signal).then(result => {
      if (!controller.signal.aborted) { setListed(result); setSynced(true); setCardsPhase("ready"); }
    }, () => { if (!controller.signal.aborted) setCardsPhase("error"); });
    return () => controller.abort();
  }, [refresh, generation]);

  // A list read that started before a successful POST must not erase that card.
  const cards = useMemo(() => {
    const savedGames = new Set(added.map(c => c.sourceGame.id));
    return [...added, ...listed.filter(c => !savedGames.has(c.sourceGame.id))];
  }, [listed, added]);
  useEffect(() => { if (synced || added.length) setCacheFailed(!cacheCards(cards)); }, [synced, cards, added]);
  const detail = cards.find(c => c.id === selected) ?? cards[0];

  function filter(q: string) { setDraft(q); setSearch({ q: q.trim() }); }
  function open(card: InspirationCard) { setSelected(card.id); setView("collection"); }
  async function save(game: InspirationGame) {
    if (pending.current) return;
    pending.current = true; setSaving(game.id); setSaveError(undefined);
    try {
      const saved = await saveInspirationCard(game.id);
      setAdded(current => [saved, ...current.filter(c => c.sourceGame.id !== game.id)]);
      open(saved);
    } catch { setSaveError(game.title); }
    finally { pending.current = false; setSaving(undefined); }
  }

  return <div className="inspiration-page">
    <SidebarPageHeader title={t("inspiration.title")} />
    <p className="inspiration-intro">{t("inspiration.intro")}</p>
    <Tabs<View> label={t("inspiration.title")} value={view} onChange={setView} tabs={[
      { value: "chart", label: t("inspiration.chart"), icon: <Compass size="sm" /> },
      { value: "collection", label: t("inspiration.collection"), icon: <Book size="sm" />, count: cards.length },
    ]} />
    {!online ? <Alert title={t("inspiration.offline")} /> : null}
    {view === "chart" ? <section role="tabpanel" aria-label={t("inspiration.chart")} className="inspiration-panel">
      <form className="inspiration-search" role="search" onSubmit={e => { e.preventDefault(); filter(draft); }}>
        <SearchInput label={t("inspiration.search")} placeholder={t("inspiration.search")} value={draft} onChange={v => { setDraft(v); if (!v && search.q) filter(""); }} />
        <Button type="submit" variant="primary" icon={<Search size="sm" />}>{t("ui.search")}</Button>
      </form>
      <p className="inspiration-hint">{t("inspiration.scope")}</p>
      {chartPhase === "loading" ? <Loading label={t("inspiration.loadingChart")} /> : null}
      {chartPhase === "error" ? <Empty tone="error" title={t("inspiration.chartError")} description={t("inspiration.chartErrorHint")}
        action={<><Button onClick={() => filter(draft)}>{t("common.retry")}</Button><Button variant="ghost" onClick={() => setView("collection")}>{t("inspiration.collection")}</Button></>} /> : null}
      {ranking ? <>
        <div className="inspiration-row"><div className="inspiration-meta"><strong>{t("inspiration.chart")}</strong><Snapshot date={ranking.fetchedAt} /></div>
          <Button size="sm" variant="ghost" icon={<RefreshCw size="sm" />} onClick={() => filter(draft)}>{t("common.refresh")}</Button></div>
        {ranking.stale ? <Alert title={t("inspiration.stale")} /> : null}
        {saveError ? <Alert tone="danger" title={t("inspiration.saveError", { name: saveError })} /> : null}
        {ranking.games.length ? <ul className="inspiration-games">{ranking.games.map(game => {
          const existing = cards.find(c => c.sourceGame.id === game.id);
          return <li key={game.id} className="inspiration-game">
            <div className="inspiration-rank">{t("inspiration.rank", { rank: game.rank })}</div>
            <div className="inspiration-game-text"><h2>{game.title}</h2>
              {game.description ? <p>{game.description}</p> : null}
              <div className="inspiration-meta">{game.genres.map(genre => <button className="inspiration-genre" type="button" key={genre} onClick={() => filter(genre)}>{genre}</button>)}<SteamLink url={game.sourceUrl} /></div>
            </div>
            <Button size="sm" disabled={!!saving} icon={existing ? <Check size="sm" /> : <Plus size="sm" />} onClick={() => existing ? open(existing) : void save(game)}>
              {saving === game.id ? t("inspiration.saving") : existing ? t("inspiration.open") : t("inspiration.save")}</Button>
          </li>;
        })}</ul> : <Empty icon={<Compass />} title={search.q ? t("inspiration.noMatch") : t("inspiration.chartEmpty")} description={search.q ? t("inspiration.noMatchHint") : undefined}
          action={search.q ? <Button onClick={() => filter("")}>{t("inspiration.fullList")}</Button> : undefined} />}
      </> : null}
    </section> : <section role="tabpanel" aria-label={t("inspiration.collection")} className="inspiration-panel">
      <div className="inspiration-row"><h2>{t("inspiration.collection")}</h2>
        <Button size="sm" variant="ghost" icon={<RefreshCw size="sm" />} disabled={cardsPhase === "loading"} onClick={() => setRefresh(n => n + 1)}>{cardsPhase === "error" ? t("common.retry") : t("common.refresh")}</Button></div>
      {cardsPhase === "error" ? <Alert title={t("inspiration.cardsError")}>{cards.length ? t("inspiration.localCards") : t("inspiration.noLocal")}</Alert> : null}
      {cacheFailed ? <Alert title={t("inspiration.cacheError")} /> : null}
      {cardsPhase === "loading" ? <p className="inspiration-hint" role="status">{t("inspiration.loadingCards")}</p> : null}
      {detail ? <div className="inspiration-shelf">
        <ul className="inspiration-card-list">{cards.map(c => <li key={c.id}><button type="button" aria-pressed={detail.id === c.id} onClick={() => setSelected(c.id)}>
          <strong>{c.title}</strong><small>{t("inspiration.savedAt", { date: dateFormat.format(new Date(c.createdAt)) })}</small>
        </button></li>)}</ul>
        <CardDetail key={detail.id} card={detail} />
      </div> : cardsPhase === "ready" ? <Empty icon={<Book />} title={t("inspiration.noCards")} description={t("inspiration.noCardsHint")} action={<Button onClick={() => setView("chart")}>{t("inspiration.chart")}</Button>} /> : null}
    </section>}
  </div>;
}
