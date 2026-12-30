/* browse.jsx — the Watching and Explore screens, and the poster cards and
   shelves (rows that scroll sideways) they're built from. */
const { useState: useStateB, useMemo: useMemoB, useRef: useRefB } = React;

const titleKey = (kind, tmdbId) => `${kind}:${tmdbId}`;
/* A React key for a card: AniList's id where it has one (two AniList
   seasons can share one TMDB show). */
const tileKey = (t) => (t.anilistId ? `a:${t.anilistId}` : titleKey(t.kind, t.tmdbId));
const byRecent = (list) => [...list].sort((a, b) => b.updated.localeCompare(a.updated));
const PAGE_PAD = "8px var(--pad-r) calc(120px + var(--safe-bottom)) var(--pad-l)";

/* Library titles by TMDB id, to badge the cards for titles you have. */
function useLibraryIndex(items) {
  return useMemoB(() => new Map(items.filter((i) => i.tmdbId).map((i) => [titleKey(i.kind, i.tmdbId), i])), [items]);
}

/* A 16:9 still filling its (positioned) parent: the TMDB backdrop, else
   a banner by URL (AniList's), else the poster or cover, over a gradient
   in the title's colour. */
function Backdrop({ path, url, poster, img, title, size = "w780" }) {
  const [failed, setFailed] = useStateB("");
  const src = path ? backdropUrl(path, size) : url || (poster ? posterUrl(poster, "w342") : img || "");
  const hue = titleHue(title || "");
  return (
    <span aria-hidden style={{
      position: "absolute", inset: 0, overflow: "hidden",
      background: `linear-gradient(160deg, oklch(52% 0.12 ${hue}), oklch(26% 0.08 ${hue + 40}))`,
    }}>
      {src && src !== failed && (
        <img key={src} src={src} alt="" loading="lazy" decoding="async" onLoad={(e) => { e.currentTarget.style.opacity = 1; }} onError={() => setFailed(src)}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0, transition: "opacity 0.4s ease" }} />
      )}
    </span>
  );
}

/* A small round badge on a card: where the title is in your library. */
function StatusBadge({ status }) {
  const meta = STATUSES.find((s) => s.v === status);
  if (!meta) return null;
  const Icon = meta.icon;
  return (
    <span title={meta.l} style={{
      position: "absolute", top: 7, right: 7, width: 28, height: 28, borderRadius: 999,
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      background: "rgba(20,20,22,0.62)", color: "#fff", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
    }}><Icon size={16} /></span>
  );
}

/* The line under a card: rating and year, or the date for one not out yet. */
function tileMeta(t) {
  if (t.date && Date.parse(t.date) > Date.now()) return fmtDate(t.date);
  return [t.votes ? `★ ${t.vote.toFixed(1)}` : "", t.year].filter(Boolean).join(" · ");
}

/* The same for a card from AniList: when its next episode airs, if it's
   airing. */
function animeMeta(t) {
  return t.next ? `Ep ${t.next.ep} ${fmtCountdown(t.next.at)}` : tileMeta(t);
}

/* How far along a show is, for the bar along a poster's foot: amber while
   you're watching it, green once you're caught up, blue when it has ended and
   you've seen it all, red if you've stopped. null for one not started, a
   movie, or a show TMDB hasn't details for. The colours are the same in both
   themes: the bar always sits on artwork. */
function progressOf(item) {
  if (item.kind !== "tv" || item.status === "watchlist") return null;
  const d = cachedDetails("tv", item.tmdbId);
  const aired = airedEpisodes(d);
  const v = item.status === "watched" ? 1 : aired ? Math.min(1, episodesWatched(item, d) / aired) : 0;
  if (!v) return null;
  if (item.stopped) return { v, c: "#ff8d80", l: "Stopped" };
  if (v < 1) return { v, c: "#f3c061", l: `${Math.round(v * 100)}% watched` };
  return item.status === "watched" || isFinished(d) ? { v, c: "#7fb0f5", l: "Finished" } : { v, c: "#8fd695", l: "Caught up" };
}

