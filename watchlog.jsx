/* watchlog.jsx — a history of what you watched and when, for Profile's
   Activity charts. A title only keeps its latest watch (`lastWatched`), so
   the history lives here: one entry per episode (or movie), keyed by the
   library item's id and the episode, holding every time you watched it,
   so a rewatch is a second date on the same entry.

   It fills from a CSV watch history (a dated row per episode or movie,
   such as TV Time's watches.csv, whose first and last watch dates both
   count) and from the app: episodes ticked, movies marked watched, a
   rewatch ticked through, a movie watched again. A date already there
   isn't added twice, so reading a file again doesn't double it. It's kept
   on the device (IndexedDB `tvt-log`; a big history runs to a few hundred
   KB, more than localStorage should carry), and signed in, in your account
   too (cloud.jsx, syncWatches). A backup file carries it as well.

   Two devices' histories are put together, never swapped: every date on
   either is kept. A date you took off yourself is remembered in
   `watchMarks` with when, so it stays off everywhere; one put back after
   that is remembered too, and the later of the two wins.

   Keys: "t:<item id>:<season>:<episode>" for an episode, "m:<item id>"
   for a movie. Values: the times watched, oldest first, as minutes since
   1970 (to keep it small). Histories saved before rewatches held one
   number; they're read as a list of one. */
const { useState: useStateL, useEffect: useEffectL } = React;

let watchLog = {}; // key → [minutes, …], oldest first
let watchMarks = {}; // key → { minute: second it was put back, or -second it was taken off }
let watchLogReady = false;
const watchLogListeners = new Set();
let watchLogVersion = 0;
let watchLogEvents = null; // the parsed list, until the next change
const watchLogNotify = () => {
  watchLogVersion++;
  watchLogEvents = null;
  watchLogListeners.forEach((fn) => fn());
};

