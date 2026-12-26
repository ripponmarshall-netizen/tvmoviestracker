/* cloud.jsx — sign-in and sync with Neon.
   The list lives on the device first, so the app works offline and signed
   out. Signed in, each title is also a row in the account's online copy,
   and every device you sign in on merges its list with it, title by title:
   the newer edit wins. Deletes travel too. So is every date you watched
   something (watchlog.jsx), and those are only ever added together. Your
   TMDB key, username, profile picture and settings ride along in your
   profile. And once a day the account is copied as it stands, inside the
   database, so a mistake that synced can be undone (CopiesSheet). Clear CLOUD_AUTH_URL and the
   app goes back to device-only.

   Neon Auth (Managed Better Auth) signs people in with an email and
   password; Neon's Data API (PostgREST) holds the rows. The tables,
   functions and row-level security are in neon/schema.sql.

   Sessions. Neon Auth keeps its session in its own cookie (HttpOnly,
   Secure, SameSite=None, Partitioned), so every auth call sends
   credentials. The app (github.io) and Neon (neon.tech) are different
   sites, which makes it a third-party cookie: Safari keeps partitioned ones
   from iOS 26.2. A browser that drops it lets sign-in succeed but then has
   no session; that's reported as "blocked" so the app can say so. The Data
   API takes a short-lived token (15 minutes), read from get-session's
   set-auth-jwt header and kept in memory only.

   Both URLs are public endpoints, not secrets: what protects the data is
   the sign-in and the row-level security. */
const { useState: useStateS, useEffect: useEffectS, useRef: useRefS } = React;

const CLOUD_AUTH_URL = "https://ep-mute-wave-booys42n.neonauth.c-11.us-east-2.aws.neon.tech/neondb/auth";
const CLOUD_DATA_URL = "https://ep-mute-wave-booys42n.apirest.c-11.us-east-2.aws.neon.tech/neondb/rest/v1";
const cloudOn = !!(CLOUD_AUTH_URL && CLOUD_DATA_URL);
const CLOUD_MIN_PASSWORD = 8;

const isoTime = (iso) => Date.parse(iso) || 0;

class CloudError extends Error {
  constructor(code, message, status) {
    super(message || code);
    this.code = code;
    this.status = status;
  }
}

const CLOUD_OFFLINE = "No connection. Try again when you're online.";
const CLOUD_BLOCKED = "Your account is fine, but this browser blocked the sign-in, so the app can't stay signed in. On an iPhone, update to iOS 26.2 or later (Settings → General → Software Update) and try again. Your list is still on this device.";
const CLOUD_ENDED = "Your sign-in has ended. Sign in again to carry on syncing.";

/* Neon Auth's error codes, in the app's words. Anything else shows the
   server's own message. */
const CLOUD_AUTH_MESSAGES = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match. Check them, or tap Forgot password.",
  USER_ALREADY_EXISTS: "There's already an account for that email. Sign in instead.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "There's already an account for that email. Sign in instead.",
  EMAIL_PASSWORD_SIGN_UP_DISABLED: "New accounts are closed. Sign in with the one you have.",
  PASSWORD_TOO_SHORT: `Use at least ${CLOUD_MIN_PASSWORD} characters.`,
  PASSWORD_TOO_LONG: "That password is too long.",
  INVALID_EMAIL: "That doesn't look like an email address.",
  INVALID_OTP: "That code isn't right. Check the email and try again.",
  OTP_EXPIRED: "That code has expired. Send a new one.",
  TOO_MANY_ATTEMPTS: "Too many tries. Send a new code.",
};

/* ============ This device's account ============
   Kept on the device, so an offline launch stays signed in.
   user: who is signed in, or null. ended: the server ended the session (or
   its cookie went), rather than you signing out. uid / email: the last
   account used here, kept after signing out. */
const ACCOUNT_KEY = "tvt:cloud:v1";
let account = (() => {
  const str = (v) => (typeof v === "string" ? v : "");
  try {
    const m = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null") || {};
    const user = m.user && str(m.user.id) ? { id: m.user.id, email: str(m.user.email) } : null;
    return { user, ended: !user && !!m.ended, uid: str(m.uid), email: str(m.email) };
  } catch { return { user: null, ended: false, uid: "", email: "" }; }
})();
const accountListeners = new Set();
function setAccount(patch) {
  account = { ...account, ...patch };
  try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account)); } catch {}
  accountListeners.forEach((fn) => fn());
}
const setSignedIn = (user) => setAccount({ user, ended: false, uid: user.id, email: user.email });

/* useSession — { user: { id, email } } when signed in, else null. */
function useSession() {
  const [, bump] = useStateS(0);
  useEffectS(() => {
    const fn = () => bump((n) => n + 1);
    accountListeners.add(fn);
    return () => accountListeners.delete(fn);
  }, []);
  return cloudOn && account.user ? { user: account.user } : null;
}

/* ============ Neon Auth ============ */
let cloudJwt = null; // { token, exp } for the Data API