/* A poster card for a shelf: tap to open the title's sheet. */
function PosterCard({ tile, sub, status, onOpen, width = 116, progress }) {
  return (
    <button type="button" onClick={() => onOpen(tile)} style={{
      width, flexShrink: 0, scrollSnapAlign: "start", display: "block",
      background: "none", border: "none", padding: 0, margin: 0,
      textAlign: "left", color: "inherit", font: "inherit", cursor: "pointer",
    }}>
      <span style={{ position: "relative", display: "block", borderRadius: 12, boxShadow: "0 10px 20px -16px rgba(0,0,0,0.55)" }}>
        <Poster item={tile} size={width} ratio={1.5} radius={12} />
        {status && <StatusBadge status={status} />}
        {progress && (
          <span role="img" aria-label={progress.l} title={progress.l} style={{ position: "absolute", left: 8, right: 8, bottom: 8, height: 5, borderRadius: 5, background: "rgba(0,0,0,0.55)", boxShadow: "0 0 0 1px rgba(0,0,0,0.25)", overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", width: `${progress.v * 100}%`, borderRadius: 5, background: progress.c }} />
          </span>
        )}
      </span>
      <span className="tvt-clamp-2" style={{ fontSize: 12.5, fontWeight: 500, lineHeight: 1.25, marginTop: 8, letterSpacing: "-0.005em", overflowWrap: "anywhere" }}>{tile.title}</span>
      <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-dim)", marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {sub ?? tileMeta(tile)}
      </span>
    </button>
  );
}

function SkeletonCards({ n = 4, width = 116 }) {
  return Array.from({ length: n }, (_, i) => (
    <span key={i} style={{ width, flexShrink: 0 }}>
      <span className="tvt-skel" style={{ display: "block", width, height: Math.round(width * 1.5), borderRadius: 12 }} />
      <span className="tvt-skel" style={{ display: "block", width: width * 0.8, height: 12, borderRadius: 6, marginTop: 10 }} />
    </span>
  ));
}

/* A titled row of cards that scrolls sideways, edge to edge. `loading`:
   its placeholders are showing; the cards fade in where they were. */
function Shelf({ title, eyebrow, action, loading = false, children }) {
  const fresh = useJustLoaded(loading);
  return (
    <section style={{ marginBottom: 26 }}>
      <SectionHeader title={title} eyebrow={eyebrow} action={action} />
      <div className={"tvt-shelf" + (fresh ? " is-fresh" : "")}>{children}</div>
    </section>
  );
}

/* A show you're rewatching, as if the rewatch's place were its progress
   (`rewatching`); any other title as it is. For showing only: edits go to
   the title as saved. */
const atRewatch = (i) => (i.rewatch ? { ...i, season: i.rewatch.season, episode: i.rewatch.episode, rewatching: true } : i);

/* What's next for a title you're watching: the line to show (S2 · E6),
   a note under it, progress through what's aired, and whether the tick
   button applies (it marks the next episode, or a movie, watched). */
function upNextInfo(item, d) {
  if (item.kind !== "tv") {
    return { line: "Movie", sub: [fmtRuntime(d?.rt), item.year].filter(Boolean).join(" · "), progress: null, canTick: true, tick: "Watched" };
  }
  const n = nextEpisode(item, d);
  const aired = airedEpisodes(d);
  const watched = episodesWatched(item, d);
  const progress = aired ? Math.min(1, watched / aired) : null;
  if (!n) {
    const done = isFinished(d);
    const sub = done ? "That was the final episode" : d?.next?.date ? `Next episode ${fmtDate(d.next.date, DATE_SHORT)}` : "Waiting for new episodes";
    return { line: "All caught up", sub, progress, canTick: done, tick: "Finish" };
  }
  const line = `S${n.season} · E${n.episode}`;
  if (item.rewatching) {
    const left = aired - watched;
    return { line, sub: `Rewatch${item.rewatches ? ` #${item.rewatches + 1}` : ""}${aired && left > 1 ? ` · ${left} to go` : ""}`, progress, canTick: n.aired, tick: "Watched" };
  }
  if (!n.aired) return { line, sub: n.date ? `Airs ${fmtDate(n.date, DATE_SHORT)}` : "Not out yet", progress, canTick: false };
  const left = aired - watched;
  const sub = aired
    ? (left <= 1 ? "Latest episode" : `${left} episodes to go`)
    : item.episode ? `Last watched S${item.season} · E${item.episode}` : "Not started";
  return { line, sub, progress, canTick: true, tick: "Watched" };
}

/* Where a title in Watching goes on the Watching screen:
   - "recent" (Up Next): you've logged it in the last RECENT_DAYS, even if
     that caught you up, or a new episode is out since you last watched.
   - "unstarted" (Not Started): a show still at S1 · E0, so no episode is
     ticked yet (an import that only had the show's name lands here).
   - "caughtup" (Caught Up): a show you've seen everything aired of, as far
     as TMDB says. It comes back to Up Next when a new episode airs.
   - "onhold" (On Hold): the rest, not watched in a while, and shows you've
     stopped. */
const RECENT_DAYS = 30;
const UP_NEXT_MIN = 6; // Up Next is filled from On Hold to at least this many
const loggedAt = (i) => isoTime(i.lastWatched);
const lastActive = (i) => loggedAt(i) || isoTime(i.added);
/* Most recently logged first, by when you last watched something of each
   title. Not when it was added or edited: adding a show isn't watching it,
   and an import or a sync edits everything at once. Titles never logged come
   after, newest first. */
const byWatched = (list) => [...list].sort((a, b) => loggedAt(b) - loggedAt(a) || isoTime(b.added) - isoTime(a.added) || b.updated.localeCompare(a.updated));
function watchingGroup(item, d, now = Date.now()) {
  // A rewatch is Up Next while you keep at it, from its first episode.
  const span = RECENT_DAYS * DAY_MS;
  const last = lastActive(item);
  if (item.rewatching) return now - last < span ? "recent" : "onhold";
  if (item.stopped) return "onhold";
  if (item.kind === "tv" && item.season === 1 && item.episode === 0) return "unstarted";
  // What you've logged lately stays at the top, caught up or not.
  if (now - last < span) return "recent";
  if (item.kind === "tv" && d?.seasons && !nextEpisode(item, d)?.aired) return "caughtup";
  const aired = isoTime(d?.lastDate);
  if (item.kind === "tv" && aired > last && now - aired < span) return "recent";
  return "onhold";
}
// Names for the groups, for menus and toasts.
const GROUP_NAMES = { recent: "Up Next", unstarted: "Not Started", caughtup: "Caught Up", onhold: "On Hold" };

/* A long list of rows, 20 at a time with a button for more, so a big
   library doesn't draw hundreds of rows at once. */
function LongList({ items, render, leaving, step = 20 }) {
  const [shown, setShown] = useStateB(step);
  const more = Math.min(step * 2, items.length - shown);
  return (
    <>
      {items.slice(0, shown).map((item, i) => (
        <AnimatedRow key={item.id} index={i % step} leaving={leaving?.(item.id)}>{render(item)}</AnimatedRow>
      ))}
      {more > 0 && (
        <button type="button" onClick={() => setShown((n) => n + step * 2)} style={{ ...wideBtn(), margin: "12px 0 8px" }}>
          Show {more} More <span className="mono" style={{ color: "var(--ink-faint)" }}>· {items.length - shown} left</span>
          <ChevronIcon dir="down" size={13} />
        </button>
      )}
    </>
  );
}

/* ============ Watching ============
   Up Next from what you've logged lately, most recent first: the latest
   fills the top of the screen, the rest are a shelf of wide cards. After a quiet month it's filled with the
   shows you logged last that still have something to watch, so what you're
   on is always at the top. Then shows you haven't started, ones
   you're caught up on, your watchlist, titles like your recent ones, what
   you've finished lately and what's on hold. The lists fold away under
   their headers (remembered), and each has a "…" menu for all its shows. */
function WatchingView({ items, tmdbKey, settled, onOpenItem, onOpenTile, onAdvance, onSeeAll, onExplore, onMore, onBulk, onSettings }) {
  // A show you're rewatching shows where the rewatch is (`rewatching`), in
  // place of your progress, whichever list it's in.
  const watching = items.filter((i) => i.status === "watching" || i.rewatch)
    .map(atRewatch);
  const pending = usePrefetchDetails(watching, tmdbKey, true);
  // Most recently watched first, the order fixed while you're here (as on
  // the list screens), so a card you tick doesn't jump under your finger.
  // New ones go on top.
  const orderRef = useRefB(null);
  // Back from a title's sheet, where you may have logged something: in
  // order again.
  const wasSettled = useRefB(settled);
  if (settled && !wasSettled.current) orderRef.current = null;
  wasSettled.current = settled;
  // A batch arriving while you're here (a first sync, an import) sets the
  // order afresh, rather than leave the newcomers in no order at the top.
  if (!orderRef.current || watching.filter((i) => !orderRef.current.includes(i.id)).length > 3) orderRef.current = byWatched(watching).map((i) => i.id);
  const ordered = [...watching].sort((a, b) => orderRef.current.indexOf(a.id) - orderRef.current.indexOf(b.id));
  const now = Date.now();
  const dOf = (i) => cachedDetails(i.kind, i.tmdbId);
  const groups = { recent: [], unstarted: [], caughtup: [], onhold: [] };
  for (const i of ordered) groups[watchingGroup(i, dOf(i), now)].push(i);
  for (const i of byWatched(groups.onhold).filter((x) => !x.stopped && loggedAt(x))) {
    if (groups.recent.length >= UP_NEXT_MIN) break;
    groups.recent.push(i);
    groups.onhold.splice(groups.onhold.indexOf(i), 1);
  }
  const [hero, ...rest] = groups.recent;
  // Not Started: the shows on air most lately first (likely the ones
  // you're watching now). Caught Up: the next episode soonest first.
  const unstarted = [...groups.unstarted].sort((a, b) => isoTime(dOf(b)?.lastDate) - isoTime(dOf(a)?.lastDate) || a.title.localeCompare(b.title));
  const nextAt = (i) => isoTime(dOf(i)?.next?.date) || Infinity;
  const caughtup = [...groups.caughtup].sort((a, b) => nextAt(a) - nextAt(b) || isoTime(dOf(b)?.lastDate) - isoTime(dOf(a)?.lastDate));
  const onhold = [...groups.onhold].sort((a, b) => lastActive(b) - lastActive(a));
  const watchlist = byRecent(items.filter((i) => i.status === "watchlist"));
  const watched = byWatched(items.filter((i) => i.status === "watched"));
  const seeds = byWatched(items.filter((i) => i.tmdbId && i.status !== "watchlist" && !(i.kind === "tv" && i.season === 1 && i.episode === 0))).slice(0, 2);
  const lib = useLibraryIndex(items);
  // A tick that moves a row to another list (a movie or finished show to
  // Watched, a first episode out of Not Started) folds it away first.
  const [isLeaving, foldAway] = useFoldAway(onAdvance);
  const tick = (item, group) => {
    const moves = group !== "recent" || !(item.kind === "tv" && nextEpisode(item, dOf(item)));
    return moves ? foldAway(item.id) : onAdvance(item.id);
  };
  const row = (group) => (item) => (
    <UpNextRow item={item} d={dOf(item)} onOpen={onOpenItem} onTick={() => tick(item, group)} onMore={() => onMore(item)}
      lastWatched={group === "onhold" ? lastActive(item) : null} />
  );
  const bulk = (group, list) => () => onBulk(group, list.map((i) => i.id));

  return (
    <main className="tvt-view tvt-page" style={{ padding: PAGE_PAD }}>
      {!hero && <ScreenTitle title="Watching" detail={pending ? "Updating…" : null} />}
      {hero ? (
        <section style={{ marginBottom: 26 }}>
          <UpNextHero key={hero.id} item={hero} d={dOf(hero)} tmdbKey={tmdbKey} onOpen={onOpenItem} onTick={() => onAdvance(hero.id)} onMore={() => onMore(hero)} />
          {rest.length > 0 && (
            <>
              <SectionHeader title="Up Next" detail={pending ? "Updating…" : rest.length} />
              <div className="tvt-shelf">
                {rest.map((item) => (
                  <UpNextCard key={item.id} item={item} d={dOf(item)} leaving={isLeaving(item.id)} onOpen={onOpenItem} onTick={() => tick(item, "recent")} onMore={() => onMore(item)} />
                ))}
              </div>
            </>
          )}
        </section>
      ) : watching.length ? (
        <Card style={{ textAlign: "center", padding: "22px 20px", marginBottom: 22 }}>
          <span className="tvt-pop" style={{ width: 52, height: 52, borderRadius: 999, background: "var(--fill)", color: "var(--accent)", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 10, animationDelay: "0.2s" }}>
            <TvIcon size={24} />
          </span>
          <div style={{ fontSize: 16, fontWeight: 500 }}>Nothing up next</div>
          <div style={{ fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.5, margin: "6px auto 0", maxWidth: 320 }}>
            {unstarted.length
              ? `Your ${plural(unstarted.length, "show")} without an episode ticked ${unstarted.length === 1 ? "is" : "are"} under Not Started. Tick the first episode, or use ••• to pick where you are or mark one caught up.`
              : caughtup.length ? "You're caught up. Shows come back here when a new episode airs." : "Pick something back up from On Hold below."}
          </div>
          {/* Many shows with no progress usually means an import that had
              only their names: a watch history fills it in. */}
          {unstarted.length >= 5 && (
            <button type="button" onClick={onSettings} style={{ ...ghostBtn(), marginTop: 14 }}>Import Progress from Trakt</button>
          )}
        </Card>
      ) : (
        <Card style={{ textAlign: "center", padding: "30px 20px", marginBottom: 22 }}>
          <span className="tvt-pop" style={{ width: 56, height: 56, borderRadius: 999, background: "var(--fill)", color: "var(--ink-dim)", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 12, animationDelay: "0.2s" }}>
            <PlayIcon size={26} />
          </span>
          <div style={{ fontSize: 16, fontWeight: 500 }}>Nothing on the go</div>
          <div style={{ fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.5, margin: "6px auto 16px", maxWidth: 300 }}>
            {watchlist.length ? "Start something from your watchlist, or find something new." : "Find a show or movie to start, and your next episode will be waiting here."}
          </div>
          <button type="button" onClick={onExplore} style={accentBtn()}>Explore</button>
        </Card>
      )}

      {unstarted.length > 0 && (
        <FoldSection id="watching:unstarted" title="Not Started" count={unstarted.length} defaultOpen={!hero} onMenu={bulk("unstarted", unstarted)}
          note="No episode ticked yet. Tick the first one, or ••• to pick the episode you're on or mark a show caught up. Settings → Services → Trakt brings in where you are from your Trakt history.">
          <LongList items={unstarted} leaving={isLeaving} render={row("unstarted")} />
        </FoldSection>
      )}

      {caughtup.length > 0 && (
        <FoldSection id="watching:caughtup" title="Caught Up" count={caughtup.length} onMenu={bulk("caughtup", caughtup)}
          note="You've seen everything that's out. A show moves back to Up Next when its next episode airs.">
          <LongList items={caughtup} leaving={isLeaving} render={row("caughtup")} />
        </FoldSection>
      )}

      {watchlist.length > 0 && (
        <Shelf title="Watchlist" action={{ label: "See All", onClick: () => onSeeAll("watchlist") }}>
          {watchlist.slice(0, 15).map((item) => (
            <PosterCard key={item.id} tile={item} onOpen={onOpenItem} sub={airsIn(dOf(item)?.date) ? `Out ${airsIn(dOf(item).date)}` : [item.kind === "tv" ? "Show" : "Movie", item.year].filter(Boolean).join(" · ")} />
          ))}
        </Shelf>
      )}

      {tmdbKey && seeds.map((seed) => <BecauseShelf key={seed.id} seed={seed} tmdbKey={tmdbKey} lib={lib} onOpen={onOpenTile} />)}

      {watched.length > 0 && (
        <Shelf title="Recently Watched" action={{ label: "See All", onClick: () => onSeeAll("watched") }}>
          {watched.slice(0, 15).map((item) => (
            <PosterCard key={item.id} tile={item} onOpen={onOpenItem} progress={progressOf(item)} sub={item.rating ? starText(item.rating) : item.year || (item.kind === "tv" ? "Show" : "Movie")} />
          ))}
        </Shelf>
      )}

      {onhold.length > 0 && (
        <FoldSection id="watching:onhold" title="On Hold" count={onhold.length} onMenu={bulk("onhold", onhold)}
          note={`Not watched in the last ${RECENT_DAYS} days, or stopped. Tick an episode and it's back in Up Next; a new episode brings a show back too, unless you've stopped it.`}>
          <LongList items={onhold} leaving={isLeaving} render={row("onhold")} />
        </FoldSection>
      )}
    </main>
  );
}

/* An Up Next row: a still, the title, the next episode and how far along
   you are, with a tick for the next episode and a "…" menu. With
   `lastWatched` (On Hold rows), when you last watched it stands in for the
   note under the episode. */
function UpNextRow({ item, d, onOpen, onTick, onMore, lastWatched }) {
  const info = upNextInfo(item, d);
  const press = useLongPress(onMore);
  return (
    <div className="tvt-flat" style={{ gap: 6, "--inset": "116px" }}>
      <button type="button" className="tvt-wide-btn tvt-hold" ref={press.ref} onClick={press.guard(() => onOpen(item))} style={{
        flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12,
        background: "transparent", border: "none", padding: 0, margin: 0,
        textAlign: "left", cursor: "pointer", color: "inherit", font: "inherit",
      }}>
        <span style={{ position: "relative", display: "block", width: 104, aspectRatio: "16 / 10", borderRadius: 9, overflow: "hidden", flexShrink: 0 }}>
          <Backdrop path={d?.backdrop} poster={item.poster} title={item.title} size="w300" />
        </span>
        <span style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{ fontSize: 14.5, fontWeight: 500, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.title}</span>
          <span key={info.line} className="mono tvt-swap" style={{ fontSize: 12.5, fontWeight: 500, color: "var(--accent)" }}>{info.line}</span>
          <span style={{ fontSize: 12, color: "var(--ink-dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {lastWatched ? `Last watched ${fmtAgo(lastWatched)}` : info.sub}
          </span>
          {info.progress != null && <ProgressBar value={info.progress} height={3} style={{ marginTop: 3 }} />}
        </span>
      </button>
      {info.canTick && (
        <button type="button" onClick={onTick} className="tvt-tick" aria-label={info.tick !== "Watched" ? `Finish ${item.title}` : item.kind === "tv" ? `Mark ${item.title} ${info.line} watched` : `Mark ${item.title} watched`} style={{
          ...iconBtn(38), background: "none", boxShadow: "inset 0 0 0 1.5px var(--line)", color: "var(--ink-dim)",
        }}><CheckIcon size={16} /></button>
      )}
      {onMore && <MoreButton onClick={onMore} label={`${item.title} options`} size={34} style={{ background: "transparent" }} />}
    </div>
  );
}

/* How long ago a time was, roughly: "3 weeks ago", "5 months ago". */
function fmtAgo(t, now = Date.now()) {
  const days = Math.floor((now - t) / DAY_MS);
  if (days < 1) return "today";
  if (days < 14) return days === 1 ? "yesterday" : `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 365) return `${Math.round(days / 30)} months ago`;
  return `over ${plural(Math.floor(days / 365), "year")} ago`;
}

/* "Because you watched X": TMDB's recommendations for one of your recent
   titles, minus the ones you already have. */
function BecauseShelf({ seed, tmdbKey, lib, onOpen }) {
  const { recs, error } = useTitleDetails(seed.kind, seed.tmdbId, tmdbKey);
  const shown = (recs || []).filter((t) => !lib.has(titleKey(t.kind, t.tmdbId))).slice(0, 15);
  if (error || (recs && !shown.length)) return null;
  return (
    <Shelf eyebrow="Because you watched" title={seed.title} loading={!recs}>
      {recs ? shown.map((t) => <StillCard key={titleKey(t.kind, t.tmdbId)} tile={t} onOpen={onOpen} />) : <SkeletonStills />}
    </Shelf>
  );
}

/* ============ Explore ============
   What's popular, from TMDB: today's trending titles, one filling the top
   of the screen at a time, then search, then shelves (what's hot this week, popular, new, top rated), for shows,
   movies or both. Searching swaps the shelves for results. */
const EXPLORE = {
  all: {
    hero: { path: "/trending/all/day" },
    rows: [
      { title: "What's Hot This Week", path: "/trending/all/week", wide: true },
      { title: "Popular Shows", path: "/tv/popular", kind: "tv" },
      { title: "Popular Movies", path: "/movie/popular", kind: "movie" },
      { title: "In Cinemas", path: "/movie/now_playing", kind: "movie", wide: true },
      { title: "Airing Today", path: "/tv/airing_today", kind: "tv" },
      { title: "Top Rated Shows", path: "/tv/top_rated", kind: "tv" },
      { title: "Top Rated Movies", path: "/movie/top_rated", kind: "movie" },
    ],
  },
  tv: {
    hero: { path: "/trending/tv/day", kind: "tv" },
    rows: [
      { title: "What's Hot This Week", path: "/trending/tv/week", kind: "tv", wide: true },
      { title: "Popular", path: "/tv/popular", kind: "tv" },
      { title: "Airing Today", path: "/tv/airing_today", kind: "tv" },
      { title: "On the Air", path: "/tv/on_the_air", kind: "tv", wide: true },
      { title: "Top Rated", path: "/tv/top_rated", kind: "tv" },
    ],
  },
  movie: {
    hero: { path: "/trending/movie/day", kind: "movie" },
    rows: [
      { title: "What's Hot This Week", path: "/trending/movie/week", kind: "movie", wide: true },
      { title: "Popular", path: "/movie/popular", kind: "movie" },
      { title: "In Cinemas", path: "/movie/now_playing", kind: "movie" },
      { title: "Coming Soon", path: "/movie/upcoming", kind: "movie", wide: true },
      { title: "Top Rated", path: "/movie/top_rated", kind: "movie" },
    ],
  },
};

/* What Explore shows, as icons with a name under each and a line under the
   one you're on. */
const KIND_ICONS = { all: CompassIcon, tv: TvIcon, movie: FilmIcon, anime: AnimeIcon };
function CategoryTabs({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="tvt-cats">
      {options.map((o) => {
        const Icon = KIND_ICONS[o.v], on = o.v === value;
        return (
          <button key={o.v} type="button" role="radio" aria-checked={on} className={on ? "is-on" : undefined} onClick={() => onChange(o.v)}>
            <Icon size={23} />{o.l}
          </button>
        );
      })}
    </div>
  );
}

function ExploreView({ items, tmdbKey, kind, setKind, searching: open, query, setQuery, onOpen, onAdd, onSettings }) {
  const lib = useLibraryIndex(items);
  const [attempt, setAttempt] = useStateB(0);
  const anime = kind === "anime";
  // On the search screen, results take the shelves' place once there's
  // something to look for.
  const searching = open && query.trim().length >= 2;
  React.useLayoutEffect(() => { if (searching) window.scrollTo(0, 0); }, [searching]);
  // Anime searches AniList (it knows romaji names); the rest, TMDB.
  const tmdbSearch = useTmdbSearch(query, tmdbKey, searching && !anime, 20);
  const aniSearch = useAnilistSearch(query, searching && anime);
  const search = anime ? aniSearch : tmdbSearch;
  const plan = EXPLORE[kind] || EXPLORE.all;
  const statusOf = (t) => (t.tmdbId ? lib.get(titleKey(t.kind, t.tmdbId)) : findInLibrary(items, t))?.status;
  const toggle = (
    <CategoryTabs options={EXPLORE_KINDS} value={kind} onChange={setKind} label="Show" />
  );

  // An AniList card is matched to TMDB first (for its poster, episodes and
  // tracking), where there's a key; a show you already have isn't added twice.
  const quickAdd = async (t) => {
    let tile = t;
    if (t.anilistId && !t.tmdbId && tmdbKey) {
      const r = await resolveAnilistToTmdb(t.anilistId, tmdbKey).catch(() => null);
      if (r) {
        const d = await loadDetails(r.kind, r.tmdbId, tmdbKey).catch(() => cachedDetails(r.kind, r.tmdbId));
        tile = { ...t, ...r, title: d?.title || t.title, poster: d?.poster || "", year: (d?.date || "").slice(0, 4) || t.year };
      }
    }
    const have = findInLibrary(items, tile);
    if (have) { showToast(`“${have.title}” is already in ${statusLabel(have.status)}`); return; }
    onAdd(tile);
  };

  if (!tmdbKey && !anime) {
    return (
      <main className="tvt-view tvt-page" style={{ padding: PAGE_PAD }}>
        <ScreenTitle title={open ? "Search" : "Explore"} />
        {toggle}
        <Card style={{ textAlign: "center", padding: "30px 20px" }}>
          <span className="tvt-pop" style={{ width: 56, height: 56, borderRadius: 999, background: "var(--fill)", color: "var(--ink-dim)", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 12, animationDelay: "0.2s" }}>
            <CompassIcon size={28} />
          </span>
          <div style={{ fontSize: 16, fontWeight: 500 }}>{open ? "Search" : "Explore"} needs a TMDB key</div>
          <div style={{ fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.5, margin: "6px auto 16px", maxWidth: 300 }}>
            It's free: make an account at themoviedb.org, then paste your API key in Settings{open ? "" : " to see what's trending"}. Anime works without one.
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={onSettings} style={accentBtn()}>Open Settings</button>
            <button type="button" onClick={() => setKind("anime")} style={ghostBtn()}>Browse Anime</button>
          </div>
        </Card>
      </main>
    );
  }

  // Two of these sit side by side, so their keys must differ: with the same
  // one, React left the last filter's picture behind on each change.
  return (
    <main className="tvt-view tvt-page" style={{ padding: PAGE_PAD }}>
      {open ? <ScreenTitle title="Search" />
        : anime ? <AnimeFeatures key={"top:anime" + attempt} statusOf={statusOf} onOpen={onOpen} onAdd={quickAdd} />
        : <TmdbFeatures key={"top:" + kind + attempt} plan={plan} tmdbKey={tmdbKey} statusOf={statusOf} onOpen={onOpen} onAdd={quickAdd} />}
      {open && <SearchField value={query} onChange={setQuery} placeholder={anime ? "Anime, in English or Japanese" : undefined} />}
      {toggle}
      {searching ? (
        <SearchList key={anime ? "anime" : "tmdb"} state={search} kind={anime ? "all" : kind} source={anime ? "AniList" : "TMDB"} statusOf={statusOf} onOpen={onOpen} onAdd={quickAdd} />
      ) : anime ? (
        <AnimeShelves key={"anime" + attempt} statusOf={statusOf} onOpen={onOpen} />
      ) : (
        // Keyed, so the shelves rise in afresh for a new filter or a retry.
        <ExploreShelves key={kind + attempt} plan={plan} tmdbKey={tmdbKey} statusOf={statusOf} onOpen={onOpen} onRetry={() => setAttempt((a) => a + 1)} />
      )}
      {/* TMDB's terms ask apps using its API to say this. */}
      <div style={{ fontSize: 11, color: "var(--ink-faint)", textAlign: "center", lineHeight: 1.4, margin: "4px 12px 0" }}>
        {anime
          ? "Anime data and images from AniList. Matched to TMDB for tracking."
          : "Data and images from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB."}
      </div>
    </main>
  );
}

/* The titles filling the top of Explore. Until they arrive, or if they
   can't be had (the shelves say why), the screen has its plain title. */
function TmdbFeatures({ plan, tmdbKey, statusOf, onOpen, onAdd }) {
  const { results, error } = useTmdbList(plan.hero.path, plan.hero.kind, tmdbKey);
  const fresh = useJustLoaded(!results);
  if (error && !results) return <ScreenTitle title="Explore" />;
  return results?.length ? <FeatureRow tiles={results} label="today" fresh={fresh} tmdbKey={tmdbKey} statusOf={statusOf} onOpen={onOpen} onAdd={onAdd} /> : <div className="tvt-key tvt-key-row tvt-skel" />;
}
function AnimeFeatures({ statusOf, onOpen, onAdd }) {
  const { shelves, lists, error } = useAnimeExplore();
  const fresh = useJustLoaded(!lists);
  if (error && !lists) return <ScreenTitle title="Explore" />;
  const tiles = lists?.[shelves[0].k];
  return tiles?.length ? <FeatureRow tiles={tiles} label="on AniList" fresh={fresh} statusOf={statusOf} onOpen={onOpen} onAdd={onAdd} /> : <div className="tvt-key tvt-key-row tvt-skel" />;
}

/* Explore → Anime: below AniList's trending titles (AnimeFeatures), this
   season's, next season's, the most popular, the top rated and the films.
   Airing cards say when their next episode is out. */
function AnimeShelves({ statusOf, onOpen }) {
  const { shelves, lists, error, retry } = useAnimeExplore();
  if (error && !lists) {
    return (
      <Card style={{ textAlign: "center", padding: "26px 20px" }}>
        <div style={{ fontSize: 14, fontWeight: 500 }}>Couldn't load anime</div>
        <div style={{ fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.5, margin: "6px auto 14px", maxWidth: 300 }}>{error}</div>
        <button type="button" onClick={retry} style={ghostBtn()}>Try Again</button>
      </Card>
    );
  }
  return (
    <div className="tvt-view">
      {shelves.slice(1).map((r) => {
        const list = lists?.[r.k];
        if (lists && !list?.length) return null;
        return (
          <Shelf key={r.k} title={r.title} eyebrow={r.eyebrow} loading={!list}>
            {list ? list.map((t) => <PosterCard key={tileKey(t)} tile={t} status={statusOf(t)} onOpen={onOpen} sub={animeMeta(t)} />) : <SkeletonCards />}
          </Shelf>
        );
      })}
    </div>
  );
}

function ExploreShelves({ plan, tmdbKey, statusOf, onOpen, onRetry }) {
  const hero = useTmdbList(plan.hero.path, plan.hero.kind, tmdbKey);
  // The trending list failing means TMDB can't be reached (or the key's bad):
  // say so once, rather than under every shelf.
  if (hero.error && !hero.results) {
    return (
      <Card style={{ textAlign: "center", padding: "26px 20px" }}>
        <div style={{ fontSize: 14, fontWeight: 500 }}>Couldn't load Explore</div>
        <div style={{ fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.5, margin: "6px auto 14px", maxWidth: 300 }}>{hero.error}</div>
        <button type="button" onClick={onRetry} style={ghostBtn()}>Try Again</button>
      </Card>
    );
  }
  return (
    <div className="tvt-view">
      {plan.rows.map((row) => <TmdbShelf key={row.path} row={row} tmdbKey={tmdbKey} statusOf={statusOf} onOpen={onOpen} />)}
    </div>
  );
}

function TmdbShelf({ row, tmdbKey, statusOf, onOpen }) {
  const st = useTmdbList(row.path, row.kind, tmdbKey);
  if (st.error && !st.results) return null;
  if (st.results && !st.results.length) return null;
  return (
    <Shelf title={row.title} loading={!st.results}>
      {st.results
        ? st.results.map((t) => (row.wide ? <StillCard key={titleKey(t.kind, t.tmdbId)} tile={t} status={statusOf(t)} onOpen={onOpen} />
          : <PosterCard key={titleKey(t.kind, t.tmdbId)} tile={t} status={statusOf(t)} onOpen={onOpen} />))
        : row.wide ? <SkeletonStills /> : <SkeletonCards />}
    </Shelf>
  );
}

/* An iOS search field. Return closes the keyboard. */
function SearchField({ value, onChange, placeholder = "Shows, Movies and More" }) {
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); e.currentTarget.querySelector("input")?.blur(); }} style={{ position: "relative", marginBottom: 12 }}>
      <span aria-hidden style={{ position: "absolute", left: 16, top: 0, bottom: 0, display: "flex", alignItems: "center", color: "var(--ink-faint)", pointerEvents: "none" }}>
        <SearchIcon />
      </span>
      <input type="search" className="tvt-search" value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder} aria-label={placeholder} enterKeyHint="search"
        autoComplete="off" autoCorrect="off" spellCheck={false}
        style={{ width: "100%", background: "var(--field)", border: "none", borderRadius: 999, padding: "13px 42px 13px 44px", fontSize: 16, color: "var(--ink)" }} />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" style={{
          position: "absolute", right: 6, top: 0, bottom: 0, width: 40, display: "flex", alignItems: "center", justifyContent: "center",
          background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--bg)",
        }}>
          <span style={{ width: 18, height: 18, borderRadius: 999, background: "var(--ink-faint)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><XIcon size={8} /></span>
        </button>
      )}
    </form>
  );
}

/* Search results as rows. A title not in your library has a + that puts
   it on your Watchlist without opening it. */
function SearchList({ state, kind, source = "TMDB", statusOf, onOpen, onAdd }) {
  const [adding, setAdding] = useStateB(() => new Set());
  const note = (text) => <div style={{ fontSize: 13, color: "var(--ink-dim)", padding: "6px 0 20px" }}>{text}</div>;
  if (state.error) return note(state.error);
  const results = state.results.filter((t) => kind === "all" || t.kind === kind);
  if (!results.length) return note(state.loading ? "Searching…" : `No matches on ${source}.`);
  const add = async (t) => {
    const k = tileKey(t);
    if (adding.has(k)) return;
    setAdding((s) => new Set(s).add(k));
    try { await onAdd(t); } finally { setAdding((s) => { const n = new Set(s); n.delete(k); return n; }); }
  };
  return (
    <div style={{ marginBottom: 18 }}>
      {results.map((t, i) => {
        const status = statusOf(t);
        const busy = adding.has(tileKey(t));
        return (
          <AnimatedRow key={tileKey(t)} index={i}>
            <div className="tvt-flat">
              <button type="button" className="tvt-wide-btn" onClick={() => onOpen(t)} style={{
                flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12, padding: 0, margin: 0,
                background: "transparent", border: "none", textAlign: "left", color: "inherit", font: "inherit", cursor: "pointer",
              }}>
                <Poster item={t} />
                <span style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 500, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.title}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5, color: "var(--ink-dim)" }}>
                    <KindChip kind={t.kind} anime={t.anime} />
                    {animeMeta(t) && <span className="mono">{animeMeta(t)}</span>}
                    {status && <span key={status} className="tvt-pop" style={{ color: "var(--accent)", fontWeight: 500 }}>{statusLabel(status)}</span>}
                  </span>
                </span>
              </button>
              {onAdd && !status ? (
                <button type="button" onClick={() => add(t)} disabled={busy} aria-label={`Add ${t.title} to your Watchlist`} title="Add to Watchlist" style={{
                  ...iconBtn(40), color: "var(--ink)", opacity: busy ? 0.5 : 1,
                }}>{busy ? <span className="tvt-ptr-spin" style={{ display: "inline-flex" }}><ActivityIcon size={18} /></span> : <PlusIcon size={18} />}</button>
              ) : (
                <span aria-hidden style={{ color: "var(--ink-faint)", display: "inline-flex", padding: "0 6px" }}>{status ? <span className="tvt-check-pop" style={{ display: "inline-flex", color: "var(--accent)" }}><CheckIcon size={16} /></span> : <ChevronIcon />}</span>
              )}
            </div>
          </AnimatedRow>
        );
      })}
    </div>
  );
}

Object.assign(window, { atRewatch, titleKey, tileKey, animeMeta, useLibraryIndex, Backdrop, PosterCard, Shelf, upNextInfo, watchingGroup, byWatched, progressOf, GROUP_NAMES, LongList, WatchingView, ExploreView, SearchField });
