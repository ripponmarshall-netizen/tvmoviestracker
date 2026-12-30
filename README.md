# Nostalgiaa

A small installable web app (PWA) for keeping track of the shows and movies you're **watching**, **want to watch** and have **watched**, and the books you're **reading**. Four tabs along the bottom:

- **Watching**: the show you logged last fills the top of the screen, with its next episode (rolling on to the next season) and a button to tick it; *Up Next*, the others you've logged lately, most recent first, as wide cards you can tick; *Not Started*, shows with no episode ticked yet; *Caught Up*, shows you've seen everything out of; your watchlist, titles like your recent ones, what you've finished lately and *On Hold*, what you haven't watched in a while. Each list folds away under its header, and its **•••** menu acts on all its shows (mark all caught up, move all to Watched or the Watchlist). Every row has a **•••** menu too: tick the next episode, *I'm Caught Up* (jump to the latest episode out), choose the episode you're on, rewatch it, add it to a list, *Stop Watching* (it waits in On Hold whatever airs), move or remove it.
- **Explore**: today's trending titles, one filling the top of the screen at a time (swipe for the next), then shelves of what's popular on TMDB, for shows, movies or both. **Anime** swaps in AniList's shelves (trending, airing this season with each show's next-episode countdown, next season, all-time popular, top rated, films) and searches AniList, in English or Japanese names. A **+** on any search result puts it on your Watchlist without opening it.
- **Books**: what you're *Reading* (the page you're on, out of how many, with a progress bar), *Want to Read* and *Read*, with how many books and pages you've read this year. Search [Open Library](https://openlibrary.org) by title, author or ISBN; **+** puts a book on Want to Read, and one it hasn't got can be added by hand. Tap a book for its sheet: status, your page (with −10/+10/+25/+50 and *I've Finished It*), rating, note, its description and its details to edit. **Import from Goodreads or StoryGraph** brings in either's CSV export.
- **Profile**: your username and picture (the pencil edits them), with a small green tick beside the name once synced (tap it for details), library counts, *Recent Activity* (a drop-down of what you've logged lately, in tabs for shows, movies and books), total watch time split by shows and movies, *Your Lists* (any titles you like, each with a banner made from its posters), activity charts, top genres, awards for milestones, your library's lists (each with search, a sort, a filter, and rows or posters, remembered) and imports from Bingers or a CSV. Settings is the gear at the top of every screen.

The round button beside the tabs is **search**, one tap from anywhere: shows, movies and anime, or, on Books, books.

Tap any title and its page fills the screen: its artwork edge to edge (tap it for the poster) with the title's own logo over it, and the one thing you'd do next, such as ticking the next episode. Close it with the ✕, by pulling down from the top, or by swiping in from the left edge. Below that: what it's about, a row with your status, stars and lists, its rating, dates and runtime, your progress, the season you're on as a shelf of stills, a show's episodes by season (your half stars and a count for each, dates for a whole season, names hidden until you've watched them if you turn that on in Settings), a chart of how its episodes rate, *Where to Watch* (the services with it in your country, from JustWatch) and more like it.

- **Log** (on that row) opens one sheet for logging it: the status, your stars, how many times you've watched it and when, and its lists. Each change saves as you make it.
- **More**, at the foot of the page, unfolds the rest: a show's schedule from TVmaze (your next episode by name, the next to air in your time zone, the latest out, and its days and channel), *On AniList* for anime (score, rank, studio, source, season, the next episode to the minute, tags, and its prequels, sequels and spin-offs, each a tap away), *Did You Know* from Wikidata (awards, box office against budget, what it's based on, who made it, where it was filmed and set, its series), *On Trakt* (Trakt's rating, watchers and plays) and a link to IMDb.

Sign in to sync your list across devices. Pull down on any screen to refresh: it syncs and fetches what's on screen afresh from TMDB. The look is quiet, so the artwork is the colour on the screen: big pictures, dark in both themes so logos and white type read on them, over a neutral page, small type, plain rows split by hairlines, and a sunset accent for where you are, light and dark, with spring animations and sheets you can pull down to close. The loading screen is the logo and the name, and fades to the app the moment it's ready.

Nothing loads from a CDN and there's nothing to install. You edit the `.jsx` files on GitHub (even from a phone), and GitHub does the rest: `.github/workflows/build.yml` checks them, joins them into `build/app.js`, the one script the app loads, saves it to `main` and publishes it, a minute or two after your commit. If a change doesn't compile it stops there and the live app keeps the last script that worked (anything you changed in `index.html` or `styles.css` still goes live, straight away); the **Actions** tab says why. Don't edit `build/app.js` itself: the next build replaces it, and a pull request can leave it alone. The `?v=` on `build/app.js` and `styles.css` in `index.html` is `APP_VERSION` in `app.jsx`; change them in one commit (`check.js` checks) so a release never mixes with the last one's files.

## Run it

1. **Settings → Pages**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`.
2. Open `https://<your-user>.github.io/tvmoviestracker/` in Safari.
3. **Share → Add to Home Screen.** This matters on iPhone: Safari can clear website data that hasn't been used for a while, but a Home Screen app keeps its own storage.

### Title search and posters (TMDB)

1. Make a free account at [themoviedb.org](https://www.themoviedb.org), then **Settings → API** and request a key (personal use).
2. In the app: **Settings → Services → TMDB**, paste the *API Key* (or the longer *API Read Access Token*) and tap **Test**.

Explore, the title sheet's facts, Up Next's season roll-over and the watch-time stats all need the key; without it the app still tracks your list.

### Schedules (TVmaze)

Nothing to set up: [TVmaze](https://www.tvmaze.com/api) is free and needs no key. A show is found by its IMDb or TVDB id (from TMDB's details), else by name and year. Its data is licensed CC BY-SA 4.0, so the title sheet links to TVmaze and **Settings → About** lists it, with TMDB, Neon and the open-source code the app uses.

The key is stored on the device and, once you're signed in, in your profile, so other devices pick it up. It never goes in the repo.

### Where to Watch (JustWatch)

JustWatch has no public API, so the data comes the licensed way: TMDB's `/watch/providers`, which is JustWatch's, in the same request as the title's details (so it needs the TMDB key). **Settings → Country** picks the country; it starts as Jamaica on a phone set to Jamaica's time zone. Where JustWatch lists nothing for your country, the sheet says so and shows the US. Tapping a service opens TMDB's page for the title, which links on to each one.

### Did You Know (Wikidata)

Nothing to set up: [Wikidata](https://www.wikidata.org) is free and needs no key. A title is found by its TMDB id (or IMDb id) with one SPARQL query to `query.wikidata.org`, only when its sheet opens. Money is shown only where Wikidata has it in US dollars. Its data is CC0.

### Anime (AniList)

Nothing to set up for the title sheet or Explore → Anime: [AniList](https://anilist.co)'s GraphQL API (`graphql.anilist.co`) is free, needs no key and answers any origin. A title counts as anime when TMDB has it as Animation in Japanese (`anime` in its details); its AniList entry is found by its Japanese name, then English, of the same type and year. A card opened from AniList is matched to its TMDB title (by its English, romaji or Japanese name against TMDB's name and original name, animated only, within a year), or, for a sequel AniList names "Season 2", its prequel's; that needs the TMDB key, and without one it's tracked as a title typed in. Links both ways are kept on the device (`tvt:anilist:v1`).

**Settings → Services → AniList → Import** brings in a public AniList list by username (needs the TMDB key). AniList has one entry per season or cour; TMDB one show with seasons. Each entry goes to its TMDB show (its own match, else its prequel's), your episodes across the seasons before it on that show are added up, and the total is laid onto TMDB's seasons, so *Season 2, episode 10 of 23* after a 24-episode first season lands on S2 · E10. The furthest entry decides the status: watching, paused or dropped are Watching (old ones fall into On Hold), planning is the Watchlist, completed is Watched only once TMDB has nothing more out. Scores out of 100 become stars; a finished movie's completion date goes into Activity. Specials, OVAs and dropped movies are left out, and the confirm dialog says how many didn't match. It goes through the same merge as a CSV import, with Undo.

### Books (Open Library)

Nothing to set up: [Open Library](https://openlibrary.org/developers/api)'s API is free and needs no key. Search uses `/search.json`, an ISBN it doesn't index falls back to `/isbn/{isbn}.json`, a book's sheet loads its work (`/works/OL…W.json`) for the description, and covers come from `covers.openlibrary.org` by cover id (covers by ISBN are rate-limited; by id they aren't).

Books are items like any other (`kind: "book"`), so they sync, back up and undo the same way; the database needs no change. `App` hands the TV and movie screens, TMDB lookups, the CSV, Trakt and AniList imports, Profile's stats and Activity only shows and movies, so a book never reaches TMDB or counts as watch time.

**Import from Goodreads or StoryGraph** (the Books tab) reads Goodreads' *Export Library* CSV (Exclusive Shelf, My Rating, ISBN13, Date Read, My Review…) or StoryGraph's (Read Status, Star Rating, ISBN/UID, Last Date Read…). read → Read, currently-reading and paused → Reading, to-read and other shelves → Want to Read; did-not-finish is left out. Books you have are matched by ISBN, else title and author, and move forward but never back, gaining a rating, date read, pages or note they lacked. Afterwards books without an Open Library link are looked up there one at a time in the background (by ISBN, else title and author) for a cover and page count; a miss isn't tried again (`tvt:olmiss:v1`). The CSV import under Settings turns a book export away rather than make shows of it.

### Trakt

1. Make a free API app at [trakt.tv → Your API Apps](https://trakt.tv/oauth/applications/new). Redirect URI: `urn:ietf:wg:oauth:2.0:oob`. JavaScript (CORS) origins: your Pages address, e.g. `https://<your-user>.github.io` (without it, the browser is refused).
2. **Settings → Services → Trakt**: paste its *Client ID*. That's enough for *On Trakt* on the title sheet.
3. To bring in your history, paste the *Client Secret* too and tap **Connect Trakt Account**: the app shows a code to enter at trakt.tv/activate. Then **Import from Trakt**.

The import goes through the same merge as a CSV import (below): each show moves to the last episode you watched on Trakt (episodes before a progress reset don't count), with when you watched it, so Up Next and On Hold are right; watched movies go to Watched, your watchlist to the Watchlist, and ratings out of 10 become stars. Nothing goes back a step and Undo puts it all back. The Client ID, secret and sign-in stay on the device (`tvt:trakt:v1`); Trakt's sign-in now lasts a day and renews itself.

### Sign-in and sync (Neon)

Already set up: `cloud.jsx` points at the Neon project *Nostalgiaa (TV Tracker)*, with [`neon/schema.sql`](neon/schema.sql) applied. In the app, **Settings →** your name **→ New Account**, then an email and a password. The list on the phone is uploaded, with every date you've watched something, and the section says how many titles and watch dates are saved online. On another device, sign in with the same email and password.

- **Sign-in** is Neon Auth (email and password; *Forgot password* emails a code). Its session is a cookie from another site, which Safari keeps from **iOS 26.2**; on an older version the app says so and carries on without an account. Sign-in uses a password rather than an emailed link because on iPhone a link opens in Safari, which doesn't share sign-in with the Home Screen app.
- **The data** goes through Neon's Data API. The two URLs at the top of `cloud.jsx` are public endpoints, not secrets; row-level security lets a signed-in person reach only their own rows, and nobody reaches any without signing in.
- **To close sign-ups** once you have your account: Neon Console → the project → Auth → turn off sign-up with email.
- **For a fresh project**: turn on Neon Auth and the Data API, add the site's address to Auth's trusted domains, run `neon/schema.sql` in the SQL Editor, refresh the Data API's schema cache, and put the two URLs in `cloud.jsx`.

## What's in it

| File | What it holds |
| --- | --- |
| `index.html` | Theme applied before first paint, the loading screen, script tags. If a script fails, or can't be fetched, the loading screen says so. |
| `styles.css` | Colour tokens (dark and light), layout tokens (`--page-max`, the side gutters `--pad-l`/`--pad-r`, which clear the notch in landscape and widen on iPad), the responsive grids (`.tvt-stats`, `.tvt-awards`, `.tvt-hero`), the rows (`.tvt-flat`, `.tvt-line`), the font (Figtree), spring easings, and every animation. |
| `components.jsx` | Shared building blocks: `Card`, `SegToggle`, button styles, `ScreenTitle`, `SectionHeader`, `ProgressBar`, `ModalFrame` (sheets and dialogs), `showMenu` (action sheets), `FoldSection` and `useFold` (fold-away sections), `Picker` (a dropdown), `PullToRefresh`, `showToast`, `askConfirm`, `AnimatedRow`, `Collapse`, icons. |
| `tmdb.jsx` | TMDB search, image URLs, title details (cached on the device) with where to watch them (`providersFor`, `setWatchRegion`), the Explore lists, and the episode maths (`nextEpisode`, `episodesWatched`, `airedEpisodes`, `latestAired`). |
| `wikidata.jsx` | Wikidata: the SPARQL query (`wikidataQuery`), the facts it keeps (`compactWikidata`, cached on the device), `useWikidata`, and the title sheet's Did You Know section (`WikidataSection`). |
| `anilist.jsx` | AniList: the request queue (`anilistQuery`, two at a time, waits out a 429), title facts (`useAnilist`, `AnilistSection`), matching both ways (`findAnilistId`, `tmdbAnimeMatch`, `resolveAnilistToTmdb`), Explore's Anime shelves and search (`useAnimeExplore`, `useAnilistSearch`), and the list import (`fetchAnilistLibrary`, `absToSeasonEp`, `AnilistSettings`). |
| `trakt.jsx` | Trakt: settings and device sign-in (`traktDeviceCode`, `traktWaitForSignIn`, token refresh), community stats (`useTraktStats`, `TraktSection`), your history as import records (`fetchTraktLibrary`), and the Settings panel (`TraktSettings`). |
| `tvmaze.jsx` | TVmaze: finding a show (`findTvmazeId`), its next and latest episodes and schedule (cached on the device), episode names (`useTvmaze`), and the title sheet's Schedule section (`AirSection`). |
| `cloud.jsx` | Neon: sign-in (`cloudAuth`), the Data API (`cloudData`), the merge (`mergeRemote`, `pendingRows`, `needsFullPull`), `useCloudSync`, the profile (`useProfileSync`: TMDB key, username, picture, settings), the watch history (`syncWatches`), the dated copies (`CopiesSheet`) and the account panel. |
| `keyart.jsx` | The big pictures: artwork that fades into the page (`KeyArt`), TMDB's posters without writing on them and titles' logos (`useArt`, cached on the device; `TitleName` draws the logo, turned white if it's drawn in black, or the name in type), Watching's opening picture and wide cards (`UpNextHero`, `UpNextCard`), and Explore's (`FeatureRow`, `StillCard`). |
| `detail.jsx` | A title's page (`TitleSheet`): artwork, the facts strip, status tiles, progress (with `EpisodePicker`, the season and episode dropdowns), the poster full screen, more like this, and what folds away under More (`extras`). |
| `logsheet.jsx` | Logging a title: the row on its page (`LogRow`) and the sheet it opens (`LogSheet`). |
| `episodes.jsx` | A show's episodes: the packed per-episode maps (`epGet`, `epSet`, `cleanEpMap`), how many times things were watched (`episodeAgain`, `movieAgain`, `showAgain`), TMDB's seasons (`loadSeasons`, `useSeasons`), and on the title sheet the times watched, the seasons, one episode's sheet and the ratings chart. |
| `lists.jsx` | Your own lists (`allLists`, `withList`), the sheets to pick and edit them, and how each list screen is laid out (`useListView`). |
| `browse.jsx` | The Watching and Explore screens (`watchingGroup` decides Up Next, Not Started, Caught Up or On Hold), and the poster cards and shelves they're built from. |
| `profile.jsx` | The Profile screen: the username (`cleanUsername`, `ProfileSheet`), the profile picture (`avatarFromFile`, `AvatarPicker`), `watchStats`, the `BADGES` list, the library rows. |
| `activity.jsx` | Profile's Activity section: the calendar heatmap and streaks (`activityStats`, which sets aside watches marked in bulk), When You Watch, Coming Up, Your Eras and Your Ratings, and the shared `ColumnChart`. |
| `recent.jsx` | Profile's Recent Activity (`recentActivity`): the watch history by day, titles logged on another device, and books. |
| `watchlog.jsx` | The watch history behind Activity: one dated entry per episode or movie, in IndexedDB on the device (`logWatches`, `logWatchStep`, `useWatchLog`), and how two histories merge (`mergeDates`). |
| `books.jsx` | Books: Open Library search and lookups (`olSearch`, `useOlWork`, `useBookBackfill`), the Books tab (`BooksView`), the book sheet (`BookSheet`, with `PageSection`), book fields (`bookFields`, `bookStatusPatch`), matching (`findBook`) and the Goodreads and StoryGraph import (`bookRecords`, `planBookImport`, `BookImportSheet`). |
| `importcsv.jsx` | CSV import: the parser, column matching (`CSV_HEADS`), merging into the library (`planImport`), matching titles on TMDB afterwards, and the import sheet. |
| `bingers.jsx` | The Bingers import: opening the .zip (`unzipCsv`), its four files as records (`bingersRecords`), and shows TMDB numbers differently (`placeOnTmdb`). |
| `app.jsx` | The data model, routing between tabs, the "•••" menus (`itemMenu`, `bulkMenu`), catching up (`catchUp`), the list screens, add/edit sheet, and the tab bar with search beside it. |
| `settings.jsx` | Settings: its first page and the ones it opens (`SETTINGS_PAGES`), the maker's tag and the credits (`CREDITS`). |
| `neon/schema.sql` | The tables, functions and row-level security for sync. |
| `build.js` | Makes `build/app.js` from the `.jsx` files (`FILES` lists them in order). GitHub runs it; `node build.js` does it by hand. |
| `build/app.js` | Made by `build.js`: what the app loads. Not for editing. |
| `vendor/` | React, ReactDOM and the Figtree font, at pinned versions, and Babel, which only `build.js` and the tests use. |
| `sw.js` | Offline support. The app's own files are network-first, so a deploy shows up on the next reload; offline, or on a signal too slow to answer in 4 seconds, the saved copy opens. TMDB posters are cache-first (the latest 600). |
| `check.js` | Run before each build and in CI: every `.jsx` file is in `FILES`, compiles and declares no name another file does, and the version is the same everywhere. |
| `sync.test.js` | CI test of the sync rules: signing in, or either side losing its copy, never empties a list or loses a watch date. |
| `import.test.js` | CI test of the imports and counts: nothing you have is removed or overwritten, the same file twice changes nothing, rewatches aren't counted twice, and what comes first on Watching. |
| `screens.test.js` | CI test in Safari's engine at an iPhone 15 Pro's size, over a made-up library: opens each screen, runs a Bingers import, and saves pictures of the branch and of `main` to compare (the run's *screens-after* and *screens-before* artifacts). |

## Data

Everything is saved on the device first, in `localStorage` under `tvt:v1`, so the app works offline and signed out. What the app loads from TMDB is kept on the device too, so it opens with it straight away, even offline, and refreshes it in the background:

| Key | What | Refreshed |
| --- | --- | --- |
| `tvt:tmdb:v1` | Details of titles you've looked at (the latest 2,000; synopses only for the ones opened lately) | Shows daily, movies monthly |
| `tvt:lists:v1` | Explore's lists | After half an hour |
| `tvt:recs:v1` | "More like this" for the 60 titles you opened last | With the title's details |
| `tvt:tvmaze:v1` | TVmaze schedules for the 300 shows opened last | After 12 hours, or once the next episode has aired |
| `tvt:wikidata:v1` | Wikidata facts for the 300 titles opened last | After 30 days (a week for one Wikidata hasn't got) |
| `tvt:traktstats:v1` | Trakt's numbers for the 300 titles opened last | After 3 days |
| `tvt:anilist:v1` | AniList facts for the 300 anime opened last, AniList ↔ TMDB links, and Explore's Anime shelves | A day (12 hours while airing); links after 30 days (7 for a miss); shelves after half an hour |
| `tvt:seasons:v1` | The episodes of seasons opened lately, and of the ones Coming Up needs | A day while a season is airing, longer once it's over |
| `tvt-img-v1` (service worker cache) | Posters and stills, TMDB's and AniList's (the latest 600) | Never: TMDB image files don't change |

They're only caches: each is dropped first if storage runs short. Pulling down to refresh fetches the lists and titles on screen, and the shows you're watching, straight away.

**Settings → Your Data** saves a JSON backup of your titles and Activity history (on iPhone it opens the share sheet, so you can use *Save to Files*), and restores one.

### Importing CSV files

**Settings → Your Data → From a CSV File** takes one or more CSV files: your ratings, library, watched history and lists, from a spreadsheet or another tracker's export (Letterboxd, IMDb, Trakt- or TV Time-style). Each file is read by its column names: it needs a *Title* or *Name* column, and uses any of type, year, TMDB or IMDb id (or a TMDB/IMDb URL), rating, status, season and episode, note and date added it finds (`CSV_HEADS` in `importcsv.jsx` lists the names it knows). Comma, semicolon and tab separators all work.

For each file you say what it holds (it guesses from the file name), which decides where titles go when the file has no status column: *Ratings* and *Watched* into Watched, *Library* and *List* into the Watchlist. With *Library*, *List* or *Watched*, a show with episodes watched goes to Watching instead. A watch history with a row per episode (a show column plus season and episode numbers, or an `S02E05`-style code) becomes one show at the furthest episode watched, with the latest watch date as when you last watched it; a file named like `watches.csv` or `history.csv` is read as one. Where an *Episode* column holds names and another holds numbers, the numbers win. Each file shows how many shows it found episode progress for. Under each file the sheet lists the columns it read, and above the Import button where the titles will land, so a status or episode column it didn't recognise shows up before anything changes.

Imports merge: titles already in your library (matched by TMDB id, else by name and year) get the file's rating and progress (and, for a show that had no episode ticked, the file's watch date as when you last watched it), and move further along but never back (Watchlist → Watching → Watched); a show in your Watchlist that the file gives episode progress moves to Watching. So importing a file again, with the right columns, puts titles where they belong. Nothing is removed, and Undo puts everything back. Ratings out of 10 or 100 become stars, to the nearest half; half stars (Letterboxd's) are kept. Afterwards, with a TMDB key, titles without a TMDB id are matched on TMDB (by IMDb id, else by name and year) for posters, runtimes and Up Next; a title it can't match confidently is left as it is. A lost connection is retried; if the match is cut off (the app closed, or the phone slept), titles with a TMDB id but no poster are filled in the next time the app opens.

**Recent Files**: each file you import is kept on the device (IndexedDB `tvt-csv`, the last 8, one per file name, never synced) and listed in the import sheet under *Recent Files*. *Read Again* runs it through the current importer without picking it from Files again, as the role you last imported it as. That brings in anything a newer version of the app reads that an older one didn't (TV Time's episode history, say). Titles the file matches that still have no TMDB link or poster are matched on TMDB again, even when nothing else changes: the button then reads *Update N titles*.

Signed in, each title is also a row in `tvt_items`, with the whole item in a `data` column. Devices sync when you sign in, when the app comes back to the foreground or back online, and a moment after each change, and only what changed is sent either way. They merge title by title, and the newer edit wins (the database checks too, so two devices saving at once can't undo each other). A delete is recorded when you make it (`tvt:graves:v1:…`) and leaves a tombstone row (`deleted = true`) so the other devices drop the title too. A title that's missing from a device *without* a recorded delete (its storage was cleared, say) comes back from the account; it's never taken as a delete. Undo and Restore count as fresh edits, so they win over what they replace. 

**Watch dates** are rows in `tvt_watches`, one per episode or movie, and sync by adding: every date on any device is kept, on all of them. A date goes only when you take it off yourself (or clear *Watch dates*), which is remembered with when, so an old copy on another device can't bring it back. The database does the merging as well (`tvt_merge_dates`, in a trigger), so saving a shorter history can't shrink the one online, and an empty device sends nothing and is filled.

**Dated copies.** A sync also copies mistakes, so once a day while you use the app the database copies the whole account into `tvt_copies` (titles, watch dates, settings): every copy for a week, then one a week for five weeks and one a month for a year, about 25 at most. **Settings →** your name **→ Online Copies** lists them, makes one on demand, and goes back to one: *Add Back What's Missing* only adds, *Go Back to This Copy* makes everything as it was then, after saving how it is now. The database refuses to change a copy, or delete one in its first week.

| Saved in Neon | On the device only |
| --- | --- |
| Shows, movies and books: status, progress, star ratings (episodes too), rewatch counts, notes, your lists, dates added and last watched | Sign-ins for Trakt, and the AniList name |
| Every date you watched an episode or movie | Light or dark, and how you left lists sorted or folded |
| Username, picture, TMDB key, where you watch, spoilers | The last 8 files you imported, and anything that can be fetched again |

```js
{
  id, kind: "tv" | "movie" | "book", title,
  status: "watching" | "watchlist" | "watched",
  season, episode,   // TV only: last episode watched (episode 0 = not started)
  rating,            // 0–5 in half stars, 0 = unrated
  note,
  tmdbId, poster, year, // from TMDB search; null / "" for titles typed in
  added, updated,    // ISO dates; `updated` decides which edit wins a sync
  lastWatched,       // ISO date you last moved it on ("" = never); Up Next vs On Hold
  rewatch,           // { season, episode } while rewatching a show, else null
  rewatches,         // rewatches finished (a show through again, a movie again)
  // Only where there's something in them:
  lists,             // the names of its lists
  stopped,           // true for a show you've given up on
  epStars, epAgain   // per season, a character an episode: { "2": "0098" } (episodes.jsx)
}
// A book (kind: "book") has the same status values, shown as Reading,
// Want to Read and Read, and also:
{
  author, page,      // the last page read (0 = not started)
  pages,             // total pages (0 = not known); an ebook can use 100 for percent
  olKey, cover,      // Open Library work ("/works/OL…W") and cover id; "" / null when typed in
  isbn, finished     // ISO date it moved to Read, for "read this year"
}
```

### Importing from Bingers

**Profile → Import from Bingers** (also in Settings → Your Data) takes the .zip Bingers exports, as it is. It's opened on the device; nothing is uploaded. Its four files (`library.csv`, `watches.csv`, `ratings.csv`, `lists.csv`) bring:

- **History**: every episode and movie with its first and last watch dates, for Activity, and each show's progress.
- **Rewatches**: its *plays* become counts on each episode and movie. A show whose every episode was seen again counts as a full rewatch, and one whose first episodes were is a rewatch under way.
- **Ratings**: movies, shows and single episodes, in half stars. Yours stay where the two differ.
- **Statuses**: watching and following are Watching once an episode is watched, for later is Watchlist, stopped is On Hold. **Favourites and lists** become lists here.

It merges like a CSV: matched by TMDB id, else name and year; progress and statuses only move forward; counts take the larger, never the sum. So a file read twice changes nothing. Bingers numbers episodes as TheTVDB does; where TMDB splits a show's seasons differently, the place is counted across instead. Favourite characters and moods aren't kept. If Bingers renames a column, `bingers.jsx` says at the top what it expects.

### Activity (Profile)

A title only keeps when you last watched it, so Activity has its own history (`watchlog.jsx`): one entry per episode or movie with when you watched it, kept on the device (IndexedDB `tvt-log`) and, signed in, in your account (above). It fills from a CSV whose date column says when you watched (`watched_at`, `last_watched_at`, *Watched Date* and the like; an *added* or *rated* date doesn't count), such as TV Time's `watches.csv` or a Letterboxd diary, and from episodes you tick and movies you mark watched in the app. A date already logged isn't added again, so reading a file twice doesn't double it. Bulk moves from a section's ••• menu and *I'm Caught Up* aren't logged.

- **Calendar**: a heatmap of the last 26 weeks (‹ › for earlier), one cell a day, shaded by quartile of your busy days; tap a day for what you watched. Under it your busiest day, and above it your current and longest streaks.
- **When You Watch**: by day of the week or hour of the day.
- **Hall of Fame**: your biggest binge, most rewatched title and longest show, and the sort of viewer your habits make you.
- **Coming Up**: a month calendar of the episodes still to air of each show you're watching (ones out the same day are one line) and release dates of titles on your lists, from TMDB's cached details; tap a day for the titles.
- **Your Eras**: the decades your shows and movies come from (not the Watchlist), stacked.
- **Your Ratings**: how your stars spread, with your average.

**Rewatches.** Each entry holds every time you watched it, so a rewatch is a second date, not a replacement. From a CSV, a first-watched date beside the last (TV Time's `first_watched_at`) logs both. The count can be higher than the dates: an episode's is in `epAgain`, a movie's or a whole show's in `rewatches`, and both sync, unlike the history. What's shown is the largest of the three, never their sum. In the app:

- **Rewatch from the Start** (a show's ••• menu, once it has progress or is in Watched) puts it in Up Next as *Rewatching*, on its own counter (`rewatch` on the item). Each tick logs that episode again; your progress doesn't move. It ends after the last episode out (a show in Watched) or the one you'd got to, adding one to `rewatches`. **Stop Rewatching** ends it early.
- **Watched It Again** (a watched movie's ••• menu or sheet, or *Watched Again* on an episode's) logs another viewing today, with Undo.
- **− and +** beside a count, on the logging sheet or an episode's, are for rewatches from before the app.

A tick on an episode already logged in the last 6 hours (`CORRECTION_MIN`) moves that date rather than adding a rewatch, so tick, undo, tick doesn't count twice. Rewatched episodes and movies add to Watch Time (at their runtime) and show on Activity's *Rewatches* tile.

Days and hours are local to the device. Watches three or more in a row under 3 minutes apart (`BULK_GAP_MIN`) count as marked in bulk, as when a tracker stamps a whole show watched the moment you mark it, and are left out of the calendar, streaks and times (the Calendar says how many). Shows and movies use `--chart-tv` and `--chart-movie`, which differ from `--tv`/`--movie` on dark so the two stay apart for colour-blind eyes.

### Up Next, Not Started, Caught Up and On Hold

A show in Watching still at S1 · E0 goes in *Not Started*: no episode is ticked yet (an import that only had a show's name, not its progress, lands here). A show where TMDB has no aired episode after yours is *Caught Up*. What you've logged in the last 30 days (`RECENT_DAYS` in `browse.jsx`) is in *Up Next* whether or not you're caught up, most recently logged first, and so is a show with a new episode out in that time that you haven't seen; otherwise it's *On Hold*. After a quiet month Up Next is filled from On Hold to at least six (`UP_NEXT_MIN`) with the shows you logged last. Adding a show, or an import or sync touching it, doesn't move it up: only logging does. A show you've stopped stays in On Hold until you tick an episode. Not Started lists the shows on air most lately first, Caught Up the next episode soonest.

*I'm Caught Up* (a row's ••• menu, the title sheet, or a section's ••• for all of it) sets a show to its latest episode out, per TMDB; a show that has ended goes to Watched. It needs the show linked to TMDB and a TMDB key. A CSV status of "Up to date" or "Caught up" does the same once the import's titles are linked. `lastWatched` is set when an edit moves a title on: an episode ticked or stepped forward, or the title moved into Watching. Ratings, notes, imports of a backup and sync leave it alone. Titles saved before v1.5 count their last edit. A CSV watch history sets it from the latest date in the file.

The profile picture is cropped square and shrunk to 256px on the device, then kept as a small JPEG (about 30 KB) in `tvt:v1` and, signed in, in the `avatar` column of `tvt_profiles`. Profile settings sync by a three-way merge against what each device last agreed with the server, so clearing one (the picture or the TMDB key) on one device clears it on the others. Where you watch and the spoilers choice go the same way, in `tvt_settings`.

### How watch time is counted

A watched movie counts its TMDB runtime. A show counts the episodes up to your progress (season and episode), never more than TMDB says have aired, or every aired episode once it's in Watched, times its typical episode length. Watchlist titles, and shows in Not Started, count for nothing, and the "across N titles" line counts only titles with time watched. Rewatches count on top: the viewings beyond the first in the watch history, or the title's own count (`rewatches`, plus a rewatch under way), whichever is more, so a rewatch of something whose first watch was never logged (imported without dates, or marked caught up) still counts, and nothing counts twice. Titles without a TMDB runtime (typed in by hand, or missing on TMDB) are estimated at 45 minutes an episode or 1h 50m a movie, and Profile says how many are. Each title's time goes to its first genre for *Top Genres*.

## Layout and type

The app is drawn for iPhone first and widens on iPad: the reading column is 640px on a phone, 780px from 700px wide and 880px from 1100px, with 24px gutters on iPad. Stats go from two across to four, awards from four to eight, and Up Next's big card from 16:10 to 21:9 (3:1 on a phone in landscape). The gutters are `max(gutter, safe-area inset)`, so in landscape nothing sits under the notch or Dynamic Island. Text is Figtree (served from `vendor/`), with San Francisco standing in until it loads. Screen titles are 26px, section titles 16.5px, rows 14.5px and notes 12px; weight, not size, does the ranking. Text fields stay at 16px, or iOS zooms in on them.

The footer of Profile and **Settings → About** carry the maker's tag (`MAKER_TAG` in `app.jsx`, drawn by `MakerTag` in `settings.jsx`).

## Adding features

- **A new "•••" action**: add an entry to the `actions` in `itemMenu` (one title) or `bulkMenu` (a Watching section) in `app.jsx`.
- **A new field** (e.g. platform): give it a default in `normaliseItem`, then add an input to `ItemSheet`. Old saved data, backups and synced rows pick up the default automatically; the database needs no change.
- **A new status** (e.g. *Dropped*): add an entry to `STATUSES`. That gives it a list screen (Profile → Library), a status tile on the logging sheet and a place in the edit sheet.
- **A new tab**: add it to `TABS` in `app.jsx` and a branch where `App` picks the screen.
- **A new award**: add an entry to `BADGES` in `profile.jsx`, with the stat it reads (`of`) and its `goal`.
- **A new data source or library**: credit it in `CREDITS` or `OPEN_SOURCE` in `settings.jsx`.
- **Another Wikidata fact**: add `["key", "P-number"]` to `WD_FACTS` in `wikidata.jsx` and a line for it in `wikidataFacts`.
- **Another country for Where to Watch**: add its code to `REGIONS` in `app.jsx`.
- **A new Explore shelf**: add a row to `EXPLORE` in `browse.jsx` with any TMDB list path (e.g. `/discover/tv?with_networks=213`).
- **A CSV column the import doesn't know**: add its header (lower-case, letters and digits only) to the right field in `CSV_HEADS` in `importcsv.jsx`.
- **A new one-tap button on a row**: add a case to `quickAction`. If it moves the title to another tab, the row folds away and an Undo toast appears automatically.
- **A new file**: add it to `FILES` in `build.js`, before `app.jsx` (the check fails if you forget). Files share one global scope, so give hooks unique names, as `components.jsx` does (`useStateC`); CI fails if two files declare the same top-level name.
- **More from TMDB** (cast, where to stream): `tmdbGet` in `tmdb.jsx` calls any endpoint, and each linked title has its `tmdbId`. For something on the title sheet, add it to `compactDetails` (and to the `append_to_response` in `loadDetails` if it's a sub-request).
- **A setting**: a row in a `SettingsCard` on the first page if it's one control; else a page in `SETTINGS_PAGES` with a `SettingsLink` to it.
- **A profile setting that follows you**: add a column to `tvt_profiles` (an `alter table … add column if not exists` in `schema.sql`) and one `useProfileField(userId, "column", value, setValue)` call in `App`.

## Motion cheatsheet

| Class / helper | Effect |
| --- | --- |
| `FoldSection` / `useFold` | A section that folds away under its header, with a turning chevron; remembered on the device (`tvt:fold:v1`). |
| `.tvt-view > *` | Blocks on a screen rise in one after another (key the screen to replay it). |
| `.tvt-view.tvt-push` | The same, sliding in from the right (a list pushed over a tab). |
| `.tvt-shelf` | A row of cards that scrolls sideways, edge to edge, snapping card by card. |
| `AnimatedRow` + `useFoldAway` | List rows cascade in; removed, a row fades and then its gap closes. |
| `.tvt-screen` (`--enter-x`) | Switching tabs, the new screen drifts in from the side its tab is on. |
| `useLongPress` + `.tvt-hold` | Press and hold a row for its ••• menu, sinking as it's held. |
| `.tvt-tick` | A ring pulses out of Up Next's tick as it's pressed. |
| `.tvt-skel` | Loading placeholders with a sheen sweeping across. |
| `.tvt-pop` (keyed by value) | A badge pops when it changes. |
| `Count` | A number crosses over to the next, up when there are more and down when fewer. |
| `.tvt-swap` (keyed by the words) | A line that changes with a tick comes up into place. |
| `.tvt-star-pop` | The stars a new rating adds pop one after another. |
| `TickMark` | A round tick that draws itself on, and off. |
| `useJustLoaded` + `.is-fresh` | Cards fade in where their placeholders were. |
| `ModalFrame sheet` | Bottom sheet that springs up and can be flung down to close. |
| `ModalFrame full` | A page that fills the screen: pull it down, or swipe in from the left edge, to close it (or go back one, with `onBack`). |
| `--ease-bouncy / snappy / soft / wobbly` | Spring curves for your own transitions. |
| `--ease-calm` | No bounce: words, numbers and gaps. |

`Count`, `.tvt-swap`, the stars, the ticks, the list chips, the loading fade and the rows leaving are adapted from the free motions at [transitions.dev](https://transitions.dev).

The OS *Reduce Motion* setting turns all of it off.
