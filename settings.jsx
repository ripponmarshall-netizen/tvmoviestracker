/* settings.jsx — Settings, laid out as iOS does it: one short page of rows,
   each a control you change right there or a way into a page of its own
   (SETTINGS_PAGES). Nothing unfolds. Also the maker's tag and the credits. */
const { useState: useStateSt, useRef: useRefSt, useLayoutEffect: useLayoutSt } = React;

/* Every page under the first, and the one Back returns to. openSettings(id)
   in app.jsx goes straight to one. */
const SETTINGS_PAGES = {
  you: { title: "Account & Sync", up: "" },
  services: { title: "Services", up: "" },
  tmdb: { title: "TMDB", up: "services" },
  trakt: { title: "Trakt", up: "services" },
  anilist: { title: "AniList", up: "services" },
  import: { title: "Import", up: "" },
  data: { title: "Backup & Data", up: "" },
  about: { title: "About", up: "" },
};

function SettingsSheet({ at, theme, setTheme, tmdbKey, keyText, setKeyText, region, setRegion, avatar, username, onEditProfile, session, sync, items, books, onBackup, getItems, onImport, onBooks, onImportCsv, onImportBingers, onImportPlan, spoilers, setSpoilers, onReset, onErase, onRestoreCopy, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  // The pages gone through to this one; Back returns to the last of them.
  const [trail, setTrail] = useStateSt([SETTINGS_PAGES[at] ? at : ""]);
  const page = trail[trail.length - 1];
  const before = trail.length > 1 ? trail[trail.length - 2] : SETTINGS_PAGES[page]?.up;
  // Which way the page slides in: on from the right, back from the left.
  const [way, setWay] = useStateSt("");
  const go = (id) => { setWay("tvt-push"); setTrail([...trail, id]); };
  const back = () => { setWay("is-back"); setTrail(trail.length > 1 ? trail.slice(0, -1) : [before]); };
  useLayoutSt(() => { if (ref.current) ref.current.scrollTop = 0; }, [page]);
  const fileRef = useRefSt(null);
  const [testing, setTesting] = useStateSt(false);
  const signedIn = !!session;
  const email = session?.user?.email || "";
  const trakt = useTraktSettings();
  const ani = useAnilistConf();
  const note = { fontSize: 12.5, color: "var(--ink-dim)", lineHeight: 1.5 };

  const testKey = () => {
    setTesting(true);
    testTmdbKey(tmdbKey)
      .then(() => showToast("TMDB key works"))
      .catch((e) => showToast(e.message))
      .finally(() => setTesting(false));
  };

  const importJson = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so choosing the same file again still fires
    if (!file) return;
    let list, log;
    try {
      const parsed = JSON.parse(await file.text());
      const raw = Array.isArray(parsed) ? parsed : parsed?.items;
      if (!Array.isArray(raw)) throw new Error("no items");
      list = cleanList(raw);
      log = parsed.watchLog;
      // An empty file is never what you meant to restore.
      if (!list.length && !Object.keys(log || {}).length) throw new Error("no items");
    } catch {
      showToast("That file isn't a Nostalgiaa backup");
      return;
    }
    // Only the Activity history in it: that's added, and your list stays.
    if (!list.length) { mergeWatchLog(log); showToast("Activity history restored"); return; }
    const shows = list.filter((i) => !isBook(i)).length;
    // Only books: they go back with the rest that are kept, and your list stays.
    if (!shows) { onBooks(list); mergeWatchLog(log); showToast(`${list.length === 1 ? "The book" : `The ${plural(list.length, "book")}`} in it ${list.length === 1 ? "is" : "are"} kept, out of sight. Your list hasn't changed`); return; }
    const ok = await askConfirm({
      title: `Replace your list with ${plural(shows, "title")}?`,
      body: `Your current ${plural(items.length, "title")} will be swapped for the backup's. You can undo straight after.`,
      confirmLabel: "Replace",
      danger: true,
    });
    if (ok) { onImport(list); mergeWatchLog(log); close(); }
  };

  const RESETS = [
    { v: "ratings", l: "Your ratings", what: "Every star you've given, titles and episodes" },
    { v: "rewatches", l: "Rewatch counts", what: "How many times you've watched things, and rewatches under way" },
    { v: "history", l: "Watch dates", what: "Every date you watched something, which Activity is made from" },
    { v: "lists", l: "Your lists", what: "The lists; their titles stay" },
    { v: "shows", l: "All shows", what: "Every show, with its progress" },
    { v: "movies", l: "All movies", what: "Every movie" },
  ];
  const [part, setPart] = useStateSt("ratings");
  const clearPart = async () => {
    const r = RESETS.find((x) => x.v === part);
    const ok = await askConfirm({ title: `Clear ${r.l.toLowerCase()}?`, body: `${r.what} will be cleared${signedIn ? ", here and in your account" : ""}. The rest stays. You can undo straight after.`, confirmLabel: "Clear", danger: true });
    if (ok) { onReset(part); close(); }
  };

  const erase = async () => {
    const ok = await askConfirm({
      title: "Erase everything?",
      body: `All ${plural(items.length, "title")} will be removed from this device${signedIn ? " and your account" : ""}.${books ? ` The ${plural(books, "book")} you saved before ${books === 1 ? "is" : "are"} kept, out of sight.` : ""} You can undo straight after.`,
      confirmLabel: "Erase",
      danger: true,
    });
    if (ok) { onErase(); close(); }
  };

  const aniName = String(ani.user || "").trim().replace(/^@/, "");
  const about = SETTINGS_PAGES[page];

  const pages = {
    "": () => (
      <>
        <SettingsCard>
          <button type="button" className="tvt-wide-btn tvt-set-row" onClick={() => go("you")} style={{ minHeight: 76 }}>
            <Avatar src={avatar} name={username} email={email} size={50} />
            <span className="tvt-set-name">
              <span style={{ display: "block", fontSize: 16.5, fontWeight: 600, letterSpacing: "-0.018em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{username || email || "Your profile"}</span>
              {cloudOn && <span className="tvt-line-sub" style={signedIn && sync.status.state !== "error" ? undefined : { color: signedIn ? "var(--danger)" : "var(--accent)" }}>{signedIn ? syncLabel(sync.status) : "Sign in to save your list online"}</span>}
            </span>
            <ChevronIcon size={13} />
          </button>
        </SettingsCard>

        <SettingsRows settings={{ theme, setTheme, spoilers, setSpoilers, region, setRegion, tmdbKey, titles: items.length, onOpen: go }} />

        {/* TMDB's terms ask apps using its API to say this where it can be seen. */}
        <div style={{ fontSize: 11, color: "var(--ink-faint)", margin: "2px auto 0", lineHeight: 1.45, textAlign: "center", maxWidth: 340 }}>
          This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming data from JustWatch. Schedules from TVmaze, under CC BY-SA 4.0. Facts from Wikidata (CC0). Anime data from AniList.
        </div>
      </>
    ),

    you: () => (
      <>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", marginBottom: 22 }}>
          <Avatar src={avatar} name={username} email={email} size={84} />
          <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: "-0.022em", marginTop: 12, maxWidth: "100%", overflowWrap: "anywhere" }}>{username || "No username yet"}</div>
          {email && <div style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: 2, maxWidth: "100%", overflowWrap: "anywhere" }}>{email}</div>}
          <button type="button" onClick={onEditProfile} style={{ ...ghostBtn(), marginTop: 12 }}>Edit Profile</button>
        </div>
        {cloudOn && (
          <SettingsCard padded>
            <AccountSection key={session ? "in" : "out"} session={session} sync={sync} count={items.length} books={books} onBackup={onBackup} onRestore={onRestoreCopy} />
          </SettingsCard>
        )}
      </>
    ),

    services: () => (
      <SettingsCard note="TMDB is what search, posters and Explore run on. The other two are optional.">
        <SettingsLink title="TMDB" value={tmdbKey ? "Key added" : "No key yet"} alert={!tmdbKey} onClick={() => go("tmdb")} />
        <SettingsLink title="Trakt" value={trakt.token?.access ? "Connected" : trakt.id ? "Client ID added" : "Not set up"} onClick={() => go("trakt")} />
        <SettingsLink title="AniList" value={aniName ? `@${aniName}` : "Not set up"} onClick={() => go("anilist")} />
      </SettingsCard>
    ),

    tmdb: () => (
      <SettingsCard padded>
        <div style={{ ...note, marginBottom: 12 }}>
          A free key brings in search, posters, episode lists and Explore. Get one at{" "}
          <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>themoviedb.org → Settings → API</a>, then paste it here.
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <input id="tvt-tmdb" aria-label="TMDB API key" value={keyText} onChange={(e) => setKeyText(e.target.value.trim())} placeholder="API key or read access token"
            autoComplete="off" autoCapitalize="off" spellCheck={false} style={{ ...fieldStyle(), flex: 1, minWidth: 0 }} />
          <button type="button" onClick={testKey} disabled={!tmdbKey || testing} style={{ ...ghostBtn(), opacity: tmdbKey ? 1 : 0.4 }}>{testing ? "Testing…" : "Test"}</button>
        </div>
        {keyText && !tmdbKey && <div style={{ fontSize: 12.5, color: "var(--danger)", marginTop: 8, lineHeight: 1.4 }}>That isn't a whole key yet. An API key is 32 characters, 0–9 and a–f; the longer read access token starts with eyJ.</div>}
      </SettingsCard>
    ),
    trakt: () => <SettingsCard padded><TraktSettings getItems={getItems} onImport={(plan) => { onImportPlan(plan); close(); }} /></SettingsCard>,
    anilist: () => <SettingsCard padded><AnilistSettings getItems={getItems} tmdbKey={tmdbKey} onImport={(plan) => { onImportPlan(plan); close(); }} /></SettingsCard>,

    import: () => (
      <SettingsCard note="Nothing is removed by an import, and you can bring in the same file twice.">
        <SettingsLink icon={<ArchiveIcon size={22} />} title="From Bingers" sub="Its export .zip, with rewatches and episode stars" onClick={onImportBingers} />
        <SettingsLink icon={<UploadIcon size={22} />} title="From a CSV File" sub="From another tracker or a spreadsheet" onClick={onImportCsv} />
        <SettingsLink icon={<CheckCircleIcon size={22} />} title="From Trakt" sub="Your history, watchlist and ratings" onClick={() => go("trakt")} />
        <SettingsLink icon={<AnimeIcon size={22} />} title="From AniList" sub="Your anime list" onClick={() => go("anilist")} />
      </SettingsCard>
    ),

    data: () => (
      <>
        <SettingsCard title="Backup" note={signedIn
          ? "Your account keeps your titles and watch dates, with dated copies. A backup file is still worth saving now and then."
          : "Your list is only on this device, and Safari can clear a site's data. Save a backup now and then."}>
          <SettingsLink title="Save a Backup" icon={<ArchiveIcon size={18} />} plain onClick={onBackup} />
          <SettingsLink title="Restore a Backup" icon={<UploadIcon size={18} />} plain onClick={() => fileRef.current?.click()} />
        </SettingsCard>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={importJson} hidden />
        <SettingsCard title="Clear" padded note={`Clearing${signedIn ? " happens here and in your account, and" : ""} asks first, and you can undo it straight after. Your settings stay.`}>
          <div style={{ display: "flex", gap: 8 }}>
            <Picker label="One part" value={part} options={RESETS} onChange={setPart} style={{ flex: 1, background: "var(--bg-1)" }} />
            <button type="button" onClick={clearPart} style={{ ...ghostBtn(), alignSelf: "center", color: "var(--danger)" }}>Clear</button>
          </div>
          <button type="button" onClick={erase} disabled={!items.length} style={{ ...wideBtn(), marginTop: 10, color: "var(--danger)", opacity: items.length ? 1 : 0.4 }}>Erase Everything</button>
        </SettingsCard>
      </>
    ),

    about: () => (
      <>
        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <img src="icon.svg" alt="" width="64" height="64" style={{ display: "block", margin: "0 auto 10px", borderRadius: 15 }} />
          <div className="tvt-wordmark" style={{ fontSize: 20 }}>{APP_NAME}</div>
          <div className="mono" style={{ fontSize: 12.5, color: "var(--ink-dim)", marginTop: 3 }}>Version {APP_VERSION}</div>
          <div style={{ ...note, maxWidth: 320, margin: "12px auto 14px" }}>
            Track the shows and movies you're watching, want to watch and have watched, with Up Next, your watch time and activity,
            synced across your iPhone and iPad.
          </div>
          <MakerTag />
        </div>
        <SettingsCard title="Credits" padded><Credits /></SettingsCard>
      </>
    ),
  };

  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} label="Settings">
      <div className="tvt-set-head">
        {about && (
          <button type="button" onClick={back} aria-label={`Back to ${SETTINGS_PAGES[before]?.title || "Settings"}`} style={{ ...iconBtn(36), color: "var(--ink-dim)" }}><ChevronIcon dir="left" size={16} /></button>
        )}
        <h2 key={page}>{about ? about.title : "Settings"}</h2>
        <button type="button" onClick={close} style={{ ...iconBtn(36), color: "var(--ink-dim)" }} aria-label="Close"><XIcon size={11} /></button>
      </div>
      {/* Keyed, so each page slides in; as tall as the first, so the sheet
          doesn't jump. */}
      <div key={page} className={"tvt-set-page " + way}>{pages[page]()}</div>
    </ModalFrame>
  );
}

