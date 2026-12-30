/* detail.jsx — a title's page, filling the screen: its artwork edge to
   edge, with its logo and the one thing you'd do next over it, then what
   it's about, a row that opens the logging sheet (logsheet.jsx), the facts
   in a strip, your progress, its episodes, where to watch it and more like
   it. Its schedule and what AniList, Wikidata and Trakt have on it fold away
   under More. It opens for titles in your library and for ones from Explore;
   picking a status adds a new one. */
const { useState: useStateD, useEffect: useEffectD, useRef: useRefD } = React;

/* The library item a sheet or a card is about: by id, else by TMDB id,
   else (a title TMDB hasn't got, or typed in by hand) by its name, kind and
   year, among titles with no TMDB id either. */
function findInLibrary(items, t) {
  if (t.itemId) { const own = items.find((i) => i.id === t.itemId); if (own) return own; }
  if (t.tmdbId) return items.find((i) => i.tmdbId === t.tmdbId && i.kind === t.kind) || null;
  const name = foldText(String(t.title || "").trim());
  return (name && items.find((i) => !i.tmdbId && i.kind === t.kind && foldText(i.title) === name && (!i.year || !t.year || i.year === String(t.year)))) || null;
}

function TitleSheet({ target, items, tmdbKey, region, onStatus, onAdvance, onPatch, onCatchUp, onEdit, onDelete, onClose,
  hideSpoilers, onTimes, onWatchedAgain, onEpisodeAgain, onRewatch, onRewatchFrom, onStopRewatch, onSeen, onNotSeen, onStars, onSeason, onLists, onSetLists, onTrakt }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  // A title from "More Like This" opens in the same sheet; Back returns.
  const [stack, setStack] = useStateD([target]);
  const opened = stack[stack.length - 1];
  // A card from AniList is matched to its TMDB title (undefined while
  // that's being looked for), so it tracks like any other.
  const match = useAnimeTmdb(opened.anilistId && !opened.tmdbId ? opened.anilistId : null, tmdbKey);
  const top = match ? { ...opened, kind: match.kind, tmdbId: match.tmdbId } : opened;
  const item = findInLibrary(items, top);
  const kind = item ? item.kind : top.kind;
  const tmdbId = item ? item.tmdbId : top.tmdbId;
  const { d, recs, error, loading } = useTitleDetails(kind, tmdbId, tmdbKey);
  useEffectD(() => { if (ref.current) ref.current.scrollTop = 0; }, [stack.length]);
  // Once the big title has scrolled away, a bar with the title takes its
  // place, as an iOS navigation bar does.
  const [barOn, setBarOn] = useStateD(false);
  const [bigArt, setBigArt] = useStateD(false); // the poster, filling the screen
  const [ep, setEp] = useStateD(null); // { s, e } open in its own sheet
  const [logging, setLogging] = useStateD(false);
  const [moreOpen, toggleMore] = useFold("detail:more", false);
  const tall = useTall();
  const artRef = useRefD(null);
  useEffectD(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => setBarOn(el.scrollTop > (artRef.current?.offsetHeight || 400) - 120);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  const tv = kind === "tv";
  // AniList: the card's own entry, else (an anime from TMDB) found by name.
  const ani = useAnilist(opened.anilistId ? { anilistId: opened.anilistId }
    : tmdbId && d?.anime ? { kind, tmdbId, title: d.title, orig: d.orig, year: (d.date || "").slice(0, 4) } : null).m;
  const anime = !!(opened.anilistId || opened.anime || d?.anime);
  const title = item?.title || top.title || d?.title || "";
  const art = { title, kind, poster: item?.poster || top.poster || d?.poster || "", img: opened.img || ani?.img || "" };
  const date = d?.date || top.date || "";
  // An AniList season's own year (TMDB's is the show's first).
  const year = (opened.anilistId && opened.year) || date.slice(0, 4) || item?.year || top.year || "";
  const meta = [anime ? (tv ? "Anime" : "Anime Movie") : tv ? "Show" : "Movie", (d?.genres?.length ? d.genres : ani?.genres || []).filter((g) => g !== "Animation").slice(0, 2).join(", "), year,
    tv && d?.status && d.status !== "Returning Series" ? d.status : ""]
    .filter(Boolean).join(" · ");
  const overview = d?.overview || top.overview || ani?.about || "";
  // What a status tile adds: the TMDB title a card from AniList matched.
  const addTarget = match ? { ...top, title: d?.title || top.title, poster: d?.poster || "", year: (d?.date || "").slice(0, 4) || top.year } : top;
  const more = (recs || []).filter((t) => !(t.kind === kind && t.tmdbId === tmdbId)).slice(0, 15);
  // TVmaze, for a show: once TMDB's details are in (they carry the ids
  // that find it for certain), or straight away without them.
  const ready = !tmdbId || !tmdbKey || d || error;
  // Where you are: a rewatch's place while there's one, else your progress.
  const place = item && atRewatch(item);
  const nextUp = item && tv && (item.status === "watching" || item.rewatch) ? nextEpisode(place, d) : null;
  const air = useTvmaze(tv && title && ready ? { tmdbId, title, year, imdb: d?.imdb || "", tvdb: d?.tvdb || 0 } : null,
    nextUp ? { s: nextUp.season, e: nextUp.episode } : null);
  // Wikidata, once TMDB's details are in (they carry the IMDb id, a
  // second way to find it), or straight away without a key.
  const wiki = useWikidata(tmdbId && ready ? { kind, tmdbId, imdb: d?.imdb || "" } : null);
  const trakt = useTraktStats(kind, tmdbId);
  const nextUpShown = item && tv && (item.status === "watching" || item.rewatch);
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  // What folds away under More, in order: each only where there's something.
  const open = (tile) => setStack((s) => [...s, tile]);
  const extras = [
    tv && air?.id && { l: "Schedule", el: <AirSection m={air} mine={nextUp && { s: nextUp.season, e: nextUp.episode }} hide={hideSpoilers} item={item} /> },
    ani && { l: "AniList", el: <AnilistSection m={ani} onOpen={open} /> },
    wiki?.id && { l: "Did you know", el: <WikidataSection w={wiki} /> },
    trakt?.slug && (trakt.votes > 0 || trakt.watchers > 0) && { l: "Trakt", el: <TraktSection s={trakt} /> },
    d?.imdb && { l: "IMDb", el: (
      <div style={{ paddingTop: 22 }}>
        <a href={`https://www.imdb.com/title/${d.imdb}/`} target="_blank" rel="noopener noreferrer" style={{ ...ghostBtn(), display: "inline-flex", alignItems: "center", gap: 8, textDecoration: "none" }}>See It on IMDb<ChevronIcon size={12} /></a>
      </div>
    ) },
  ].filter(Boolean);
  const extrasSeen = useRefD(false);
  if (moreOpen) extrasSeen.current = true;
  const main = mainAct({ item: place, d, onStatus: (s) => onStatus(addTarget, s), onAdvance });
  // Close first: the sheet keeps what it shows while it slides away.
  const remove = () => { const { id } = item; close(); setTimeout(() => onDelete(id), prefersReducedMotion() ? 0 : 190); };

  return (
    <ModalFrame full dismiss={{ ref, closing, close }} label={title} onBack={stack.length > 1 ? back : null}>
      {/* Stays at the top of the page as it scrolls. */}
      <div className={barOn ? "tvt-sheet-top is-barred" : "tvt-sheet-top"}>
        <div className="tvt-sheet-bar" aria-hidden><span>{title}</span></div>
        {stack.length > 1 && (
          <button type="button" onClick={back} aria-label="Back" className="tvt-glass-btn" style={{ left: "var(--pad-l)" }}>
            <ChevronIcon dir="left" size={18} />
          </button>
        )}
        <button type="button" onClick={close} aria-label="Close" className="tvt-glass-btn" style={{ right: "var(--pad-r)" }}><XIcon size={13} /></button>
      </div>

      {/* Keyed by depth, so a title opened from "More Like This" rises in. */}
      <div key={stack.length} className={stack.length > 1 ? "tvt-view tvt-push" : undefined}>
        <div className="tvt-key" ref={artRef}>
          <button type="button" className="tvt-wide-btn tvt-key-open" onClick={() => setBigArt(true)} disabled={!art.poster && !art.img} aria-label={`Show the ${title} poster full screen`}>
            <KeyArt kind={kind} id={tmdbId} tmdbKey={tmdbKey} title={title} backdrop={d?.backdrop || top.backdrop} banner={opened.banner || ani?.banner} poster={art.poster} img={art.img} tall={tall} />
            <span aria-hidden className="tvt-key-shade" />
          </button>
          <div className="tvt-key-text is-title">
            <TitleName key={title} as="h2" title={title} kind={kind} id={tmdbId} tmdbKey={tmdbKey} />
            <div className="tvt-key-line">{meta}</div>
            <MainAction main={main} busy={match === undefined} />
          </div>
        </div>
        <div className="tvt-full-body">

        {(overview || d?.tagline) && (
          <div style={{ padding: "18px var(--pad-r) 0 var(--pad-l)" }}>
            {d?.tagline && <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: "-0.01em", marginBottom: 5 }}>{d.tagline}</div>}
            <Overview key={overview} text={overview} />
            {d?.network && <div style={{ fontSize: 12.5, color: "var(--ink-faint)", marginTop: 6 }}>On {d.network}</div>}
          </div>
        )}

        <div style={{ padding: "18px var(--pad-r) 0 var(--pad-l)" }}>
          <LogRow item={item} busy={match === undefined} onOpen={() => setLogging(true)} />
        </div>

        {tmdbId ? (
          <InfoStrip cells={infoCells(tv, d, top, date, date.slice(0, 4) || year, loading)} />
        ) : (
          <div key={match === undefined ? "finding" : "none"} className="tvt-pop" style={{ display: "block", fontSize: 12, color: "var(--ink-faint)", textAlign: "center", lineHeight: 1.4, padding: "12px 28px 0" }}>
            {!opened.anilistId ? "Typed in by hand. Use Edit to link it to TMDB for ratings, dates and runtimes."
              : match === undefined ? "Finding it on TMDB…"
              : !tmdbKey ? "From AniList. Add a TMDB key in Settings to track it by season and episode, with posters."
              : "From AniList; TMDB hasn't got it, so it's tracked by episode number."}
          </div>
        )}
        {error && !d && <div style={{ fontSize: 12, color: "var(--ink-faint)", textAlign: "center", padding: "10px 24px 0" }}>{error}</div>}
        {tmdbId && !tmdbKey && !d && (
          <div style={{ fontSize: 12, color: "var(--ink-faint)", textAlign: "center", padding: "10px 24px 0" }}>Add a TMDB key in Settings for ratings, dates and runtimes.</div>
        )}

        {nextUpShown && (
          <ProgressSection item={item} d={d} onPatch={onPatch} onCatchUp={onCatchUp} />
        )}

        {tv && d && (
          <EpisodesSection key={`e${stack.length}:${tmdbId}:${item ? item.id : ""}`} item={item} d={d} tmdbId={tmdbId} tmdbKey={tmdbKey} hide={hideSpoilers}
            onSee={(s, e) => onSeen(item.id, s, e)} onOpen={setEp} onSeason={(s, eps, seen) => onSeason(item.id, s, eps, seen)} />
        )}
        {tv && d && <EpisodeRatings key={`r${tmdbId}`} item={item} d={d} tmdbId={tmdbId} tmdbKey={tmdbKey} hide={hideSpoilers} onOpen={setEp} />}

        <WhereToWatch d={d} region={region} />

        {item?.note && (
          <DetailSection title="Your Note">
            <div style={{ fontSize: 14, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.note}</div>
          </DetailSection>
        )}

        {tmdbId && (tmdbKey || trakt) && (
          <CommentsSection key={`c${kind}${tmdbId}`} q={{ kind, tmdbId, key: tmdbKey }} title={title} total={trakt?.comments} finished={item?.status === "watched"} />
        )}

        {more.length > 0 && (
          <div style={{ padding: "30px var(--pad-r) 0 var(--pad-l)" }}>
            <Shelf title="More Like This">
              {more.map((t) => (
                <StillCard key={titleKey(t.kind, t.tmdbId)} tile={t} status={findInLibrary(items, t)?.status}
                  onOpen={open} />
              ))}
            </Shelf>
          </div>
        )}

        {extras.length > 0 && (
          <div style={{ padding: `${more.length ? 0 : 30}px var(--pad-r) 0 var(--pad-l)`, marginBottom: 26 }}>
            <button type="button" className="tvt-wide-btn tvt-more" onClick={toggleMore} aria-expanded={moreOpen}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 18, fontWeight: 700, letterSpacing: "-0.022em" }}>More</span>
                <span className="tvt-line-sub">{extras.map((x) => x.l).join(" · ")}</span>
              </span>
              <FoldChevron open={moreOpen} />
            </button>
            <Collapse open={moreOpen}>
              {/* Built only once opened. */}
              {(moreOpen || extrasSeen.current) && <div style={{ "--sec-l": "0px", "--sec-r": "0px", "--sec-t": "22px" }}>{extras.map((x) => <React.Fragment key={x.l}>{x.el}</React.Fragment>)}</div>}
            </Collapse>
          </div>
        )}

        <div style={{ display: "flex", gap: 8, padding: `${more.length || extras.length ? 0 : 26}px var(--pad-r) 0 var(--pad-l)` }}>
          {item && <button type="button" onClick={() => onEdit(item)} style={{ ...wideBtn(), flex: 1 }}>Edit Details</button>}
          {item && <button type="button" onClick={remove} style={{ ...wideBtn(), flex: 1, color: "var(--danger)" }}>Remove</button>}
        </div>
        <div style={{ fontSize: 11, color: "var(--ink-faint)", textAlign: "center", lineHeight: 1.4, padding: "14px 24px calc(22px + var(--safe-bottom))" }}>
          {[tmdbId && "Details from TMDB", providersFor(d) && "Streaming data from JustWatch", air?.id && (
            <React.Fragment key="tvmaze">Schedule from <a href={air.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>TVmaze</a> (CC BY-SA)</React.Fragment>
          ), ani && "Anime data from AniList", wiki?.id && "Facts from Wikidata", trakt?.slug && "Stats and comments from Trakt"].filter(Boolean).flatMap((x, i) => (i ? [" · ", x] : [x]))}
        </div>
        </div>
      </div>
      <ActionBar main={main} title={title} on={barOn} busy={match === undefined} />
      {logging && (
        <LogSheet item={item} title={title} art={art} sub={[tv ? "Show" : "Movie", year].filter(Boolean).join(" · ")} items={items} d={d} busy={match === undefined}
          onStatus={(s) => onStatus(addTarget, s)} onRate={(v) => onPatch(item.id, { rating: v })} onTimes={onTimes} onAgain={onWatchedAgain}
          onRewatch={onRewatch} onStop={onStopRewatch} onSetLists={onSetLists} onLists={onLists} onClose={() => setLogging(false)} />
      )}
      {bigArt && <PosterFull art={art} onClose={() => setBigArt(false)} />}
      {ep && (
        <EpisodeSheet key={`${ep.s}:${ep.e}`} at={ep} title={title} item={item} d={d} tmdbId={tmdbId} tmdbKey={tmdbKey} hide={hideSpoilers}
          onSee={(s, e) => onSeen(item.id, s, e)} onUnsee={(s, e) => onNotSeen(item.id, s, e)} onStars={onStars} onTimes={onTimes}
          onAgain={onEpisodeAgain} onRewatchFrom={onRewatchFrom} onTrakt={() => { setEp(null); onTrakt(); }} onClose={() => setEp(null)} />
      )}
    </ModalFrame>
  );
}