async function readJson(res) {
  const text = await res.text();
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

async function cloudAuth(path, body) {
  const get = body === undefined;
  let res;
  try {
    res = await fetch(CLOUD_AUTH_URL + path, {
      method: get ? "GET" : "POST",
      credentials: "include",
      headers: get ? undefined : { "Content-Type": "application/json" },
      body: get ? undefined : JSON.stringify(body),
    });
  } catch { throw new CloudError("offline", CLOUD_OFFLINE); }
  const json = await readJson(res);
  if (!res.ok) {
    const code = json?.code || `HTTP_${res.status}`;
    throw new CloudError(code, CLOUD_AUTH_MESSAGES[code]
      || (res.status === 429 ? "Too many tries. Wait a minute and try again." : json?.message)
      || `The sign-in service had a problem (${res.status}). Try again.`, res.status);
  }
  return { json, res };
}

function jwtExpiry(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(part + "===".slice((part.length + 3) % 4)));
    return Number.isFinite(exp) ? exp * 1000 : 0;
  } catch { return 0; }
}

/* The signed-in person, or null; refreshes the Data API token on the way. */
async function fetchSession() {
  const { json, res } = await cloudAuth("/get-session");
  if (!json?.user?.id) { cloudJwt = null; return null; }
  const token = res.headers.get("set-auth-jwt");
  if (token) cloudJwt = { token, exp: jwtExpiry(token) };
  return { id: String(json.user.id), email: String(json.user.email || "") };
}
async function finishSignIn() {
  cloudJwt = null;
  const user = await fetchSession();
  // The sign-in worked but the browser didn't keep its cookie.
  if (!user) throw new CloudError("blocked", CLOUD_BLOCKED);
  setSignedIn(user);
}
async function cloudSignIn(email, password) {
  await cloudAuth("/sign-in/email", { email: email.trim(), password, rememberMe: true });
  await finishSignIn();
}
async function cloudSignUp(email, password) {
  const e = email.trim();
  // Neon Auth asks for a name; the app has its own username.
  await cloudAuth("/sign-up/email", { name: e.split("@")[0].slice(0, 60) || "Nostalgiaa", email: e, password, rememberMe: true });
  await finishSignIn();
}
async function cloudSignOut() {
  cloudJwt = null;
  setAccount({ user: null, ended: false });
  try { await cloudAuth("/sign-out", {}); } catch {}
}
/* Forgot password: a code by email, then a new password. */
const cloudRequestReset = (email) => cloudAuth("/email-otp/request-password-reset", { email: email.trim() });
const cloudResetPassword = (email, otp, password) => cloudAuth("/email-otp/reset-password", { email: email.trim(), otp: otp.trim(), password });

/* ============ Data API ============ */
let tokenPending = null;
async function cloudToken(userId) {
  if (cloudJwt && cloudJwt.exp - 60000 > Date.now()) return cloudJwt.token;
  tokenPending = tokenPending || fetchSession().finally(() => { tokenPending = null; });
  const user = await tokenPending;
  // Another account's cookie counts as no session: never mix two lists.
  if (!user || user.id !== userId) throw new CloudError("signed-out", CLOUD_ENDED);
  if (!cloudJwt) throw new CloudError("http", "The sign-in service didn't send a token. Try again.");
  return cloudJwt.token;
}
async function cloudData(userId, path, body, retried) {
  const token = await cloudToken(userId);
  let res;
  try {
    res = await fetch(CLOUD_DATA_URL + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new CloudError("offline", CLOUD_OFFLINE); }
  // A token that expired in flight: fetch a fresh one, once.
  if (res.status === 401) {
    cloudJwt = null;
    if (!retried) return cloudData(userId, path, body, true);
    throw new CloudError("http", "The online copy didn't accept the sign-in. Try again in a moment.", 401);
  }
  const json = await readJson(res);
  if (!res.ok) throw new CloudError("http", json?.message || `The online copy had a problem (${res.status}).`, res.status);
  return json;
}

/* ============ Sync ============
   What this device remembers per account (tvt:sync:v1:<user id>):
   synced  each id the server has → the version (`updated`) both sides last
           agreed on. A title whose version differs changed here and is
           pushed.
   since   the server's clock at the last look, so the next one only asks
           for what changed.
   Deletes are recorded as they're made, in `graves` (id → when). Only a
   recorded delete is ever sent on: a title that's simply missing here (the
   phone cleared its storage, or a save failed) comes back from the account
   instead of being deleted from it. */
const syncKey = (userId) => `tvt:sync:v1:${userId}`;
const gravesKey = (userId) => `tvt:graves:v1:${userId}`;
const readMap = (key) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
};
const writeMap = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} };
function loadSync(userId) {
  const s = readMap(syncKey(userId));
  return { synced: s.synced && typeof s.synced === "object" ? s.synced : {}, since: typeof s.since === "string" ? s.since : null };
}

/* noteEdits — called with the list before and after each edit made here
   (never a merge): titles that went get a grave, ones that came back lose
   theirs. While signed out only single deletes count, so clearing or
   replacing the list on a signed-out device can't empty the account when
   you next sign in. */