/* A card of rows, with an optional heading over it and a line under it.
   `padded` for a card that holds controls rather than rows. */
function SettingsCard({ title, note, padded, children }) {
  return (
    <section style={{ marginBottom: 20 }}>
      {title && <div className="tvt-settings-label">{title}</div>}
      <div className="tvt-settings-card" style={padded ? { padding: 14 } : undefined}>{children}</div>
      {note && <div className="tvt-set-note">{note}</div>}
    </section>
  );
}
/* A row that opens a page; or, `plain`, one that does something at once.
   `sub` is a line under its name. */
function SettingsLink({ title, sub, value, icon, alert, plain, onClick }) {
  return (
    <button type="button" className="tvt-wide-btn tvt-set-row" onClick={onClick}>
      {!plain && icon && <span aria-hidden className="tvt-set-icon">{icon}</span>}
      <span className="tvt-set-name">{title}{sub && <span className="tvt-line-sub">{sub}</span>}</span>
      {value && <span className="tvt-set-value" style={alert ? { color: "var(--accent)", fontWeight: 600 } : undefined}>{value}</span>}
      {plain ? <span aria-hidden style={{ display: "inline-flex", color: "var(--ink-dim)" }}>{icon}</span> : <ChevronIcon size={13} />}
    </button>
  );
}

