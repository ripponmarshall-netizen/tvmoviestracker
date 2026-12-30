/* import.test.js — what an import promises, checked on each push: a Bingers
   export's history, counts, stars, statuses and lists come in; nothing you
   have is removed or overwritten; and the same file twice changes nothing.
   Also how episode counts, Up Next's order and Recent Activity are worked
   out. Runs the app's own code on made-up titles.
   Run: node import.test.js */
"use strict";
const fs = require("fs");
const assert = require("assert");
const zlib = require("zlib");
const Babel = require("./vendor/babel.min.js");

const { FILES } = require("./build.js");
const code = FILES.map((f) => Babel.transform(fs.readFileSync(f, "utf8"), { presets: ["react"], filename: f }).code).join("\n;\n");
const WANT = "normaliseItem,bingersRecords,readBingers,readImportFiles,unzipCsv,planImport,logWatches,watchTimes,episodeAgain,movieAgain,showAgain,withShowAgain,withEpisodeAgain,fullRewatches,epGet,epSet,cleanEpMap,placeOnTmdb,byWatched,watchingGroup,recentActivity,epRuns,detailsAll,watchKey,allLists,hallOfFame,activityStats,keepBooks,cleanList,mergeRemote,pendingRows,needsFullPull,readCsvText,airsIn,seasonDates,setWatchTimes,mergeWatchLog";
const none = () => {};
const el = { setAttribute: none, addEventListener: none, removeEventListener: none, classList: { add: none, remove: none }, style: {} };
const store = {};
const win = { addEventListener: none, removeEventListener: none, matchMedia: () => ({ matches: false, addEventListener: none }), crypto: globalThis.crypto };
const app = new Function("window", "document", "localStorage", "indexedDB", "React", "ReactDOM", `${code}\n;return { ${WANT} };`)(
  win, { ...el, documentElement: el, body: el, getElementById: () => el, createElement: () => el, visibilityState: "visible" },
  { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } }, undefined,
  { createElement: none, Component: class {}, Fragment: "f", useState: () => [], useEffect: none, useMemo: none, useRef: () => ({}), useLayoutEffect: none }, { createRoot: () => ({ render: none }), createPortal: none });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const iso = (day, h = 12) => new Date(Date.UTC(2026, 10, day, h)).toISOString();
const title = (id, x) => app.normaliseItem({ id, title: id, kind: "tv", status: "watching", season: 1, episode: 0, lastWatched: "", updated: iso(1), added: iso(1), ...x });
const H = {
  library: "type,title,original_title,year,tvdb_id,tmdb_id,favorite,list_status,added_at,for_later_at,stopped_watching_at,hidden_at",
  watches: "type,title,tvdb_id,tmdb_id,season_number,episode_number,first_watched_at,last_watched_at,plays",
  ratings: "type,title,tvdb_id,tmdb_id,season_number,episode_number,rating,favorite_character,emotions",
  lists: "list_name,list_description,title,type,tvdb_id,tmdb_id",
};
const parts = (x) => JSON.stringify(Object.fromEntries(Object.entries(H).map(([k, h]) => [k, [h, ...(x[k] || [])].join("\r\n")])));
const read = (x) => app.readBingers("export.zip", parts(x));
const eps = (show, id, s, from, to, plays = 1, day = 1) => Array.from({ length: to - from + 1 }, (_, i) => `episode,${show},,${id},${s},${from + i},${iso(day + i)},${iso(day + i)},${plays}`);
const EXPORT = {
  library: [
    `show,"Harbour, Lights",,2021,900,1,yes,watching,${iso(1)},,,`,
    `show,Kites,,2022,901,2,no,stopped,${iso(1)},,${iso(9)},`,
    `show,Later On,,2024,902,3,no,for_later,${iso(1)},${iso(1)},,`,
    `movie,Paper Moons,,2022,,4,no,,${iso(1)},,,`,
    `movie,New Film,,2025,,5,no,for_later,${iso(2)},${iso(2)},,`,
  ],
  watches: [...eps("\"Harbour, Lights\"", 1, 1, 1, 3, 2), ...eps("\"Harbour, Lights\"", 1, 1, 4, 6), ...eps("Kites", 2, 1, 1, 2), `episode,Kites,,2,0,1,${iso(3)},${iso(3)},1`, `movie,Paper Moons,,4,,,${iso(2)},${iso(8)},3`],
  ratings: ["episode,Kites,,2,1,2,4.5,,", "show,Kites,,2,,,3.5,,", "movie,Paper Moons,,4,,,5,Someone,\"moved, sad\"", "episode,Kites,,2,1,1,,Someone,"],
  lists: ["Rainy Days,,Paper Moons,movie,,4", "Rainy Days,,Only Listed,movie,,6"],
};
const run = (items, x, opts) => {
  const plan = app.planImport([read(x)], items, opts);
  app.logWatches(plan.watchLog);
  return plan;
};
const by = (list, name) => list.find((i) => i.title === name);

