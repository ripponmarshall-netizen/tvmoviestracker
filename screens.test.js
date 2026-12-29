/* screens.test.js — opens the real app in WebKit (Safari's engine) at an
   iPhone 15 Pro's size, with a made-up library and made-up TMDB answers,
   taps through the main screens and saves a picture of each. It fails if
   the app throws, or a screen doesn't show what it should.

   In CI it runs twice on a pull request: over the branch, and (pictures
   only) over main, so the two can be compared side by side; both sets are
   in the run's "screens" artifact.

   Run: npm install --no-save playwright && npx playwright install webkit
        node screens.test.js [folder of the app] [folder for the pictures] [--pictures-only]

   Every title, rating and date here is invented. Nothing is fetched: TMDB
   and its posters are answered below and any other address is refused. */
"use strict";
const fs = require("fs");
const http = require("http");
const path = require("path");
const zlib = require("zlib");
const { webkit } = require("playwright");

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const ROOT = path.resolve(args[0] || ".");
const OUT = path.resolve(args[1] || "screens");
const PICTURES_ONLY = process.argv.includes("--pictures-only");
fs.mkdirSync(OUT, { recursive: true });

/* ---- The app, served as GitHub Pages does ---- */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".jsx": "text/babel", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(fs.readFileSync(file));
});

/* ---- A made-up library ---- */
const DAY = 864e5;
const now = Date.now();
const iso = (days, h = 0) => new Date(now - days * DAY - h * 36e5).toISOString();
const date = (days) => iso(days).slice(0, 10);
const SHOWS = [
  // id, title, year, seasons (episodes in each), aired up to [s, e], next out in (days), season, episode, logged (days ago), rating, extra
  [101, "The Lantern Coast", 2023, [8, 8, 10], [3, 6], 3, 3, 4, 0.1, 4.5, { epStars: { 3: "9870" } }],
  [102, "Harbour Lights", 2021, [10, 10], [2, 10], 0, 1, 7, 0.9, 4, {}],
  [103, "Midnight Ferry", 2024, [6], [1, 6], 0, 1, 6, 2.2, 5, { rewatches: 1 }],
  [104, "Salt & Cedar", 2019, [12, 12, 12], [3, 12], 0, 2, 3, 5, 0, {}],
  [105, "Kites Over Kingsland", 2022, [8, 8], [2, 8], 0, 1, 2, 11, 3.5, {}],
  [106, "The Paper Atlas", 2020, [10, 10, 8], [3, 8], 0, 2, 9, 48, 4, {}],
  [107, "Northbound", 2018, [10, 10, 10, 10], [4, 10], 0, 3, 5, 75, 0, {}],
  [108, "Glasshouse", 2025, [8], [1, 8], 0, 1, 0, 0, 0, {}],
  [109, "Copper Season", 2016, [13, 13, 13], [3, 13], 0, 3, 13, 20, 4.5, { status: "watched", rewatches: 2 }],
];
const MOVIES = [
  [201, "A Quiet Tide", 2024, 118, 0.4, 4.5, { rewatches: 2 }],
  [202, "The Clockmaker's Son", 2019, 131, 3.1, 4, {}],
  [203, "Paper Moons", 2022, 97, 8, 3.5, {}],
  [204, "Red Clay Road", 2015, 142, 22, 5, { rewatches: 1 }],
  [205, "Saltwater Hymn", 2023, 104, 40, 3, {}],
  [206, "Eleven Winters", 2026, 126, -1, 0, { status: "watchlist" }],
  [207, "The Long Verandah", 2021, 110, -1, 0, { status: "watchlist" }],
  [208, "Tin Roof Rain", 2020, 99, -1, 0, { status: "watchlist" }],
];
const BOOKS = [
  ["The Orchard Keeper's Map", "Imani Clarke", 344, 212, 0.3, 0, "watching"],
  ["Sea Glass", "Tomas Reid", 288, 288, 4, 4.5, "watched"],
  ["Ninety Miles of Blue", "June Alder", 410, 410, 19, 4, "watched"],
];
const base = (id, extra) => ({ id, note: "", year: "", poster: "", tmdbId: null, season: 1, episode: 0, rating: 0, added: iso(90), updated: iso(1), ...extra });
const items = [
  ...SHOWS.map(([id, title, year, , , , s, e, ago, rating, x]) => base(`show${id}`, { kind: "tv", title, year: String(year), tmdbId: id, poster: `/p${id}.jpg`, status: "watching", season: s, episode: e, rating, lastWatched: ago ? iso(ago) : "", ...x })),
  ...MOVIES.map(([id, title, year, , ago, rating, x]) => base(`film${id}`, { kind: "movie", title, year: String(year), tmdbId: id, poster: `/p${id}.jpg`, status: "watched", rating, lastWatched: ago > 0 ? iso(ago) : "", ...x })),
  ...BOOKS.map(([title, author, pages, page, ago, rating, status], i) => base(`book${i}`, { kind: "book", title, author, pages, page, rating, status, olKey: `/works/OL${i + 1}W`, lastWatched: iso(ago), finished: status === "watched" ? iso(ago) : "" })),
];
const lists = { "Films for Christmas": ["film201", "film204", "show103"], Favourites: ["show101", "film204", "show109", "film201"] };
for (const [name, ids] of Object.entries(lists)) for (const i of items) if (ids.includes(i.id)) i.lists = [...(i.lists || []), name];
const min = (days, h = 0) => Math.floor((now - days * DAY - h * 36e5) / 60000);
const log = {};
for (const [id, , , , , , s, e, ago] of SHOWS) for (let n = 0; n < Math.min(e, 6) && ago; n++) log[`t:show${id}:${s}:${e - n}`] = [min(ago + Math.floor(n / 3), (n % 3) * 0.8)];
for (const [id, , , , ago] of MOVIES) if (ago > 0) log[`m:film${id}`] = [...(id === 201 ? [min(400), min(180)] : []), min(ago)];
for (let d = 25; d < 170; d += 1 + (d * 7) % 5) for (let n = 0; n < 1 + (d * 3) % 4; n++) log[`t:show109:${1 + (d % 3)}:${1 + ((d + n) % 13)}`] = [min(d, n * 0.9 + (d % 4))];

