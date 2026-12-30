/* keyart.jsx — the big pictures: artwork that runs edge to edge at the top
   of a screen or a title's page and fades into it, the row of features on
   Explore, and the wide cards for shelves.

   On a phone the picture is a poster with no writing on it, which TMDB has
   for most titles; failing that, and on anything wider, it's the title's
   16:9 still. Over it goes the title's own logo (TitleName), or its name in
   the app's type where TMDB hasn't a logo that would read there. */
const { useState: useStateKa, useEffect: useEffectKa, useRef: useRefKa } = React;

/* ============ Posters without writing, and logos ============
   kind:id → { at, p, l }: the paths, or "" where TMDB hasn't one. */
const ART_STORE = "tvt:art:v1";
const ART_MAX = 500;
const ART_FRESH_MS = 30 * DAY_MS;
const NO_ART = { p: "", l: "" };
let artMem = null;
const artInflight = new Set(), artFailed = new Set();
function artAll() {
  if (!artMem) try { artMem = JSON.parse(localStorage.getItem(ART_STORE) || "{}") || {}; } catch { artMem = {}; }
  return artMem;
}
/* TMDB lists its images best-voted first; ones too small or an odd shape
   for a phone's width are passed over. */
const plainPoster = (posters) => (posters || []).find((p) => !p.iso_639_1 && p.file_path && p.width >= 700 && Math.abs(p.width / p.height - 2 / 3) < 0.05)?.file_path || "";
/* The English logo. TMDB draws one kept as an SVG as a PNG if asked. */
function titleLogo(logos) {
  const en = (logos || []).filter((l) => l.iso_639_1 === "en" && l.file_path && l.width > l.height * 0.7);
  return (en.find((l) => !/\.svg$/i.test(l.file_path)) || en[0])?.file_path.replace(/\.svg$/i, ".png") || "";
}
function keepArt(k, p, l) {
  const all = artAll();
  all[k] = { at: Date.now(), p, l };
  const keys = Object.keys(all);
  if (keys.length > ART_MAX) keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - ART_MAX).forEach((x) => delete all[x]);
  try { localStorage.setItem(ART_STORE, JSON.stringify(all)); } catch { try { localStorage.removeItem(ART_STORE); } catch {} }
}
/* { p, l }, each the path, "" for none, or undefined while it's being
   looked for (up to 2.3 only `p` was kept, so `l` is fetched once more). */
function useArt(kind, id, key) {
  useDetailsVersion();
  const k = id && key ? `${kind}:${id}` : "";
  const c = k ? artAll()[k] : null;
  useEffectKa(() => {
    if (!k || artInflight.has(k) || (c && c.l !== undefined && Date.now() - c.at < ART_FRESH_MS)) return;
    artInflight.add(k);
    artFailed.delete(k);
    tmdbGet(`/${kind}/${id}/images`, { include_image_language: "en,null" }, key)
      .then((r) => keepArt(k, plainPoster(r.posters), titleLogo(r.logos)))
      .catch(() => artFailed.add(k))
      .finally(() => { artInflight.delete(k); notifyDetails(); });
  }, [k]);
  if (!k) return NO_ART;
  return artFailed.has(k) ? { ...NO_ART, ...c } : c || {};
}

/* ============ A title's name over its artwork ============
   Its logo, once it's known to read on dark artwork: one drawn in black is
   redrawn in white, and one that's a solid box isn't used. The name in type
   stands in where there's no logo, or if finding it takes over a second (so
   it never swaps under your eyes). */
const LOGO_WAIT_MS = 1200;
const logoLook = new Map(); // address → "plain", "none" or the white one as a data: URL
function judgeLogo(img) {
  try {
    const w = 96, h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    let ink = 0, dark = 0, light = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) continue;
      const y = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      ink++;
      if (y < 0.24) dark++; else if (y > 0.6) light++;
    }
    if (!ink || ink > w * h * 0.94) return "none";
    // Light letters on a dark plate read as they are.
    return dark > ink * 0.5 && light < ink * 0.12 ? whiteLogo(img) : "plain";
  } catch { return "plain"; }
}
/* The same shape in white. Not a CSS filter: one on these pictures crashes
   Safari's engine (WebKit 26 on Linux, where the tests run). */
function whiteLogo(img) {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, c.width, c.height);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}
function TitleName({ title, kind, id, tmdbKey, as: Tag = "span" }) {
  const path = useArt(kind, id, tmdbKey).l;
  const src = path ? posterUrl(path, "w500") : "";
  const [, redraw] = useStateKa(0);
  const [late, setLate] = useStateKa(false);
  const look = path === undefined ? "" : src ? logoLook.get(src) || "" : "none";
  const waiting = !look && !late;
  useEffectKa(() => {
    if (!waiting) return;
    const t = setTimeout(() => setLate(true), LOGO_WAIT_MS);
    return () => clearTimeout(t);
  }, [waiting, title]);
  const settle = (how) => { logoLook.set(src, how); redraw((n) => n + 1); };
  const white = look.startsWith("data:");
  const logo = !late && (look === "plain" || white);
  return (
    <Tag className={"tvt-key-title" + (logo ? " is-logo" : waiting ? " is-waiting" : "")}>
      <span className={logo ? "sr-only" : undefined}>{title}</span>
      {src && look !== "none" && !late && (
        <img key={white ? "white" : src} src={white ? look : src} alt="" crossOrigin="anonymous" decoding="async" className={"tvt-key-logo" + (white ? " is-white" : "")}
          onLoad={(e) => { if (!look) settle(judgeLogo(e.currentTarget)); }} onError={() => settle("none")} />
      )}
    </Tag>
  );
}

