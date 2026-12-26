/* bingers.jsx — bring in a Bingers export: the .zip as Bingers saves it, read
   on the device with nothing uploaded. It holds four CSV files (their columns
   as of its December 2026 export):

     library.csv  type (show, movie), title, original_title, year, tvdb_id,
                  tmdb_id, favorite (yes, no), list_status (watching,
                  following, for_later, stopped), added_at, for_later_at,
                  stopped_watching_at, hidden_at
     watches.csv  type (episode, movie), title (the show's), tvdb_id, tmdb_id
                  (the show's), season_number, episode_number,
                  first_watched_at, last_watched_at, plays
     ratings.csv  type (show, episode, movie), title, tvdb_id, tmdb_id,
                  season_number, episode_number, rating (1–5, in halves),
                  favorite_character, emotions
     lists.csv    list_name, list_description, title, type, tvdb_id, tmdb_id

   They become one record a title for planImport (importcsv.jsx), which merges
   them into the library: progress and statuses only move forward, counts take
   the larger, your own ratings stay. So nothing is removed or doubled, and the
   same file read twice changes nothing the second time. */

/* ============ Reading a .zip ============
   The central directory at the end lists the files; each is stored as it is
   or deflated, which the browser can undo (Safari from 16.4). */
const ZIP_MAX_FILE = 60e6, ZIP_MAX_ALL = 120e6, ZIP_MAX_ENTRIES = 2000;
const isZipName = (name) => /\.zip$/i.test(name || "");
async function inflateRaw(bytes, size) {
  if (typeof DecompressionStream === "undefined") throw new Error("This iPhone's iOS is too old to open a .zip here. Unzip it in Files and pick the CSV files inside");
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const out = new Uint8Array(size);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) { reader.cancel().catch(() => {}); throw new Error("This .zip is damaged"); }
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw new Error("This .zip is damaged");
  return out;
}
/* A .zip's CSV files as [{ name, text }] (folders dropped from the names).
   Rejects with a message to show. */
async function unzipCsv(file) {
  const buf = await file.arrayBuffer();
  const v = new DataView(buf);
  let end = -1;
  for (let i = buf.byteLength - 22; i >= 0 && i >= buf.byteLength - 65557; i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("This isn't a .zip file the app can read");
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true), total = 0;
  if (count > ZIP_MAX_ENTRIES) throw new Error("This .zip holds too many files");
  const out = [];
  try {
    for (let i = 0; i < count; i++) {
      if (v.getUint32(at, true) !== 0x02014b50) throw new RangeError("directory");
      const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true);
      const packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
      const nameLen = v.getUint16(at + 28, true), head = v.getUint32(at + 42, true);
      const path = new TextDecoder().decode(new Uint8Array(buf, at + 46, nameLen));
      at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      if (!/\.csv$/i.test(path) || /(^|\/)(__MACOSX\/|\.)/.test(path)) continue;
      if (flags & 1) throw new Error("This .zip is locked with a password");
      total += size;
      if (size > ZIP_MAX_FILE || total > ZIP_MAX_ALL) throw new Error("This .zip is too big to import");
      if (v.getUint32(head, true) !== 0x04034b50) throw new RangeError("entry");
      const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true);
      const bytes = new Uint8Array(buf, from, packed);
      if (method !== 0 && method !== 8) throw new Error("This .zip is packed in a way the app can't open");
      const data = method ? await inflateRaw(bytes, size) : bytes;
      out.push({ name: path.split("/").pop(), path, text: new TextDecoder().decode(data) });
    }
  } catch (e) {
    throw e instanceof RangeError || e instanceof TypeError ? new Error("This .zip is damaged") : e;
  }
  return out;
}

/* ============ Its files as records ============ */
/* Which of the four a CSV is, by its columns (not its name: an unzipped file
   may have been renamed), or "" for one that isn't Bingers'. */
function bingersPart(text) {
  const heads = new Set((parseCsv(text.slice(0, 4000).split(/\r?\n/, 1)[0])[0] || []).map((h) => h.trim().toLowerCase()));
  const has = (...names) => names.every((n) => heads.has(n));
  if (!has("title", "type", "tvdb_id", "tmdb_id")) return "";
  if (has("list_status", "favorite")) return "library";
  if (has("season_number", "episode_number", "last_watched_at", "plays")) return "watches";
  if (has("season_number", "episode_number", "rating", "emotions")) return "ratings";
  if (has("list_name")) return "lists";
  return "";
}
function bingersRows(text) {
  if (!text) return [];
  const [head = [], ...rows] = parseCsv(text);
  const names = head.map((h) => h.trim().toLowerCase());
  return rows.map((r) => Object.fromEntries(names.map((n, i) => [n, String(r[i] ?? "").trim()])));
}
const posInt = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };

/* bingersRecords — { library, watches, ratings, lists } (texts, any missing)
   as { recs, sum }: a record a title, and totals for the import sheet. */
