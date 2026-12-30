/* episodes.jsx — a show's episodes on its title sheet: the seasons, folded,
   open at the one you're on; a sheet for one episode (your stars, how many
   times you've watched it, its dates); a chart of how the episodes rate;
   and how many times you've watched a title.

   What you've watched is still one place in the show (the last episode
   watched), so every episode up to it counts as seen. What an episode has of
   its own is kept packed on the item, one character an episode, so a long
   show stays small enough to sync:

     epStars: { "2": "0098" }   season → your rating of each episode, in half
                                stars (0 unrated, 9 = 4½, a = 5)
     epAgain: { "1": "0121" }   season → viewings beyond the first (0–9, then
                                a–z for 10–35)

   The names, dates and ratings come from TMDB a season at a time, when a
   season is opened, and are kept on the device. */
const { useState: useStateE, useEffect: useEffectE, useRef: useRefE, useLayoutEffect: useLayoutEffectE } = React;

/* ============ Per-episode data ============ */
const EP_DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const EP_LAST = 2000; // the highest episode number kept in a season
const EP_MAP_MAX = 6000; // characters, so a title always fits its database row

/* A packed map as stored: valid seasons only, no trailing zeros; null when
   there's nothing in it. */
function cleanEpMap(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return null;
  const out = {};
  let size = 0;
  for (const [s, v] of Object.entries(m)) {
    if (!/^[1-9]\d{0,3}$/.test(s) || typeof v !== "string") continue;
    const row = v.toLowerCase().replace(/[^0-9a-z]/g, "0").slice(0, EP_LAST).replace(/0+$/, "");
    size += row.length + 8;
    if (!row || size > EP_MAP_MAX) continue;
    out[s] = row;
  }
  return Object.keys(out).length ? out : null;
}
const epGet = (m, s, e) => parseInt(m?.[s]?.[e - 1] || "0", 36) || 0;
function epSet(m, s, e, n) {
  if (!(s > 0 && e > 0 && e <= EP_LAST)) return m || null;
  const row = (m?.[s] || "").padEnd(e, "0");
  return { ...m, [s]: row.slice(0, e - 1) + EP_DIGITS[Math.min(35, Math.max(0, Math.round(n) || 0))] + row.slice(e) };
}
/* The larger of two maps, episode by episode. */
function epMax(a, b) {
  let out = a || null;
  for (const [s, row] of Object.entries(b || {})) {
    for (let e = 1; e <= row.length; e++) if (epGet(b, s, e) > epGet(out, s, e)) out = epSet(out, s, e, epGet(b, s, e));
  }
  return out;
}
/* All its counts added up. */
const epSum = (m) => Object.values(m || {}).reduce((n, row) => n + [...row].reduce((a, c) => a + (parseInt(c, 36) || 0), 0), 0);

/* The fields normaliseItem keeps for this file and lists.jsx, only where
   there's something in them. */
function trackFields(x, kind) {
  const out = {};
  if (kind === "book") return out;
  const lists = cleanLists(x.lists);
  if (lists.length) out.lists = lists;
  if (kind !== "tv") return out;
  const stars = cleanEpMap(x.epStars), again = cleanEpMap(x.epAgain);
  if (stars) out.epStars = stars;
  if (again) out.epAgain = again;
  // Given up on: kept in On Hold whatever airs, until you tick an episode.
  if (x.stopped === true) out.stopped = true;
  return out;
}

/* ============ How many times ============ */
const epSeen = (item, s, e) => !!item && item.kind === "tv" && (item.status === "watched" || s < item.season || (s === item.season && e <= item.episode));

/* Viewings beyond the first: of an episode or a movie, whichever is more of
   the count on the item, the times the whole show was rewatched, and the
   dates in the watch history. The larger, never the sum: they're three
   records of the same viewings. */
const episodeAgain = (item, s, e) => Math.max(epGet(item.epAgain, s, e), item.rewatches || 0, watchTimes(watchKey(item, s, e)).length - 1);
const movieAgain = (item) => Math.max(item.rewatches || 0, watchTimes(watchKey(item)).length - 1);
/* Viewings beyond the first over a whole show, given its `eps` seen and the
   history's own count for it. */
function showAgain(item, eps, logged = 0, under = 0) {
  return Math.max(logged, epSum(item.epAgain), (item.rewatches || 0) * eps + under);
}

/* Every episode seen, as [season, episode], as far as TMDB's counts go. */
function seenEpisodes(item, d) {
  const out = [];
  const end = item.status === "watched" ? latestAired(d) || item : item;
  const seasons = d?.seasons ? Object.keys(d.seasons).map(Number).filter((s) => s <= end.season).sort((a, b) => a - b) : [end.season];
  for (const s of seasons) {
    const last = s === end.season ? end.episode : d?.seasons?.[s] || 0;
    for (let e = 1; e <= last; e++) out.push([s, e]);
  }
  return out;
}
/* A show with `n` full rewatches: each episode seen goes up (or down) with
   it, so the episodes' own counts stay true. */
function withShowAgain(item, n, d) {
  const was = item.rewatches || 0;
  let epAgain = item.epAgain;
  for (const [s, e] of seenEpisodes(item, d)) epAgain = epSet(epAgain, s, e, Math.max(0, Math.max(epGet(epAgain, s, e), was) + n - was));
  return { ...item, rewatches: Math.max(0, n), epAgain };
}
/* An episode watched `n` times beyond the first. Fewer than the show's full
   rewatches means it wasn't all rewatched that often: the other episodes
   keep their counts, the show's comes down. */