/* ---- TMDB's answers ---- */
const GENRES = [["Drama", 18], ["Mystery", 9648], ["Comedy", 35], ["Adventure", 12]];
const genresOf = (id) => [GENRES[id % 4], GENRES[(id + 1) % 4]].map(([name, gid]) => ({ id: gid, name }));
const blurb = "When an old signal starts up again after thirty years, a small town by the sea has to decide which of its stories to keep and which to let go.";
const tile = ([id, title, year], tv) => ({ id, media_type: tv ? "tv" : "movie", ...(tv ? { name: title, first_air_date: `${year}-03-04` } : { title, release_date: `${year}-03-04` }), poster_path: `/p${id}.jpg`, backdrop_path: `/b${id}.jpg`, vote_average: 7 + (id % 20) / 10, vote_count: 900 + id * 7, overview: blurb, genre_ids: genresOf(id).map((g) => g.id) });
const EXTRA = [[301, "Windward", 2025], [302, "The Fourth Bell", 2024], [303, "Low Season", 2026], [304, "Hummingbird Hotel", 2023], [305, "Ash and Ivory", 2022], [306, "Station Nine", 2025], [307, "Blue Mahoe", 2024], [308, "The Tide Table", 2021]];
const episode = (id, s, n) => {
  const x = SHOWS.find((y) => y[0] === id);
  const [ls, le] = x[4];
  const back = (ls - s) * 200 + (le - n) * 7;
  return { season_number: s, episode_number: n, name: ["The Signal", "Low Water", "What the Map Left Out", "Two Lamps", "A Borrowed Boat", "Stormglass", "The Long Way Home", "Landfall", "Undertow", "First Light"][(n - 1) % 10], air_date: date(back > 0 ? back : back * 1 - (x[5] ? x[5] - 7 : 0)), runtime: 42 + (n % 9), vote_average: 7.2 + ((n * 7 + s * 3) % 24) / 10, vote_count: 120, still_path: `/b${id}${n}.jpg`, overview: blurb };
};
function tmdb(url) {
  const p = url.pathname.replace(/^\/3/, "");
  // Posters without writing; Harbour Lights has none, so its still stands in.
  const pics = p.match(/^\/(?:tv|movie)\/(\d+)\/images$/);
  if (pics) return { posters: pics[1] === "102" ? [] : [{ iso_639_1: null, file_path: `/a${pics[1]}.jpg`, width: 2000, height: 3000 }] };
  const m = p.match(/^\/(tv|movie)\/(\d+)(?:\/season\/(\d+))?$/);
  if (m) {
    const id = Number(m[2]), tv = m[1] === "tv";
    const row = (tv ? SHOWS : MOVIES).find((x) => x[0] === id) || EXTRA.find((x) => x[0] === id);
    if (!row) return null;
    const known = SHOWS.includes(row);
    if (m[3]) return known ? { episodes: Array.from({ length: row[3][m[3] - 1] || 0 }, (_, i) => episode(id, Number(m[3]), i + 1)) } : { episodes: [] };
    const out = {
      ...tile(row, tv), genres: genresOf(id), imdb_id: `tt00${id}`, external_ids: { imdb_id: `tt00${id}` }, tagline: "Some lights are left on for a reason.",
      recommendations: { results: EXTRA.map((x) => tile(x, tv)) },
      status: tv ? (row[5] ? "Returning Series" : "Ended") : "Released", runtime: tv ? undefined : row[3] || 100, networks: [{ name: "Channel Nine" }],
    };
    if (tv && known) {
      const [ls, le] = row[4];
      Object.assign(out, { episode_run_time: [45], seasons: row[3].map((n, i) => ({ season_number: i + 1, episode_count: n })), last_episode_to_air: episode(id, ls, le), next_episode_to_air: row[5] ? { ...episode(id, ls, le + 1), air_date: date(-row[5]) } : null });
      for (const s of (url.searchParams.get("append_to_response") || "").match(/season\/\d+/g) || []) out[s] = tmdb(new URL(`https://x/3/tv/${id}/${s}`));
    }
    return out;
  }
  const tv = /tv/.test(p);
  if (/^\/(trending|tv|movie|discover|search)\//.test(p)) return { results: [...EXTRA, ...(tv ? SHOWS : MOVIES)].map((x) => tile(x, tv || x[0] < 200)) };
  return {};
}
/* A drawn poster (or, wide, a still): sky, sun, hills and the title. */
function art(name) {
  const wide = name.startsWith("b"), plain = name.startsWith("a");
  const id = Number(name.replace(/\D/g, "").slice(0, 3)), extra = Number(name.replace(/\D/g, "").slice(3) || 0);
  const row = [...SHOWS, ...MOVIES, ...EXTRA].find((x) => x[0] === id) || [id, ""];
  const h = (id * 47 + extra * 19) % 360, [w, t] = wide ? [780, 439] : [500, 750];
  const words = row[1].split(" "), lines = [];
  for (const x of words) if (lines.length && (lines[lines.length - 1] + " " + x).length < 13) lines[lines.length - 1] += " " + x; else lines.push(x);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${t}" viewBox="0 0 ${w} ${t}"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h},45%,18%)"/><stop offset=".6" stop-color="hsl(${(h + 40) % 360},60%,48%)"/><stop offset="1" stop-color="hsl(${(h + 70) % 360},75%,68%)"/></linearGradient></defs><rect width="${w}" height="${t}" fill="url(#s)"/><circle cx="${w * (0.3 + (id % 5) / 10)}" cy="${t * 0.52}" r="${t * 0.12}" fill="hsl(${(h + 80) % 360},90%,85%)"/><path d="M0 ${t * 0.68} Q${w * 0.3} ${t * 0.5} ${w * 0.55} ${t * 0.66} T${w} ${t * 0.6} V${t} H0Z" fill="hsl(${h},40%,22%)"/><path d="M0 ${t * 0.82} Q${w * 0.4} ${t * 0.68} ${w} ${t * 0.84} V${t} H0Z" fill="hsl(${h},45%,12%)"/>${wide || plain ? "" : lines.map((l, i) => `<text x="36" y="${96 + i * 58}" font-family="Georgia,serif" font-size="52" fill="#fff">${l.replace("&", "&amp;")}</text>`).join("")}</svg>`;
}

/* ---- A Bingers export, zipped as the app zips one ---- */
function zip(files) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), raw = Buffer.from("\ufeff" + text), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    const crc = zlib.crc32 ? zlib.crc32(raw) : 0;
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(dir.length / 2, 8); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}
const W = "episode,Harbour Lights,,102";
const EXPORT = zip({
  "library.csv": `type,title,original_title,year,tvdb_id,tmdb_id,favorite,list_status,added_at,for_later_at,stopped_watching_at,hidden_at\nshow,Harbour Lights,,2021,,102,no,watching,${iso(60)},,,\nmovie,Paper Moons,,2022,,203,yes,,${iso(30)},,,\nmovie,Windward,,2025,,301,no,for_later,${iso(3)},${iso(3)},,\n`,
  "watches.csv": `type,title,tvdb_id,tmdb_id,season_number,episode_number,first_watched_at,last_watched_at,plays\n${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((e) => `${W},1,${e},${iso(30 - e)},${iso(e === 2 ? 1 : 30 - e)},${e === 2 ? 3 : 1}`).join("\n")}\nmovie,Paper Moons,,203,,,${iso(60)},${iso(6)},2\n`,
  "ratings.csv": `type,title,tvdb_id,tmdb_id,season_number,episode_number,rating,favorite_character,emotions\nepisode,Harbour Lights,,102,1,8,4.5,,\nmovie,Paper Moons,,203,,,4,,\n`,
  "lists.csv": "list_name,list_description,title,type,tvdb_id,tmdb_id\nRainy Days,,Paper Moons,movie,,203\n",
});

/* ---- Neon's answers: one made-up account, with the rules of neon/schema.sql ---- */
const neon = { items: new Map(), dates: new Map(), copies: [], settings: null, calls: [] };
const taken = (c) => c < 0;
const liveDates = () => Object.fromEntries([...neon.dates].map(([k, d]) => [k, Object.keys(d).filter((m) => !taken(d[m])).map(Number)]).filter(([, m]) => m.length));
const liveItems = () => [...neon.items].filter(([, r]) => !r.deleted).map(([, r]) => r.data);
const dateCount = () => Object.values(liveDates()).reduce((n, m) => n + m.length, 0);
function neonData(p, body) {
  const at = new Date().toISOString(), name = p.split("/").pop();
  neon.calls.push(name);
  if (name === "tvt_profiles") return [];
  if (name === "tvt_settings") return neon.settings ? [{ data: neon.settings }] : [];
  if (name === "tvt_save_settings") { neon.settings = body.p; return null; }
  if (name === "tvt_pull") return { at, live: liveItems().length, rows: [...neon.items].filter(([id]) => id > body.p_after).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, r]) => ({ id, ...r })) };
  if (name === "tvt_push") { for (const r of body.p_rows) { const was = neon.items.get(r.id); if (!was || was.data.updated <= r.data.updated) neon.items.set(r.id, { data: r.data, deleted: !!r.deleted }); } return body.p_rows.length; }
  if (name === "tvt_pull_watches") return { at, live: neon.dates.size, rows: [...neon.dates].filter(([k]) => k > body.p_after).sort((a, b) => (a[0] < b[0] ? -1 : 1)) };
  if (name === "tvt_push_watches") {
    for (const [k, d] of body.p_rows) { const was = { ...neon.dates.get(k) }; for (const m in d) if (!(m in was) || Math.abs(d[m]) > Math.abs(was[m])) was[m] = d[m]; neon.dates.set(k, was); }
    return body.p_rows.length;
  }
  if (name === "tvt_saved") return { titles: liveItems().length, dates: dateCount(), copies: neon.copies.length, copy_at: neon.copies[0]?.at || null };
  if (name === "tvt_make_copy") {
    const data = JSON.stringify({ items: liveItems(), watchLog: liveDates(), settings: neon.settings || {} });
    if ((body.p_kind === "auto" && neon.copies.length) || neon.copies[0]?.data === data) return null;
    neon.copies.unshift({ id: neon.copies.length + 1, at, kind: body.p_kind, titles: liveItems().length, dates: dateCount(), data });
    return neon.copies.length;
  }
  if (name === "tvt_list_copies") return neon.copies.map(({ data, ...c }) => c);
  if (name === "tvt_get_copy") return JSON.parse(neon.copies.find((c) => c.id === body.p_id).data);
  return null;
}
async function neonAnswer(route, u, signedIn) {
  const req = route.request();
  const headers = { "access-control-allow-origin": req.headers().origin || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST", "access-control-expose-headers": "set-auth-jwt" };
  if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
  if (/neonauth/.test(u.hostname)) {
    if (/sign-in/.test(u.pathname)) signedIn.on = true;
    const token = `x.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 900 })).toString("base64url")}.y`;
    return route.fulfill({ status: 200, headers: { ...headers, "set-auth-jwt": token }, json: signedIn.on ? { user: { id: "sample-user", email: "sample@example.com" } } : null });
  }
  return route.fulfill({ status: 200, headers, json: neonData(u.pathname, req.method() === "POST" ? req.postDataJSON() : null) });
}

let failed = 0;
const check = (name, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "✓" : "✗"} ${name}${ok || !more ? "" : `: ${more}`}`); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await webkit.launch();
  const errors = [];
  const PHONE = { width: 393, height: 852 };
  const open = async (scheme, { list = items, history = log, size = PHONE } = {}) => {
    const signedIn = { on: false };
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, locale: "en-GB", timezoneId: "America/Jamaica", reducedMotion: "reduce", serviceWorkers: "block" });
    await ctx.route((u) => u.hostname !== "localhost", (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === "api.themoviedb.org") { const b = tmdb(u); return route.fulfill({ status: b ? 200 : 404, json: b || {}, headers: { "access-control-allow-origin": "*" } }); }
      if (u.hostname === "image.tmdb.org") return route.fulfill({ contentType: "image/svg+xml", body: art(u.pathname.split("/").pop()) });
      if (/\.neon\.tech$/.test(u.hostname)) return neonAnswer(route, u, signedIn);
      return route.abort();
    });
    await ctx.addInitScript(([list, key]) => { if (!localStorage.getItem("tvt:v1")) localStorage.setItem("tvt:v1", JSON.stringify({ items: list, theme: "auto", tab: "watching", tmdbKey: key, region: "JM", username: "Sample" })); }, [list, "0".repeat(32)]);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(String(e.message || e)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|access control|due to|Fetch API/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await page.goto(url);
    await page.waitForSelector(".tvt-tabbar", { timeout: 60000 });
    await page.evaluate((l) => window.mergeWatchLog(l), history);
    await page.waitForTimeout(900);
    return page;
  };
  // The pictures in view have arrived (or three seconds have gone by).
  const drawn = (page) => page.waitForFunction(() => [...document.images].every((i) => { const r = i.getBoundingClientRect(); return r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || (i.complete && getComputedStyle(i).opacity === "1"); }), null, { timeout: 3000 }).catch(() => {});
  const shoot = async (page, name, full) => { await page.waitForTimeout(400); await drawn(page); await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: "jpeg", quality: 78, fullPage: !!full }); };
  const tab = async (page, name) => { await page.getByRole("tab", { name }).click(); await page.waitForTimeout(400); };
  const sheet = (page) => page.locator(".tvt-modal").last();
  const step = async (name, fn) => { try { await fn(); } catch (e) { if (!PICTURES_ONLY) check(name, false, String(e.message).split("\n")[0]); else console.log(`– ${name}: not in this version`); } };

  // The loading screen, held up by keeping back the last script.
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, colorScheme: "light", serviceWorkers: "block" });
    await ctx.route(/\/app\.jsx?(\?|$)/, () => {});
    const page = await ctx.newPage();
    page.goto(url).catch(() => {});
    await page.waitForTimeout(1500);
    // Safari counts the fonts as loading until the page is, which it never is here.
    process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = "1";
    await page.screenshot({ path: path.join(OUT, "loading.jpg"), type: "jpeg", quality: 78 }).catch((e) => console.log(`– loading screen: no picture (${e.message.split("\n")[0]})`));
    delete process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY;
    await ctx.close();
  }
  for (const scheme of ["light", "dark"]) {
    const page = await open(scheme);
    const n = (x) => `${scheme}-${x}`;
    await shoot(page, n("watching"));
    await shoot(page, n("watching-full"), true);
    await step("title sheet", async () => {
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(1200);
      await shoot(page, n("show"));
      for (const [i, y] of [650, 1300, 1950].entries()) { await sheet(page).evaluate((el, t) => { el.scrollTop = t; }, y); await shoot(page, n(`show-${i + 2}`)); }
      await page.getByRole("button", { name: "Close" }).last().click();
      await page.waitForTimeout(400);
    });
    for (const t of ["Explore", "Books", "Profile"]) { await tab(page, t); await shoot(page, n(t.toLowerCase())); await shoot(page, n(`${t.toLowerCase()}-full`), true); }
    await step("library list", async () => {
      await page.getByRole("button", { name: /^Watched/ }).last().click();
      await shoot(page, n("list"));
    });
    await step("settings", async () => {
      await page.getByRole("button", { name: "Settings" }).first().click();
      await page.waitForTimeout(500);
      await shoot(page, n("settings"));
    });
    await page.context().close();
  }

  // An iPad held upright, and a phone on its side.
  for (const [name, size] of [["ipad", { width: 834, height: 1194 }], ["side", { width: 852, height: 393 }]]) await step(name, async () => {
    const page = await open(name === "ipad" ? "light" : "dark", { size });
    await shoot(page, `${name}-watching`);
    await page.getByText("The Lantern Coast").first().click();
    await page.waitForTimeout(1200);
    await shoot(page, `${name}-show`);
    await page.getByRole("button", { name: "Close" }).last().click();
    await page.waitForTimeout(400);
    await tab(page, "Explore");
    await shoot(page, `${name}-explore`);
    await page.context().close();
  });

  if (!PICTURES_ONLY) {
    const page = await open("light");
    const saved = (id) => page.evaluate((x) => JSON.parse(localStorage.getItem("tvt:v1")).items.find((i) => i.id === x), id);
    await step("Up Next order", async () => {
      const names = await page.locator("section").first().locator(".tvt-hold").allInnerTexts();
      const want = ["The Lantern Coast", "Harbour Lights", "Midnight Ferry", "Salt & Cedar", "Kites Over Kingsland"];
      check("Watching starts with the show logged last, in order", want.every((t, i) => names[i]?.includes(t)), names.join(" | "));
    });
    await step("the header over the artwork", async () => {
      const ink = await page.locator(".tvt-wordmark").evaluate((el) => getComputedStyle(el).color);
      check("the header is white over the artwork, in light mode too", ink === "rgb(255, 255, 255)", ink);
      const x = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check("nothing runs off the side of the screen", x <= 0, String(x));
    });
    await step("episode stars and rewatches", async () => {
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(1200);
      const w = await sheet(page).locator(".tvt-key-art").first().boundingBox();
      const p = await sheet(page).boundingBox();
      check("a title fills the screen, its artwork edge to edge", p.width === 393 && p.height >= 852 && w.width === 393 && w.height > 540, JSON.stringify([p, w]));
      check("the artwork is a poster without writing on it", /\/w780\/a101/.test(await sheet(page).locator(".tvt-key-art img").first().getAttribute("src")));
      await page.getByRole("button", { name: "One more" }).first().click();
      await page.waitForTimeout(300);
      check("a full rewatch is counted", (await saved("show101")).rewatches === 1);
      await sheet(page).getByText("Low Water").first().click();
      await page.waitForTimeout(500);
      await shoot(page, "episode");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await step("an episode not watched after all", async () => {
      const had = await page.evaluate(() => window.watchLogCount());
      const times = () => page.evaluate(() => window.watchTimes("t:show102:1:7").length);
      await page.getByText("Harbour Lights").first().click();
      await page.waitForTimeout(900);
      await sheet(page).getByText("The Long Way Home").first().click();
      await page.waitForTimeout(500);
      await page.getByRole("button", { name: "I Haven't Watched This One Yet" }).click();
      await page.waitForTimeout(600);
      check("an episode marked not watched loses its date, and only its own", (await times()) === 0 && (await page.evaluate(() => window.watchLogCount())) === had - 1);
      await page.getByRole("button", { name: "Undo" }).click();
      await page.waitForTimeout(300);
      check("and Undo puts it back", (await times()) === 1 && (await saved("show102")).episode === 7);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await step("an episode ticked off", async () => {
      const card = page.locator(".tvt-wide").first(), on = await card.locator(".tvt-wide-tick").boundingBox(), pic = await card.locator(".tvt-wide-pic").boundingBox();
      check("a wide card's tick is on its picture", on.x > pic.x && on.x + on.width < pic.x + pic.width && on.y > pic.y && on.y + on.height < pic.y + pic.height, JSON.stringify([on, pic]));
      await page.getByRole("button", { name: /Mark Harbour Lights S1 · E8 watched/ }).click();
      await page.waitForTimeout(400);
      check("ticking an episode moves the show on", (await saved("show102")).episode === 8);
    });
    await step("closing a full-screen title", async () => {
      const swipe = (from, to) => page.evaluate(async ([a, b]) => {
        const el = [...document.querySelectorAll(".tvt-modal")].pop();
        const fire = (type, [x, y]) => {
          const e = new Event(type, { bubbles: true, cancelable: true });
          e.touches = type === "touchend" ? [] : [{ clientX: x, clientY: y }];
          el.dispatchEvent(e);
        };
        fire("touchstart", a);
        for (let i = 1; i <= 10; i++) { fire("touchmove", [a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10]); await new Promise((r) => setTimeout(r, 16)); }
        await new Promise((r) => setTimeout(r, 120));
        fire("touchend", b);
      }, [from, to]);
      const opened = () => page.locator(".tvt-full").count();
      for (const [how, from, to] of [["a pull down", [200, 200], [200, 620]], ["a swipe from the left edge", [8, 400], [260, 410]]]) {
        await page.getByText("The Lantern Coast").first().click();
        await page.waitForTimeout(700);
        const before = await opened();
        await swipe(from, to);
        await page.waitForTimeout(500);
        check(`${how} closes a title`, before === 1 && (await opened()) === 0, `${before} then ${await opened()}`);
      }
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(700);
      await sheet(page).getByText("Windward").first().click();
      await page.waitForTimeout(700);
      await swipe([8, 400], [260, 410]);
      await page.waitForTimeout(500);
      check("from a title opened inside another, the swipe goes back one", (await sheet(page).locator("h2").first().innerText()) === "The Lantern Coast");
      await page.getByRole("button", { name: "Close" }).last().click();
      await page.waitForTimeout(400);
      check("and so does the button", (await opened()) === 0);
    });
    await step("a list as posters, filtered", async () => {
      await tab(page, "Profile");
      await page.getByRole("button", { name: /^Watched/ }).last().click();
      await page.waitForTimeout(300);
      await page.getByRole("button", { name: "Show as posters" }).click();
      await page.getByLabel("Show only").selectOption({ label: "Rewatched" });
      await page.waitForTimeout(300);
      check("the filter keeps the rewatched ones", (await page.locator("main").innerText()).includes("3 titles"));
      await page.getByLabel("Show only").selectOption({ label: "Everything" });
      await shoot(page, "posters");
      await tab(page, "Profile");
      await page.getByText("Films for Christmas").first().click();
      await shoot(page, "own-list");
      check("your own list opens with its titles", (await page.locator("main").innerText()).includes("Midnight Ferry"));
      await tab(page, "Profile");
    });
    await step("a movie's times watched", async () => {
      await tab(page, "Watching");
      await page.getByRole("button", { name: /A Quiet Tide/ }).last().click();
      await page.waitForTimeout(900);
      await sheet(page).evaluate((el) => { el.scrollTop = 520; });
      await shoot(page, "movie");
      await page.getByRole("button", { name: "Watched It Again Today" }).click();
      await page.waitForTimeout(300);
      check("a movie watched again counts one more", (await saved("film201")).rewatches === 3);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await step("spoilers hidden", async () => {
      await page.getByRole("button", { name: "Settings" }).first().click();
      await page.getByText("Spoilers", { exact: true }).click();
      await page.getByRole("radio", { name: "Hide" }).click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(900);
      const text = await sheet(page).innerText();
      check("the names of episodes not seen are hidden", text.includes("Low Water") && !text.includes("Stormglass"));
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await step("Recent Activity", async () => {
      await tab(page, "Profile");
      const box = page.locator("section", { has: page.getByRole("button", { name: /^Recent Activity/ }) }).last();
      const row = box.getByRole("button", { name: /^Recent Activity/ });
      check("Recent Activity starts shut, one row high", (await row.getAttribute("aria-expanded")) === "false" && (await box.boundingBox()).height < 80, String((await box.boundingBox()).height));
      await row.click();
      await page.waitForTimeout(600);
      await shoot(page, "recent-open");
      check("Recent Activity lists the newest show first", (await box.locator(".tvt-line-title").first().innerText()) === "Harbour Lights");
      await box.getByRole("radio", { name: "Movies" }).click();
      check("its Movies tab lists movies", (await box.locator(".tvt-line-title").first().innerText()) === "A Quiet Tide");
      await box.getByRole("radio", { name: "Books" }).click();
      check("its Books tab lists books", (await box.locator(".tvt-line-title").first().innerText()) === "The Orchard Keeper's Map");
      await shoot(page, "recent-books");
      await row.click();
      await page.waitForTimeout(600);
      check("and shuts again", (await box.boundingBox()).height < 80);
    });
    for (const round of [1, 2]) await step(`Bingers import, time ${round}`, async () => {
      await tab(page, "Profile");
      await page.getByRole("button", { name: /Import from Bingers/ }).click();
      await page.waitForTimeout(400);
      if (round === 1) await shoot(page, "import-1");
      await page.locator(".tvt-modal input[type=file]").first().setInputFiles({ name: "bingers-export.zip", mimeType: "application/zip", buffer: EXPORT });
      await page.waitForTimeout(1500);
      await shoot(page, `import-read-${round}`);
      if (round === 1) {
        await sheet(page).getByRole("button", { name: /^(Import|Add|Update)/ }).last().click();
        await page.waitForTimeout(1200);
      } else { await page.keyboard.press("Escape"); await page.waitForTimeout(400); }
      const show = await saved("show102"), film = await saved("film203");
      const added = await page.evaluate(() => JSON.parse(localStorage.getItem("tvt:v1")).items.filter((i) => i.title === "Windward").length);
      check(`import ${round}: progress, episode rewatches and episode stars`, show.episode === 9 && show.epAgain?.[1]?.[1] === "2" && /9$/.test(show.epStars?.[1] || ""), JSON.stringify([show.episode, show.epAgain, show.epStars]));
      check(`import ${round}: movie count, rating kept, lists`, film.rewatches === 1 && film.rating === 3.5 && film.lists?.includes("Rainy Days") && film.lists?.includes("Favourites"), JSON.stringify([film.rewatches, film.rating, film.lists]));
      check(`import ${round}: the new title is there once`, added === 1, String(added));
    });
    /* Signed in: the history uploads itself, a new device is filled from it,
       and a mistake that synced can be undone from a copy. */
    const signIn = async (p) => {
      await tab(p, "Profile");
      await p.getByRole("button", { name: "Settings" }).first().click();
      await p.waitForTimeout(400);
      const row = p.getByRole("button", { name: /^Account & Sync/ });
      if ((await row.getAttribute("aria-expanded")) === "false") await row.click();
      await p.getByRole("radio", { name: "Sign In" }).click();
      await p.getByLabel("Email", { exact: true }).fill("sample@example.com");
      await p.getByLabel("Password", { exact: true }).fill("made-up-password");
      await p.locator("form").getByRole("button", { name: "Sign In", exact: true }).last().click();
      await p.getByText(/watch dates saved online/).waitFor({ timeout: 15000 });
      await p.waitForTimeout(500);
    };
    const dates = (p) => p.evaluate(() => window.watchLogCount());
    await step("signing in saves every date", async () => {
      const here = await dates(page);
      await signIn(page);
      check("every watch date uploads by itself", here > 50 && dateCount() === here, `${dateCount()} of ${here}`);
      check("the app shows how many are saved", (await sheet(page).innerText()).includes(`${liveItems().length} titles and ${here} watch dates saved online`), (await sheet(page).innerText()).slice(0, 400));
      check("a dated copy is made", neon.copies.length === 1 && neon.copies[0].dates === here);
      check("where you watch is saved too", neon.settings?.region === "JM", JSON.stringify(neon.settings));
      await shoot(page, "account");
    });
    await step("an empty device", async () => {
      const online = dateCount(), titles = liveItems().length;
      const other = await open("dark", { list: [], history: {} });
      await signIn(other);
      check("signing in on an empty device fills it and empties nothing", (await dates(other)) === online && dateCount() === online && liveItems().length === titles, `${await dates(other)} / ${dateCount()} / ${online}`);
      await shoot(other, "account-dark");
      await other.context().close();
    });
    await step("a copy", async () => {
      const online = dateCount();
      await page.evaluate(() => window.setWatchTimes(Object.keys(window.watchLogData()).map((k) => [k, []])));
      await page.waitForTimeout(3500);
      check("dates you clear yourself go online too", dateCount() === 0, String(dateCount()));
      await page.getByRole("button", { name: "Online Copies" }).click();
      await page.waitForTimeout(700);
      await shoot(page, "copies");
      await sheet(page).locator(".tvt-line").last().click();
      await page.waitForTimeout(500);
      await shoot(page, "copy-menu");
      await page.getByRole("button", { name: /Go Back to This Copy/ }).click();
      await page.waitForTimeout(600);
      await page.getByRole("button", { name: "Go Back", exact: true }).click();
      await page.waitForTimeout(3500);
      check("going back to the copy brings every date back, here and online", (await dates(page)) === online && dateCount() === online, `${await dates(page)} / ${dateCount()} / ${online}`);
      check("and how it was before is a copy too", neon.copies[0].kind === "before" && neon.copies[0].dates === 0, JSON.stringify(neon.copies.map((c) => [c.kind, c.dates])));
    });
    check("nothing crashed", !errors.length, [...new Set(errors)].slice(0, 5).join(" / "));
  }
  await browser.close();
  server.close();
  console.log(failed ? `${failed} failed` : "All passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