/* The poster on its own, as big as the screen allows. Tap to put it back. */
function PosterFull({ art, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  const w = Math.round(Math.min(window.innerWidth, (window.innerHeight * 0.86) / 1.5, 640));
  return ReactDOM.createPortal(
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`${art.title} poster`} onClick={close} className={"tvt-poster-full" + (closing ? " is-closing" : "")}>
      <Poster item={art} size={w} ratio={1.5} radius={w < window.innerWidth ? 14 : 0} />
      <button type="button" onClick={close} aria-label="Close" className="tvt-glass-btn" style={{ top: "calc(var(--safe-top) + 12px)", right: 16, width: 44, height: 44 }}><XIcon size={14} /></button>
    </div>,
    document.body,
  );
}

/* The facts strip: rating, when it came out, how long it runs and, for a
   show, its seasons (genres are in the line under the title). Until
   details arrive, what the tile knew. */
function infoCells(tv, d, top, date, year, loading) {
  const dash = loading ? "…" : "–";
  const vote = d ? d.vote : top.vote || 0;
  const votes = d ? d.votes : top.votes || 0;
  const future = date && Date.parse(date) > Date.now();
  const cells = [
    { label: "Rating", value: votes ? <>{vote.toFixed(1)}<span style={{ color: "var(--star)", marginLeft: 3, display: "inline-flex", verticalAlign: "-1px" }}><StarIcon size={14} filled /></span></> : dash, sub: votes ? `${fmtCount(votes)} ratings` : "on TMDB" },
    { label: tv ? "First aired" : future ? "Coming" : "Released", value: year || dash, sub: date ? fmtDate(date, DATE_SHORT) : "" },
    { label: tv ? "Episode" : "Duration", value: d?.rt ? fmtRuntime(d.rt) : dash, sub: d?.rt ? (tv ? "per episode" : `${d.rt} minutes`) : "" },
  ];
  if (tv) {
    const n = d?.seasons ? Object.keys(d.seasons).length : 0;
    cells.push({ label: "Seasons", value: n || dash, sub: d?.seasons ? plural(airedEpisodes(d), "episode") : "" });
  }
  return cells;
}