function watchLogStore(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("tvt-log", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("log");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("log", mode);
      const req = fn(tx.objectStore("log"));
      tx.oncomplete = () => { db.close(); resolve(req?.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

// Loaded once, as the app starts. Entries logged before it finishes are
// kept: the stored ones only fill in around them.
const watchLogLoading = (async () => {
  try {
    const [stored, marks] = await Promise.all(["entries", "marks"].map((k) => watchLogStore("readonly", (st) => st.get(k))));
    const early = Object.keys({ ...watchLog, ...watchMarks }).map((k) => [k, datesOf(k)]);
    if (stored && typeof stored === "object") {
      watchLog = Object.fromEntries(Object.entries(stored).map(([k, v]) => [k, (Array.isArray(v) ? v : [v]).filter((m) => m > 0)]));
      watchMarks = marks && typeof marks === "object" ? marks : {};
      for (const [k, d] of early) setDates(k, mergeDates(datesOf(k), d));
    }
  } catch {}
  watchLogReady = true;
  watchLogNotify();
})();

let watchLogTimer = 0;
function saveWatchLog() {
  clearTimeout(watchLogTimer);
  watchLogTimer = setTimeout(async () => {
    await watchLogLoading;
    try { await watchLogStore("readwrite", (s) => { s.put(watchMarks, "marks"); return s.put(watchLog, "entries"); }); } catch {}
  }, 600);
}

const watchKey = (item, season, episode) =>
  item.kind === "movie" ? `m:${item.id}` : `t:${item.id}:${season}:${episode}`;
const toLogMin = (iso) => Math.floor((Date.parse(iso) || 0) / 60000);
const unionMins = (a = [], b = []) => [...new Set([...a, ...b])].sort((x, y) => x - y);
/* One entry as the account keeps it: { minute: clock }, 0 for a date simply
   logged, else the second it was put back (+) or taken off (-). */
function datesOf(key) {
  const out = {}, marks = watchMarks[key] || {};
  for (const m of watchLog[key] || []) out[m] = Math.max(0, marks[m] || 0);
  for (const m of Object.keys(marks)) if (marks[m] < 0) out[m] = marks[m];
  return out;
}
function setDates(key, dates) {
  const mins = Object.keys(dates).filter((m) => dates[m] >= 0).map(Number).sort((a, b) => a - b);
  const marks = Object.fromEntries(Object.entries(dates).filter(([, c]) => c));
  if (mins.length) watchLog[key] = mins; else delete watchLog[key];
  if (Object.keys(marks).length) watchMarks[key] = marks; else delete watchMarks[key];
}
/* Two copies of one entry as one: every date in either and, for one in
   both, the later word on it; a tie keeps the date. The database does the
   same (tvt_merge_dates in neon/schema.sql). */
function mergeDates(a, b) {
  const out = { ...a };
  for (const [m, c] of Object.entries(b)) {
    const was = out[m];
    if (was === undefined || Math.abs(c) > Math.abs(was) || (Math.abs(c) === Math.abs(was) && c > was)) out[m] = c;
  }
  return out;
}
/* The one way an entry's dates change here: what went is marked as taken
   off, and one that comes back as put back. */
function putTimes(key, mins) {
  const before = watchLog[key] || [], marks = { ...watchMarks[key] };
  const clock = (m) => Math.max(Math.floor(Date.now() / 1000), Math.abs(marks[m] || 0) + 1);
  for (const m of before) if (!mins.includes(m)) marks[m] = -clock(m);
  for (const m of mins) if (!before.includes(m) && marks[m]) marks[m] = clock(m);
  if (mins.length) watchLog[key] = mins; else delete watchLog[key];
  if (Object.keys(marks).length) watchMarks[key] = marks;
}
/* A tick on an episode watched in the app under CORRECTION_MIN ago is a
   correction (ticked, undone, ticked again), not a rewatch: it moves the
   date rather than adding one. */
const CORRECTION_MIN = 6 * 60;

/* logWatches — entries [{ key, at (ISO) }] into the history: a date it
   doesn't have yet is added. With `live` (a tick in the app, now), one
   within CORRECTION_MIN of the latest replaces it. Returns how many dates
   were added. */
function logWatches(entries, { live = false } = {}) {
  let n = 0;
  for (const { key, at } of entries) {
    const min = toLogMin(at);
    const have = watchLog[key] || [];
    if (!min || have.includes(min)) continue;
    const last = have[have.length - 1];
    if (live && last && min - last >= 0 && min - last < CORRECTION_MIN) {
      putTimes(key, [...have.slice(0, -1), min]);
    } else {
      putTimes(key, unionMins(have, [min]));
      n++;
    }
  }
  saveWatchLog();
  watchLogNotify();
  return n;
}
/* unlogWatch — takes one date off (the Undo of "Watched It Again"). */
function unlogWatch(key, at) {
  const min = toLogMin(at);
  const have = watchLog[key];
  if (!have?.includes(min)) return;
  putTimes(key, have.filter((m) => m !== min));
  saveWatchLog();
  watchLogNotify();
}
/* The times logged for one episode or movie (minutes since 1970, oldest
   first), and a way to replace them: editing a season's dates, or taking
   a viewing off. setWatchTimes takes a list of [key, minutes] and returns
   what was there before, in the same form, for Undo. */
const watchTimes = (key) => watchLog[key] || [];
function setWatchTimes(list) {
  const before = list.map(([key]) => [key, watchLog[key] || []]);
  for (const [key, mins] of list) putTimes(key, unionMins(mins.filter((m) => m > 0)));
  saveWatchLog();
  watchLogNotify();
  return before;
}
/* The whole history, for a backup file, and a backup's folded back in
   (dates already here aren't added twice). */
const watchLogData = () => watchLog;
const WATCH_KEY = /^(t:[^:]+:\d+:\d+|m:[^:]+)$/;
function mergeWatchLog(entries) {
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) return;
  for (const [key, mins] of Object.entries(entries)) {
    if (!WATCH_KEY.test(key) || !Array.isArray(mins)) continue;
    const good = mins.filter((m) => Number.isInteger(m) && m > 0);
    if (good.length) putTimes(key, unionMins(watchLog[key], good));
  }
  saveWatchLog();
  watchLogNotify();
}

/* ============ For sync (cloud.jsx, syncWatches) ============
   `sigs` maps each entry the account has to a print of it as the account
   has it, so what differs here is what needs sending. Kept beside the
   history itself, so a device that lost one has lost both and asks for
   everything. */
const datesSig = (dates) => hashStr(JSON.stringify(dates));
const readLogSync = async (uid) => {
  await watchLogLoading;
  const s = await watchLogStore("readonly", (st) => st.get(`sync:${uid}`)).catch(() => null);
  return s && s.sigs && typeof s.since === "string" ? s : { since: null, sigs: {} };
};
// In one go with the history, so it never claims a date that wasn't saved.
const writeLogSync = (uid, s) => watchLogStore("readwrite", (st) => { st.put(watchMarks, "marks"); st.put(watchLog, "entries"); return st.put(s, `sync:${uid}`); }).catch(() => {});
/* The account's entries, [key, dates], folded in. Notes each one's print in
   `sigs`. Nothing here is ever removed by an entry being missing. */
function takeWatchRows(rows, sigs) {
  let changed = false;
  for (const [key, theirs] of rows) {
    if (!WATCH_KEY.test(key) || !theirs || typeof theirs !== "object") continue;
    sigs[key] = datesSig(theirs);
    const mine = datesOf(key), both = mergeDates(mine, theirs);
    if (datesSig(both) !== datesSig(mine)) { setDates(key, both); changed = true; }
  }
  if (changed) { saveWatchLog(); watchLogNotify(); }
}
/* Entries the account hasn't got, or has differently. */
function pendingWatches(sigs, skip = {}) {
  const out = [];
  for (const key of new Set([...Object.keys(watchLog), ...Object.keys(watchMarks)])) {
    const dates = datesOf(key), sig = datesSig(dates);
    if (sigs[key] !== sig && skip[key] !== sig && WATCH_KEY.test(key)) out.push([key, dates]);
  }
  return out;
}
/* Entries the account has that this device has lost altogether. */
const lostWatches = (sigs) => Object.keys(sigs).some((k) => !(k in watchLog) && !(k in watchMarks));
const watchLogCount = () => Object.values(watchLog).reduce((n, m) => n + m.length, 0);
const onWatchLog = (fn) => { watchLogListeners.add(fn); return () => watchLogListeners.delete(fn); };

/* How many of `entries` the history doesn't already have. */
const newWatches = (entries) => entries.filter(({ key, at }) => !(watchLog[key] || []).includes(toLogMin(at))).length;

/* logWatchStep — an edit that watched something: a show moved on to a
   later episode logs that episode; a movie moved to Watched logs the
   movie. Now, by the device's clock. */
function logWatchStep(before, after) {
  // Books aren't in the watch history (it's shows and movies only).
  if (!before || !after || after.kind === "book") return;
  if (after.kind === "tv") {
    const on = after.season * 10000 + after.episode > before.season * 10000 + before.episode;
    if (on && after.episode > 0) logWatches([{ key: watchKey(after, after.season, after.episode), at: nowIso() }], { live: true });
  } else if (after.status === "watched" && before.status !== "watched") {
    logWatches([{ key: watchKey(after), at: nowIso() }], { live: true });
  }
}

/* useWatchLog — the history as [{ at (ms), kind: "tv" | "movie", id,
   season and episode (a show's), again (a rewatch: not the first time for that episode or movie) }],
   re-read when it changes. `repeats` maps an item's id to its rewatched
   episodes or movie viewings. `ready` is false until it has loaded. */
function useWatchLog() {
  const [, bump] = useStateL(0);
  useEffectL(() => {
    const fn = () => bump((n) => n + 1);
    watchLogListeners.add(fn);
    return () => watchLogListeners.delete(fn);
  }, []);
  if (!watchLogEvents) {
    const events = [], repeats = new Map();
    for (const [k, mins] of Object.entries(watchLog)) {
      const [t, id, s, e] = k.split(":");
      const kind = t === "m" ? "movie" : "tv";
      mins.forEach((min, i) => events.push({ at: min * 60000, kind, id, season: Number(s) || 0, episode: Number(e) || 0, again: i > 0 }));
      if (mins.length > 1) repeats.set(id, (repeats.get(id) || 0) + mins.length - 1);
    }
    watchLogEvents = { events, repeats };
  }
  return { ...watchLogEvents, version: watchLogVersion, ready: watchLogReady };
}

Object.assign(window, { watchLogData, mergeWatchLog, watchTimes, setWatchTimes, toLogMin, logWatches, unlogWatch, newWatches, logWatchStep, watchKey, useWatchLog,
  mergeDates, readLogSync, writeLogSync, takeWatchRows, pendingWatches, lostWatches, watchLogCount, onWatchLog, datesSig });