function noteEdits(before, after, { whole = false } = {}) {
  const uid = account.uid;
  if (!cloudOn || !uid || before === after) return;
  const had = new Set(before.map((i) => i.id)), has = new Set(after.map((i) => i.id));
  const gone = before.filter((i) => !has.has(i.id));
  const back = after.filter((i) => !had.has(i.id));
  if (!gone.length && !back.length) return;
  const graves = readMap(gravesKey(uid));
  if (account.user || account.ended || !whole) for (const i of gone) graves[i.id] = laterThan(i.updated);
  for (const i of back) delete graves[i.id];
  writeMap(gravesKey(uid), graves);
}

/* needsFullPull — the list here isn't the one last synced: titles the
   account has are missing without having been deleted, or are older than
   the version agreed on. Then the next look asks for everything. */
function needsFullPull(local, synced, graves) {
  const byId = new Map(local.map((i) => [i.id, i]));
  return Object.keys(synced).some((id) => {
    const mine = byId.get(id);
    return mine ? isoTime(mine.updated) < isoTime(synced[id]) : !(id in graves);
  });
}

/* mergeRemote — fold the server's rows into the local list, newer edit
   winning. `full`: the rows are everything the server has. Pure. */
function mergeRemote(local, rows, synced, graves, full) {
  const byId = new Map(local.map((i) => [i.id, i]));
  const next = full ? {} : { ...synced };
  const left = { ...graves };
  let changed = false;
  for (const row of rows) {
    const theirs = isoTime(row.data?.updated);
    const mine = byId.get(row.id);
    if (row.deleted) {
      // Deleted elsewhere: drop it here too, unless it was edited (or
      // restored) here since.
      if (mine && isoTime(mine.updated) <= theirs) { byId.delete(row.id); changed = true; }
      delete next[row.id];
      delete left[row.id];
      continue;
    }
    const remote = normaliseItem({ ...row.data, id: row.id });
    if (!remote) continue;
    next[row.id] = remote.updated;
    if (mine) {
      if (isoTime(mine.updated) < theirs) { byId.set(row.id, remote); changed = true; }
      // Ours is newer: its version differs from `next`, so it's pushed.
    } else if (!left[row.id] || isoTime(left[row.id]) < theirs) {
      // New from another device, edited there since it was deleted here,
      // or missing here without having been deleted.
      byId.set(row.id, remote);
      delete left[row.id];
      changed = true;
    }
  }
  // A grave for a title the server hasn't got has nothing left to say.
  for (const id of Object.keys(left)) if (!(id in next)) delete left[id];
  return { items: [...byId.values()], synced: next, graves: left, changed };
}

/* pendingRows — what the server needs to hear: titles new or changed here,
   and tombstones for the ones deleted here. */
function pendingRows(local, synced, graves, skip = {}) {
  const ids = new Set(local.map((i) => i.id));
  const rows = local
    .filter((i) => synced[i.id] !== i.updated && isoTime(i.updated) >= isoTime(synced[i.id]) && skip[i.id] !== i.updated)
    .map((i) => ({ id: i.id, data: i, deleted: false }));
  for (const [id, at] of Object.entries(graves)) {
    if (!ids.has(id) && id in synced) rows.push({ id, data: { id, updated: at }, deleted: true });
  }
  return rows;
}

const PULL_PAGE = 1000;
const PUSH_CHUNK = 200;
async function pullRows(userId, since) {
  const rows = [];
  let at = null, live = null;
  for (let after = ""; ;) {
    const page = await cloudData(userId, "/rpc/tvt_pull", { p_since: since, p_after: after, p_limit: PULL_PAGE });
    if (!page || !Array.isArray(page.rows)) throw new CloudError("http", "The online copy sent something unexpected. Try again.");
    // The first page's clock: anything saved while paging is seen next time.
    if (!at) { at = page.at; live = page.live; }
    rows.push(...page.rows);
    if (page.rows.length < PULL_PAGE) return { rows, at, live };
    after = page.rows[page.rows.length - 1].id;
  }
}
/* Send rows, calling onSaved with each batch that landed. If the server
   refuses a batch's contents, halve it until the odd one out is alone, so
   one title it can't take doesn't hold up the rest. Returns those. */
async function pushRows(userId, rows, onSaved, path = "/rpc/tvt_push") {
  try {
    await cloudData(userId, path, { p_rows: rows });
    onSaved(rows);
    return [];
  } catch (e) {
    const contents = e.status >= 400 && e.status < 500 && ![401, 403, 404, 408, 429].includes(e.status);
    if (!contents) throw e;
    if (rows.length === 1) return rows;
    const mid = Math.ceil(rows.length / 2);
    return [...await pushRows(userId, rows.slice(0, mid), onSaved, path), ...await pushRows(userId, rows.slice(mid), onSaved, path)];
  }
}

/* The watch history, both ways. What the account has is folded into the
   history here, and what it hasn't got is sent. The database merges too, so
   neither side can lose a date to the other: an empty device sends nothing
   and is filled. `m.log` is { since, sigs }, as in readLogSync. Returns
   whether anything came or went. */
