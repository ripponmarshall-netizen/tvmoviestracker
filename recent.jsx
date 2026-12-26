/* recent.jsx — Profile's Recent Activity: what you've logged lately, newest
   first, in tabs for shows, movies and books, under the day you logged it. It's
   a drop-down, shut until you open it (and then as you left it).

   Shows and movies come from the watch history (watchlog.jsx), a show's
   episodes on one day gathered into one row. That history is only on the
   device it was logged on, so a title whose latest watch isn't in it (logged
   on your iPad, say) comes from the date the title itself carries, which
   syncs. Books aren't in the history: theirs are the day you finished one,
   or last moved its page on, which sync too. */
const { useState: useStateR, useMemo: useMemoR } = React;

const RECENT_TABS = [{ v: "tv", l: "Shows" }, { v: "movie", l: "Movies" }, { v: "book", l: "Books" }];
const RECENT_STEP = 6; // rows to begin with
const RECENT_MORE = 20; // and with each Show More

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
function recentActivity(items, books, events, now = Date.now()) {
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
  const read = [];
  for (const b of books) {
    if (b.status === "watchlist") continue;
    const done = b.status === "watched";
    const at = done ? isoTime(b.finished) || isoTime(b.lastWatched) : isoTime(b.lastWatched);
    if (at) read.push({ key: b.id, at, item: b, line: done ? "Finished" : b.page ? (b.pages ? `Page ${b.page} of ${b.pages}` : `Page ${b.page}`) : "Started", again: done && b.rewatches > 0 });
  }
  const newest = (l) => l.sort((a, b) => b.at - a.at);
  return { tv: newest(shows), movie: newest(movie), book: newest(read) };
}

/* "Today", "Yesterday", "Monday" this week, then the date. */
function recentDay(at, now = Date.now()) {
  const d = dayStart(at), days = Math.round((dayStart(now) - d) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return fmtDay(d, { weekday: "long" });
  return fmtDay(d, { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}

function RecentActivity({ items, books, onOpenItem, onOpenBook }) {
  const { events, version } = useWatchLog();
  const all = useMemoR(() => recentActivity(items, books, events), [items, books, version]);
  const [view, setView] = useListView("recent", { tab: "tv" });
  const tab = all[view.tab] ? view.tab : "tv";
  const [shown, setShown] = useStateR(RECENT_STEP);
  const [open, toggle] = useFold("profile:recent", false);
  const rows = all[tab];
  if (!all.tv.length && !all.movie.length && !all.book.length) return null;
  const list = rows.slice(0, shown);
  let day = "";
  // Shut, it's one line: the last thing you logged, of any kind.
  const last = [all.tv[0], all.movie[0], all.book[0]].filter(Boolean).sort((a, b) => b.at - a.at)[0];
  return (
    <Card style={{ marginBottom: 26, padding: 0 }}>
      <h3 style={{ margin: 0, font: "inherit" }}>
        <button type="button" className="tvt-wide-btn" onClick={toggle} aria-expanded={open} style={{
          width: "100%", display: "flex", alignItems: "center", gap: 12, minHeight: 58, padding: "9px 14px", margin: 0,
          background: "none", border: "none", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer",
        }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14.5, fontWeight: 600, letterSpacing: "-0.01em" }}>Recent Activity</span>
            <span className="tvt-line-sub">{last.item.title} · {recentDay(last.at)}</span>
          </span>
          <span aria-hidden style={{ display: "inline-flex", color: "var(--ink-dim)", transform: open ? "rotate(180deg)" : "none", transition: "transform 0.3s var(--ease-snappy)" }}><ChevronIcon dir="down" size={15} /></span>
        </button>
      </h3>
      <Collapse open={open}>
        <div style={{ padding: "2px 14px 6px" }}>
          <SegToggle full small options={RECENT_TABS} value={tab} onChange={(v) => { setView({ tab: v }); setShown(RECENT_STEP); }} label="Recent activity" />
          <div key={tab}>
            {list.map((r) => {
              const label = recentDay(r.at);
              const head = label !== day;
              day = label;
              return (
                <React.Fragment key={r.key}>
                  {head && <div className="tvt-day">{label}</div>}
                  <button type="button" className="tvt-wide-btn tvt-line" onClick={() => (tab === "book" ? onOpenBook(r.item) : onOpenItem(r.item))}>
                    <Poster item={tab === "book" ? bookArt(r.item) : r.item} size={34} ratio={1.5} radius={7} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="tvt-line-title">{r.item.title}</span>
                      <span className="tvt-line-sub">{[r.line, tab === "book" ? r.item.author : r.n > 1 ? `${r.n} episodes` : ""].filter(Boolean).join(" · ")}</span>
                    </span>
                    {r.again && <span role="img" aria-label={tab === "book" ? "Read again" : "Watched again"} title={tab === "book" ? "Read again" : "Watched again"} style={{ color: "var(--accent)", display: "inline-flex" }}><RepeatIcon size={14} /></span>}
                    <Stars value={r.item.rating} size={11} />
                  </button>
                </React.Fragment>
              );
            })}
            {!rows.length && (
              <div style={{ fontSize: 12.5, color: "var(--ink-dim)", padding: "18px 4px", textAlign: "center" }}>
                {tab === "book" ? "Books you start or finish show up here." : `${tab === "tv" ? "Episodes" : "Movies"} you log show up here.`}
              </div>
            )}
            {rows.length > shown && (
              <button type="button" className="tvt-link" onClick={() => setShown((n) => n + RECENT_MORE)} style={{ width: "100%", borderTop: "1px solid var(--line-soft)" }}>Show More</button>
            )}
          </div>
        </div>
      </Collapse>
    </Card>
  );
}

Object.assign(window, { recentActivity, epRuns, RecentActivity });