function bingersRecords(parts) {
  const titles = new Map(); // "tv:tvdb:1" / "movie:tmdb:2" / "tv:name:x" → record
  const sum = { shows: 0, movies: 0, watches: 0, again: 0, epRatings: 0, ratings: 0, favourites: 0, lists: 0, specials: 0, skipped: 0 };
  const of = (r, tv) => {
    const kind = tv ? "tv" : "movie";
    const tmdb = posInt(r.tmdb_id), tvdb = tv ? posInt(r.tvdb_id) : 0;
    const named = splitYear(String(r.title || r.original_title || "").slice(0, 200).trim());
    if (!named.title) return null;
    const year = /^\d{4}$/.test(r.year || "") ? r.year : named.year;
    const keys = [tmdb && `${kind}:tmdb:${tmdb}`, tvdb && `${kind}:tvdb:${tvdb}`].filter(Boolean);
    if (!keys.length) keys.push(`${kind}:name:${normTitle(named.title)}:${year}`);
    let x = keys.map((k) => titles.get(k)).find(Boolean);
    if (!x) {
      x = {
        title: named.title, kind, year, tmdbId: tmdb || null, imdbId: "", tvdbId: tvdb, rating: 0, status: null, weak: false, caughtUp: false,
        season: 0, episode: 0, note: "", added: "", last: "", watches: [], keepRating: true,
        seen: new Map(), again: 0, epStars: null, epAgain: null, lists: [], stopped: false, listed: "", hidden: false,
      };
    }
    if (!x.year) x.year = year;
    for (const k of keys) titles.set(k, x);
    return x;
  };

  for (const r of bingersRows(parts.library)) {
    const type = r.type.toLowerCase();
    const x = (type === "show" || type === "movie") && of(r, type === "show");
    if (!x) { sum.skipped++; continue; }
    x.library = true;
    x.listed = r.list_status.toLowerCase();
    x.added = csvDate(r.added_at);
    x.stopped = x.listed === "stopped";
    x.hidden = !!r.hidden_at;
    if (r.favorite.toLowerCase() === "yes") { x.lists.push(FAVOURITES); sum.favourites++; }
  }
  for (const r of bingersRows(parts.watches)) {
    const type = r.type.toLowerCase();
    const x = (type === "episode" || type === "movie") && of(r, type === "episode");
    const first = csvDate(r.first_watched_at), last = csvDate(r.last_watched_at) || first;
    const plays = r.plays === "" ? 1 : Math.min(99, Number(r.plays) || 0);
    const s = Number(r.season_number || NaN), e = posInt(r.episode_number);
    if (!x || plays < 1 || (type === "episode" && !(Number.isInteger(s) && s >= 0 && e))) { sum.skipped++; continue; }
    sum.watches++;
    sum.again += plays - 1;
    for (const at of new Set([first, last].filter(Boolean))) x.watches.push({ s, e, at });
    if (last > x.last) x.last = last;
    if (type === "movie") { x.watched = true; x.again = Math.max(x.again, plays - 1); continue; }
    // A special belongs to no season you work through: it's a watch, not progress.
    if (!s) { sum.specials++; continue; }
    const k = `${s}:${e}`, had = x.seen.get(k);
    x.seen.set(k, { s, e, again: Math.max(had?.again || 0, plays - 1), last: had && had.last > last ? had.last : last });
    if (plays > 1) x.epAgain = epMax(x.epAgain, epSet(null, s, e, plays - 1));
    if (s > x.season || (s === x.season && e > x.episode)) { x.season = s; x.episode = e; }
  }
  const rated = bingersRows(parts.ratings);
  // Out of five; a file with anything higher is read as out of ten.
  const scale = rated.some((r) => parseFloat(r.rating) > 5) ? 2 : 1;
  for (const r of rated) {
    const type = r.type.toLowerCase();
    const n = parseFloat(r.rating.replace(",", "."));
    // A row can hold only a favourite character or a mood.
    if (!(n > 0)) continue;
    const x = ["show", "episode", "movie"].includes(type) && of(r, type !== "movie");
    if (!x) { sum.skipped++; continue; }
    const stars = clampRating(Math.max(0.5, n / scale));
    if (type !== "episode") { x.rating = stars; sum.ratings++; continue; }
    const s = posInt(r.season_number), e = posInt(r.episode_number);
    if (!s || !e) continue;
    x.epStars = epSet(x.epStars, s, e, stars * 2);
    sum.epRatings++;
  }
  const names = new Set();
  for (const r of bingersRows(parts.lists)) {
    const name = cleanLists([r.list_name])[0];
    const type = r.type.toLowerCase();
    const x = name && (type === "show" || type === "movie") && of(r, type === "show");
    if (!x) { sum.skipped++; continue; }
    names.add(name.toLowerCase());
    if (!inList(x, name)) x.lists.push(name);
  }
  sum.lists = names.size;

  const recs = [];
  for (const x of new Set(titles.values())) {
    // Hidden away in Bingers and never watched: left there.
    if (x.hidden && !x.last && !x.lists.length) { sum.skipped++; continue; }
    // Only in one of its lists, not in its library.
    x.listOnly = !x.library && !x.last && !x.rating && !x.epStars;
    if (x.kind === "tv") {
      sum.shows++;
      // "Watching" is every show you follow there; one put by for later, or
      // only followed, is on the go here once an episode is watched.
      x.status = x.season || x.listed === "watching" || x.stopped ? "watching" : "watchlist";
      Object.assign(x, showPlays([...x.seen.values()]));
    } else {
      sum.movies++;
      x.status = x.watched ? "watched" : x.listed === "watching" ? "watching" : "watchlist";
      x.stopped = false;
    }
    recs.push(x);
  }
  return { recs, sum };
}