/* Fits a phone's width; scrolls sideways if a cell runs long. `flat`
   drops the rules above and below, for a strip inside a card. */
function InfoStrip({ cells, flat }) {
  return (
    <div className="tvt-strip" role="list" style={{ display: "flex", overflowX: "auto", margin: flat ? 0 : "20px 0 0", padding: "12px 4px", borderTop: flat ? "none" : "1px solid var(--line-soft)", borderBottom: flat ? "none" : "1px solid var(--line-soft)" }}>
      {cells.map((c, i) => (
        <div key={c.label} role="listitem" style={{ flex: "1 0 auto", textAlign: "center", padding: "0 8px", borderLeft: i ? "1px solid var(--line-soft)" : "none" }}>
          <div style={{ fontSize: 12, color: "var(--ink-faint)", whiteSpace: "nowrap" }}>{c.label}</div>
          <div className="mono" style={{ fontSize: 17, fontWeight: 500, letterSpacing: "-0.02em", marginTop: 3, whiteSpace: "nowrap" }}>{c.value}</div>
          <div style={{ fontSize: 11, color: "var(--ink-dim)", marginTop: 3, whiteSpace: "nowrap" }}>{c.sub || " "}</div>
        </div>
      ))}
    </div>
  );
}

/* The one thing you'd do next: tick the next episode, mark a movie watched,
   start something from your watchlist, or add a title you haven't got.
   Caught up, or watched: no `act`, only a line (`note`) saying so. */