const WATCH_PAGE = 2000;
const WATCH_CHUNK = 1000;
async function pullWatches(userId, since) {
  const rows = [];
  let first = null;
  for (let after = ""; ;) {
    const page = await cloudData(userId, "/rpc/tvt_pull_watches", { p_since: since, p_after: after, p_limit: WATCH_PAGE });
    if (!page || !Array.isArray(page.rows)) throw new CloudError("http", "The online copy sent something unexpected. Try again.");
    first = first || page;
    rows.push(...page.rows);
    if (page.rows.length < WATCH_PAGE) return { rows, at: first.at, live: first.live };
    after = page.rows[page.rows.length - 1][0];
  }
}
async function syncWatches(userId, m, live, onProgress) {
  const was = m.log || await readLogSync(userId);
  const whole = !was.since || lostWatches(was.sigs);
  let sigs = whole ? {} : { ...was.sigs };
  let got = await pullWatches(userId, whole ? null : was.since);
  if (!live()) return false;
  takeWatchRows(got.rows, sigs);
  // The account holds more or fewer entries than that adds up to (it lost
  // some, say): look at everything, so what's missing is sent again.
  if (!whole && got.live !== Object.keys(sigs).length) {
    got = await pullWatches(userId, null);
    if (!live()) return false;
    sigs = {};
    takeWatchRows(got.rows, sigs);
  }
  m.log = { since: got.at, sigs };
  await writeLogSync(userId, m.log);
  const out = pendingWatches(sigs, m.skipLog);
  for (let i = 0; i < out.length; i += WATCH_CHUNK) {
    const refused = await pushRows(userId, out.slice(i, i + WATCH_CHUNK), (saved) => {
      for (const [key, dates] of saved) sigs[key] = datesSig(dates);
    }, "/rpc/tvt_push_watches");
    for (const [key, dates] of refused) m.skipLog[key] = datesSig(dates);
    if (!live()) return false;
    await writeLogSync(userId, m.log);
    if (out.length > WATCH_CHUNK) onProgress(`${Math.min(i + WATCH_CHUNK, out.length).toLocaleString("en-GB")} of ${out.length.toLocaleString("en-GB")} watch entries`);
  }
  return got.rows.length > 0 || out.length > 0;
}

/* useCloudSync — keeps the list in step with the account while signed in.
   Syncs on sign-in, when the app comes back to the foreground or back
   online, and a moment after each change. `itemsRef` must always hold the
   latest list and `mergeItems` must update it straight away, so a merge
   never works from a stale copy. Returns { status, syncNow }; the status's
   `count` is how many of your titles the account holds. */