test("a Bingers export brings progress, counts, stars, statuses and lists", () => {
  const { items } = run([], EXPORT);
  const h = by(items, "Harbour, Lights"), k = by(items, "Kites"), m = by(items, "Paper Moons");
  assert.deepStrictEqual([h.status, h.season, h.episode, h.lists], ["watching", 1, 6, ["Favourites"]]);
  assert.deepStrictEqual([1, 3, 4].map((e) => app.episodeAgain(h, 1, e)), [1, 1, 0]);
  assert.deepStrictEqual([k.season, k.episode, k.stopped, k.rating, app.epGet(k.epStars, 1, 2), app.epGet(k.epStars, 1, 1)], [1, 2, true, 3.5, 9, 0]);
  assert.strictEqual(by(items, "Later On").status, "watchlist");
  assert.deepStrictEqual([m.status, m.rewatches, m.rating, m.lists, app.movieAgain(m)], ["watched", 2, 5, ["Rainy Days"], 2]);
  assert.deepStrictEqual([by(items, "New Film").status, by(items, "Only Listed").lists], ["watchlist", ["Rainy Days"]]);
  assert.strictEqual(new Set(items.map((i) => i.title)).size, 6);
});
test("the same file again changes nothing", () => {
  const first = run([], EXPORT).items;
  const again = run(first, EXPORT);
  assert.deepStrictEqual([again.added, again.updated], [0, 0]);
  assert.deepStrictEqual(again.items, first);
  assert.strictEqual(app.movieAgain(by(again.items, "Paper Moons")), 2);
});
test("your own library wins: ratings, progress and titles not in the file stay", () => {
  const mine = [
    title("h", { title: "Harbour, Lights", tmdbId: 1, season: 2, episode: 4, rating: 4, lastWatched: iso(20), lists: ["Mine"] }),
    title("m", { title: "Paper Moons", kind: "movie", tmdbId: 4, status: "watched", rating: 2.5, rewatches: 5 }),
    title("o", { title: "Not In Bingers", tmdbId: 77, season: 3, episode: 3 }),
  ];
  const { items, kept } = run(mine, EXPORT);
  const h = items.find((i) => i.id === "h"), m = items.find((i) => i.id === "m");
  assert.deepStrictEqual([h.season, h.episode, h.rating, h.lastWatched, h.lists], [2, 4, 4, iso(20), ["Mine", "Favourites"]]);
  assert.deepStrictEqual([m.rating, m.rewatches, kept], [2.5, 5, 1]);
  assert.deepStrictEqual(items.find((i) => i.id === "o"), mine[2]);
});
test("titles only in a list can be left out", () => {
  const { items } = run([], EXPORT, { skipListOnly: true });
  assert.ok(!by(items, "Only Listed"));
});
test("a zip is read as Bingers packs it, and a broken one says so", async () => {
  const name = Buffer.from("library.csv"), raw = Buffer.from(`\ufeff${H.library}\r\nmovie,Café,,2022,,4,no,,,,,\r\n`), z = zlib.deflateRawSync(raw);
  const h = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + name.length, 12); e.writeUInt32LE(30 + name.length + z.length, 16);
  const file = (b) => Object.assign(new Blob([b]), { name: "x.zip" });
  const [f] = await app.readImportFiles([file(Buffer.concat([h, name, z, c, name, e]))]);
  assert.deepStrictEqual([f.error, f.recs[0]?.title], ["", "Café"]);
  const [bad] = await app.readImportFiles([file(Buffer.from("not a zip at all, whatever its name says"))]);
  assert.ok(bad.error);
});
test("a show TMDB numbers differently lands on the same episode", () => {
  const d = { seasons: { 1: 10, 2: 10 }, last: [2, 10] };
  assert.deepStrictEqual(app.placeOnTmdb({ season: 2021, episode: 3, count: 13, gaps: false }, d), { season: 2, episode: 3 });
  assert.deepStrictEqual(app.placeOnTmdb({ season: 2, episode: 4, count: 14, gaps: false }, d), { season: 2, episode: 4 });
});
test("rewatch counts take the larger record, never the sum", () => {
  const d = { seasons: { 1: 4 }, last: [1, 4] };
  let s = title("w", { status: "watched", season: 1, episode: 4 });
  s = app.withShowAgain(s, 2, d);
  assert.strictEqual(app.episodeAgain(s, 1, 3), 2);
  s = app.withEpisodeAgain(s, 1, 3, 3, d);
  assert.deepStrictEqual([s.rewatches, app.episodeAgain(s, 1, 3), app.episodeAgain(s, 1, 1)], [2, 3, 2]);
  s = app.withEpisodeAgain(s, 1, 1, 1, d);
  assert.deepStrictEqual([s.rewatches, app.episodeAgain(s, 1, 1), app.episodeAgain(s, 1, 2), app.episodeAgain(s, 1, 3)], [1, 1, 2, 3]);
  assert.strictEqual(app.showAgain(s, 4, 3), 8);
});
test("a rewatch that began partway isn't one of the whole show", () => {
  const d = { seasons: { 1: 2, 2: 2 }, last: [2, 2] };
  let s = title("p", { season: 2, episode: 2 });
  for (const e of [1, 2]) s = app.withEpisodeAgain(s, 2, e, 1, d);
  assert.strictEqual(app.fullRewatches(s, d), 0);
  for (const e of [1, 2]) s = app.withEpisodeAgain(s, 1, e, 1, d);
  assert.strictEqual(app.fullRewatches(s, d), 1);
});
test("episode maps stay small and clean", () => {
  assert.deepStrictEqual(app.cleanEpMap({ 1: "0a0", x: "11", 2: "000", 3: 5 }), { 1: "0a" });
  assert.strictEqual(app.normaliseItem({ title: "x", kind: "movie", epStars: { 1: "9" } }).epStars, undefined);
});
test("Watching goes by what you logged last, not what you added last", () => {
  const now = Date.now(), ago = (n) => new Date(now - n * 864e5).toISOString();
  const list = [title("added", { added: ago(0), season: 1, episode: 2 }), title("old", { lastWatched: ago(20), episode: 3 }), title("new", { lastWatched: ago(1), episode: 5 })];
  assert.deepStrictEqual(app.byWatched(list).map((i) => i.id), ["new", "old", "added"]);
  const done = { seasons: { 1: 5 }, last: [1, 5], lastDate: "2026-01-01" };
  assert.strictEqual(app.watchingGroup(list[2], done, now), "recent");
  assert.strictEqual(app.watchingGroup({ ...list[2], lastWatched: ago(50) }, done, now), "caughtup");
  assert.strictEqual(app.watchingGroup({ ...list[2], stopped: true }, done, now), "onhold");
});
test("Recent Activity: a day's episodes in one row, and titles logged elsewhere", () => {
  const now = Date.now(), at = (d, m = 0) => now - d * 864e5 - m * 6e4;
  const show = title("s", { season: 2, episode: 3, lastWatched: new Date(at(1)).toISOString() });
  const away = title("t", { season: 1, episode: 4, lastWatched: new Date(at(0.5)).toISOString() });
  const noon = new Date(at(1)); noon.setHours(12, 0, 0, 0);
  const ev = [1, 2, 3].map((e) => ({ kind: "tv", id: "s", season: 2, episode: e, at: +noon + e * 6e4, again: false }));
  const r = app.recentActivity([{ ...show, lastWatched: new Date(+noon + 3 * 6e4).toISOString() }, away], ev, now);
  assert.deepStrictEqual(r.tv.map((x) => [x.item.id, x.line]), [["t", "S1 · E4"], ["s", "S2 · E1–3"]]);
  assert.strictEqual(r.movie.length, 0);
  assert.strictEqual(app.epRuns([[1, 1], [1, 3], [2, 1]]), "S1 · E1, S1 · E3 and more");
});
/* Books saved before the app stopped tracking them. */
const books = Array.from({ length: 870 }, (_, n) => app.normaliseItem({
  id: `b${n}`, kind: "book", title: `Book ${n}`, author: "A. Writer", status: ["watching", "watchlist", "watched"][n % 3], pages: 300, page: n % 300, rating: (n % 11) / 2,
  olKey: `/works/OL${n + 1}W`, cover: n + 1, isbn: "9780000000002", note: "Mine", finished: n % 3 === 2 ? iso(5) : "", added: iso(1), updated: iso(2), lastWatched: iso(3),
}));
const bookText = (list) => JSON.stringify(list.filter((i) => i.kind === "book").sort((a, b) => (a.id < b.id ? -1 : 1)));
test("a book saved before goes through loading, backing up and restoring unchanged", () => {
  assert.strictEqual(books[2].author + books[2].olKey + books[2].cover + books[2].isbn + books[2].pages, "A. Writer/works/OL3W39780000000002300");
  assert.strictEqual(bookText(app.cleanList(JSON.parse(JSON.stringify(books)))), bookText(books));
});
test("replacing, clearing or restoring the list never drops or changes a book", () => {
  const now = [title("a"), ...books, title("b")];
  assert.strictEqual(bookText(app.keepBooks([], now)), bookText(books)); // erased
  assert.strictEqual(app.keepBooks([], now).length, 870);
  const old = [title("c"), { ...books[0], page: 1, title: "Older" }, books[1]]; // a copy from before most of them
  const back = app.keepBooks(old, now);
  assert.deepStrictEqual([back.filter((i) => i.kind !== "book").map((i) => i.id), bookText(back) === bookText(books)], [["c"], true]);
  assert.strictEqual(bookText(app.keepBooks([title("c"), ...books], [title("a")])), bookText(books)); // a backup, on a new phone
});
test("syncing after the update sends no book, deletes none and brings back any that went missing", () => {
  const rows = [title("a"), ...books].map((i) => ({ id: i.id, data: JSON.parse(JSON.stringify(i)), deleted: false }));
  const synced = Object.fromEntries(rows.map((r) => [r.id, r.data.updated])), local = [title("a"), ...books];
  assert.ok(!app.needsFullPull(local, synced, {}));
  for (const [here, was] of [[local, synced], [local, {}], [[title("a")], synced], [[], {}]]) {
    const m = app.mergeRemote(here, rows, was, {}, true);
    assert.strictEqual(bookText(m.items), bookText(books));
    assert.deepStrictEqual(app.pendingRows(m.items, m.synced, m.graves), []);
  }
});
test("a book export isn't read as shows", () => {
  assert.match(app.readCsvText("goodreads.csv", "Title,Author,ISBN13,Exclusive Shelf\nA Book,A. Writer,9780000000002,read\n").error, /shows and movies/);
});
test("dating a season never loses a rewatch", () => {
  const show = title("dated", { season: 1, episode: 4 }), min = (d) => Date.UTC(2026, 10, d, 12) / 6e4, key = (e) => app.watchKey(show, 1, e);
  app.mergeWatchLog({ [key(1)]: [min(2), min(20)], [key(2)]: [min(2), min(4), min(9)], [key(3)]: [min(2)] });
  const list = [1, 2, 3, 4].map((n) => ({ n, date: "2026-11-01" }));
  const on = (d) => app.setWatchTimes(app.seasonDates(show, 1, list, new Date(min(d) * 6e4)));
  const count = () => [1, 2, 3, 4].map((e) => app.watchTimes(key(e)).length);
  // The 10th is after episode 2's rewatches: its dates stay as they were.
  on(10);
  assert.deepStrictEqual(count(), [2, 3, 1, 1]);
  assert.deepStrictEqual(app.watchTimes(key(2)), [min(2), min(4), min(9)]);
  assert.ok(app.watchTimes(key(1)).includes(min(20)) && !app.watchTimes(key(1)).includes(min(2)));
  // After every rewatch, twice over: nothing with a rewatch moves.
  on(25); on(26);
  assert.deepStrictEqual(count(), [2, 3, 1, 1]);
  assert.ok(app.watchTimes(key(1)).includes(min(20)));
  app.setWatchTimes(app.seasonDates(show, 1, list, "aired"));
  assert.deepStrictEqual(count(), [2, 3, 1, 1]);
});
test("Most rewatched counts a show's repeat dates, not only the counts on it", () => {
  const ev = [1, 2, 3].map((e) => ({ kind: "tv", id: "logged", season: 1, episode: e, at: Date.UTC(2026, 10, e), again: true }));
  const shows = [title("logged", { season: 1, episode: 5 }), title("counted", { season: 1, episode: 5, epAgain: { 1: "11" } })];
  const top = app.hallOfFame(shows, ev, {}).find((r) => r.k === "again");
  assert.deepStrictEqual([top.item.id, top.value], ["logged", "3 episodes"]);
});

(async () => {
  for (const [name, fn] of tests) { await fn(); console.log("✓ " + name); }
})().catch((e) => { console.error(e); process.exit(1); });