function mainAct({ item, d, onStatus, onAdvance }) {
  const info = item && (item.status === "watching" || item.rewatching) ? upNextInfo(item, d) : null;
  const tv = item?.kind === "tv";
  const act = !item ? { l: "Add to Watchlist", short: "Add", icon: PlusIcon, run: () => onStatus("watchlist") }
    : info?.canTick ? { l: info.tick !== "Watched" ? info.tick : tv ? `Mark ${info.line} Watched` : "Mark Watched", short: "Watched", tick: true, icon: CheckIcon, run: () => onAdvance(item.id) }
    : item.status === "watchlist" ? (tv ? { l: "Start Watching", short: "Start", icon: PlayIcon, run: () => onStatus("watching") } : { l: "Mark Watched", short: "Watched", icon: CheckIcon, run: () => onStatus("watched") })
    : null;
  return { act, line: info?.line, note: info ? (info.canTick ? info.sub : [info.line, info.sub].filter(Boolean).join(" · ")) : "" };
}
/* It, under the title. */
function MainAction({ main: { act, note }, busy }) {
  if (!act && !note) return null;
  const Icon = act?.icon;
  return (
    <div className="tvt-key-main">
      {act && <button type="button" className={"tvt-key-btn is-wide" + (act.tick ? " tvt-tick" : "")} onClick={act.run} disabled={busy}><Icon size={18} />{act.l}</button>}
      {note && <div key={note} className="tvt-swap" style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: act ? 9 : 0 }}>{note}</div>}
    </div>
  );
}
/* And along the foot of the page once that one has scrolled away. */
function ActionBar({ main: { act, line, note }, title, on, busy }) {
  if (!act) return null;
  const Icon = act.icon;
  return (
    <div className={"tvt-bar" + (on ? " is-on" : "")} inert={on ? undefined : ""} aria-hidden={on ? undefined : "true"}>
      <div className="tvt-bar-in">
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="tvt-line-title" style={{ fontSize: 15, fontWeight: 600 }}>{act.tick && line ? line : title}</span>
          {act.tick && note && <span className="tvt-line-sub">{note}</span>}
        </span>
        <button type="button" onClick={act.run} disabled={busy} aria-label={act.l} style={{ ...bigBtn(), display: "inline-flex", alignItems: "center", gap: 7, flexShrink: 0 }}><Icon size={17} />{act.short}</button>
      </div>
    </div>
  );
}