/* What a show's play counts say about it whole: how many times it's been
   rewatched right through (`again`), and, when the episodes seen once more
   are its first ones and stop partway, how far a rewatch has got (`rewatch`,
   with when it was last carried on). `count` and `gaps` are for a show whose
   seasons are numbered differently on TMDB. */
function showPlays(eps) {
  if (!eps.length) return { count: 0, gaps: false };
  eps.sort((a, b) => a.s - b.s || a.e - b.e);
  const again = Math.min(...eps.map((x) => x.again));
  const more = eps.findIndex((x) => x.again === again); // the first not yet seen again
  const partway = more > 0 && eps.slice(0, more).every((x) => x.again > again) && eps.slice(more).every((x) => x.again === again);
  const place = partway ? eps[more - 1] : null;
  const last = new Map();
  for (const x of eps) last.set(x.s, Math.max(last.get(x.s) || 0, x.e));
  return {
    again, count: eps.length,
    gaps: [...last.values()].reduce((a, n) => a + n, 0) !== eps.length,
    rewatch: place ? { season: place.s, episode: place.e, at: place.last } : null,
  };
}

/* ============ A show's place on TMDB ============
   Bingers numbers episodes as TheTVDB does, which for some shows splits the
   seasons differently from TMDB (or numbers them by year). A place TMDB
   hasn't got is counted across instead: the 30th episode is the 30th. */
const offMap = (p, d) => !!d?.seasons && Object.keys(d.seasons).length > 0 && p.season > 0 && (!d.seasons[p.season] || p.episode > d.seasons[p.season]);
function placeOnTmdb(x, d) {
  if (!offMap(x, d)) return { season: x.season, episode: x.episode };
  if (!x.gaps && x.count) return absToSeasonEp(x.count, d);
  if (d.seasons[x.season]) return { season: x.season, episode: d.seasons[x.season] };
  return latestAired(d) || absToSeasonEp(x.count || 1, d);
}

/* ============ For the import sheet ============ */
/* Picked files, ready for the sheet: a .zip's CSVs taken out, Bingers' four
   (from a .zip, or picked loose) read as one file, and any other CSV as
   importcsv.jsx reads it. */
async function readImportFiles(picked) {
  const out = [];
  const loose = {}; // Bingers' files picked one by one
  for (const file of picked) {
    if (!isZipName(file.name)) {
      const f = await readCsvFile(file);
      const part = f.text ? bingersPart(f.text) : "";
      if (part) loose[part] = f.text; else out.push(f);
      continue;
    }
    const bad = (error) => out.push({ id: newId(), name: file.name, role: "library", recs: [], skipped: 0, error });
    if (file.size > ZIP_MAX_FILE) { bad("Too big to import"); continue; }
    try {
      const csvs = await unzipCsv(file);
      const parts = {};
      for (const c of csvs) { const p = bingersPart(c.text); if (p) parts[p] = c.text; }
      if (parts.library || parts.watches) out.push(readBingers(file.name, JSON.stringify(parts)));
      else if (csvs.length) out.push(...csvs.filter((c) => !c.path.includes("/") || csvs.every((o) => o.path.includes("/"))).slice(0, 12).map((c) => readCsvText(c.name, c.text)));
      else bad("There are no CSV files in this .zip");
    } catch (e) { bad(e?.message || "Couldn't open this .zip"); }
  }
  if (Object.keys(loose).length) out.push(readBingers("Bingers export", JSON.stringify(loose)));
  return out;
}
/* Its four texts (as JSON, which is how Recent Files keeps them) as a file
   for the sheet. */
function readBingers(name, text) {
  const f = { id: newId(), name, role: "bingers", recs: [], skipped: 0, error: "", text };
  try {
    const { recs, sum } = bingersRecords(JSON.parse(text));
    if (!recs.length) return { ...f, error: "Nothing to import in this export" };
    return { ...f, recs, sum, skipped: sum.skipped };
  } catch {
    return { ...f, error: "Couldn't read this export" };
  }
}

Object.assign(window, { unzipCsv, bingersPart, bingersRecords, showPlays, offMap, placeOnTmdb, readImportFiles, readBingers });
