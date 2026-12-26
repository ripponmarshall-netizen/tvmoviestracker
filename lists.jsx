/* lists.jsx — lists of your own ("Favourites", "Christmas films"), kept as
   names on the titles in them: an item's `lists` is ["Favourites", …]. So a
   list needs no table of its own, syncs with its titles, and can hold as many
   as you like; it exists while at least one title is in it.

   Also how each list screen is laid out (its sort, filter and rows or
   posters), remembered per list on the device. */
const { useState: useStateLs } = React;

const LIST_NAME_MAX = 60;
const LISTS_PER_TITLE = 50;
const FAVOURITES = "Favourites";
const cleanListName = (v) => cleanText(String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim(), LIST_NAME_MAX).trim();
/* A title's lists: clean names, each once whatever its capitals. */
function cleanLists(v) {
  if (!Array.isArray(v)) return [];
  const out = [], seen = new Set();
  for (const raw of v) {
    if (typeof raw !== "string") continue;
    const name = cleanListName(raw), k = name.toLowerCase();
    if (name && !seen.has(k) && out.length < LISTS_PER_TITLE) { seen.add(k); out.push(name); }
  }
  return out;
}
const inList = (item, name) => (item.lists || []).some((l) => l.toLowerCase() === name.toLowerCase());
const withList = (item, name) => (inList(item, name) ? item : { ...item, lists: [...(item.lists || []), name] });
const withoutList = (item, name) => (inList(item, name) ? { ...item, lists: item.lists.filter((l) => l.toLowerCase() !== name.toLowerCase()) } : item);
/* Every list, A to Z with Favourites first: [{ name, items }]. */
function allLists(items) {
  const by = new Map();
  for (const i of items) for (const l of i.lists || []) {
    const k = l.toLowerCase();
    if (!by.has(k)) by.set(k, { name: l, items: [] });
    by.get(k).items.push(i);
  }
  return [...by.values()].sort((a, b) => (b.name === FAVOURITES) - (a.name === FAVOURITES) || a.name.localeCompare(b.name, "en-GB", { sensitivity: "base" }));
}

/* ============ How a list is laid out ============ */
const VIEWS_KEY = "tvt:views:v1";
function useListView(id, fallback) {
  const read = () => { try { return (JSON.parse(localStorage.getItem(VIEWS_KEY) || "{}") || {})[id] || {}; } catch { return {}; } };
  const [view, setView] = useStateLs(() => ({ ...fallback, ...read() }));
  const change = (patch) => {
    const next = { ...view, ...patch };
    setView(next);
    try {
      const all = JSON.parse(localStorage.getItem(VIEWS_KEY) || "{}") || {};
      all[id] = next;
      localStorage.setItem(VIEWS_KEY, JSON.stringify(all));
    } catch {}
  };
  return [view, change];
}

/* ============ On Profile ============ */
/* A list's banner: up to four of its posters, side by side. */
function ListCard({ list, onOpen }) {
  const art = [...list.items].sort((a, b) => !!b.poster - !!a.poster || b.rating - a.rating).slice(0, 4);
  return (
    <button type="button" className="tvt-wide-btn" onClick={onOpen} style={{
      width: 232, flexShrink: 0, scrollSnapAlign: "start", display: "block", padding: 0, margin: 0,
      background: "none", border: "none", textAlign: "left", color: "inherit", font: "inherit", cursor: "pointer",
    }}>
      <span style={{ display: "flex", gap: 2, height: 116, borderRadius: 22, overflow: "hidden", background: "var(--bg-2)", boxShadow: "0 14px 26px -18px rgba(0,0,0,0.6)" }}>
        {art.map((i) => <span key={i.id} style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "center", overflow: "hidden" }}><Poster item={i} size={art.length > 1 ? 118 : 234} ratio={1.5} radius={0} /></span>)}
      </span>
      <span style={{ display: "block", fontSize: 15, fontWeight: 500, marginTop: 9, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{list.name}</span>
      <span style={{ display: "block", fontSize: 12.5, color: "var(--ink-dim)", marginTop: 1 }}>{plural(list.items.length, "title")}</span>
    </button>
  );
}
function YourLists({ items, onOpen, onNew }) {
  const lists = allLists(items);
  return (
    <section style={{ marginBottom: 26 }}>
      <SectionHeader title="Your Lists" action={{ label: "New List", onClick: onNew }} />
      {lists.length ? (
        <div className="tvt-shelf">{lists.map((l) => <ListCard key={l.name} list={l} onOpen={() => onOpen(l.name)} />)}</div>
      ) : (
        <div style={{ fontSize: 13.5, color: "var(--ink-dim)", lineHeight: 1.5, margin: "0 4px" }}>Group titles any way you like: favourites, films for Christmas, shows to watch together.</div>
      )}
    </section>
  );
}