/* Settings, what you'd reach for most first: the same rows on Profile
   (`withAccount`, plain on the page) and at the top of the Settings sheet
   (in a card, under your picture). `onOpen` opens one of SETTINGS_PAGES. */
function SettingsRows({ settings, withAccount }) {
  const { theme, setTheme, spoilers, setSpoilers, region, setRegion, tmdbKey, titles, session, sync, onOpen } = settings;
  const id = withAccount ? "tvt-me-spoilers" : "tvt-set-spoilers";
  const regionOpts = [...new Set([region, ...REGIONS])].map((c) => ({ v: c, l: regionName(c) }));
  const bad = session && sync.status.state === "error";
  const rows = (
    <>
      {withAccount && cloudOn && <SettingsLink icon={<PersonIcon size={22} />} title="Account & Sync" value={session ? syncLabel(sync.status) : "Sign in"} alert={!session || bad} onClick={() => onOpen("you")} />}
      <div className="tvt-set-row">
        <span aria-hidden className="tvt-set-icon"><EyeOffIcon size={22} /></span>
        <span className="tvt-set-name" id={id}>Hide Spoilers<span className="tvt-line-sub">In episodes you haven't watched</span></span>
        <Switch on={spoilers === "hide"} onChange={(on) => setSpoilers(on ? "hide" : "show")} labelledBy={id} />
      </div>
      <div className="tvt-set-row">
        <span aria-hidden className="tvt-set-icon"><PaletteIcon size={22} /></span>
        <span className="tvt-set-name">Appearance</span>
        <SegToggle small options={THEMES} value={theme} onChange={setTheme} label="Appearance" />
      </div>
      <SettingsLink icon={<KeyIcon size={22} />} title="Services" value={tmdbKey ? "TMDB, Trakt, AniList" : "Add a TMDB key"} alert={!tmdbKey} onClick={() => onOpen(tmdbKey ? "services" : "tmdb")} />
      <SettingsLink icon={<UploadIcon size={22} />} title="Import" value="Bingers, CSV" onClick={() => onOpen("import")} />
      <SettingsLink icon={<ArchiveIcon size={22} />} title="Backup & Data" value={plural(titles, "title")} onClick={() => onOpen("data")} />
      <label className="tvt-set-row tvt-picker">
        <span aria-hidden className="tvt-set-icon"><GlobeIcon size={22} /></span>
        <span className="tvt-set-name">Country<span className="tvt-line-sub">For Where to Watch</span></span>
        <span className="tvt-set-value">{regionName(region)}</span>
        <ChevronIcon dir="down" size={13} />
        <select value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Country" className="tvt-set-select">
          {regionOpts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
        </select>
      </label>
      <SettingsLink icon={<InfoIcon size={22} />} title="About" onClick={() => onOpen("about")} />
    </>
  );
  return withAccount ? <div className="tvt-rows">{rows}</div> : <SettingsCard>{rows}</SettingsCard>;
}
/* An iOS switch. */
function Switch({ on, onChange, labelledBy }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-labelledby={labelledBy} className={"tvt-switch" + (on ? " is-on" : "")} onClick={() => onChange(!on)}><span /></button>
  );
}