const SYNC_IDLE = { state: "idle", at: 0, error: "", count: 0, refused: 0, saved: null };
const COPY_EVERY = 6 * 36e5; // how often to ask; the database makes at most one a day
function useCloudSync(userId, items, itemsRef, mergeItems) {
  const [status, setStatus] = useStateS(SYNC_IDLE);
  const memo = useRefS(null); // { userId, synced, since, skip }
  const busy = useRefS(null); // the sync under way, as a promise
  const again = useRefS(false);
  const retry = useRefS({ timer: 0, wait: 0 });

  const once = async (uid) => {
    const m = memo.current;
    const live = () => memo.current === m && account.user?.id === uid;
    const keep = () => writeMap(syncKey(uid), { synced: m.synced, since: m.since });
    // Read afresh each time: titles may be edited or deleted during a pull.
    const merge = (rows, full) => mergeRemote(itemsRef.current, rows, m.synced, readMap(gravesKey(uid)), full);
    const full = !m.since || needsFullPull(itemsRef.current, m.synced, readMap(gravesKey(uid)));
    let got = await pullRows(uid, full ? null : m.since);
    if (!live()) return;
    let merged = merge(got.rows, full);
    // The account holds more or fewer titles than its changes add up to (it
    // lost some, say): look at everything, so what's missing is sent again.
    if (!full && Number.isInteger(got.live) && got.live !== Object.keys(merged.synced).length) {
      got = await pullRows(uid, null);
      if (!live()) return;
      merged = merge(got.rows, true);
    }
    if (merged.changed) mergeItems(merged.items);
    m.synced = merged.synced;
    m.since = got.at;
    writeMap(gravesKey(uid), merged.graves);
    keep();
    const out = pendingRows(itemsRef.current, m.synced, merged.graves, m.skip);
    let sent = 0;
    for (let i = 0; i < out.length; i += PUSH_CHUNK) {
      const refused = await pushRows(uid, out.slice(i, i + PUSH_CHUNK), (saved) => {
        if (!live()) return;
        sent += saved.length;
        const graves = readMap(gravesKey(uid));
        for (const r of saved) {
          if (!r.deleted) { m.synced[r.id] = r.data.updated; continue; }
          delete m.synced[r.id];
          // Not if it was brought back and deleted again meanwhile.
          if (graves[r.id] === r.data.updated) delete graves[r.id];
        }
        writeMap(gravesKey(uid), graves);
        keep();
        if (out.length > PUSH_CHUNK) setStatus((s) => ({ ...s, progress: `${sent} of ${out.length}` }));
      });
      for (const r of refused) m.skip[r.id] = r.data.updated;
      if (!live()) return;
    }
    const dates = await syncWatches(uid, m, live, (progress) => setStatus((s) => ({ ...s, progress })));
    if (!live()) return;
    // Then the day's copy, and a count of what's there, by the database.
    const copy = Date.now() - (m.copied || 0) > COPY_EVERY;
    if (copy) { await cloudData(uid, "/rpc/tvt_make_copy", { p_kind: "auto" }); m.copied = Date.now(); }
    if (copy || dates || got.rows.length || out.length || !m.saved) m.saved = await cloudData(uid, "/rpc/tvt_saved", {});
  };

  const run = useRefS(null);
  run.current = () => {
    if (!cloudOn || !userId) return Promise.resolve();
    if (busy.current) { again.current = true; return busy.current; }
    const m = memo.current;
    clearTimeout(retry.current.timer);
    setStatus((s) => ({ ...s, state: "syncing", progress: "" }));
    busy.current = (async () => {
      try {
        do { again.current = false; await once(userId); } while (again.current && memo.current === m);
        retry.current.wait = 0;
        if (memo.current === m) {
          setStatus({ state: "ok", at: Date.now(), error: "", count: Object.keys(m.synced).length, refused: Object.keys(m.skip).length, refusedDates: Object.keys(m.skipLog).length, saved: m.saved });
        }
      } catch (e) {
        if (memo.current !== m) return;
        if (e.code === "signed-out") { setAccount({ user: null, ended: true }); return; }
        const offline = e.code === "offline";
        setStatus((s) => ({ ...s, state: offline ? "offline" : "error", error: e?.message || String(e) }));
        // Try again by itself, waiting longer each time (up to 5 minutes).
        retry.current.wait = Math.min(300000, (retry.current.wait || 7500) * 2);
        retry.current.timer = setTimeout(() => run.current(), retry.current.wait);
      } finally {
        busy.current = null;
        // Signed in to another account while this one was finishing.
        if (memo.current && memo.current !== m) run.current();
      }
    })();
    return busy.current;
  };

  useEffectS(() => {
    if (!userId) { memo.current = null; setStatus(SYNC_IDLE); return; }
    const saved = loadSync(userId);
    memo.current = { userId, ...saved, skip: {}, log: null, skipLog: {} };
    setStatus({ ...SYNC_IDLE, count: Object.keys(saved.synced).length });
    run.current();
    const onVisible = () => { if (document.visibilityState === "visible") run.current(); };
    const onOnline = () => run.current();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      clearTimeout(retry.current.timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [userId]);

  // A moment after a change made here (not one a merge just brought in).
  useEffectS(() => {
    const m = memo.current;
    if (!userId || !m || !pendingRows(itemsRef.current, m.synced, readMap(gravesKey(userId)), m.skip).length) return;
    const t = setTimeout(() => run.current(), 800);
    return () => clearTimeout(t);
  }, [items, userId]);
  // The same for the watch history: a date changed on its own (a season's
  // dates, an import) has no change to a title with it.
  useEffectS(() => {
    if (!userId) return;
    let t = 0;
    const off = onWatchLog(() => {
      clearTimeout(t);
      t = setTimeout(() => { const m = memo.current; if (m?.log && pendingWatches(m.log.sigs, m.skipLog).length) run.current(); }, 1500);
    });
    return () => { clearTimeout(t); off(); };
  }, [userId]);

  // For the copies screen: the count there again, after making one by hand.
  const recount = async () => {
    const m = memo.current;
    if (!m) return;
    m.saved = await cloudData(m.userId, "/rpc/tvt_saved", {});
    if (memo.current === m) setStatus((s) => ({ ...s, saved: m.saved }));
  };
  return { status, syncNow: () => run.current(), recount };
}

/* ============ Profile ============
   The settings that follow you between devices, a column each: the TMDB
   key, the profile picture and the username; and `settings`, a small object
   (as JSON text here) in a table of its own. `fields` maps a column to
   { value, set, clean }. On sign-in (and each launch) each is a three-way
   merge against the value this device last agreed with the server (kept as
   a hash): whichever side changed since wins, so clearing one on a device
   clears it everywhere. If both changed, or this device has never synced,
   the server's wins (or gets this device's, if it has none). Later changes
   are saved once the typing stops; what couldn't be saved is tried again
   when the app is next opened, brought forward or back online. */
const hashStr = (str) => {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = (h * 33 + str.charCodeAt(i)) | 0;
  return `${h >>> 0}:${str.length}`;
};
function useProfileSync(userId, fields) {
  const latest = useRefS(fields);
  latest.current = fields;
  const st = useRefS({ loaded: false, busy: false, saved: {} });
  const agreedKey = (col) => `tvt:profile:${userId}:${col}`;
  const agree = (s, col, v) => {
    s.saved[col] = v;
    try { localStorage.setItem(agreedKey(col), hashStr(v)); } catch {}
  };

  const step = async () => {
    const s = st.current;
    if (!cloudOn || !userId) return;
    if (s.busy) { s.again = true; return; }
    s.busy = true;
    s.again = false;
    try {
      if (!s.loaded) {
        const [rows, more] = await Promise.all([
          cloudData(userId, "/tvt_profiles?select=tmdb_key,avatar,username"),
          cloudData(userId, "/tvt_settings?select=data"),
        ]);
        if (st.current !== s) return;
        const row = { ...rows?.[0], settings: more?.[0]?.data ? JSON.stringify(more[0].data) : "" };
        for (const [col, f] of Object.entries(latest.current)) {
          const theirs = (f.clean || String)(row[col] || ""), mine = f.value || "";
          let agreed = null;
          try { agreed = localStorage.getItem(agreedKey(col)); } catch {}
          if (theirs === mine) agree(s, col, theirs);
          // Only this device changed it since (or the server has none yet).
          else if (agreed === hashStr(theirs) || (!theirs && (agreed == null || col === "settings"))) s.saved[col] = theirs;
          else { agree(s, col, theirs); f.set(theirs); s.incoming = { ...s.incoming, [col]: theirs }; }
        }
        s.loaded = true;
      }
      const patch = {};
      for (const [col, f] of Object.entries(latest.current)) {
        const v = f.value || "";
        // A value just taken from the server may not have rendered yet.
        if (s.incoming && col in s.incoming) { if (v === s.incoming[col]) delete s.incoming[col]; else continue; }
        if (v !== s.saved[col]) patch[col] = v;
      }
      if (Object.keys(patch).length) {
        const { settings, ...cols } = patch;
        if (Object.keys(cols).length) await cloudData(userId, "/rpc/tvt_save_profile", { p: Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, v || null])) });
        if (settings) await cloudData(userId, "/rpc/tvt_save_settings", { p: JSON.parse(settings) });
        if (st.current === s) for (const [col, v] of Object.entries(patch)) agree(s, col, v);
      }
    } catch { s.again = false; } finally {
      s.busy = false;
      if (s.again && st.current === s) stepRef.current();
    }
  };
  const stepRef = useRefS(step);
  stepRef.current = step;

  useEffectS(() => {
    st.current = { loaded: false, busy: false, saved: {} };
    if (!cloudOn || !userId) return;
    stepRef.current();
    const again = () => { if (document.visibilityState === "visible") stepRef.current(); };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("online", again);
    };
  }, [userId]);

  useEffectS(() => {
    if (!cloudOn || !userId) return;
    // The server's values, once they've rendered here, are the agreed ones.
    st.current.incoming = undefined;
    const t = setTimeout(() => stepRef.current(), 900);
    return () => clearTimeout(t);
  }, [userId, ...Object.values(fields).map((f) => f.value)]);
}