function withEpisodeAgain(item, s, e, n, d) {
  let { epAgain, rewatches = 0 } = item;
  if (n < rewatches) {
    for (const [a, b] of seenEpisodes(item, d)) epAgain = epSet(epAgain, a, b, Math.max(epGet(epAgain, a, b), rewatches));
    rewatches = n;
  }
  return { ...item, rewatches, epAgain: epSet(epAgain, s, e, n) };
}

/* ============ A season from TMDB ============ */
const SEASONS_STORE = "tvt:seasons:v1";
const SEASONS_MAX = 160; // past this, the longest-unopened aren't saved
let seasonsMem = null;
const seasonsInflight = new Map();
const seasonText = new Map(); // "id:s:e" → what happens; this visit only
function seasonsAll() {
  if (!seasonsMem) {
    try { seasonsMem = JSON.parse(localStorage.getItem(SEASONS_STORE) || "{}") || {}; } catch { seasonsMem = {}; }
  }
  return seasonsMem;
}
let seasonsSaveTimer = 0;
function saveSeasonsSoon() {
  clearTimeout(seasonsSaveTimer);
  seasonsSaveTimer = setTimeout(() => {
    const all = seasonsAll();
    const keep = Object.keys(all).sort((a, b) => all[b].at - all[a].at).slice(0, SEASONS_MAX);
    try { localStorage.setItem(SEASONS_STORE, JSON.stringify(Object.fromEntries(keep.map((k) => [k, all[k]])))); } catch { try { localStorage.removeItem(SEASONS_STORE); } catch {} }
  }, 600);
}
const seasonKey = (id, s) => `${id}:${s}`;
const cachedSeason = (id, s) => seasonsAll()[seasonKey(id, s)] || null;
/* A season still airing (or only just over) is looked at again after a day,
   one long finished after a month. */
function seasonStale(c) {
  if (!c) return true;
  const settled = c.eps.length && c.eps.every((x) => x.date && Date.now() - Date.parse(x.date) > 45 * DAY_MS);
  return Date.now() - c.at > (settled ? 30 : 1) * DAY_MS;
}
function keepSeason(id, s, r) {
  const eps = (r?.episodes || []).filter((x) => x.episode_number > 0).map((x) => ({
    n: x.episode_number, name: String(x.name || "").slice(0, 120), date: x.air_date || "", rt: x.runtime || 0,
    v: Math.round((x.vote_average || 0) * 10) / 10, vc: x.vote_count || 0, still: x.still_path || "",
  }));
  for (const x of r?.episodes || []) if (x.overview) seasonText.set(`${id}:${s}:${x.episode_number}`, String(x.overview).slice(0, 700));
  seasonsAll()[seasonKey(id, s)] = { at: Date.now(), eps };
}
/* Fetch seasons `nums` of a show: one on its own, or up to 20 in a request. */
async function loadSeasons(id, nums, key) {
  const want = nums.filter((s) => !seasonsInflight.has(seasonKey(id, s)));
  const jobs = nums.map((s) => seasonsInflight.get(seasonKey(id, s))).filter(Boolean);
  for (let i = 0; i < want.length; i += 20) {
    const part = want.slice(i, i + 20);
    const job = (part.length === 1
      ? tmdbGet(`/tv/${id}/season/${part[0]}`, { language: TMDB_LANGUAGE }, key).then((r) => keepSeason(id, part[0], r))
      : tmdbGet(`/tv/${id}`, { language: TMDB_LANGUAGE, append_to_response: part.map((s) => `season/${s}`).join(",") }, key)
        .then((r) => part.forEach((s) => { if (r[`season/${s}`]) keepSeason(id, s, r[`season/${s}`]); }))
    ).finally(() => { part.forEach((s) => seasonsInflight.delete(seasonKey(id, s))); saveSeasonsSoon(); notifyDetails(); });
    part.forEach((s) => seasonsInflight.set(seasonKey(id, s), job));
    jobs.push(job);
  }
  await Promise.all(jobs);
}
/* useSeasons — the seasons `nums` of a show, fetched where missing or old.
   Returns { get(s), error, loading }. */
function useSeasons(id, nums, key) {
  useDetailsVersion();
  const [error, setError] = useStateE("");
  const sig = nums.join(",");
  useEffectE(() => {
    setError("");
    if (!id || !key || !nums.length) return;
    let live = true;
    const want = nums.filter((s) => seasonStale(cachedSeason(id, s)));
    if (want.length) loadSeasons(id, want, key).catch((e) => { if (live) setError(e.message || "Couldn't load the episodes"); });
    return () => { live = false; };
  }, [id, sig, key]);
  return { get: (s) => cachedSeason(id, s), error, loading: nums.some((s) => seasonsInflight.has(seasonKey(id, s))) };
}

/* When something is out, from now: "today", "in 4 days", "in 3 weeks",
   "in 5 months"; "" once it's past. By calendar day here. */