/* The maker's tag: a small caption over a quiet pill with the name. */
function MakerTag() {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
      <span style={{ fontSize: 10, fontWeight: 500, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--ink-faint)" }}>Crafted by</span>
      <span className="tvt-maker">
        <span aria-hidden className="tvt-maker-dot" />
        {MAKER_TAG}
      </span>
    </div>
  );
}

/* Where the app's data, services and code come from, with the notices
   and licences each one asks for. Add a row to CREDITS for anything new. */
const CREDITS = [
  {
    name: "TMDB", href: "https://www.themoviedb.org",
    what: "Titles, posters, artwork, ratings, reviews, runtimes, episode counts, recommendations and Explore.",
    terms: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
    links: [["API terms", "https://www.themoviedb.org/api-terms-of-use"]],
  },
  {
    name: "AniList", href: "https://anilist.co",
    what: "Anime: scores, ranks, studios, seasons, exact airing times, related titles, Explore's Anime shelves and search, and importing your AniList list.",
    terms: "Uses the free AniList API. Not affiliated with or endorsed by AniList.",
    links: [["API", "https://docs.anilist.co"], ["Terms", "https://anilist.co/terms"]],
  },
  {
    name: "TVmaze", href: "https://www.tvmaze.com",
    what: "Air times, episode names and synopses, and schedules on the title sheet.",
    terms: "TVmaze data is licensed under CC BY-SA 4.0.",
    links: [["Licence", "https://creativecommons.org/licenses/by-sa/4.0/"], ["API", "https://www.tvmaze.com/api"]],
  },
  {
    name: "JustWatch", href: "https://www.justwatch.com",
    what: "Where to watch each title in your country, through TMDB's streaming data.",
    terms: "Streaming data from JustWatch. JustWatch has no public API; TMDB licenses its data.",
  },
  {
    name: "Wikidata", href: "https://www.wikidata.org",
    what: "Did You Know: awards, box office and budget, what it's based on, who made it, where it was filmed and set, and its series.",
    terms: "Wikidata's data is in the public domain (CC0).",
    links: [["Licence", "https://creativecommons.org/publicdomain/zero/1.0/"], ["Query service", "https://query.wikidata.org"]],
  },
  {
    name: "Trakt", href: "https://trakt.tv",
    what: "Comments on movies, shows and episodes, community ratings and watch counts, and importing your Trakt history, watchlist and ratings.",
    terms: "Nostalgiaa uses Trakt but is not endorsed or certified by Trakt.",
    links: [["API", "https://trakt.docs.apiary.io"], ["Terms", "https://trakt.tv/terms"]],
  },
  {
    name: "Neon", href: "https://neon.com",
    what: "Sign-in, and syncing your list and profile between devices.",
  },
];
const OPEN_SOURCE = [
  ["React and React DOM", "MIT", "https://github.com/facebook/react"],
  ["Babel Standalone", "MIT", "https://github.com/babel/babel"],
  ["Figtree font, by Erik Kennedy", "SIL Open Font Licence 1.1", "https://github.com/erikdkennedy/figtree"],
];
function Credits() {
  const link = (label, href, style) => (
    <a key={href} href={href} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)", textDecoration: "none", ...style }}>{label}</a>
  );
  const rule = { borderTop: "1px solid var(--line-soft)", paddingTop: 10, marginTop: 10 };
  return (
    <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
      {CREDITS.map((c, i) => (
        <div key={c.name} style={i ? rule : undefined}>
          <div style={{ fontSize: 14, fontWeight: 500 }}>{link(c.name, c.href, { color: "var(--ink)" })}</div>
          <div style={{ color: "var(--ink-dim)", marginTop: 2 }}>{c.what}</div>
          {c.terms && <div style={{ color: "var(--ink-faint)", fontSize: 12, marginTop: 4 }}>{c.terms}</div>}
          {c.links && <div style={{ display: "flex", gap: 14, fontSize: 12, marginTop: 4 }}>{c.links.map(([l, h]) => link(l, h))}</div>}
        </div>
      ))}
      <div style={rule}>
        <div style={{ fontSize: 14, fontWeight: 500 }}>Open source</div>
        {OPEN_SOURCE.map(([name, licence, href]) => (
          <div key={name} style={{ display: "flex", gap: 10, alignItems: "baseline", marginTop: 4 }}>
            <span style={{ flex: 1, minWidth: 0 }}>{link(name, href, { color: "var(--ink-dim)" })}</span>
            <span style={{ fontSize: 11.5, color: "var(--ink-faint)", flexShrink: 0 }}>{licence}</span>
          </div>
        ))}
        <div style={{ color: "var(--ink-faint)", fontSize: 12, marginTop: 6 }}>Icons are drawn for {APP_NAME}.</div>
      </div>
    </div>
  );
}

Object.assign(window, { SettingsSheet, SettingsRows, SettingsLink, MakerTag });