/* ============ Account (in Settings) ============ */
function syncLabel(status) {
  if (status.state === "syncing") return status.progress ? `Saving ${status.progress}…` : "Syncing…";
  if (status.state === "offline") return "Offline. Changes sync when you're back online.";
  if (status.state === "error") return `Sync failed: ${status.error}`;
  if (status.state === "ok") {
    const mins = Math.round((Date.now() - status.at) / 60000);
    return `Synced ${mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : "over an hour ago"}`;
  }
  return "Not synced yet";
}
/* The same in a word or two, for a badge or a row's summary. */
const syncShort = (status) => ({ syncing: "Syncing…", offline: "Offline", error: "Sync failed", ok: "Synced" }[status.state] || "Signed in");

/* Create an account, sign in, or reset a password. Email and password, not
   a magic link: a link opens in Safari, which on iPhone doesn't share its
   sign-in with the Home Screen app. */
function SignInForm({ count, onBackup }) {
  const [mode, setMode] = useStateS(account.uid ? "in" : "up"); // up | in | reset | code
  const [email, setEmail] = useStateS(account.email);
  const [password, setPassword] = useStateS("");
  const [code, setCode] = useStateS("");
  const [busy, setBusy] = useStateS(false);
  const [error, setError] = useStateS("");
  const go = (m) => { setMode(m); setError(""); setPassword(""); setCode(""); };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if ((mode === "up" || mode === "code") && password.length < CLOUD_MIN_PASSWORD) { setError(CLOUD_AUTH_MESSAGES.PASSWORD_TOO_SHORT); return; }
    setBusy(true);
    setError("");
    try {
      if (mode === "reset") { await cloudRequestReset(email); setMode("code"); return; }
      if (mode === "code") await cloudResetPassword(email, code, password);
      if (mode === "up") await cloudSignUp(email, password);
      else await cloudSignIn(email, password);
      showToast(mode === "up" ? "Account created. Saving your list online" : "Signed in. Syncing your list");
    } catch (err) {
      setError(err?.message || "That didn't work. Try again.");
    } finally { setBusy(false); }
  };

  const titles = count ? plural(count, "title") : "";
  const lead = {
    up: titles
      ? `Create an account to save the ${titles} on this device online and sync them to your other devices. Nothing here is removed.`
      : "Create an account to save your list online and sync it to your other devices.",
    in: account.ended ? CLOUD_ENDED : titles
      ? `Sign in to sync. The ${titles} on this device ${count === 1 ? "is" : "are"} added to your account, and nothing here is removed.`
      : "Sign in to bring your list to this device.",
    reset: "Enter your email and we'll send you a code to set a new password.",
    code: `If there's an account for ${email.trim()}, a code is on its way. Check your junk folder too.`,
  }[mode];
  const label = { up: "Create Account", in: "Sign In", reset: "Send Code", code: "Set Password and Sign In" }[mode];
  return (
    <form onSubmit={submit}>
      {(mode === "up" || mode === "in") && (
        <div style={{ marginBottom: 12 }}>
          <SegToggle full label="Account" value={mode} onChange={go} options={[{ v: "up", l: "New Account" }, { v: "in", l: "Sign In" }]} />
        </div>
      )}
      <div className="tvt-note" role="status">{lead}</div>
      <div style={{ display: "grid", gap: 8 }}>
        {mode !== "code" && (
          <input type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email"
            autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} required style={fieldStyle()} />
        )}
        {mode === "code" && (
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code from the email" aria-label="Code from the email"
            inputMode="numeric" autoComplete="one-time-code" required style={fieldStyle()} />
        )}
        {mode !== "reset" && (
          <input type="password" name="password" value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "in" ? "Password" : `New password (${CLOUD_MIN_PASSWORD}+ characters)`} aria-label={mode === "in" ? "Password" : "New password"}
            autoComplete={mode === "in" ? "current-password" : "new-password"} required style={fieldStyle()} />
        )}
      </div>
      {error && <div role="alert" className="tvt-pop" style={{ fontSize: 12.5, color: "var(--danger)", marginTop: 8, lineHeight: 1.4 }}>{error}</div>}
      <button type="submit" disabled={busy} style={{ ...accentBtn(), width: "100%", marginTop: 12, opacity: busy ? 0.6 : 1 }}>{busy ? "One moment…" : label}</button>
      <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 6 }}>
        {mode === "in" && <button type="button" className="tvt-link" onClick={() => go("reset")}>Forgot password?</button>}
        {(mode === "reset" || mode === "code") && <button type="button" className="tvt-link" onClick={() => go("in")}>Back to Sign In</button>}
        {mode === "up" && count > 0 && <button type="button" className="tvt-link" onClick={onBackup}>Save a backup file first</button>}
      </div>
    </form>
  );
}

