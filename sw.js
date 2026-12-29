"use strict";

// Offline support. The app's own files are network-first: a deploy shows
// up on the next reload, with no cache version to remember to bump, and
// the cached copy is the fallback when offline or on a crawling signal.
// Change CACHE only to throw the whole cache away.
const CACHE = "tvt-v2";
// TMDB posters and stills you've seen, so they show offline and at once on
// the next launch. Past IMG_MAX the oldest are dropped.
const IMG_CACHE = "tvt-img-v1";
const IMG_MAX = 600;
// TMDB's image server, AniList's (covers and banners for anime) and Open
// Library's book covers.
const IMG_HOSTS = new Set(["image.tmdb.org", "s4.anilist.co", "covers.openlibrary.org"]);

// Precached on install, so the app opens offline after the first visit.
// A file missing from this list is still cached the first time it loads.
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./styles.css",
  "./build/app.js",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
];

// React and the font, at pinned versions. They never change under
// the same name, so they are cache-first. Calls to Neon, TMDB, TVmaze,
// Wikidata, Trakt, AniList and Open Library pass straight through.
const VENDOR = [
  "./vendor/react.production.min.js",
  "./vendor/react-dom.production.min.js",
  "./vendor/figtree.woff2",
];

// Files are cached by address alone: index.html adds ?v= to its scripts so
// a new release never meets an old file in the browser's own cache.
const keyOf = (u) => {
  const url = new URL(u, self.location.href);
  return url.origin + url.pathname;
};

// All or nothing: every file is fetched before any is stored, so a
// connection lost half way leaves the last release's files (and its worker)
// as they were, to try again next time. A pinned file already here stays.
async function precache() {
  const cache = await caches.open(CACHE);
  const have = await Promise.all(VENDOR.map((u) => cache.match(keyOf(u))));
  const urls = [...ASSETS, ...VENDOR.filter((_, i) => !have[i])];
  const files = await Promise.all(
    urls.map(async (u) => {
      const res = await fetch(new Request(u, { cache: "reload" }));
      if (!res.ok) throw new Error(`${u}: ${res.status}`);
      return [keyOf(u), res.status, res.headers, await res.arrayBuffer()];
    }),
  );
  await Promise.all(files.map(([key, status, headers, body]) => cache.put(key, new Response(body, { status, headers }))));
}

// Oldest first: a cache lists its entries in the order they were added.
let trimTimer = 0;
function trimImagesSoon() {
  clearTimeout(trimTimer);
  trimTimer = setTimeout(() => {
    caches.open(IMG_CACHE).then((cache) =>
      cache.keys().then((keys) =>
        Promise.all(keys.slice(0, Math.max(0, keys.length - IMG_MAX)).map((k) => cache.delete(k))),
      ),
    );
  }, 2000);
}

self.addEventListener("install", (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

// Files an older version kept that this one doesn't load (up to 2.3.1, the
// .jsx files and Babel, 4 MB). By now this version's own are all stored.
async function dropOld() {
  const cache = await caches.open(CACHE);
  const want = new Set([...ASSETS, ...VENDOR].map(keyOf));
  await Promise.all((await cache.keys()).filter((r) => !want.has(r.url)).map((r) => cache.delete(r)));
}

// Only this app's own old caches go: other apps on the same address
// (github.io) keep theirs here too.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("tvt-") && k !== CACHE && k !== IMG_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(dropOld)
      .then(() => self.clients.claim()),
  );
});

// On a crawling signal, waiting on the network for every file would leave
// the loading screen up for minutes: after SLOW_MS the cached copy is
// used, and for the next half minute it's used at once, so one launch
// doesn't mix a new file with old ones more than it must.
const SLOW_MS = 4000;
let slowUntil = 0;

function appFile(request) {
  const key = keyOf(request.url);
  // Ask GitHub Pages whether the file changed, rather than trust the
  // browser's own copy (good for 10 minutes), which could mix versions.
  const network = fetch(new Request(request, { cache: "no-cache" })).then((res) => {
    // Only a good response replaces the cached copy.
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
    }
    return res;
  });
  const cached = caches.open(CACHE).then((c) => c.match(key)).then((hit) =>
    hit || (request.mode === "navigate" ? caches.open(CACHE).then((c) => c.match(keyOf("./index.html"))) : undefined));
  let answered = false;
  network.then(() => { answered = true; }, () => { answered = true; });
  const slow = new Promise((resolve) => {
    setTimeout(resolve, Date.now() < slowUntil ? 0 : SLOW_MS);
  }).then(() => cached).then((hit) => {
    // Answered in time: not a slow signal.
    if (!hit || answered) return network;
    slowUntil = Date.now() + 30000;
    return hit;
  });
  return Promise.race([
    network.then((res) => (res.ok ? res : cached.then((hit) => hit || res)), () => cached.then((hit) => hit || Response.error())),
    slow.catch(() => cached.then((hit) => hit || Response.error())),
  ]);
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);

  // TMDB and AniList images: cache-first. Fetched with CORS (TMDB's image server
  // allows it), so the cache holds real responses rather than opaque ones,
  // which count far bigger against storage. If that fails, the image is
  // fetched as the page asked, uncached.
  if (IMG_HOSTS.has(url.hostname)) {
    e.respondWith(
      caches.open(IMG_CACHE).then((cache) =>
        cache.match(e.request.url).then(
          (cached) =>
            cached ||
            fetch(e.request.url, { mode: "cors", credentials: "omit" })
              .then((res) => {
                if (res.ok) cache.put(e.request.url, res.clone()).then(trimImagesSoon).catch(() => {});
                return res;
              })
              .catch(() => fetch(e.request)),
        ),
      ),
    );
    return;
  }

  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL("./", self.location.href).pathname)) return;

  // Pinned scripts and the font: cache-first.
  if (url.pathname.includes("/vendor/")) {
    e.respondWith(
      caches.open(CACHE).then((cache) =>
        cache.match(keyOf(url)).then(
          (cached) =>
            cached ||
            fetch(e.request).then((res) => {
              if (res.ok) cache.put(keyOf(url), res.clone()).catch(() => {});
              return res;
            }),
        ),
      ),
    );
    return;
  }

  e.respondWith(appFile(e.request));
});
