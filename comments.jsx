/* comments.jsx — what other people say about a title or one episode.
   Trakt has comments on films, shows and single episodes, and needs its
   Client ID (trakt.jsx); TMDB has reviews of films and shows, with the key
   the app already uses. Neither has to be there: a page shows what it can.

   Strangers wrote these, so they're only ever drawn as plain text: no
   links, pictures or markup (plainComment). And nothing gives a story away
   until you ask: a comment marked as a spoiler, or the part of one inside
   [spoiler]…[/spoiler], isn't even in the page until it's tapped; an
   episode you haven't seen asks before it fetches any; and TMDB, which
   doesn't mark spoilers, has its reviews covered until you've finished the
   title. */
const { useState: useStateCm, useEffect: useEffectCm, useRef: useRefCm } = React;

const COMMENT_PAGE = 20;
const COMMENT_FRESH_MS = 36e5; // what's fetched is kept for an hour
const COMMENT_MAX = 6000; // characters
const COMMENT_LONG = 340; // more than this folds, until Show More
const TMDB_REVIEW_PAGES = 2;

/* ============ Reading them ============ */
const ENTITIES = { "&amp;": "&", "&quot;": "\"", "&#39;": "'", "&apos;": "'", "&lt;": "<", "&gt;": ">", "&nbsp;": " " };
/* Someone's words as plain text: tags, Markdown and pictures out, a link
   down to its words, and no characters that hide or turn text round. */
function plainComment(v) {
  return cleanText(String(v ?? "").slice(0, COMMENT_MAX * 3)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/?[a-z][^<>\n]{0,300}>/gi, "")
    .replace(/&(?:amp|quot|#39|apos|lt|gt|nbsp);/g, (e) => ENTITIES[e])
    .replace(/!\[[^\]\n]{0,300}\]\([^)\s]{0,600}\)/g, "").replace(/\[([^\]\n]{1,300})\]\(https?:[^)\s]{0,600}\)/g, "$1")
    .replace(/(\*\*|__|~~)(?=\S)([^\n]{1,600}?\S|\S)\1/g, "$2")
    .replace(/(^|[\s(])[*_](?=\S)([^\n*_]{1,300})[*_](?=$|[\s).,!?;:])/gm, "$1$2")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), COMMENT_MAX);
}
/* It in parts, [{ t, hide }]: what's inside [spoiler] is hidden, and one
   that's never closed hides the rest. */
function spoilerParts(text) {
  const parts = [], low = text.toLowerCase();
  let at = 0;
  while (at < text.length) {
    const from = low.indexOf("[spoiler]", at);
    if (from < 0) { parts.push({ t: text.slice(at) }); break; }
    if (from > at) parts.push({ t: text.slice(at, from) });
    const end = low.indexOf("[/spoiler]", from);
    const inner = text.slice(from + 9, end < 0 ? undefined : end).trim();
    if (inner) parts.push({ t: inner, hide: true });
    at = end < 0 ? text.length : end + 10;
  }
  return parts.map((p) => (p.hide ? p : { t: p.t.replace(/\[\/spoiler\]/gi, "") })).filter((p) => p.t);
}
const commentName = (v) => plainComment(v).replace(/\s+/g, " ").slice(0, 40).trim();

function traktComment(r) {
  const text = plainComment(r?.comment);
  if (!Number.isInteger(r?.id) || !text) return null;
  const rating = Number(r.user_stats?.rating || r.user_rating) || 0;
  return {
    id: `trakt:${r.id}`, traktId: r.id, src: "Trakt", text, spoiler: !!r.spoiler, at: Date.parse(r.created_at || "") || 0,
    name: (!r.user?.private && commentName(r.user?.name || r.user?.username)) || "A Trakt member",
    rating: rating >= 1 && rating <= 10 ? rating : 0, likes: Math.max(0, Number(r.likes) || 0), replies: Math.max(0, Number(r.replies) || 0),
  };
}
function tmdbReview(r) {
  const text = plainComment(r?.content);
  if (!r?.id || !text) return null;
  const rating = Number(r.author_details?.rating) || 0;
  return {
    id: `tmdb:${r.id}`, src: "TMDB", text, spoiler: false, unmarked: true, at: Date.parse(r.created_at || "") || 0,
    name: commentName(r.author_details?.name || r.author || r.author_details?.username) || "A TMDB member",
    rating: rating >= 1 && rating <= 10 ? rating : 0, likes: 0, replies: 0,
  };
}