const many = (n, word) => `${Number(n || 0).toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;
/* Dated copies of the account, kept by the database: one a day while you
   use the app (every one for a week, then one a week for five weeks and one
   a month for a year), plus ones made by hand or before going back. Going
   back either adds what's missing, or puts everything as it was; a copy of
   how things are now is saved first. */
const COPY_KINDS = { auto: "Daily copy", hand: "Saved by you", before: "Before you went back" };
const fmtCopy = (iso) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", ...(new Date(iso).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
function CopiesSheet({ userId, sync, onRestore, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  const [copies, setCopies] = useStateS(null);
  const [error, setError] = useStateS("");
  const [busy, setBusy] = useStateS("");
  const load = async () => {
    try { setCopies(await cloudData(userId, "/rpc/tvt_list_copies", {})); setError(""); } catch (e) { setError(e.message); }
  };
  useEffectS(() => { load(); }, []);
  // One thing at a time, with what went wrong said in the sheet.
  const doing = (what, fn) => async () => {
    if (busy) return;
    setBusy(what);
    setError("");
    try { await fn(); } catch (e) { setError(e?.message || "That didn't work. Try again."); } finally { setBusy(""); }
  };
  const copyNow = async (kind) => {
    await sync.syncNow();
    const made = await cloudData(userId, "/rpc/tvt_make_copy", { p_kind: kind });
    await sync.recount().catch(() => {});
    return made;
  };
  const makeOne = doing("Saving…", async () => {
    showToast(await copyNow("hand") ? "Copy saved" : "Nothing has changed since the last copy");
    await load();
  });
  const goBack = (c, exact) => doing("Going back…", async () => {
    const ok = await askConfirm(exact ? {
      title: `Go back to ${fmtCopy(c.at)}?`,
      body: `Your library and watch dates become what they were then: ${many(c.titles, "title")} and ${many(c.dates, "watch date")}. Anything added since goes. How things are now is saved as a copy first.`,
      confirmLabel: "Go Back", danger: true,
    } : {
      title: "Add back what's missing?",
      body: `Titles and watch dates in this copy that aren't here now are added back. Nothing here is changed or removed.`,
      confirmLabel: "Add Back",
    });
    if (!ok) return;
    await copyNow("before"); // stops here if it can't be saved
    const data = await cloudData(userId, "/rpc/tvt_get_copy", { p_id: c.id });
    if (!Array.isArray(data?.items)) throw new CloudError("http", "That copy couldn't be opened. Nothing was changed.");
    onRestore(data, exact);
    close();
  })();
  const open = (c) => showMenu({
    title: fmtCopy(c.at),
    sub: `${many(c.titles, "title")} · ${many(c.dates, "watch date")}`,
    actions: [
      { label: "Add Back What's Missing", sub: "Titles and dates in it that aren't here now", icon: <PlusIcon size={18} />, run: () => goBack(c, false) },
      { label: "Go Back to This Copy", sub: "Everything as it was then", icon: <CloudIcon size={18} />, danger: true, run: () => goBack(c, true) },
    ],
  });
  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} zIndex={76} label="Online copies">
      <ModalHead title="Online Copies" onClose={close} />
      <div className="tvt-note">Your account is copied once a day while you use the app, so a mistake can be undone. Copies are kept for a year, fewer as they get older.</div>
      <button type="button" onClick={makeOne} disabled={!!busy} style={{ ...ghostBtn(), width: "100%", marginBottom: 14, opacity: busy ? 0.6 : 1 }}>{busy || "Save a Copy Now"}</button>
      {error && <div role="alert" style={{ fontSize: 12.5, color: "var(--danger)", lineHeight: 1.4, marginBottom: 12 }}>{error}</div>}
      {!copies && !error && <div className="tvt-note">Looking…</div>}
      {copies && !copies.length && <div className="tvt-note">No copies yet. The first is made after the next sync.</div>}
      {copies?.map((c) => (
        <button key={c.id} type="button" className="tvt-wide-btn tvt-line" onClick={() => open(c)} disabled={!!busy} style={{ borderTop: "1px solid var(--line-soft)", minHeight: 58 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="tvt-line-title">{fmtCopy(c.at)}</span>
            <span className="tvt-line-sub">{COPY_KINDS[c.kind] || "Copy"} · {many(c.titles, "title")} · {many(c.dates, "watch date")}</span>
          </span>
          <span aria-hidden style={{ color: "var(--ink-faint)", display: "inline-flex" }}><ChevronIcon size={14} /></span>
        </button>
      ))}
    </ModalFrame>
  );
}