/* Is the screen a phone's, held upright? */
const TALL = "(max-width: 699px) and (orientation: portrait)";
function useTall() {
  const [tall, setTall] = useStateKa(() => window.matchMedia(TALL).matches);
  useEffectKa(() => {
    const mq = window.matchMedia(TALL), on = () => setTall(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return tall;
}

/* The picture itself, filling its (positioned) parent. */
function KeyArt({ kind, id, tmdbKey, title, backdrop, banner, poster, img, tall }) {
  const plain = useArt(kind, tall ? id : null, tmdbKey).p;
  const [failed, setFailed] = useStateKa("");
  const wide = backdrop ? backdropUrl(backdrop, "w1280") : banner || (poster ? posterUrl(poster, "w780") : img || "");
  // Nothing until it's known which, rather than one and then the other.
  const src = plain === undefined ? "" : plain && failed !== posterUrl(plain, "w780") ? posterUrl(plain, "w780") : wide;
  const hue = titleHue(title || "");
  return (
    <span aria-hidden className="tvt-key-art" style={{ background: `linear-gradient(170deg, oklch(46% 0.1 ${hue}), oklch(24% 0.06 ${hue + 40}))` }}>
      {src && src !== failed && (
        <img key={src} src={src} alt="" decoding="async" onLoad={(e) => { e.currentTarget.style.opacity = 1; }} onError={() => setFailed(src)}
          style={{ objectPosition: plain ? "50% 20%" : "50% 30%" }} />
      )}
    </span>
  );
}

/* While a screen opens on key art, the header lies over it, clear, until
   the art has scrolled by (Header in app.jsx reads this). */
function useOverHeader(ref) {
  // Before the first paint, so the header is never seen the other way.
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => { document.body.dataset.over = String(Math.max(40, el.offsetHeight - 150)); window.dispatchEvent(new Event("scroll")); };
    set();
    window.addEventListener("resize", set);
    return () => { window.removeEventListener("resize", set); delete document.body.dataset.over; window.dispatchEvent(new Event("scroll")); };
  }, []);
}

/* Watching's opening picture: the title you logged last, what's next and a
   button to tick it off. Tap the picture for its page; hold it, or •••,
   for its menu. */
function UpNextHero({ item, d, tmdbKey, onOpen, onTick, onMore }) {
  const info = upNextInfo(item, d);
  const press = useLongPress(onMore);
  const tall = useTall();
  const box = useRefKa(null);
  useOverHeader(box);
  const kindLine = item.rewatching ? "Rewatching" : item.kind !== "tv" ? "Movie" : info.line === "All caught up" ? "Last watched" : "Up next";
  return (
    <div className="tvt-key tvt-key-page" ref={box}>
      <button type="button" className="tvt-wide-btn tvt-hold tvt-key-open" ref={press.ref} onClick={press.guard(() => onOpen(item))}>
        <KeyArt kind={item.kind} id={item.tmdbId} tmdbKey={tmdbKey} title={item.title} backdrop={d?.backdrop} poster={item.poster} tall={tall} />
        <span aria-hidden className="tvt-key-shade" />
        {/* Clear of the buttons under it: ••• is there even with nothing to tick. */}
        <span className="tvt-key-text" style={{ paddingBottom: 74 }}>
          <span className="tvt-key-eyebrow">{kindLine}</span>
          <TitleName key={item.id} title={item.title} kind={item.kind} id={item.tmdbId} tmdbKey={tmdbKey} />
          <span key={info.line} className="tvt-key-line tvt-swap"><span className="mono" style={{ fontWeight: 600 }}>{info.line}</span>{info.sub && ` · ${info.sub}`}</span>
          {info.progress != null && <ProgressBar value={info.progress} height={3} style={{ width: 150, maxWidth: "60%", marginTop: 10 }} />}
        </span>
      </button>
      <div className="tvt-key-actions">
        {info.canTick && (
          <button type="button" onClick={onTick} className="tvt-tick tvt-key-btn" aria-label={tickLabel(item, info)}><CheckIcon size={17} />{info.tick}</button>
        )}
        <button type="button" onClick={onMore} aria-label={`${item.title} options`} className="tvt-key-round"><MoreIcon size={18} /></button>
      </div>
    </div>
  );
}
const tickLabel = (item, info) => (info.tick !== "Watched" ? `Finish ${item.title}` : item.kind === "tv" ? `Mark ${item.title} ${info.line} watched` : `Mark ${item.title} watched`);

/* A wide card in Up Next: the still with a tick on it and how far along
   you are, then the title and what's next. */
function UpNextCard({ item, d, onOpen, onTick, onMore, leaving }) {
  const info = upNextInfo(item, d);
  const press = useLongPress(onMore);
  return (
    <div className={"tvt-wide" + (leaving ? " is-leaving" : "")}>
      <button type="button" className="tvt-wide-btn tvt-hold tvt-wide-open" ref={press.ref} onClick={press.guard(() => onOpen(item))}>
        <span className="tvt-wide-pic">
          <Backdrop path={d?.backdrop} poster={item.poster} title={item.title} />
          {info.progress != null && <span className="tvt-wide-bar"><span style={{ width: `${info.progress * 100}%` }} /></span>}
        </span>
        <span className="tvt-wide-text">
          <span className="tvt-line-title">{item.title}</span>
          <span key={info.line} className="tvt-line-sub tvt-swap"><span className="mono" style={{ color: "var(--accent)", fontWeight: 600 }}>{info.line}</span>{info.sub && ` · ${info.sub}`}</span>
        </span>
      </button>
      {info.canTick && <button type="button" onClick={onTick} className="tvt-tick tvt-wide-tick" aria-label={tickLabel(item, info)}><CheckIcon size={17} /></button>}
      <button type="button" onClick={onMore} className="tvt-wide-more" aria-label={`${item.title} options`}><MoreIcon size={16} /></button>
    </div>
  );
}

/* A wide card for a title you may not have: the still, then its name. */
function StillCard({ tile, status, onOpen, sub }) {
  return (
    <button type="button" className="tvt-wide tvt-wide-btn tvt-wide-open" onClick={() => onOpen(tile)}>
      <span className="tvt-wide-pic">
        <Backdrop path={tile.backdrop} url={tile.banner} poster={tile.poster} img={tile.img} title={tile.title} />
        {status && <StatusBadge status={status} />}
      </span>
      <span className="tvt-wide-text" style={{ paddingRight: 0 }}>
        <span className="tvt-line-title">{tile.title}</span>
        <span className="tvt-line-sub">{sub ?? tileMeta(tile)}</span>
      </span>
    </button>
  );
}
const SkeletonStills = ({ n = 3 }) => Array.from({ length: n }, (_, i) => <span key={i} className="tvt-wide"><span className="tvt-skel tvt-wide-pic" style={{ display: "block" }} /></span>);

/* Explore's opening pictures: a page each, side by side, with dots. */
const FEATURES = 7;
function FeatureRow({ tiles, label, tmdbKey, statusOf, onOpen, onAdd, fresh }) {
  const tall = useTall();
  const box = useRefKa(null);
  const row = useRefKa(null);
  const [at, setAt] = useStateKa(0);
  useOverHeader(box);
  const list = tiles?.slice(0, FEATURES) || [];
  const onScroll = () => { const el = row.current; if (el) setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); };
  return (
    <section className={"tvt-key tvt-key-row" + (fresh ? " is-fresh" : "")} ref={box} aria-label={label}>
      <div className="tvt-key-pages" ref={row} onScroll={onScroll}>
        {list.map((t, i) => {
          const status = statusOf(t);
          const kind = t.anime ? (t.kind === "tv" ? "Anime" : "Anime Movie") : t.kind === "tv" ? "Show" : "Movie";
          return (
            <div key={tileKey(t)} className="tvt-key-slide">
              <button type="button" className="tvt-wide-btn tvt-key-open" onClick={() => onOpen(t)}>
                {/* The one on show and its neighbours; the rest as you get near. */}
                {Math.abs(i - at) < 2 && <KeyArt kind={t.kind} id={t.tmdbId} tmdbKey={tmdbKey} title={t.title} backdrop={t.backdrop} banner={t.banner} poster={t.poster} img={t.img} tall={tall} />}
                <span aria-hidden className="tvt-key-shade" />
                <span className="tvt-key-text" style={{ paddingBottom: 88 }}>
                  <span className="tvt-key-eyebrow">#{i + 1} {label}</span>
                  <TitleName title={t.title} kind={t.kind} id={Math.abs(i - at) < 2 ? t.tmdbId : null} tmdbKey={tmdbKey} />
                  <span className="tvt-key-line">{[kind, animeMeta(t)].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
              <div className="tvt-key-actions" style={{ bottom: 32 }}>
                {status ? (
                  <button type="button" className="tvt-key-btn is-quiet" onClick={() => onOpen(t)}><CheckIcon size={16} />In {statusLabel(status)}</button>
                ) : (
                  <button type="button" className="tvt-key-btn" onClick={() => onAdd(t)} aria-label={`Add ${t.title} to your watchlist`}><PlusIcon size={16} />Watchlist</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {list.length > 1 && <span aria-hidden className="tvt-key-dots">{list.map((t, i) => <i key={i} className={i === at ? "is-on" : undefined} />)}</span>}
    </section>
  );
}

Object.assign(window, { plainPoster, titleLogo, TitleName, useTall, KeyArt, useOverHeader, UpNextHero, UpNextCard, StillCard, SkeletonStills, FeatureRow });