/* Three tiles, one per status. The lit one is where it is; tapping
   another moves it (or adds it, for a title not in your library). */
function StatusTiles({ status, busy, onPick }) {
  return (
    <div role="radiogroup" aria-label={status ? "Status" : "Add to"} style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
      {STATUSES.map((s) => {
        const Icon = s.icon;
        const on = s.v === status;
        return (
          <button key={s.v} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => onPick(s.v)} style={{
            display: "flex", flexDirection: "column", alignItems: "center", gap: 5, padding: "11px 4px 9px",
            borderRadius: 14, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 500,
            background: on ? "var(--btn)" : "var(--fill)", color: on ? "var(--btn-ink)" : "var(--ink)",
            transition: "background-color 0.2s ease, color 0.2s ease, opacity 0.2s ease, var(--press)",
            opacity: busy ? 0.5 : 1,
          }}>
            <span key={on ? "on" : "off"} className={on ? "tvt-tab-pop" : undefined} style={{ display: "inline-flex" }}><Icon size={22} /></span>
            {status ? s.l : `+ ${s.l}`}
          </button>
        );
      })}
    </div>
  );
}

/* Where to Watch: the services with it in your country (TMDB's data,
   from JustWatch), by how you'd watch it, else the US's. Tapping a service
   opens TMDB's page for the title, which links on to each one. */