/* ============ Fetching them ============ */
/* Each gives { rows, done } for a page. */
async function traktComments({ kind, tmdbId, ep, sort }, page) {
  const slug = await traktSlug(kind, tmdbId);
  if (!slug) return { rows: [], done: true };
  const path = `/${kind === "tv" ? "shows" : "movies"}/${encodeURIComponent(slug)}${ep ? `/seasons/${ep.s}/episodes/${ep.e}` : ""}/comments/${sort}?page=${page}&limit=${COMMENT_PAGE}`;
  const got = await traktGet(path);
  const all = Array.isArray(got) ? got : [];
  return { rows: all.map(traktComment).filter(Boolean), done: all.length < COMMENT_PAGE };
}
const REPLY_PAGE = 50;
async function traktReplies(id, page) {
  const got = await traktGet(`/comments/${Number(id)}/replies?page=${page}&limit=${REPLY_PAGE}`);
  const all = Array.isArray(got) ? got : [];
  return { rows: all.map(traktComment).filter(Boolean), done: all.length < REPLY_PAGE };
}
async function tmdbReviews({ kind, tmdbId, key }, page) {
  const got = await tmdbGet(`/${kind}/${Number(tmdbId)}/reviews`, { page }, key);
  return { rows: (Array.isArray(got?.results) ? got.results : []).map(tmdbReview).filter(Boolean), done: page >= Math.min(TMDB_REVIEW_PAGES, Number(got?.total_pages) || 1) };
}

/* useCommentList — one list, a page at a time. `id` names it ("" for none
   yet), `load(page)` fetches; what's in is kept, so opening the page again
   or the full list asks for nothing. */
const commentStore = new Map(); // id → { at, rows, page, done }
function useCommentList(id, load) {
  const [, draw] = useStateCm(0);
  const [error, setError] = useStateCm("");
  const now = useRefCm(id);
  now.current = id;
  const busy = useRefCm("");
  const more = async () => {
    if (busy.current === id) return;
    busy.current = id;
    setError("");
    const had = commentStore.get(id) || { rows: [], page: 0 };
    try {
      const { rows, done } = await load(had.page + 1);
      const seen = new Set(had.rows.map((r) => r.id));
      commentStore.delete(id);
      commentStore.set(id, { at: Date.now(), rows: [...had.rows, ...rows.filter((r) => !seen.has(r.id))], page: had.page + 1, done });
      while (commentStore.size > 60) commentStore.delete(commentStore.keys().next().value);
    } catch (e) {
      if (now.current === id) setError(e?.message || "Couldn't load the comments");
    } finally {
      if (busy.current === id) busy.current = "";
      if (now.current === id) draw((n) => n + 1);
    }
  };
  useEffectCm(() => {
    setError("");
    if (!id) return;
    const kept = commentStore.get(id);
    if (kept && Date.now() - kept.at < COMMENT_FRESH_MS) return;
    commentStore.delete(id);
    more();
  }, [id]);
  const got = id ? commentStore.get(id) : null;
  return { rows: got?.rows || [], done: !id || !!got?.done, loading: !!id && !got && !error, error, more };
}