/* ============ Sheets ============ */
/* A round tick, on or off. */
function TickMark({ on }) {
  return (
    <span aria-hidden key={on ? "on" : "off"} className={on ? "tvt-check-pop" : undefined} style={{
      width: 26, height: 26, flexShrink: 0, borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center",
      background: on ? "var(--btn)" : "transparent", color: "var(--btn-ink)", boxShadow: on ? "none" : "inset 0 0 0 1.5px var(--ink-faint)",
    }}>{on && <CheckIcon size={14} />}</span>
  );
}
/* The lists one title is in: tap to add or take it out, or name a new one. */
function TitleLists({ item, items, onSet, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  const [name, setName] = useStateLs("");
  const lists = allLists(items);
  if (!lists.some((l) => l.name.toLowerCase() === FAVOURITES.toLowerCase())) lists.unshift({ name: FAVOURITES, items: [] });
  const fresh = cleanListName(name);
  const add = (e) => {
    e.preventDefault();
    if (!fresh) return;
    onSet(item.id, withList(item, lists.find((l) => l.name.toLowerCase() === fresh.toLowerCase())?.name || fresh).lists);
    setName("");
  };
  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} zIndex={76} label={`Lists for ${item.title}`}>
      <ModalHead eyebrow={item.title} title="Add to a List" onClose={close} />
      <div style={{ background: "var(--bg-2)", borderRadius: 24, overflow: "hidden" }}>
        {lists.map((l, i) => {
          const on = inList(item, l.name);
          return (
            <button key={l.name} type="button" role="checkbox" aria-checked={on} className="tvt-wide-btn" onClick={() => onSet(item.id, (on ? withoutList(item, l.name) : withList(item, l.name)).lists || [])} style={{
              width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "10px 16px 10px 14px", minHeight: 54, margin: 0, background: "none", border: "none",
              borderTop: i ? "1px solid var(--line-soft)" : "none", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer",
            }}>
              <TickMark on={on} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.name}</span>
              <span className="mono" style={{ fontSize: 13.5, color: "var(--ink-dim)" }}>{l.items.length}</span>
            </button>
          );
        })}
      </div>
      <form onSubmit={add} style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="New list name" placeholder="New list" maxLength={LIST_NAME_MAX} autoCapitalize="words" enterKeyHint="done" style={{ ...fieldStyle(), flex: 1, minWidth: 0 }} />
        <button type="submit" disabled={!fresh} style={{ ...accentBtn(), opacity: fresh ? 1 : 0.4 }}>Add</button>
      </form>
    </ModalFrame>
  );
}
/* A list's name and titles: for a new one, or one being changed. Titles come
   from your library; `onSave(name, ids)`. */
const LIST_PICK_SHOWN = 40;
function ListEditor({ name: was, items, onSave, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  const [name, setName] = useStateLs(was || "");
  const [ids, setIds] = useStateLs(() => new Set(was ? items.filter((i) => inList(i, was)).map((i) => i.id) : []));
  const [query, setQuery] = useStateLs("");
  // The ones already in it stay on top as you tick and untick.
  const [first] = useStateLs(ids);
  const clean = cleanListName(name);
  const taken = clean.toLowerCase() !== (was || "").toLowerCase() && allLists(items).some((l) => l.name.toLowerCase() === clean.toLowerCase());
  const q = foldText(query.trim());
  const found = items.filter((i) => !q || foldText(i.title).includes(q))
    .sort((a, b) => first.has(b.id) - first.has(a.id) || a.title.localeCompare(b.title, "en-GB", { sensitivity: "base" }));
  const flip = (id) => setIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ok = clean && !taken && ids.size > 0;
  const save = (e) => {
    e.preventDefault();
    if (!ok || closing) return;
    onSave(clean, [...ids]);
    close();
  };
  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} zIndex={76} label={was ? `Edit ${was}` : "New list"}>
      <form onSubmit={save}>
        <ModalHead title={was ? "Edit List" : "New List"} onClose={close} />
        <Field label="Name" htmlFor="tvt-list-name">
          <input id="tvt-list-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Films for Christmas" maxLength={LIST_NAME_MAX} autoCapitalize="words" autoComplete="off" enterKeyHint="done" style={fieldStyle()} />
          {taken && <div style={{ fontSize: 13, color: "var(--danger)", marginTop: 8 }}>You already have a list called that.</div>}
        </Field>
        <Field label={`Titles · ${ids.size} chosen`} htmlFor="tvt-list-find">
          <input id="tvt-list-find" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your library" autoComplete="off" enterKeyHint="search"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} style={fieldStyle()} />
        </Field>
        <div style={{ background: "var(--bg-2)", borderRadius: 24, overflow: "hidden" }}>
          {found.slice(0, LIST_PICK_SHOWN).map((i, n) => (
            <button key={i.id} type="button" role="checkbox" aria-checked={ids.has(i.id)} className="tvt-wide-btn" onClick={() => flip(i.id)} style={{
              width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "7px 14px 7px 8px", margin: 0, background: "none", border: "none",
              borderTop: n ? "1px solid var(--line-soft)" : "none", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer",
            }}>
              <Poster item={i} size={34} ratio={1.5} radius={9} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14.5, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.title}</span>
                <span style={{ display: "block", fontSize: 12.5, color: "var(--ink-dim)", marginTop: 1 }}>{[i.kind === "tv" ? "Show" : "Movie", i.year].filter(Boolean).join(" · ")}</span>
              </span>
              <TickMark on={ids.has(i.id)} />
            </button>
          ))}
          {!found.length && <div style={{ fontSize: 13.5, color: "var(--ink-dim)", padding: 14 }}>Nothing in your library matches.</div>}
        </div>
        {found.length > LIST_PICK_SHOWN && <div style={{ fontSize: 12.5, color: "var(--ink-faint)", margin: "8px 4px 0" }}>{found.length - LIST_PICK_SHOWN} more. Search to find them.</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <button type="button" onClick={close} style={{ ...ghostBtn(), flex: 1 }}>Cancel</button>
          <button type="submit" disabled={!ok} style={{ ...accentBtn(), flex: 1, opacity: ok ? 1 : 0.4 }}>Save</button>
        </div>
      </form>
    </ModalFrame>
  );
}

Object.assign(window, { FAVOURITES, cleanLists, inList, withList, withoutList, allLists, useListView, YourLists, TitleLists, ListEditor, TickMark });