const PROVIDER_LABELS = { stream: "Stream", free: "Free", ads: "Free with ads", rent: "Rent", buy: "Buy" };
function regionName(code) {
  try { return new Intl.DisplayNames(["en-GB"], { type: "region" }).of(code) || code; } catch { return code; }
}
function WhereToWatch({ d, region }) {
  const p = providersFor(d);
  if (!p) return null;
  const rows = Object.keys(PROVIDER_LABELS).filter((k) => p[k]);
  return (
    <DetailSection title="Where to Watch">
      {p.region !== region && (
        <div style={{ fontSize: 12, color: "var(--ink-dim)", lineHeight: 1.4, marginBottom: 10 }}>
          JustWatch has nothing listed for {regionName(region)}, so this is {regionName(p.region)}. A VPN or a local service may differ.
        </div>
      )}
      <div style={{ background: "var(--bg-2)", borderRadius: 12, padding: "2px 14px" }}>
        {rows.map((k, i) => (
          <div key={k} style={{ padding: "11px 0", borderTop: i ? "1px solid var(--line-soft)" : "none" }}>
            <div className="label">{PROVIDER_LABELS[k]}</div>
            <div className="tvt-strip" style={{ display: "flex", gap: 12, overflowX: "auto", marginTop: 8 }}>
              {p[k].map(([id, name, logo]) => (
                <a key={id} href={p.link || undefined} target="_blank" rel="noopener noreferrer" title={name} style={{ width: 60, flexShrink: 0, textAlign: "center", color: "inherit", textDecoration: "none" }}>
                  <span style={{ display: "block", width: 48, height: 48, margin: "0 auto", borderRadius: 12, overflow: "hidden", background: "var(--bg-3)", boxShadow: "0 0 0 1px var(--line-soft)" }}>
                    {logo && <img src={posterUrl(logo, "w92")} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
                  </span>
                  <span className="tvt-clamp-2" style={{ fontSize: 11, color: "var(--ink-dim)", lineHeight: 1.2, marginTop: 5 }}>{name}</span>
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 11.5, color: "var(--ink-faint)", marginTop: 8 }}>
        In {regionName(p.region)} · from JustWatch{p.link && <> · <a href={p.link} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)", textDecoration: "none" }}>All options</a></>}
      </div>
    </DetailSection>
  );
}

function DetailSection({ title, children }) {
  return (
    <section style={{ padding: "var(--sec-t, 28px) var(--sec-r, 20px) 0 var(--sec-l, 20px)" }}>
      <h3 style={{ margin: "0 0 10px", fontSize: 18, fontWeight: 700, letterSpacing: "-0.022em" }}>{title}</h3>
      {children}
    </section>
  );
}

/* Up next (the tick for it is under the title), progress through what's
   aired, "caught up" (straight to the latest episode out) and dropdowns to pick
   the season and episode you're on. */
function ProgressSection({ item: saved, d, onPatch, onCatchUp }) {
  // During a rewatch this is the rewatch's place; your progress stays put.
  const item = atRewatch(saved);
  const again = !!saved.rewatch;
  const setPlace = (p) => onPatch(item.id, again ? { rewatch: p } : p);
  const info = upNextInfo(item, d);
  const aired = airedEpisodes(d);
  const watched = episodesWatched(item, d);
  const latest = latestAired(d);
  const behind = !again && latest && (item.season < latest.season || (item.season === latest.season && item.episode < latest.episode));
  return (
    <DetailSection title={again ? "Your Rewatch" : "Your Progress"}>
      <div className="tvt-tone" style={{ background: "var(--tone-sun)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="label">{info.line === "All caught up" ? "Caught up" : "Up next"}</div>
          <div key={info.line} className="mono tvt-swap" style={{ fontSize: 21, fontWeight: 450, letterSpacing: "-0.03em", marginTop: 1 }}>{info.line}</div>
          <div style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: 2 }}>{info.sub}</div>
        </div>
      </div>
      {aired > 0 && (
        <div style={{ marginTop: 12 }}>
          <ProgressBar value={watched / aired} height={6} />
          <div className="mono" style={{ fontSize: 12.5, color: "var(--ink-dim)", marginTop: 8 }}>{Math.min(watched, aired)} of {plural(aired, "episode")} watched</div>
        </div>
      )}
      </div>
      <div className="label" style={{ margin: "16px 0 6px" }}>{again ? "Last episode rewatched" : "Last episode watched"}</div>
      <EpisodePicker season={item.season} episode={item.episode} d={d} onChange={setPlace} />
      {behind && (
        <button type="button" onClick={() => onCatchUp(item.id)} style={{ ...ghostBtn(), width: "100%", marginTop: 10, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <ForwardIcon size={16} />I'm Caught Up
          <span className="mono" style={{ color: "var(--ink-dim)" }}>· S{latest.season} E{latest.episode}</span>
        </button>
      )}
    </DetailSection>
  );
}

const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/* EpisodePicker — two dropdowns: the season, and the last episode watched
   in it (0: none of it yet). With TMDB details they list the show's real
   seasons and episodes, marking ones not out yet; without, a generous
   range. Moving on to a later season starts it at episode 0; going back
   keeps the episode, within that season's length. onChange gets
   { season, episode }. */
function EpisodePicker({ season, episode, d, onChange }) {
  const known = d?.seasons ? Object.keys(d.seasons).map(Number).sort((a, b) => a - b) : [];
  const seasons = [...new Set([...(known.length ? known : range(1, Math.max(15, season + 3))), season])].sort((a, b) => a - b);
  const count = (s) => d?.seasons?.[s] || 0;
  const eps = range(0, Math.max(count(season) || 40, episode));
  const out = (s, e) => e > 0 && (unpremiered(d) || (d?.last && (s > d.last[0] || (s === d.last[0] && e > d.last[1]))));
  const seasonOpts = seasons.map((s) => ({ v: s, short: `Season ${s}`, l: `Season ${s}${count(s) ? ` · ${plural(count(s), "episode")}` : ""}${out(s, 1) ? " (not out yet)" : ""}` }));
  const epOpts = eps.map((e) => ({ v: e, short: e ? `Episode ${e}` : "None yet", l: e ? `Episode ${e}${out(season, e) ? " (not out yet)" : ""}` : "None of this season yet" }));
  const pickSeason = (v) => {
    const s = Number(v);
    if (s === season) return;
    onChange({ season: s, episode: s > season ? 0 : Math.min(episode, count(s) || episode) });
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
      <Picker label="Season" value={season} options={seasonOpts} onChange={pickSeason} />
      <Picker label="Episode" value={episode} options={epOpts} onChange={(v) => onChange({ season, episode: Number(v) })} />
    </div>
  );
}

/* The synopsis, four lines until you tap More. */
function Overview({ text }) {
  const [open, setOpen] = useStateD(false);
  if (!text) return null;
  const long = text.length > 220;
  return (
    <div>
      <div className={open || !long ? undefined : "tvt-clamp-4"} style={{ fontSize: 13.5, lineHeight: 1.45 }}>{text}</div>
      {long && !open && (
        <button type="button" className="tvt-link" onClick={() => setOpen(true)} style={{ padding: "6px 0" }}>Show More</button>
      )}
    </div>
  );
}

Object.assign(window, { findInLibrary, TitleSheet, EpisodePicker, InfoStrip, DetailSection, regionName });