/* ============ One comment ============ */
function Comment({ c, finished, reply }) {
  const [open, setOpen] = useStateCm(false); // uncovered
  const [full, setFull] = useStateCm(false); // unfolded
  const [bare, setBare] = useStateCm(() => new Set()); // the spoiler parts tapped
  const [replies, setReplies] = useStateCm(null); // { rows, page, done } once opened
  const [fetching, setFetching] = useStateCm(false);
  const covered = !open && (c.spoiler || (c.unmarked && !finished));
  const parts = spoilerParts(c.text);
  const long = c.text.length > COMMENT_LONG || c.text.split("\n").length > 7;
  const moreReplies = async () => {
    if (fetching) return;
    setFetching(true);
    try {
      const had = replies || { rows: [], page: 0 }, got = await traktReplies(c.traktId, had.page + 1), ids = new Set(had.rows.map((r) => r.id));
      setReplies({ rows: [...had.rows, ...got.rows.filter((r) => !ids.has(r.id))], page: had.page + 1, done: got.done });
    } catch (e) {
      showToast(e?.message || "Couldn't load the replies");
    } finally {
      setFetching(false);
    }
  };
  return (
    <article className={"tvt-comment" + (reply ? " is-reply" : "")}>
      <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
        <span aria-hidden className="tvt-comment-pic">{Array.from(c.name)[0]?.toUpperCase()}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="tvt-line-title" style={{ fontSize: 14.5, fontWeight: 600 }}>{c.name}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 1, fontSize: 12, color: "var(--ink-dim)", whiteSpace: "nowrap" }}>
            {c.rating > 0 && <><Stars value={Math.round(c.rating) / 2} size={11} /><span aria-hidden>·</span></>}
            {c.at > 0 && <><span>{fmtDate(new Date(c.at).toISOString())}</span><span aria-hidden>·</span></>}
            <span>{c.src}</span>
          </div>
        </div>
      </div>
      {covered ? (
        <button type="button" className="tvt-wide-btn tvt-cover" onClick={() => setOpen(true)}>
          <EyeOffIcon size={18} />
          <span style={{ flex: 1, minWidth: 0 }}>{c.spoiler ? "Has spoilers" : "May have spoilers"}</span>
          <span style={{ fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 3 }}>Show</span>
        </button>
      ) : (
        <>
          <div className={"tvt-comment-text" + (long && !full ? " is-folded" : "")}>
            {parts.map((p, i) => (p.hide && !bare.has(i)
              ? <button key={i} type="button" className="tvt-spoil" onClick={() => setBare(new Set([...bare, i]))}>Show spoiler</button>
              : <span key={i}>{p.t}</span>))}
          </div>
          {long && !full && <button type="button" className="tvt-link" onClick={() => setFull(true)} style={{ padding: "7px 0" }}>Show More</button>}
        </>
      )}
      {(c.likes > 0 || c.replies > 0) && (
        <div style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 34, marginTop: 2, fontSize: 12.5, color: "var(--ink-dim)" }}>
          {c.likes > 0 && <span>{plural(c.likes, "like")}</span>}
          {c.replies > 0 && !reply && !covered && (
            <button type="button" className="tvt-link" aria-expanded={!!replies} onClick={() => (replies ? setReplies(null) : moreReplies())} style={{ padding: "7px 0", fontSize: 12.5 }}>
              {replies ? "Hide Replies" : fetching ? "Loading…" : c.replies === 1 ? "1 reply" : `${c.replies.toLocaleString("en-GB")} replies`}
            </button>
          )}
        </div>
      )}
      {replies && (replies.rows.length ? replies.rows.map((r) => <Comment key={r.id} c={r} finished={finished} reply />)
        : <div style={{ fontSize: 12.5, color: "var(--ink-dim)", padding: "4px 0 8px" }}>The replies aren't there any more.</div>)}
      {replies && !replies.done && <button type="button" className="tvt-link" onClick={moreReplies} disabled={fetching} style={{ marginLeft: 18, fontSize: 13 }}>{fetching ? "Loading…" : "Show More Replies"}</button>}
    </article>
  );
}

/* ============ On a title's page, and an episode's ============ */
/* Whether something has come onto the screen yet: nothing is fetched for a
   page you never scroll down. */
