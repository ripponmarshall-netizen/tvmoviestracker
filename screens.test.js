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
const LOGOS = { 103: "k", 302: "k", 303: "b", 304: "s" };
function tmdb(url) {
  const p = url.pathname.replace(/^\/3/, "");
  // Posters without writing; Harbour Lights has none, so its still stands in.
  const pics = p.match(/^\/(?:tv|movie)\/(\d+)\/images$/);
  // Logos: white, black, one that's a solid box, only an SVG, and none.
  if (pics) return { logos: pics[1] === "102" ? [] : [{ iso_639_1: "ja", file_path: `/lja${pics[1]}.png`, width: 900, height: 300 }, { iso_639_1: "en", file_path: `/l${LOGOS[pics[1]] || "w"}${pics[1]}.${LOGOS[pics[1]] === "s" ? "svg" : "png"}`, width: 1000, height: 320 }], posters: pics[1] === "102" ? [] : [{ iso_639_1: null, file_path: `/a${pics[1]}.jpg`, width: 2000, height: 3000 }] };
  if (/\/reviews$/.test(p)) return REVIEWS;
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
/* What people said, all made up: plain, marked as a spoiler, spoilers inside
   the words, and one that tries its luck with markup. */
const SAID = [
  { comment: "Watched this with the rain on the zinc roof and it was perfect. The harbour scenes alone are worth it.", likes: 48, replies: 2, rating: 9, name: "Marlon Reid" },
  { comment: "I can't believe the keeper was the brother all along!", spoiler: true, likes: 31, rating: 8, name: "Sable" },
  { comment: "Slow to start, but stay with it. [spoiler]The boat never left the bay.[/spoiler] After that I couldn't look away.", likes: 22, replies: 53, rating: 7, name: "Tide and Time" },
  { comment: "<img src=x onerror=\"window.hacked=1\"><script>window.hacked=1</script>**Bold** claim: see [this list](https://example.com/x?y=1) &amp; \u202egnorw\u202c. " + "Donaudampfschifffahrtselektrizitaetenhauptbetriebswerkbauunterbeamtengesellschaft ".repeat(6), likes: 9, rating: 0, name: "<b>Bobby</b>" },
  { comment: "The score does so much of the work here.\n\nLoved the last ten minutes.", likes: 4, rating: 10, name: "", private: true },
];
const comment = (x, i) => ({ id: 9000 + i, parent_id: 0, created_at: iso(3 + i * 9), updated_at: iso(3 + i * 9), comment: x.comment, spoiler: !!x.spoiler, review: false, replies: x.replies || 0, likes: x.likes || 0, language: "en", user_rating: x.rating || null, user_stats: { rating: x.rating || null, play_count: 1, completed_count: 1 }, user: { username: `member${i}`, private: !!x.private, name: x.name, vip: false, ids: { slug: `member${i}` } } });
const FILLER = Array.from({ length: 22 }, (_, i) => ({ comment: `Another evening well spent, number ${i + 6}.`, likes: 0, rating: 1 + (i % 10), name: `Viewer ${i + 6}` }));
function traktSaid(u) {
  if (/9002\/replies/.test(u.pathname)) return Array.from({ length: 53 }, (_, i) => comment({ comment: `Reply number ${i + 1}.`, name: `Reader ${i + 1}` }, i + 600)).slice((Number(u.searchParams.get("page")) - 1) * 50, Number(u.searchParams.get("page")) * 50);
  if (/replies/.test(u.pathname)) return [{ comment: "Same here, the sound of it!", name: "June" }, { comment: "Which scene did you like best?", name: "Omar" }].map((x, i) => comment(x, i + 500));
  const all = [...SAID, ...FILLER].map(comment), page = Number(u.searchParams.get("page")) || 1, n = Number(u.searchParams.get("limit")) || 10;
  if (/newest/.test(u.pathname)) all.reverse();
  return all.slice((page - 1) * n, page * n);
}
const REVIEWS = { page: 1, total_pages: 1, total_results: 2, results: [
  { id: "r1", author: "coastwatcher", author_details: { name: "Coast Watcher", username: "coastwatcher", rating: 8 }, content: "A patient, handsome thing. The town is the best character in it.\r\n\r\nThe _middle_ sags a little, but the ending lands: the lamp goes out for good.", created_at: iso(40), url: "https://www.themoviedb.org/review/r1" },
  { id: "r2", author: "inkandlight", author_details: { name: "", username: "inkandlight", rating: null }, content: "Good company for a quiet night.", created_at: iso(200), url: "https://www.themoviedb.org/review/r2" },
] };
/* ---- TVmaze's, Wikidata's and Trakt's answers, for a title's More ---- */
function facts(u) {
  if (u.hostname === "api.tvmaze.com") {
    const imdb = u.searchParams.get("imdb"), id = Number((imdb || u.pathname).match(/(\d{3})(?!\d)/)?.[1] || 0);
    const row = SHOWS.find((x) => x[0] === id);
    if (!row) return null;
    if (imdb) return { id };
    const ep = (s, n, days) => ({ season: s, number: n, name: episode(id, s, n).name, airdate: date(days), airtime: "21:00", airstamp: iso(days), summary: `<p>${blurb}</p>` });
    if (/episodebynumber/.test(u.pathname)) return ep(Number(u.searchParams.get("season")), Number(u.searchParams.get("number")), 9);
    return { id, url: `https://www.tvmaze.com/shows/${id}`, status: row[5] ? "Running" : "Ended", network: { name: "Channel Nine" }, schedule: { days: ["Thursday"] }, _embedded: { previousepisode: ep(row[4][0], row[4][1], 4), ...(row[5] ? { nextepisode: ep(row[4][0], row[4][1] + 1, -row[5]) } : {}) } };
  }
  if (u.hostname === "query.wikidata.org") {
    const v = (value) => ({ value }), item = v("http://www.wikidata.org/entity/Q100"), article = v("https://en.wikipedia.org/wiki/Example");
    return { results: { bindings: [
      { item, article, k: v("award"), vLabel: v("Harbour Festival Award for Best Drama"), when: v("2024-05-01") }, { item, article, k: v("award"), vLabel: v("Island Critics Prize"), when: v("2025-05-01") },
      { item, article, k: v("filmed"), vLabel: v("Port Antonio") }, { item, article, k: v("creator"), vLabel: v("June Alder") }, { item, article, k: v("based"), vLabel: v("a novel of the same name") },
    ] } };
  }
  if (/trakt\.tv$/.test(u.hostname)) {
    if (/\/(comments|replies)(\/|$)/.test(u.pathname)) return traktSaid(u);
    if (/stats$/.test(u.pathname)) return { watchers: 48210, plays: 391400, lists: 6120, comments: 27 };
    const type = u.searchParams.get("type");
    return [{ type, [type]: { ids: { slug: "example" }, rating: 8.1, votes: 5230 } }];
  }
  return undefined;
}
/* A drawn logo: its title in white, in black, or black in a white box. */
function logo(name) {
  const id = Number(name.replace(/\D/g, "").slice(0, 3)), how = name[1];
  const title = ([...SHOWS, ...MOVIES, ...EXTRA].find((x) => x[0] === id) || [id, ""])[1].replace("&", "&amp;").toUpperCase();
  const cut = title.split(" ").length > 1 ? title.lastIndexOf(" ") : title.length, lines = [title.slice(0, cut), title.slice(cut + 1)].filter(Boolean);
  const ink = how === "k" || how === "b" ? "#111" : "#fff";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="160" viewBox="0 0 500 160">${how === "b" ? '<rect width="500" height="160" fill="#fff"/>' : ""}${lines.map((l, i) => `<text x="250" y="${lines.length > 1 ? 66 + i * 76 : 106}" text-anchor="middle" textLength="${Math.min(470, l.length * 44)}" lengthAdjust="spacingAndGlyphs" font-family="Georgia,serif" font-weight="700" font-style="italic" font-size="${i ? 82 : 60}" fill="${ink}">${l}</text>`).join("")}</svg>`;
}
/* A drawn poster (or, wide, a still): sky, sun, hills and the title. */
function art(name) {
  if (name.startsWith("l")) return logo(name);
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
  const open = async (scheme, { list = items, history = log, size = PHONE, key = "0".repeat(32), motion = "reduce", trakt = "sample", asked = [], down = false, noStats = false } = {}) => {
    const signedIn = { on: false };
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, locale: "en-GB", timezoneId: "America/Jamaica", reducedMotion: motion, serviceWorkers: "block" });
    await ctx.route((u) => u.hostname !== "localhost", (route) => {
      const u = new URL(route.request().url());
      if (noStats && /trakt\.tv$/.test(u.hostname)) return route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
      if (/\/(comments|reviews|replies)/.test(u.pathname)) {
        asked.push(u.hostname + u.pathname + u.search);
        if (down) return route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
      }
      if (u.hostname === "api.themoviedb.org") { const b = tmdb(u); return route.fulfill({ status: b ? 200 : 404, json: b || {}, headers: { "access-control-allow-origin": "*" } }); }
      if (u.hostname === "image.tmdb.org") return route.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType: "image/svg+xml", body: art(u.pathname.split("/").pop()) });
      if (/\.neon\.tech$/.test(u.hostname)) return neonAnswer(route, u, signedIn);
      const more = facts(u);
      if (more !== undefined) return route.fulfill({ status: more ? 200 : 404, json: more || {}, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
      return route.abort();
    });
    await ctx.addInitScript(([list, key, trakt]) => { if (!localStorage.getItem("tvt:v1")) localStorage.setItem("tvt:v1", JSON.stringify({ items: list, theme: "auto", tab: "watching", tmdbKey: key, region: "JM", username: "Sample" })); localStorage.setItem("tvt:trakt:v1", JSON.stringify({ id: trakt })); }, [list, key, trakt]);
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
      console.log(`  the page of a show is ${await sheet(page).evaluate((el) => el.scrollHeight)}px long`);
      await page.getByRole("button", { name: "Close" }).last().click();
      await page.waitForTimeout(400);
    });
    for (const t of ["Explore", "Profile"]) { await tab(page, t); await shoot(page, n(t.toLowerCase())); await shoot(page, n(`${t.toLowerCase()}-full`), true); }
    await step("statistics and recent activity", async () => {
      for (const name of ["Time", "Activity", "Taste", "Awards"]) {
        if (name === "Time") await page.getByRole("button", { name: /^Statistics/ }).click();
        else await page.getByRole("radio", { name, exact: true }).click();
        await shoot(page, n(`stats-${name.toLowerCase()}`), true);
      }
      await page.getByRole("button", { name: "Back to Profile" }).click();
      await page.getByRole("button", { name: /^Recent Activity/ }).click();
      await shoot(page, n("recent"));
      await page.getByRole("button", { name: "Back to Profile" }).click();
    });
    await step("library list", async () => {
      await page.getByRole("button", { name: /^Watched/ }).last().click();
      await shoot(page, n("list"));
    });
    await step("settings", async () => {
      await page.getByRole("button", { name: "Settings" }).first().click();
      await page.waitForTimeout(500);
      await shoot(page, n("settings"));
      for (const name of ["Services", "Import", "Backup & Data", "About"]) {
        await page.getByRole("button", { name: new RegExp(`^${name}`) }).last().click();
        await page.waitForTimeout(300);
        await shoot(page, n(`settings-${name.split(" ").pop().toLowerCase()}`));
        await page.getByRole("button", { name: "Back to Settings" }).click();
        await page.waitForTimeout(300);
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await step("the logging sheet, More and search", async () => {
      await tab(page, "Watching");
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(900);
      await page.locator(".tvt-log-row").click();
      await page.waitForTimeout(500);
      await shoot(page, n("log"));
      await page.getByRole("button", { name: "Done" }).click();
      await page.waitForTimeout(300);
      await page.locator(".tvt-more").click();
      await page.locator(".tvt-more").evaluate((el) => el.scrollIntoView());
      await sheet(page).evaluate((el) => { el.scrollTop -= 70; });
      await shoot(page, n("more"));
      await page.locator(".tvt-more").click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await page.waitForTimeout(400);
      await shoot(page, n("search"));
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
    await step("a title's logo", async () => {
      const name = (p, title) => p.locator(".tvt-key-title", { hasText: title }).first();
      const looks = (loc) => loc.evaluate((el) => ({ logo: el.classList.contains("is-logo"), white: !!el.querySelector(".is-white"), src: (el.querySelector("img")?.src || "").slice(0, 200), text: el.innerText }));
      const open = async (title) => { await page.getByText(title).first().click(); await page.waitForTimeout(1000); const l = await looks(name(sheet(page), title)); await page.keyboard.press("Escape"); await page.waitForTimeout(300); return l; };
      const hero = await looks(name(page, "The Lantern Coast"));
      check("a title's own logo stands in for its name, in English", hero.logo && !hero.white && /w500\/lw101\.png/.test(hero.src), JSON.stringify(hero));
      const black = await open("Midnight Ferry");
      check("a black logo is turned white", black.logo && black.white, JSON.stringify(black));
      const none = await open("Harbour Lights");
      check("a title with no logo keeps its name in type", !none.logo && none.text === "Harbour Lights", JSON.stringify(none));
      await tab(page, "Explore");
      await page.locator(".tvt-key-pages").evaluate((el) => { el.scrollLeft = el.clientWidth * 2; });
      await page.waitForTimeout(1200);
      const box = await looks(name(page, "Low Season")), svg = await looks(name(page, "Hummingbird Hotel"));
      check("a logo that's a solid box isn't used", !box.logo && box.text === "Low Season", JSON.stringify(box));
      check("an SVG logo is asked for as a PNG", svg.logo && /ls304\.png/.test(svg.src), JSON.stringify(svg));
      const dark = await page.locator(".tvt-key-line").first().evaluate((el) => getComputedStyle(el).color);
      check("words over the artwork are white in light mode too", /^rgba?\(255, 255, 255/.test(dark), dark);
      await tab(page, "Watching");
    });
    await step("episode stars and rewatches", async () => {
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(1200);
      const w = await sheet(page).locator(".tvt-key-art").first().boundingBox();
      const p = await sheet(page).boundingBox();
      check("a title fills the screen, its artwork edge to edge", p.width === 393 && p.height >= 852 && w.width === 393 && w.height > 540, JSON.stringify([p, w]));
      check("the artwork is a poster without writing on it", /\/w780\/a101/.test(await sheet(page).locator(".tvt-key-art img").first().getAttribute("src")));
      await page.locator(".tvt-log-row").click();
      await page.waitForTimeout(400);
      await page.getByRole("button", { name: "One more" }).first().click();
      await page.waitForTimeout(300);
      await page.getByRole("button", { name: "Done" }).click();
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
    await step("More", async () => {
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(1200);
      const more = page.locator(".tvt-more"), text = () => sheet(page).innerText();
      check("schedule, facts, Trakt and IMDb are folded under More", /Schedule · Did you know · Trakt · IMDb/.test(await more.innerText()) && !/Next to air|On Trakt|See It on IMDb/.test(await text()), await more.innerText());
      await more.click();
      await page.waitForTimeout(500);
      const all = await text();
      check("and all there when it's opened", ["Next to air", "Did You Know", "Island Critics Prize", "On Trakt", "See It on IMDb"].every((t) => all.includes(t)));
      await more.click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await step("search", async () => {
      await page.getByRole("button", { name: "Search", exact: true }).click();
      const on = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") || "");
      check("search is one tap from Watching, ready to type", (await on()) === "Shows, Movies and More", await on());
      await page.keyboard.type("wind");
      await page.waitForTimeout(1200);
      check("and finds titles", (await page.locator("main").innerText()).includes("Windward"));
      await shoot(page, "search-results");
      await tab(page, "Explore");
      check("Explore opens on its pictures, not the search", (await page.locator(".tvt-key-row").count()) === 1 && (await page.locator(".tvt-search").count()) === 0);
      await tab(page, "Watching");
    });
    await step("Settings", async () => {
      const at = () => sheet(page).locator("h2").first().innerText();
      const go = async (name) => { await sheet(page).getByRole("button", { name }).last().click(); await page.waitForTimeout(300); };
      await page.getByRole("button", { name: "Settings" }).first().click();
      await page.waitForTimeout(400);
      check("Settings is eight rows", (await sheet(page).locator(".tvt-set-row").count()) === 8, String(await sheet(page).locator(".tvt-set-row").count()));
      check("nothing on it unfolds, and TMDB's notice is there", (await sheet(page).locator("[aria-expanded]").count()) === 0 && (await sheet(page).innerText()).includes("not endorsed or certified by TMDB"));
      await sheet(page).getByLabel("Country").selectOption("GB");
      await sheet(page).getByRole("radio", { name: "Dark" }).click();
      const state = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("tvt:v1")); return [s.region, s.theme, document.body.dataset.theme]; });
      check("country and appearance change right there", state.join() === "GB,dark,dark", state.join());
      await sheet(page).getByLabel("Country").selectOption("JM");
      await sheet(page).getByRole("radio", { name: "Auto" }).click();
      await go(/^Services/); await go(/^Trakt/);
      check("a page goes back one at a time", (await at()) === "Trakt");
      await go("Back to Services"); await go("Back to Settings");
      await go(/^About/);
      const about = await sheet(page).innerText();
      check("the version and maker's tag are there once", about.split("Workflow Coaching").length === 2 && about.split(/Version 2/).length === 2 && /Open source/.test(about));
      await go("Back to Settings");
      await go(/^Backup & Data/);
      const count = () => page.evaluate(() => JSON.parse(localStorage.getItem("tvt:v1")).items.filter((i) => i.kind !== "book").length);
      const had = await count();
      await go("Erase Everything");
      check("erasing asks first", (await page.getByRole("alertdialog").count()) === 1 && (await count()) === had);
      await page.getByRole("button", { name: "Erase", exact: true }).click();
      await page.waitForTimeout(500);
      const left = await count();
      await page.getByRole("button", { name: "Undo" }).click();
      await page.waitForTimeout(400);
      check("and Undo brings it all back", left === 0 && (await count()) === had, `${left}, ${await count()} of ${had}`);
      const bare = await open("light", { key: "" });
      await bare.getByRole("button", { name: "Settings" }).first().click();
      await bare.waitForTimeout(400);
      const text = await sheet(bare).innerText();
      check("without a key or an account, Settings points to both", text.includes("Add a TMDB key") && text.includes("Sign in to save your list online"));
      await shoot(bare, "settings-new");
      await sheet(bare).getByRole("button", { name: /^Services/ }).click();
      await bare.waitForTimeout(300);
      check("and goes straight to the key", (await sheet(bare).getByLabel("TMDB API key").count()) === 1);
      await bare.context().close();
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
      await shoot(page, "movie");
      await page.locator(".tvt-log-row").click();
      await page.waitForTimeout(400);
      await shoot(page, "movie-log");
      await page.getByRole("button", { name: "Watched It Again Today" }).click();
      await page.waitForTimeout(300);
      await page.getByRole("button", { name: "Done" }).click();
      await page.waitForTimeout(300);
      check("a movie watched again counts one more", (await saved("film201")).rewatches === 3);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await step("spoilers hidden", async () => {
      await page.getByRole("button", { name: "Settings" }).first().click();
      await page.getByRole("switch", { name: "Hide Spoilers" }).click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(900);
      const text = await sheet(page).innerText();
      check("the names of episodes not seen are hidden", text.includes("Low Water") && !text.includes("Stormglass"));
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await step("Profile", async () => {
      await tab(page, "Profile");
      const main = page.locator("main");
      const card = await main.locator(".tvt-me").innerText();
      check("Profile opens on you: name, shows, movies and episodes", /Sample/.test(card) && /9\s*Shows/.test(card) && /8\s*Movies/.test(card) && /13[34]\s*Episodes/.test(card), JSON.stringify(card));
      check("the numbers behind it wait on their own page", !/Total watched|Hall of Fame|Top Genres|earned/.test(await main.innerText()));
      const order = await main.locator(".tvt-rows").last().locator(".tvt-set-name").allInnerTexts();
      check("Settings are listed there, most used first", order.map((t) => t.split("\n")[0]).join() === "Account & Sync,Hide Spoilers,Appearance,Services,Import,Backup & Data,Country,About", order.join());
      await main.getByRole("radio", { name: "Dark" }).click();
      const dark = await page.evaluate(() => document.body.dataset.theme);
      await main.getByRole("radio", { name: "Light" }).click();
      check("and change right there", dark === "dark" && (await page.evaluate(() => document.body.dataset.theme)) === "light");
      await main.getByRole("radio", { name: "Auto" }).click();
      await main.getByRole("button", { name: /^Services/ }).click();
      await page.waitForTimeout(400);
      check("or open their page, with a way back to the rest", (await sheet(page).locator("h2").first().innerText()) === "Services" && (await sheet(page).getByRole("button", { name: "Back to Settings" }).count()) === 1);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await page.getByRole("button", { name: /^Statistics/ }).click();
      const said = [];
      for (const name of ["Time", "Activity", "Taste", "Awards"]) { await page.getByRole("radio", { name, exact: true }).click(); await page.waitForTimeout(150); said.push(await main.innerText()); }
      const has = [/Total watched[^]*Shows finished[^]*How watch time is counted/, /Current streak[^]*Longest streak[^]*Hall of Fame/, /Top Genres[^]*Your Ratings[^]*Your Eras/, /\d+ of 16 earned[^]*Series Royalty/];
      check("Statistics has everything Profile used to", has.every((re, i) => re.test(said[i])), has.map((re, i) => re.test(said[i])).join());
      await page.getByRole("button", { name: "Back to Profile" }).click();
      check("and goes back to Profile", (await main.locator(".tvt-me").count()) === 1);
      await page.getByRole("button", { name: /^Coming Up/ }).click();
      await page.waitForTimeout(400);
      check("Coming Up has the next episode, on its day", /The Lantern Coast/.test(await main.innerText()) && /S3 · E7/.test(await main.innerText()));
      await shoot(page, "coming-up");
      await page.getByRole("button", { name: "Back to Profile" }).click();
    });
    await step("Recent Activity", async () => {
      await page.getByRole("button", { name: /^Recent Activity/ }).click();
      await page.waitForTimeout(300);
      const first = () => page.locator("main .tvt-line-title").first().innerText();
      await page.getByRole("radio", { name: "Shows" }).click();
      check("Recent Activity lists the newest show first", (await first()) === "Harbour Lights");
      await page.getByRole("radio", { name: "Movies" }).click();
      check("its Movies tab lists movies", (await first()) === "A Quiet Tide");
      await tab(page, "Profile");
      check("the Profile tab goes back from it too", (await page.locator(".tvt-me").count()) === 1);
    });
    await step("the bar on a title's page", async () => {
      const page = await open("light"); // its own copy, so the tick below changes nothing after it
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(900);
      const bar = sheet(page).locator(".tvt-bar");
      check("it keeps out of the way at the top", !(await bar.isVisible()));
      await sheet(page).evaluate((el) => { el.scrollTop = 1200; });
      await page.waitForTimeout(500);
      const b = await bar.boundingBox(), size = page.viewportSize();
      check("and sits along the foot once the big button has gone", (await bar.isVisible()) && Math.abs(b.y + b.height - size.height) < 2 && /S3 · E5/.test(await bar.innerText()), JSON.stringify(b));
      await shoot(page, "title-bar");
      const at = () => page.evaluate(() => JSON.parse(localStorage.getItem("tvt:v1")).items.find((i) => i.id === "show101").episode);
      const was = await at();
      await bar.getByRole("button", { name: /Mark S3 · E5 Watched/ }).click();
      await page.waitForTimeout(400);
      check("its button ticks the episode", (await at()) === was + 1);
      await page.context().close();
    });
    /* Comments: from Trakt and TMDB, as plain text, with nothing given away. */
    await step("comments on a movie", async () => {
      const asked = [], page = await open("light", { asked });
      await tab(page, "Profile");
      await page.getByRole("button", { name: /^Watched/ }).last().click();
      await page.getByText("A Quiet Tide").first().click();
      await page.waitForTimeout(1000);
      check("a title's page asks for no comments until you scroll to them", asked.length === 0, asked.join());
      const box = sheet(page).locator(".tvt-comments");
      await box.scrollIntoViewIfNeeded();
      await box.getByText("Marlon Reid").waitFor();
      await box.evaluate((el) => el.parentElement.scrollIntoView());
      await shoot(page, "comments");
      let text = await box.innerText();
      check("it shows a few, from Trakt and TMDB, and how many there are", (await box.locator(".tvt-comment").count()) === 3 && /Trakt/.test(text) && /Coast Watcher/.test(text) && /Show All 29 Comments/.test(text), text);
      check("one marked as a spoiler isn't in the page at all until it's tapped", /Has spoilers/.test(text) && !(await page.content()).includes("the brother all along"));
      await box.getByRole("button", { name: /Has spoilers/ }).click();
      check("then it is", (await box.innerText()).includes("the brother all along"));
      check("a finished movie's TMDB review is open", /handsome thing/.test(text));
      await box.getByRole("button", { name: "2 replies" }).click();
      await box.getByText("the sound of it").waitFor();
      check("replies open under a comment", (await box.locator(".tvt-comment.is-reply").count()) === 2);
      await box.getByRole("button", { name: "Show All 29 Comments" }).click();
      await page.waitForTimeout(500);
      const all = sheet(page);
      check("the whole list says how many, a page at a time", /27 comments/.test(await all.innerText()) && (await all.locator(".tvt-comment").count()) === 20);
      const part = all.locator(".tvt-comment", { hasText: "Tide and Time" });
      check("a spoiler inside a comment is a button in its place", !(await part.innerText()).includes("never left the bay") && (await part.innerText()).includes("couldn't look away"));
      await part.getByRole("button", { name: "Show spoiler" }).click();
      check("and opens there", (await part.innerText()).includes("The boat never left the bay."));
      await part.getByRole("button", { name: "53 replies" }).click();
      const long = all.locator(".tvt-comment.is-reply");
      await long.first().waitFor();
      const firstOf = await long.count();
      await all.getByRole("button", { name: "Show More Replies" }).click();
      await all.getByText("Reply number 53.").waitFor();
      check("a long run of replies comes in parts, all of them", firstOf === 50 && (await long.count()) === 53 && (await all.getByRole("button", { name: "Show More Replies" }).count()) === 0, `${firstOf}, ${await long.count()}`);
      await all.getByRole("button", { name: "Hide Replies" }).click();
      const odd = all.locator(".tvt-comment", { hasText: "Bobby" }), said = await odd.innerText();
      check("markup in one is only ever words", !(await page.evaluate(() => window.hacked)) && (await all.locator("img, a, iframe").count()) === 0 && /Bold claim: see this list & gnorw/.test(said) && !/[<>*]|https?:/.test(said), said);
      check("and a very long word stays inside", (await all.evaluate((el) => el.scrollWidth - el.clientWidth)) <= 0);
      check("a private member stays unnamed", (await all.innerText()).includes("A Trakt member"));
      await shoot(page, "comments-all");
      await all.getByRole("button", { name: "Show More", exact: true }).last().click();
      await page.waitForTimeout(500);
      check("Show More brings the rest", (await all.locator(".tvt-comment").count()) === 27);
      await all.getByLabel("Sort by").selectOption({ label: "Newest" });
      await page.waitForTimeout(500);
      check("sorting asks Trakt again", asked.some((a) => /comments\/newest/.test(a)));
      await all.getByRole("radio", { name: "TMDB" }).click();
      await page.waitForTimeout(300);
      check("and TMDB's reviews are beside it", /2 reviews/.test(await all.innerText()) && (await all.locator(".tvt-comment").count()) === 2);
      const n = asked.length;
      await page.keyboard.press("Escape"); await page.waitForTimeout(400);
      await box.getByRole("button", { name: "Show All 29 Comments" }).click();
      await page.waitForTimeout(400);
      check("what's been fetched isn't fetched again", asked.length === n, asked.slice(n).join());
      await page.context().close();
    });
    await step("comments on episodes", async () => {
      const asked = [], page = await open("dark", { asked });
      await page.getByText("The Lantern Coast").first().click();
      await page.waitForTimeout(1000);
      const openEpisode = async (name) => { await sheet(page).getByRole("button", { name }).first().click(); await page.waitForTimeout(600); };
      await openEpisode(/Stormglass/);
      const ep = sheet(page);
      await ep.locator(".tvt-comments").scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      check("an episode you haven't seen asks first, and fetches nothing", /comments may give it away/.test(await ep.innerText()) && (await ep.locator(".tvt-comment").count()) === 0 && asked.length === 0, asked.join());
      await shoot(page, "comments-unseen");
      await ep.getByRole("button", { name: "Show Comments" }).click();
      await ep.getByText("Marlon Reid").waitFor();
      check("then it's that episode's, from Trakt", asked.length === 1 && /shows\/example\/seasons\/3\/episodes\/6\/comments\/likes/.test(asked[0]), asked.join());
      check("with spoilers still covered", /Has spoilers/.test(await ep.innerText()) && !(await page.content()).includes("the brother all along"));
      await page.keyboard.press("Escape"); await page.waitForTimeout(400);
      await openEpisode(/Low Water/);
      await sheet(page).locator(".tvt-comments").scrollIntoViewIfNeeded();
      await sheet(page).getByText("Marlon Reid").waitFor();
      check("one you've seen shows them straight away", (await sheet(page).locator(".tvt-comment").count()) === 3);
      await sheet(page).locator(".tvt-comments").evaluate((el) => el.parentElement.scrollIntoView());
      await shoot(page, "comments-episode");
      await page.keyboard.press("Escape"); await page.waitForTimeout(400);
      const box = sheet(page).locator(".tvt-comments");
      await box.scrollIntoViewIfNeeded();
      await box.getByText("Marlon Reid").waitFor();
      check("a show you're part-way through keeps TMDB's reviews covered", /May have spoilers/.test(await box.innerText()) && !(await page.content()).includes("the lamp goes out"));
      await page.context().close();
    });
    await step("comments without Trakt, and when it's down", async () => {
      const asked = [], bare = await open("light", { trakt: "", asked });
      await bare.getByText("The Lantern Coast").first().click();
      await bare.waitForTimeout(1000);
      const box = sheet(bare).locator(".tvt-comments");
      await box.scrollIntoViewIfNeeded();
      await box.locator(".tvt-comment").first().waitFor();
      check("without a Trakt key, titles still have TMDB's", (await box.locator(".tvt-comment").count()) === 2 && asked.every((a) => /themoviedb/.test(a)), asked.join());
      await sheet(bare).getByRole("button", { name: /Low Water/ }).first().click();
      await bare.waitForTimeout(600);
      check("and an episode says what's needed", /come from Trakt/.test(await sheet(bare).innerText()));
      await sheet(bare).getByRole("button", { name: "Set Up Trakt" }).click();
      await bare.waitForTimeout(500);
      check("with a way there", (await sheet(bare).locator("h2").first().innerText()) === "Trakt" && (await sheet(bare).getByLabel("Trakt Client ID").isVisible()));
      await bare.context().close();
      const down = await open("light", { down: true });
      await down.getByText("The Lantern Coast").first().click();
      await down.waitForTimeout(1000);
      const line = sheet(down).locator(".tvt-comments");
      await line.scrollIntoViewIfNeeded();
      await line.getByRole("button", { name: "Try Again" }).waitFor();
      check("when they can't be fetched it says so, and offers to try again", /error 500/.test(await line.innerText()));
      await down.context().close();
      const only = await open("light", { down: true, key: "", noStats: true, list: items.filter((i) => i.kind === "movie") });
      await tab(only, "Profile");
      await only.getByRole("button", { name: /^Watched/ }).last().click();
      await only.getByText("A Quiet Tide").first().click();
      await only.waitForTimeout(1000);
      const alone = sheet(only).locator(".tvt-comments");
      await alone.scrollIntoViewIfNeeded();
      await alone.getByRole("button", { name: "Try Again" }).waitFor();
      check("with only a Trakt key, and Trakt out of reach, there's still a way to try again", /error 503/.test(await alone.innerText()), await alone.innerText());
      await only.context().close();
    });
    await step("the logging sheet", async () => {
      await tab(page, "Watching");
      await page.getByText("Salt & Cedar").first().click();
      await page.waitForTimeout(900);
      await page.locator(".tvt-log-row").click();
      await page.waitForTimeout(400);
      const stars = await sheet(page).getByRole("slider", { name: "Rating" }).boundingBox();
      await page.mouse.click(stars.x + stars.width * 0.79, stars.y + stars.height / 2);
      await sheet(page).getByRole("checkbox", { name: "Favourites" }).click();
      await sheet(page).getByRole("radio", { name: "Watchlist" }).click();
      await page.waitForTimeout(300);
      const it = await saved("show104");
      check("one sheet sets the stars, the lists and the status", it.rating === 4 && it.lists?.join() === "Favourites" && it.status === "watchlist", JSON.stringify([it.rating, it.lists, it.status]));
      await sheet(page).getByRole("radio", { name: "Watching" }).click();
      await sheet(page).getByRole("checkbox", { name: "Favourites" }).click();
      await page.getByRole("button", { name: "Done" }).click();
      await page.waitForTimeout(400);
      check("and the row on the page says so", /Watching/.test(await page.locator(".tvt-log-row").innerText()) && !(await saved("show104")).lists?.length);
      await sheet(page).getByText("Blue Mahoe").first().click();
      await page.waitForTimeout(900);
      await page.locator(".tvt-log-row").click();
      await page.waitForTimeout(400);
      check("a title you haven't got has only its statuses", (await sheet(page).getByRole("slider").count()) === 0);
      await sheet(page).getByRole("radio", { name: /Watchlist/ }).click();
      await page.waitForTimeout(600);
      check("picking one adds it and shows the rest", (await sheet(page).getByRole("slider").count()) === 1 && (await page.evaluate(() => JSON.parse(localStorage.getItem("tvt:v1")).items.some((i) => i.title === "Blue Mahoe" && i.status === "watchlist"))));
      await page.getByRole("button", { name: "Undo" }).click();
      await page.waitForTimeout(300);
      await page.getByRole("button", { name: "Done" }).click();
      await page.waitForTimeout(300);
      await page.getByRole("button", { name: "Close" }).last().click();
      await page.waitForTimeout(400);
    });
    for (const round of [1, 2]) await step(`Bingers import, time ${round}`, async () => {
      await tab(page, "Profile");
      await page.getByRole("button", { name: /^Import/ }).click();
      await page.waitForTimeout(400);
      await page.getByRole("button", { name: /From Bingers/ }).click();
      await page.waitForTimeout(400);
      if (round === 1) await shoot(page, "import-1");
      await page.locator(".tvt-modal input[type=file]").first().setInputFiles({ name: "bingers-export.zip", mimeType: "application/zip", buffer: EXPORT });
      await page.waitForTimeout(1500);
      await shoot(page, `import-read-${round}`);
      if (round === 1) {
        await sheet(page).getByRole("button", { name: /^(Import|Add|Update)/ }).last().click();
        await page.waitForTimeout(1200);
      } else for (let i = 0; i < 2; i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(400); }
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
      await p.getByRole("button", { name: /Sign in to save your list online/ }).last().click();
      await p.waitForTimeout(300);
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
      check("the app shows how many are saved", (await sheet(page).innerText()).includes(`${liveItems().length - BOOKS.length} titles and ${here} watch dates saved online`), (await sheet(page).innerText()).slice(0, 400));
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
    /* Books saved before the app stopped tracking them: out of sight, and
       exactly as they were on the device and online, whatever is done. */
    await step("books saved before", async () => {
      const key = ({ id, title, author, page, pages, rating, status, olKey, finished, updated }) => JSON.stringify([id, title, author, page, pages, rating, status, olKey, finished && Date.parse(finished), Date.parse(updated)]);
      const were = items.filter((i) => i.kind === "book").map(key).sort().join();
      const here = async (p) => (await p.evaluate(() => JSON.parse(localStorage.getItem("tvt:v1")).items.filter((i) => i.kind === "book"))).map(key).sort().join();
      const online = () => liveItems().filter((i) => i.kind === "book").map(key).sort().join();
      check("after all of the above, the books are as they were, here and online", (await here(page)) === were && online() === were, `${await here(page)}\n${online()}\n${were}`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      const said = [];
      for (const t of ["Watching", "Explore", "Profile"]) { await tab(page, t); said.push(await page.locator("body").innerText()); }
      check("no tab, count or screen mentions them", (await page.getByRole("tab").count()) === 3 && !/book/i.test(said.join(" ")) && !BOOKS.some(([t]) => said.join().includes(t)), (said.join(" ").match(/.{30}book.{30}/i) || [""])[0]);
      await page.getByRole("button", { name: "Settings" }).first().click();
      await page.waitForTimeout(400);
      await sheet(page).getByRole("button", { name: /^Backup & Data/ }).last().click();
      await page.waitForTimeout(300);
      await sheet(page).getByRole("button", { name: "Erase Everything" }).click();
      await page.waitForTimeout(400);
      check("erasing says they're kept", (await page.getByRole("alertdialog").innerText()).includes("The 3 books you saved before are kept"));
      await page.getByRole("button", { name: "Erase", exact: true }).click();
      await page.waitForTimeout(3000);
      check("and keeps them, here and online, while the rest goes", (await here(page)) === were && online() === were && liveItems().length === BOOKS.length, String(liveItems().length));
      await page.getByRole("button", { name: "Undo" }).click();
      await page.waitForTimeout(2500);
      check("Undo brings the rest back beside them", online() === were && (await here(page)) === were && liveItems().length === items.length + 1, `${liveItems().length} of ${items.length + 1}`);
      // A phone that opens the new version with books on both sides, and one with none.
      const updated = await open("light"), empty = await open("light", { list: [], history: {} });
      for (const p of [updated, empty]) { await signIn(p); await p.waitForTimeout(1200); }
      check("a phone that updates, and an empty one, end up with every book", (await here(updated)) === were && (await here(empty)) === were && online() === were);
      await updated.context().close(); await empty.context().close();
      // A backup with nothing but books in it, on a phone with only shows.
      const other = await open("light", { list: items.filter((i) => i.kind === "tv") });
      await other.getByRole("button", { name: "Settings" }).first().click();
      await other.waitForTimeout(400);
      await sheet(other).getByRole("button", { name: /^(Your Data|Backup & Data)/ }).last().click();
      await other.waitForTimeout(300);
      await sheet(other).locator("input[type=file]").setInputFiles({ name: "books.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ items: items.filter((i) => i.kind === "book") })) });
      await other.waitForTimeout(600);
      check("a backup of only books puts them back and leaves the shows", (await here(other)) === were && (await other.evaluate(() => JSON.parse(localStorage.getItem("tvt:v1")).items.filter((i) => i.kind === "tv").length)) === items.filter((i) => i.kind === "tv").length, await here(other));
      await other.context().close();
    });
    /* The same library with long names in it, and a show you're caught up with. */
    await step("where things sit", async () => {
      const long = "The Extraordinarily Long and Winding Chronicles of the Lighthouse Keeper's Daughter and Her Seven Unlikely Companions";
      const list = JSON.parse(JSON.stringify(items));
      const show = list.find((i) => i.id === "show101");
      Object.assign(show, { title: long, episode: 6, lists: ["Films to watch with the whole family over the long holidays"] });
      const p = await open("dark", { list });
      const box = async (l) => { const b = await l.boundingBox(); return { l: b.x, r: b.x + b.width, t: b.y, b: b.y + b.height }; };
      const inside = (a, b) => a.l >= b.l - 0.5 && a.r <= b.r + 0.5;
      const line = await box(p.locator(".tvt-key .tvt-key-line").first()), dots = await box(p.locator(".tvt-key-actions").first());
      check("with nothing to tick, ••• is clear of the words over the picture", line.b <= dots.t, JSON.stringify([line, dots]));

      await p.locator(".tvt-key-open").first().click();
      await p.waitForTimeout(1000);
      await sheet(p).evaluate((el) => { el.scrollTop = 900; });
      await p.waitForTimeout(500);
      const bar = await box(p.locator(".tvt-sheet-bar > span")), x = await box(p.getByRole("button", { name: "Close" }).last());
      check("a long title in the bar stops short of the close button", bar.l > 0 && bar.r <= x.l, JSON.stringify([bar, x]));
      await sheet(p).evaluate((el) => { el.scrollTop = 0; });
      await p.locator(".tvt-log-row").click();
      await p.waitForTimeout(500);
      const log = await box(sheet(p));
      check("a long list name doesn't widen the logging sheet", inside(await box(sheet(p).getByRole("slider", { name: "Rating" })), log) && inside(await box(sheet(p).locator(".tvt-chip").first()), log));
      await p.keyboard.press("Escape");
      await p.waitForTimeout(400);
      await p.keyboard.press("Escape");
      await p.waitForTimeout(400);

      await tab(p, "Profile");
      check("nor a long title its tile on Profile", inside(await box(p.locator(".tvt-tile").last()), { l: 0, r: 393 }));
      await shoot(p, "long-names");
      await p.getByRole("button", { name: /^Recent Activity/ }).click();
      await p.waitForTimeout(400);
      check("nor Recent Activity", inside(await box(p.getByRole("radio", { name: "Movies" })), { l: 0, r: 393 }));

      await tab(p, "Explore");
      const tops = () => p.locator("main > .tvt-key, main > .tvt-skel").count();
      const seen = [await tops()];
      for (const name of ["Movies", "Shows", "All"]) { await p.getByRole("radio", { name }).click(); await p.waitForTimeout(500); seen.push(await tops()); }
      check("Explore has one big picture, whichever filter you've tapped", seen.every((n) => n === 1), seen.join());
      await p.context().close();
    });
    await step("a rewatch's place", async () => {
      const list = JSON.parse(JSON.stringify(items));
      list.find((i) => i.id === "show101").rewatch = { season: 1, episode: 3 };
      const p = await open("dark", { list });
      await p.locator(".tvt-key-open").first().click();
      await p.waitForTimeout(1200);
      const shelf = sheet(p).locator("section", { has: p.locator(".is-next") });
      check("the shelf of episodes is the season you're rewatching", /Season 1/.test(await shelf.innerText()) && /Up next · Episode 4/.test(await shelf.innerText()), (await shelf.innerText()).slice(0, 120));
      await p.context().close();
    });
    /* The rest runs with motion off, so nothing is caught half way. */
    await step("with motion on", async () => {
      const p = await open("light", { motion: "no-preference" });
      const cards = () => p.locator(".tvt-shelf").first().locator(".tvt-line-title").allInnerTexts();
      const had = await cards();
      await p.getByRole("button", { name: "Finish Midnight Ferry" }).click();
      await p.waitForTimeout(1500);
      check("a finished show's card goes and the next takes its place", had[1] === "Midnight Ferry" && (await cards()).join() === had.filter((t) => t !== "Midnight Ferry").join(), (await cards()).join());
      await p.locator(".tvt-key-open").first().click();
      await p.waitForTimeout(1500);
      await p.locator(".tvt-log-row").click();
      await p.waitForTimeout(900);
      const stars = await sheet(p).getByRole("slider", { name: "Rating" }).boundingBox();
      await p.mouse.click(stars.x + stars.width * 0.39, stars.y + stars.height / 2);
      const pops = await sheet(p).locator(".tvt-star-pop").count();
      await p.mouse.click(stars.x + stars.width * 0.79, stars.y + stars.height / 2);
      check("only the stars a rating adds pop", pops === 0 && (await sheet(p).locator(".tvt-star-pop").count()) === 2, String(pops));
      await sheet(p).getByRole("button", { name: "One more" }).click();
      await p.waitForTimeout(900);
      check("a count leaves nothing behind", (await sheet(p).locator(".tvt-count-out").count()) === 0 && (await sheet(p).getByRole("group", { name: "Full rewatches" }).innerText()).trim() === "1");
      await p.context().close();
    });
    check("nothing crashed", !errors.length, [...new Set(errors)].slice(0, 5).join(" / "));
  }
  await browser.close();
  server.close();
  console.log(failed ? `${failed} failed` : "All passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