function airsIn(date, now = Date.now()) {
  if (!/^\d{4}-\d\d-\d\d/.test(date || "")) return "";
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const today = new Date(now);
  const days = Math.round((new Date(y, m - 1, d) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / DAY_MS);
  if (days < 0) return "";
  if (days < 2) return days ? "tomorrow" : "today";
  if (days < 21) return `in ${days} days`;
  if (days < 75) return `in ${Math.round(days / 7)} weeks`;
  if (days < 700) return `in ${Math.round(days / 30.4)} months`;
  return `in ${Math.round(days / 365)} years`;
}

/* ============ Shared controls ============ */
/* A count with − and + either side. */
function Stepper({ value, min = 0, max = 99, onChange, label }) {
  const btn = (to, icon, name, off) => (
    <button type="button" onClick={() => onChange(to)} disabled={off} aria-label={name} style={{ ...iconBtn(40), background: "var(--bg-1)", opacity: off ? 0.35 : 1, cursor: off ? "default" : "pointer" }}>{icon}</button>
  );
  return (
    <div role="group" aria-label={label} style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
      {btn(value - 1, <MinusIcon size={18} />, "One fewer", value <= min)}
      <span key={value} aria-live="polite" className="mono tvt-pop" style={{ minWidth: 34, textAlign: "center", fontSize: 19, fontWeight: 500, letterSpacing: "-0.03em" }}>{value}</span>
      {btn(value + 1, <PlusIcon size={18} />, "One more", value >= max)}
    </div>
  );
}
/* ×3, beside something watched three times. */
function TimesBadge({ n }) {
  if (!(n > 1)) return null;
  return (
    <span key={n} className="mono tvt-pop" title={`Watched ${n} times`} style={{
      display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11.5, fontWeight: 600, padding: "2px 7px", borderRadius: 999,
      color: "var(--accent)", background: "color-mix(in oklab, var(--accent) 14%, transparent)", whiteSpace: "nowrap",
    }}><RepeatIcon size={11} />{n}×</span>
  );
}
/* How many times the whole show has been rewatched, by its least rewatched
   episode: a rewatch that began partway isn't one of the whole show. */
function fullRewatches(item, d) {
  const eps = seenEpisodes(item, d);
  return eps.length ? Math.max(item.rewatches || 0, Math.min(...eps.map(([s, e]) => episodeAgain(item, s, e)))) : item.rewatches || 0;
}

const fmtLogged = (min) => new Date(min * 60000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
/* The dates behind a count: the logged ones, newest first, and how many
   viewings have none. */
function WatchDates({ item, s, e, times }) {
  const mins = [...watchTimes(watchKey(item, s, e))].reverse();
  const undated = Math.max(0, times - mins.length);
  if (!mins.length) return <span>No date saved on this device.</span>;
  return (
    <span>
      {mins.slice(0, 4).map(fmtLogged).join(", ")}
      {mins.length > 4 && ` and ${mins.length - 4} more`}
      {undated > 0 && ` · ${undated} without a date`}
    </span>
  );
}

/* ============ Times watched, on the title sheet ============
   A movie you've watched: how many times, with a step up or down for ones
   from before, and a button for tonight's. A show: how many times you've
   been right through it, and a rewatch from the start. */
function TimesWatched({ item, d, onTimes, onAgain, onRewatch, onStop }) {
  useWatchLog(); // redrawn when a date is added
  const tv = item.kind === "tv";
  if (tv ? !(item.status === "watched" || item.season > 1 || item.episode > 0) || item.status === "watchlist" : item.status !== "watched") return null;
  const n = tv ? item.rewatches || 0 : movieAgain(item) + 1;
  const eps = tv ? seenEpisodes(item, d) : [];
  const again = tv ? eps.filter(([s, e]) => episodeAgain(item, s, e) > n).length : 0;
  return (
    <DetailSection title={tv ? "Rewatches" : "Times Watched"}>
      <div style={{ background: "var(--bg-2)", borderRadius: 14, padding: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 500 }}>
              {tv ? (n ? `Rewatched ${n === 1 ? "once" : `${n} times`} in full` : "Not rewatched in full") : n === 1 ? "Watched once" : `Watched ${n} times`}
            </div>
            <div style={{ fontSize: 12.5, color: "var(--ink-dim)", marginTop: 3, lineHeight: 1.4 }}>
              {tv ? (again ? `${plural(again, "episode")} watched ${n ? "more often than that" : "more than once"}` : "Use + for a rewatch from before") : <WatchDates item={item} times={n} />}
            </div>
          </div>
          <Stepper label={tv ? "Full rewatches" : "Times watched"} value={n} min={tv ? 0 : 1} max={tv ? 35 : 99} onChange={(v) => onTimes(item.id, null, tv ? v : v - 1)} />
        </div>
        {tv ? (
          <button type="button" onClick={() => (item.rewatch ? onStop(item.id) : onRewatch(item.id))} style={{ ...ghostBtn(), background: "var(--bg-1)", width: "100%", marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            {item.rewatch ? <XIcon size={12} /> : <RepeatIcon size={16} />}{item.rewatch ? "Stop Rewatching" : "Rewatch from the Start"}
          </button>
        ) : (
          <button type="button" onClick={() => onAgain(item.id)} style={{ ...ghostBtn(), background: "var(--bg-1)", width: "100%", marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <RepeatIcon size={16} />Watched It Again Today
          </button>
        )}
      </div>
    </DetailSection>
  );
}

/* ============ The episodes ============ */
const seasonNums = (d) => (d?.seasons ? Object.keys(d.seasons).map(Number).sort((a, b) => a - b) : []);
const epOut = (d, s, e, date) => (date ? Date.parse(date) <= Date.now() : !unpremiered(d) && (!d?.last || s < d.last[0] || (s === d.last[0] && e <= d.last[1])));
const EP_BROWSE = 5; // seasons shown before "Show All"

/* The seasons of a show. In your library it opens at the season your next
   episode is in, with the ones behind you folded into one line; browsing, the
   first few seasons show and the rest are a tap away. `hide` keeps the names
   of episodes you haven't seen out of sight. */
function EpisodesSection({ item, d, tmdbId, tmdbKey, hide, onSee, onOpen, onSeason }) {
  const nums = seasonNums(d);
  const started = item && item.status !== "watchlist";
  // While you're rewatching, where the rewatch has got to.
  const next = started ? nextEpisode(atRewatch(item), d) : null;
  const here = !nums.length ? 0 : started ? (next && nums.includes(next.season) ? next.season : nums.includes(item.season) ? item.season : nums[nums.length - 1]) : nums[0];
  // The season you're on is a shelf of stills; the seasons under it fold.
  // Without TMDB there are no stills, so that season's list opens instead.
  const [open, setOpen] = useStateE(() => new Set(!tmdbKey && started && item.status === "watching" ? [here] : []));
  const [past, setPast] = useStateE(false);
  const [all, setAll] = useStateE(false);
  // On to the next season: it opens as the one behind folds away.
  useEffectE(() => { if (!tmdbKey && started && item.status === "watching" && here) setOpen((o) => (o.has(here) ? o : new Set(o).add(here))); }, [here]);
  if (!nums.length || !tmdbId) return null;
  const toggle = (s) => setOpen((o) => { const n = new Set(o); if (n.has(s)) n.delete(s); else n.add(s); return n; });
  const behind = started ? nums.filter((s) => s < here) : [];
  const ahead = nums.filter((s) => s >= here || !started);
  const folded = behind.length > 1 && !past;
  const list = [...(folded ? [] : behind), ...(all ? ahead : ahead.slice(0, EP_BROWSE))];
  const line = { width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "0 14px", minHeight: 54, margin: 0, background: "none", border: "none", textAlign: "left", color: "inherit", font: "inherit", cursor: "pointer" };
  return (
    <>
    {tmdbKey && <EpisodeShelf key={here} s={here} item={item} d={d} tmdbId={tmdbId} tmdbKey={tmdbKey} hide={hide} next={next} onOpen={onOpen} />}
    <DetailSection title={nums.length > 1 ? "All Seasons" : "All Episodes"}>
      <div style={{ background: "var(--bg-2)", borderRadius: 14, overflow: "hidden" }}>
        {folded && (
          <button type="button" className="tvt-wide-btn" onClick={() => setPast(true)} aria-expanded={false} style={line}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14.5, fontWeight: 500 }}>Seasons {behind[0]}–{behind[behind.length - 1]}</span>
              <span style={{ display: "block", fontSize: 12, color: "var(--ink-dim)", marginTop: 1 }}>Watched. Tap to show them</span>
            </span>
            <span style={{ color: "var(--ok)", display: "inline-flex" }}><CheckIcon size={16} /></span>
            <FoldChevron open={false} />
          </button>
        )}
        {list.map((s, i) => (
          <SeasonFold key={s} s={s} first={!i && !folded} open={open.has(s)} onToggle={() => toggle(s)} item={item} d={d} tmdbId={tmdbId} tmdbKey={tmdbKey}
            hide={hide} next={next} onSee={onSee} onOpen={onOpen} onSeason={onSeason} />
        ))}
        {!all && ahead.length > EP_BROWSE && (
          <button type="button" className="tvt-wide-btn" onClick={() => setAll(true)} style={{ ...line, justifyContent: "center", color: "var(--accent)", fontSize: 13.5, borderTop: "1px solid var(--line-soft)" }}>
            Show All {nums.length} Seasons
          </button>
        )}
      </div>
    </DetailSection>
    </>
  );
}

/* One season's episodes as a shelf of stills, starting at the one you're
   up to. Tap one for its sheet. */
function EpisodeShelf({ s, item, d, tmdbId, tmdbKey, hide, next, onOpen }) {
  const { get } = useSeasons(tmdbId, [s], tmdbKey);
  const eps = get(s)?.eps || [];
  const row = useRefE(null);
  const at = next && next.season === s ? next.episode : 0;
  useEffectE(() => {
    const el = row.current, card = at > 1 && el?.children[eps.findIndex((x) => x.n === at)];
    if (card) el.scrollLeft = card.offsetLeft - el.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft);
  }, [at, eps.length]);
  if (!eps.length) return null;
  return (
    <section style={{ padding: "28px var(--pad-r) 0 var(--pad-l)" }}>
      <SectionHeader title={`Season ${s}`} detail={plural(eps.length, "episode")} />
      <div className="tvt-shelf" ref={row}>
        {eps.map((x) => {
          const out = epOut(d, s, x.n, x.date);
          const seen = !!item && item.status !== "watchlist" && epSeen(item, s, x.n) && out;
          const veiled = hide && !seen;
          const soon = !out && airsIn(x.date);
          return (
            <button key={x.n} type="button" className="tvt-wide tvt-wide-btn tvt-wide-open" onClick={() => onOpen({ s, e: x.n })}>
              <span className={"tvt-wide-pic" + (x.n === at ? " is-next" : "")} style={{ opacity: out ? 1 : 0.6 }}>
                <Backdrop path={(!veiled && x.still) || d.backdrop} title={d.title} />
                {seen && <span className="tvt-wide-seen" role="img" aria-label="Watched"><CheckIcon size={13} /></span>}
              </span>
              <span className="tvt-wide-text" style={{ paddingRight: 0 }}>
                <span style={{ display: "block", fontSize: 11, fontWeight: 600, letterSpacing: "0.02em", color: x.n === at ? "var(--accent)" : "var(--ink-faint)" }}>{x.n === at ? `Up next · Episode ${x.n}` : `Episode ${x.n}`}</span>
                {!veiled && x.name && <span className="tvt-line-title">{x.name}</span>}
                <span className="tvt-line-sub">{[soon ? `Airs ${soon}` : x.date && fmtDate(x.date), out && fmtRuntime(x.rt)].filter(Boolean).join(" · ") || "No date yet"}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SeasonFold({ s, first, open, onToggle, item, d, tmdbId, tmdbKey, hide, next, onSee, onOpen, onSeason }) {
  const { get, error, loading } = useSeasons(tmdbId, open ? [s] : [], tmdbKey);
  const total = d.seasons[s] || 0;
  const started = item && item.status !== "watchlist";
  const seen = !started ? 0 : item.status === "watched" ? (d.last && s === d.last[0] ? Math.min(total, d.last[1]) : d.last && s > d.last[0] ? 0 : total) : s < item.season ? total : s === item.season ? Math.min(item.episode, total) : 0;
  const c = get(s);
  // Without TMDB's list (no key, offline), the numbers alone.
  const eps = c?.eps.length ? c.eps : Array.from({ length: total }, (_, i) => ({ n: i + 1, name: "", date: "", v: 0, vc: 0 }));
  return (
    <div style={{ borderTop: first ? "none" : "1px solid var(--line-soft)" }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <button type="button" onClick={onToggle} aria-expanded={open} style={{
          flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "8px 4px 8px 14px", minHeight: 54, margin: 0,
          background: "none", border: "none", textAlign: "left", color: "inherit", font: "inherit", cursor: "pointer",
        }}>
          <FoldChevron open={open} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 14.5, fontWeight: 500 }}>Season {s}</span>
              <span className="mono" style={{ fontSize: 12, color: "var(--ink-dim)" }}>{started && seen ? `${seen} of ${total}` : plural(total, "episode")}</span>
            </span>
            {started && seen > 0 && <ProgressBar value={seen / total} height={3} color={seen >= total ? "var(--ok)" : undefined} style={{ marginTop: 6, background: "var(--fill)" }} />}
          </span>
        </button>
        {item && <MoreButton onClick={() => onSeason(s, eps, seen)} label={`Season ${s} options`} size={40} style={{ background: "transparent", marginRight: 6 }} />}
      </div>
      <Collapse open={open}>
        <div style={{ paddingBottom: 6 }}>
          {error && !c && <div style={{ fontSize: 12.5, color: "var(--ink-dim)", padding: "2px 14px 8px" }}>{error}</div>}
          {loading && !c && <div style={{ fontSize: 12.5, color: "var(--ink-dim)", padding: "2px 14px 8px" }}>Loading names and dates…</div>}
          {open && eps.map((x) => <EpisodeRow key={x.n} x={x} s={s} item={item} d={d} hide={hide} isNext={next && next.season === s && next.episode === x.n} onSee={onSee} onOpen={onOpen} />)}
        </div>
      </Collapse>
    </div>
  );
}

function EpisodeRow({ x, s, item, d, hide, isNext, onSee, onOpen }) {
  const seen = item && item.status !== "watchlist" && epSeen(item, s, x.n) && epOut(d, s, x.n, x.date);
  const out = epOut(d, s, x.n, x.date);
  const veiled = hide && !seen;
  const name = veiled || !x.name ? `Episode ${x.n}` : x.name;
  const mine = item ? epGet(item.epStars, s, x.n) / 2 : 0;
  const times = seen ? episodeAgain(item, s, x.n) + 1 : 0;
  const soon = !out && airsIn(x.date);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "0 8px 0 14px", background: isNext ? "color-mix(in oklab, var(--accent) 9%, transparent)" : "none" }}>
      <button type="button" className="tvt-wide-btn" onClick={() => onOpen({ s, e: x.n })} style={{
        flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "8px 0", minHeight: 52, margin: 0,
        background: "none", border: "none", textAlign: "left", color: "inherit", font: "inherit", cursor: "pointer",
      }}>
        <span className="mono" style={{ width: 24, flexShrink: 0, fontSize: 13.5, fontWeight: 600, color: isNext ? "var(--accent)" : "var(--ink-faint)" }}>{x.n}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 13.5, fontWeight: 500, color: out ? "var(--ink)" : "var(--ink-dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 2, fontSize: 12, color: "var(--ink-dim)", whiteSpace: "nowrap" }}>
            {soon ? <span style={{ color: "var(--accent)", fontWeight: 500 }}>Airs {soon}</span> : x.date ? <span>{fmtDate(x.date)}</span> : isNext ? <span>Up next</span> : !x.name ? null : <span>No date yet</span>}
            {out && x.vc > 2 && <span className="mono">{x.v.toFixed(1)}</span>}
            <Stars value={mine} size={11} />
            <TimesBadge n={times} />
          </span>
        </span>
      </button>
      {item && out && (
        <button type="button" onClick={() => (seen ? onOpen({ s, e: x.n }) : onSee(s, x.n))} aria-label={seen ? `Season ${s} episode ${x.n}, watched` : `Watched up to season ${s} episode ${x.n}`} style={{
          ...iconBtn(40), background: "none",
        }}>
          <span key={seen ? "on" : "off"} className={seen ? "tvt-check-pop" : undefined} style={{
            width: 26, height: 26, borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center",
            background: seen ? "var(--btn)" : "transparent", color: "var(--btn-ink)", boxShadow: seen ? "none" : "inset 0 0 0 1.5px var(--ink-faint)",
          }}>{seen && <CheckIcon size={14} />}</span>
        </button>
      )}
    </div>
  );
}

/* ============ One episode ============ */
function EpisodeSheet({ at, title, item, d, tmdbId, tmdbKey, hide, onSee, onUnsee, onStars, onTimes, onAgain, onRewatchFrom, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  const { s, e } = at;
  const { get } = useSeasons(tmdbId, [s], tmdbKey);
  useWatchLog();
  const [peek, setPeek] = useStateE(false);
  const x = get(s)?.eps.find((y) => y.n === e) || { n: e, name: "", date: "", v: 0, vc: 0, rt: 0, still: "" };
  const out = epOut(d, s, e, x.date);
  const mine = item && item.status !== "watchlist" ? item : null;
  const seen = !!mine && out && epSeen(mine, s, e);
  const veiled = hide && !seen && !peek;
  const text = seasonText.get(`${tmdbId}:${s}:${e}`);
  const times = seen ? episodeAgain(mine, s, e) + 1 : 0;
  const soon = !out && airsIn(x.date);
  const facts = [x.date && fmtDate(x.date), fmtRuntime(x.rt || d?.rt), x.vc > 2 && `${x.v.toFixed(1)} on TMDB`].filter(Boolean).join(" · ");
  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} zIndex={76} maxWidth={560} label={`${title}, season ${s} episode ${e}`}>
      <ModalHead eyebrow={`${title} · S${s} E${e}`} title={veiled || !x.name ? `Episode ${e}` : x.name} onClose={close} />
      {x.still && (
        <div style={{ position: "relative", aspectRatio: "16 / 9", borderRadius: 14, overflow: "hidden", marginBottom: 12 }}>
          <span style={{ position: "absolute", inset: 0, filter: veiled ? "blur(26px)" : "none", transform: veiled ? "scale(1.15)" : "none", transition: "filter 0.3s ease" }}><Backdrop path={x.still} title={title} size="w780" /></span>
        </div>
      )}
      <div style={{ fontSize: 13, color: "var(--ink-dim)" }}>{facts}{soon && <span style={{ color: "var(--accent)", fontWeight: 500 }}>{facts && " · "}Airs {soon}</span>}</div>
      {veiled ? (
        <button type="button" onClick={() => setPeek(true)} style={{ ...ghostBtn(), marginTop: 12 }}>Show the Name and Story</button>
      ) : text && <div style={{ fontSize: 13.5, lineHeight: 1.45, marginTop: 10 }}>{text}</div>}

      {item && out && !seen && (
        <button type="button" onClick={() => onSee(s, e)} style={{ ...accentBtn(), width: "100%", marginTop: 18, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}><CheckIcon size={16} />Watched up to Here</button>
      )}
      {seen && (
        <>
          <div className="label" style={{ margin: "20px 0 8px" }}>Your rating</div>
          <RatingInput value={epGet(mine.epStars, s, e) / 2} onChange={(v) => onStars(item.id, s, e, v)} />
          <div style={{ background: "var(--bg-2)", borderRadius: 14, padding: 14, marginTop: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 500 }}>{times === 1 ? "Watched once" : `Watched ${times} times`}</div>
                <div style={{ fontSize: 12.5, color: "var(--ink-dim)", marginTop: 3, lineHeight: 1.4 }}><WatchDates item={mine} s={s} e={e} times={times} /></div>
              </div>
              <Stepper label="Times watched" value={times} min={1} max={36} onChange={(v) => onTimes(item.id, { s, e }, v - 1)} />
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button type="button" onClick={() => onAgain(item.id, { s, e })} style={{ ...ghostBtn(), background: "var(--bg-1)", flex: 1, padding: "9px 8px" }}>Watched Again</button>
              <button type="button" onClick={() => { onRewatchFrom(item.id, { s, e }); close(); }} style={{ ...ghostBtn(), background: "var(--bg-1)", flex: 1, padding: "11px 8px" }}>Rewatch from Here</button>
            </div>
          </div>
          <button type="button" onClick={() => { onUnsee(s, e); close(); }} style={{ ...ghostBtn(), width: "100%", marginTop: 12, color: "var(--ink-dim)" }}>I Haven't Watched This One Yet</button>
        </>
      )}
    </ModalFrame>
  );
}

/* ============ How the episodes rate ============
   TMDB's rating of each episode as a dot along the show, season by season,
   with your own stars (out of 10, to share the scale) where you've given
   them. Tap or slide to read one; the best and the lowest are under it. */
const CHART_H = 150;
function EpisodeRatings({ item, d, tmdbId, tmdbKey, hide, onOpen }) {
  const nums = seasonNums(d).filter((s) => !d.last || s <= d.last[0]);
  const cached = nums.length > 0 && nums.every((s) => cachedSeason(tmdbId, s));
  const [asked, setAsked] = useStateE(false);
  const { get, error, loading } = useSeasons(tmdbId, asked || cached ? nums : [], tmdbKey);
  const [pick, setPick] = useStateE(null);
  const box = useRefE(null);
  const [w, setW] = useStateE(320);
  const pts = [];
  for (const s of nums) for (const x of get(s)?.eps || []) {
    const mine = item ? epGet(item.epStars, s, x.n) : 0;
    if ((x.vc > 2 && x.v > 0) || mine) pts.push({ s, e: x.n, name: x.name, v: x.vc > 2 ? x.v : 0, mine, seen: item && item.status !== "watchlist" && epSeen(item, s, x.n) });
  }
  const ready = pts.filter((p) => p.v).length >= 4;
  useLayoutEffectE(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(el.clientWidth || 320);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);
  if (!nums.length || !tmdbId || !tmdbKey || unpremiered(d)) return null;
  if (!ready) {
    if (asked && !loading && !error) return <DetailSection title="Episode Ratings"><div style={{ fontSize: 13, color: "var(--ink-dim)" }}>Not enough people have rated these episodes on TMDB yet.</div></DetailSection>;
    return (
      <DetailSection title="Episode Ratings">
        <button type="button" onClick={() => setAsked(true)} disabled={loading} style={{ ...ghostBtn(), width: "100%" }}>{loading ? "Loading…" : "Show the Chart"}</button>
        {error && <div style={{ fontSize: 12.5, color: "var(--ink-dim)", marginTop: 8 }}>{error}</div>}
      </DetailSection>
    );
  }
  const L = 22, R = 6, T = 8, B = 18;
  const values = pts.flatMap((p) => [p.v, p.mine]).filter(Boolean);
  const lo = Math.max(0, Math.min(8, Math.floor(Math.min(...values))));
  const step = (w - L - R) / Math.max(1, pts.length - 1 || 1);
  const X = (i) => (pts.length === 1 ? w / 2 : L + i * step);
  const Y = (v) => T + (1 - (v - lo) / (10 - lo)) * (CHART_H - T - B);
  const r = step > 9 ? 4 : step > 5 ? 3 : 2;
  const rated = pts.filter((p) => p.v);
  const best = rated.reduce((a, p) => (p.v > a.v ? p : a)), worst = rated.reduce((a, p) => (p.v < a.v ? p : a));
  const anyMine = pts.some((p) => p.mine);
  const nameOf = (p) => (hide && !p.seen ? `Episode ${p.e}` : p.name || `Episode ${p.e}`);
  const starts = nums.map((s) => ({ s, i: pts.findIndex((p) => p.s === s), last: pts.findLastIndex ? pts.findLastIndex((p) => p.s === s) : pts.length - 1 - [...pts].reverse().findIndex((p) => p.s === s) })).filter((x) => x.i >= 0);
  const sel = pick != null ? pts[pick] : null;
  const choose = (ev) => {
    const rect = box.current.getBoundingClientRect();
    setPick(Math.min(pts.length - 1, Math.max(0, Math.round((ev.clientX - rect.left - L) / step))));
  };
  const avg = rated.reduce((a, p) => a + p.v, 0) / rated.length;
  const ticks = range(lo, 10).filter((t) => 10 - lo <= 4 || (10 - t) % 2 === 0);
  const gap = Math.max(1, Math.ceil(starts.length / Math.floor((w - L) / 26)));
  return (
    <DetailSection title="Episode Ratings">
      <div style={{ background: "var(--bg-2)", borderRadius: 14, padding: 14 }}>
        <div style={{ fontSize: 14, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sel ? `S${sel.s} E${sel.e}: ${nameOf(sel)}` : `${avg.toFixed(1)} on average`}</div>
        <div style={{ fontSize: 12, color: "var(--ink-dim)", marginTop: 1 }}>
          {sel ? [sel.v && `${sel.v.toFixed(1)} on TMDB`, sel.mine && `you gave it ${fmtRating(sel.mine / 2)} stars`].filter(Boolean).join(" · ") : `${plural(rated.length, "episode")} rated on TMDB. Tap the chart to read one`}
        </div>
        {anyMine && (
          <div style={{ display: "flex", gap: 14, marginTop: 10, fontSize: 11.5, color: "var(--ink-dim)" }}>
            <LegendKey color="var(--chart-tv)" label="TMDB" /><LegendKey color="var(--chart-star)" label="Your stars, out of 10" />
          </div>
        )}
        <div ref={box} style={{ marginTop: 12, touchAction: "pan-y", cursor: "pointer" }} onPointerDown={choose} onPointerMove={(ev) => { if (ev.buttons) choose(ev); }}>
          <svg width={w} height={CHART_H} viewBox={`0 0 ${w} ${CHART_H}`} role="img" aria-label={`Episode ratings, ${avg.toFixed(1)} on average. Best: season ${best.s} episode ${best.e}, ${best.v}. Lowest: season ${worst.s} episode ${worst.e}, ${worst.v}.`} style={{ display: "block" }}>
            {ticks.map((t) => (
              <g key={t}><line x1={L} x2={w - R} y1={Y(t)} y2={Y(t)} stroke="var(--line)" strokeWidth="1" /><text x={L - 7} y={Y(t) + 3.5} textAnchor="end" fontSize="10.5" fill="var(--ink-faint)">{t}</text></g>
            ))}
            {starts.map(({ s, i, last }, k) => (
              <g key={s}>
                <polyline fill="none" stroke="var(--chart-tv)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" opacity="0.45" points={pts.slice(i, last + 1).map((p, j) => (p.v ? `${X(i + j)},${Y(p.v)}` : "")).filter(Boolean).join(" ")} />
                {k % gap === 0 && <text x={Math.min(w - 12, (X(i) + X(last)) / 2)} y={CHART_H - 3} textAnchor="middle" fontSize="10.5" fill="var(--ink-faint)">S{s}</text>}
              </g>
            ))}
            {sel && <line x1={X(pick)} x2={X(pick)} y1={T} y2={CHART_H - B} stroke="var(--ink-faint)" strokeWidth="1" />}
            {pts.map((p, i) => p.v > 0 && <circle key={`v${i}`} cx={X(i)} cy={Y(p.v)} r={pick === i ? 5 : r} fill="var(--chart-tv)" stroke="var(--bg-2)" strokeWidth={r > 2 ? 1.5 : 0} />)}
            {pts.map((p, i) => p.mine > 0 && <circle key={`m${i}`} cx={X(i)} cy={Y(p.mine)} r={pick === i ? 5 : r} fill="var(--chart-star)" stroke="var(--bg-2)" strokeWidth={r > 2 ? 1.5 : 0} />)}
          </svg>
        </div>
        {best.v !== worst.v && [["Best", best], ["Lowest", worst]].map(([l, p]) => (
          <button key={l} type="button" className="tvt-wide-btn" onClick={() => onOpen({ s: p.s, e: p.e })} style={{
            width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "9px 0", minHeight: 44, margin: 0, border: "none", borderTop: "1px solid var(--line-soft)",
            background: "none", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer", marginTop: l === "Best" ? 10 : 0,
          }}>
            <span style={{ width: 52, flexShrink: 0, fontSize: 12, color: "var(--ink-dim)" }}>{l}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>S{p.s} E{p.e} · {nameOf(p)}</span>
            <span className="mono" style={{ fontSize: 13.5, fontWeight: 600 }}>{p.v.toFixed(1)}</span>
          </button>
        ))}
      </div>
    </DetailSection>
  );
}

/* ============ A season's watch dates ============
   Asks for a day; onPick gets it as a Date at noon. */
function DateSheet({ title, sub, onPick, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  const today = new Date().toLocaleDateString("en-CA");
  const [day, setDay] = useStateE(today);
  const ok = /^\d{4}-\d\d-\d\d$/.test(day) && day <= today && day >= "1950-01-01";
  const save = (e) => {
    e.preventDefault();
    if (!ok || closing) return;
    const [y, m, d] = day.split("-").map(Number);
    onPick(new Date(y, m - 1, d, 12));
    close();
  };
  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} zIndex={80} maxWidth={460} label={title}>
      <form onSubmit={save}>
        <ModalHead eyebrow={sub} title={title} onClose={close} />
        <Field label="Watched on" htmlFor="tvt-day">
          <input id="tvt-day" type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} style={{ ...fieldStyle(), minHeight: 48 }} />
        </Field>
        <button type="submit" disabled={!ok} style={{ ...accentBtn(), width: "100%", opacity: ok ? 1 : 0.4 }}>Set Dates</button>
      </form>
    </ModalFrame>
  );
}
/* The new history for a season's episodes seen, `eps` as [{ n, date, rt }]:
   "aired" (each on the day it came out), "clear", or a Date (all that day,
   an episode apart). Only the first viewing's date changes; rewatches keep
   theirs. A first viewing can't come after a rewatch, so an episode whose
   rewatch is before the new date is left out, with all its dates as they are.
   Clearing takes them all. Returns [key, minutes] pairs for setWatchTimes. */
function seasonDates(item, s, eps, how, rt = 45) {
  const gap = how instanceof Date ? Math.max(4, Math.min(rt || 45, Math.floor(660 / Math.max(1, eps.length)))) : 0;
  return eps.flatMap((x, i) => {
    const key = watchKey(item, s, x.n);
    const rest = watchTimes(key).slice(1);
    if (how === "clear") return [[key, []]];
    let at = 0;
    if (how === "aired") {
      if (!x.date) return [];
      const [y, m, d] = x.date.split("-").map(Number);
      at = new Date(y, m - 1, d, 20, 0).getTime() / 60000 + i * 4; // never three within minutes: they'd read as a bulk mark
    } else at = how.getTime() / 60000 + i * gap;
    return rest.length && rest[0] <= at ? [] : [[key, [Math.floor(at), ...rest]]];
  });
}

Object.assign(window, {
  cleanEpMap, epGet, epSet, epMax, epSum, trackFields, epSeen, episodeAgain, movieAgain, showAgain, seenEpisodes, withShowAgain, fullRewatches, withEpisodeAgain,
  cachedSeason, seasonStale, loadSeasons, useSeasons, airsIn, Stepper, TimesBadge, TimesWatched, EpisodesSection, EpisodeSheet, EpisodeRatings, DateSheet, seasonDates,
});