function useSeen(ref) {
  const [seen, setSeen] = useStateCm(false);
  useEffectCm(() => {
    if (seen || !ref.current) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setSeen(true); }, { rootMargin: "300px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return seen;
}
const TRAKT_SORTS = [{ v: "likes", l: "Most Liked" }, { v: "newest", l: "Newest" }, { v: "replies", l: "Most Replies" }, { v: "highest", l: "Highest Rated" }, { v: "lowest", l: "Lowest Rated" }];
const TMDB_SORTS = [TRAKT_SORTS[1], TRAKT_SORTS[3], TRAKT_SORTS[4]];
const listId = (q, src, sort = "") => `${src}:${q.kind}:${q.tmdbId}:${q.ep ? `${q.ep.s}x${q.ep.e}` : ""}:${sort}`;

/* The section: a few of them, and a button to the rest. `q` is { kind,
   tmdbId, key (TMDB's), ep: { s, e } for one episode }. `finished`: you've
   seen it all, so TMDB's reviews needn't be covered. `ask`: an episode you
   haven't seen, so nothing's fetched until you say. */
function CommentsSection({ q, title, total, finished, ask, onSetUp }) {
  const { id: traktId } = useTraktSettings();
  const ref = useRefCm(null);
  const seen = useSeen(ref);
  const [asked, setAsked] = useStateCm(false);
  const [all, setAll] = useStateCm(false);
  const go = seen && (!ask || asked);
  const trakt = useCommentList(go && traktId ? listId(q, "trakt", "likes") : "", (page) => traktComments({ ...q, sort: "likes" }, page));
  const tmdb = useCommentList(go && !q.ep && q.key ? listId(q, "tmdb") : "", (page) => tmdbReviews(q, page));
  if (!traktId && (q.ep || !q.key) && !onSetUp) return null;
  const loading = trakt.loading || tmdb.loading;
  const some = [...trakt.rows.slice(0, tmdb.rows.length ? 2 : 3), ...tmdb.rows].slice(0, 3);
  const count = Math.max(total || 0, trakt.rows.length) + tmdb.rows.length;
  const error = trakt.error || tmdb.error;
  const quiet = { fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.5 };
  return (
    <DetailSection title="Comments">
      <div ref={ref} className="tvt-comments">
        {!traktId && q.ep ? (
          <div style={quiet}>
            Comments on single episodes come from Trakt, with a free key of your own.
            <div><button type="button" className="tvt-link" onClick={onSetUp} style={{ padding: "8px 0" }}>Set Up Trakt</button></div>
          </div>
        ) : ask && !asked ? (
          <>
            <div style={{ ...quiet, marginBottom: 12 }}>You haven't watched this one yet, and the comments may give it away.</div>
            <button type="button" onClick={() => setAsked(true)} style={wideBtn()}>Show Comments</button>
          </>
        ) : loading || !go ? (
          <div aria-label="Loading comments">
            {[0, 1].map((i) => <div key={i} className="tvt-skel" style={{ height: 74, borderRadius: 14, marginBottom: 10 }} />)}
          </div>
        ) : (
          <>
            {some.map((c) => <Comment key={c.id} c={c} finished={finished} />)}
            {!some.length && !error && <div style={quiet}>No comments on {q.ep ? "this episode" : "this one"} yet.</div>}
            {error && <div style={{ ...quiet, marginTop: some.length ? 10 : 0 }}>{error} <button type="button" className="tvt-link" onClick={() => { if (trakt.error) trakt.more(); if (tmdb.error) tmdb.more(); }} style={{ padding: "4px 0", fontSize: 13 }}>Try Again</button></div>}
            {count > some.length && <button type="button" onClick={() => setAll(true)} style={{ ...wideBtn(), marginTop: 14 }}>{trakt.done || total ? `Show All ${count.toLocaleString("en-GB")} Comments` : "Show All Comments"}</button>}
          </>
        )}
      </div>
      {all && <CommentsSheet q={q} title={title} total={total} finished={finished} hasTrakt={trakt.rows.length > 0} hasTmdb={tmdb.rows.length > 0} onClose={() => setAll(false)} />}
    </DetailSection>
  );
}

/* All of them, from one place at a time, sorted. */
function CommentsSheet({ q, title, total, finished, hasTrakt, hasTmdb, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  const [src, setSrc] = useStateCm(hasTrakt ? "trakt" : "tmdb");
  const [sort, setSort] = useStateCm("likes");
  const onTrakt = src === "trakt";
  const order = onTrakt || sort !== "likes" ? sort : "newest";
  const trakt = useCommentList(onTrakt ? listId(q, "trakt", sort) : "", (page) => traktComments({ ...q, sort }, page));
  const tmdb = useCommentList(onTrakt ? "" : listId(q, "tmdb"), (page) => tmdbReviews(q, page));
  const list = onTrakt ? trakt : tmdb;
  const by = { newest: (a, b) => b.at - a.at, highest: (a, b) => b.rating - a.rating || b.at - a.at, lowest: (a, b) => (a.rating || 99) - (b.rating || 99) || b.at - a.at }[order];
  const rows = onTrakt || !by ? list.rows : [...list.rows].sort(by);
  const n = onTrakt ? Math.max(total || 0, list.done ? list.rows.length : 0) : list.rows.length;
  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} zIndex={78} maxWidth={620} label={`Comments on ${title}`}>
      <ModalHead eyebrow={title} title={n ? plural(n, onTrakt ? "comment" : "review") : onTrakt ? "Comments" : "Reviews"} onClose={close} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
        {hasTrakt && hasTmdb ? <SegToggle small options={[{ v: "trakt", l: "Trakt" }, { v: "tmdb", l: "TMDB" }]} value={src} onChange={setSrc} label="From" /> : <span className="tvt-line-sub">From {onTrakt ? "Trakt" : "TMDB"}</span>}
        <PillPicker label="Sort by" value={order} options={onTrakt ? TRAKT_SORTS : TMDB_SORTS} onChange={setSort} />
      </div>
      <div className="tvt-comments" key={src + order} style={{ minHeight: "min(460px, 50svh)" }}>
        {rows.map((c) => <Comment key={c.id} c={c} finished={finished} />)}
        {list.loading && [0, 1, 2].map((i) => <div key={i} className="tvt-skel" style={{ height: 84, borderRadius: 14, marginTop: 12 }} />)}
        {list.error && <div style={{ fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.5, padding: "14px 0" }}>{list.error}</div>}
        {(list.error || (!list.done && !list.loading)) && <button type="button" onClick={list.more} style={{ ...wideBtn(), marginTop: 14 }}>{list.error ? "Try Again" : "Show More"}</button>}
      </div>
    </ModalFrame>
  );
}

Object.assign(window, { CommentsSection, plainComment, spoilerParts });