function AccountSection({ session, sync, avatar, username, count, onBackup, onRestore }) {
  const [copiesOpen, setCopiesOpen] = useStateS(false);
  if (!cloudOn) return null;
  if (!session) return <SignInForm count={count} onBackup={onBackup} />;
  const { status } = sync;
  const failed = status.state === "error";
  const signOut = async () => {
    const waiting = status.state !== "ok";
    const ok = await askConfirm({
      title: "Sign out?",
      body: `Your list stays on this device.${waiting ? " Some changes may not be online yet; they'll sync when you sign in again." : ""}`,
      confirmLabel: "Sign Out",
    });
    if (!ok) return;
    cloudSignOut();
    showToast("Signed out. Your list stays on this device");
  };
  const line = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Avatar src={avatar} name={username} email={session.user.email} size={44} />
        <div style={{ minWidth: 0 }}>
          <div style={{ ...line, fontSize: 14, fontWeight: 500 }}>{username || session.user.email}</div>
          {username && <div style={{ ...line, fontSize: 12.5, color: "var(--ink-dim)" }}>{session.user.email}</div>}
        </div>
      </div>
      <div aria-live="polite" className="tvt-inset" style={{ marginTop: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 500 }}>{many(status.saved ? status.saved.titles : status.count, "title")}{status.saved ? ` and ${many(status.saved.dates, "watch date")}` : ""} saved online</div>
        <div style={{ fontSize: 12.5, color: failed ? "var(--danger)" : "var(--ink-dim)", marginTop: 2, lineHeight: 1.4 }}>{syncLabel(status)}</div>
        {status.saved && status.state === "ok" && (
          <div style={{ fontSize: 12.5, color: "var(--ink-dim)", marginTop: 2, lineHeight: 1.4 }}>
            {many(watchLogCount(), "watch date")} on this device{status.saved.copy_at ? ` · last copy ${fmtCopy(status.saved.copy_at)}` : ""}
          </div>
        )}
        {status.refusedDates > 0 && (
          <div style={{ fontSize: 12.5, color: "var(--danger)", marginTop: 4, lineHeight: 1.4 }}>
            Watch dates for {plural(status.refusedDates, "episode")} couldn't be saved online. They're still on this device.
          </div>
        )}
        {status.refused > 0 && (
          <div style={{ fontSize: 12.5, color: "var(--danger)", marginTop: 4, lineHeight: 1.4 }}>
            {plural(status.refused, "title")} couldn't be saved online. {status.refused === 1 ? "It's" : "They're"} still on this device.
          </div>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button type="button" onClick={sync.syncNow} disabled={status.state === "syncing"} style={{ ...ghostBtn(), flex: 1 }}>Sync Now</button>
        <button type="button" onClick={() => setCopiesOpen(true)} style={{ ...ghostBtn(), flex: 1 }}>Online Copies</button>
      </div>
      <button type="button" className="tvt-link" onClick={signOut} style={{ display: "block", margin: "6px auto 0" }}>Sign Out</button>
      {copiesOpen && <CopiesSheet userId={session.user.id} sync={sync} onRestore={onRestore} onClose={() => setCopiesOpen(false)} />}
    </div>
  );
}

Object.assign(window, {
  cloudOn, useSession, useCloudSync, useProfileSync, noteEdits, AccountSection, syncLabel, syncShort,
  mergeRemote, pendingRows, needsFullPull,
});
