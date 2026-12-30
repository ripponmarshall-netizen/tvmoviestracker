/* recent.jsx — Profile's Recent Activity: what you've logged lately, newest
   first, in tabs for shows and movies, under the day you logged it: a page of
   its own over Profile.

   Shows and movies come from the watch history (watchlog.jsx), a show's
   episodes on one day gathered into one row. That history is only on the
   device it was logged on, so a title whose latest watch isn't in it (logged
   on your iPad, say) comes from the date the title itself carries, which
   syncs. */
const { useState: useStateR, useMemo: useMemoR } = React;

const RECENT_TABS = [{ v: "tv", l: "Shows" }, { v: "movie", l: "Movies" }];
const RECENT_STEP = 25; // rows to begin with
const RECENT_MORE = 50; // and with each Show More

/* [[2, 4], [2, 5], [2, 6], [3, 1]] as "S2 · E4–6, S3 · E1". */
function epRuns(eps) {
  const runs = [];
  for (const [s, e] of [...eps].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const r = runs[runs.length - 1];
    if (r && r.s === s && e <= r.to + 1) r.to = Math.max(r.to, e); else runs.push({ s, from: e, to: e });
  }
  const text = runs.slice(0, 2).map((r) => `S${r.s} · E${r.from}${r.to > r.from ? `–${r.to}` : ""}`).join(", ");
  return runs.length > 2 ? `${text} and more` : text;
}

/* The rows for each tab: { key, at (ms), item, line, again }, newest first. */
function recentActivity(items, events, now = Date.now()) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const tv = new Map(), movie = [], latest = new Map(); // latest: item id → its last logged time
  for (const ev of events) {
    const item = byId.get(ev.id);
    if (!item || ev.at > now + DAY_MS) continue;
    latest.set(ev.id, Math.max(latest.get(ev.id) || 0, ev.at));
    if (ev.kind === "movie") { movie.push({ key: `${ev.id}:${ev.at}`, at: ev.at, item, line: item.year, again: ev.again }); continue; }
    const k = `${ev.id}:${dayKeyOf(new Date(ev.at))}`;
    const row = tv.get(k) || { key: k, at: 0, item, eps: [], again: false };
    row.at = Math.max(row.at, ev.at);
    row.eps.push([ev.season, ev.episode]);
    row.again = row.again || ev.again;
    tv.set(k, row);
  }
  const shows = [...tv.values()].map((r) => ({ ...r, n: r.eps.length, line: epRuns(r.eps) }));
  for (const i of items) {
    const at = isoTime(i.lastWatched);
    // Within ten minutes of a logged one is the same viewing.
    if (!at || i.status === "watchlist" || at <= (latest.get(i.id) || 0) + 6e5) continue;
    const place = i.rewatch || i;
    if (i.kind === "movie") { if (i.status === "watched") movie.push({ key: `${i.id}:own`, at, item: i, line: i.year }); }
    else if (place.episode > 0 || place.season > 1) shows.push({ key: `${i.id}:own`, at, item: i, n: 1, line: place.episode > 0 ? `S${place.season} · E${place.episode}` : `Season ${place.season - 1}`, again: !!i.rewatch });
  }
  const newest = (l) => l.sort((a, b) => b.at - a.at);
  return { tv: newest(shows), movie: newest(movie) };
}

/* "Today", "Yesterday", "Monday" this week, then the date. */
function recentDay(at, now = Date.now()) {
  const d = dayStart(at), days = Math.round((dayStart(now) - d) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return fmtDay(d, { weekday: "long" });
  return fmtDay(d, { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}

function RecentView({ items, back, onOpenItem }) {
  const { events, version } = useWatchLog();
  const all = useMemoR(() => recentActivity(items, events), [items, version]);
  const [view, setView] = useListView("recent", { tab: "tv" });
  const tab = all[view.tab] ? view.tab : "tv";
  const [shown, setShown] = useStateR(RECENT_STEP);
  const rows = all[tab];
  const list = rows.slice(0, shown);
  let day = "";
  return (
    <main className="tvt-view tvt-push tvt-page" style={{ padding: "8px var(--pad-r) calc(120px + var(--safe-bottom)) var(--pad-l)" }}>
      <ScreenTitle title="Recent Activity" back={back} />
      <SegToggle full options={RECENT_TABS} value={tab} onChange={(v) => { setView({ tab: v }); setShown(RECENT_STEP); }} label="Recent activity" />
      <div key={tab} style={{ marginTop: 8 }}>
        {list.map((r) => {
          const label = recentDay(r.at);
          const head = label !== day;
          day = label;
          return (
            <React.Fragment key={r.key}>
              {head && <h3 className="tvt-day">{label}</h3>}
              <button type="button" className="tvt-wide-btn tvt-line" onClick={() => onOpenItem(r.item)}>
                <Poster item={r.item} size={42} ratio={1.5} radius={8} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="tvt-line-title">{r.item.title}</span>
                  <span className="tvt-line-sub">{[r.line, r.n > 1 ? `${r.n} episodes` : ""].filter(Boolean).join(" · ")}</span>
                </span>
                {r.again && <span role="img" aria-label="Watched again" title="Watched again" style={{ color: "var(--accent)", display: "inline-flex" }}><RepeatIcon size={14} /></span>}
                <Stars value={r.item.rating} size={11} />
              </button>
            </React.Fragment>
          );
        })}
        {!rows.length && (
          <div style={{ fontSize: 13, color: "var(--ink-dim)", padding: "14px 0" }}>
            {`${tab === "tv" ? "Episodes" : "Movies"} you log show up here.`}
          </div>
        )}
        {rows.length > shown && <button type="button" onClick={() => setShown((n) => n + RECENT_MORE)} style={{ ...wideBtn(), marginTop: 16 }}>Show More</button>}
      </div>
    </main>
  );
}

Object.assign(window, { recentActivity, recentDay, epRuns, RecentView });
