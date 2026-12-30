/* logsheet.jsx — logging a title in one place. On a title's page, one row
   says where it is, your stars, how often you've watched it and its lists
   (LogRow); tapping it opens a sheet to change any of them (LogSheet). */

/* What the row says under the status: only what there is to say. */
function logLine(item) {
  const times = item.kind === "movie" ? (item.status === "watched" ? movieAgain(item) + 1 : 0) : item.rewatches ? item.rewatches + 1 : 0;
  return [times > 1 && `${times} times`, (item.lists || []).slice(0, 2).join(", ") + (item.lists?.length > 2 ? ` and ${item.lists.length - 2} more` : "")].filter(Boolean).join(" · ");
}
function LogRow({ item, busy, onOpen }) {
  useWatchLog(); // the count follows the history
  const s = item && STATUSES.find((x) => x.v === item.status);
  const Icon = s?.icon || PlusIcon;
  const line = item ? logLine(item) : "Watching, Watchlist or Watched";
  return (
    <button type="button" className="tvt-wide-btn tvt-log-row" onClick={onOpen} disabled={busy}>
      <span aria-hidden className="tvt-log-icon"><Icon size={20} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <span key={s?.v || "none"} className="tvt-pop" style={{ fontSize: 15.5, fontWeight: 600, letterSpacing: "-0.015em" }}>{s ? s.l : "Not in your library"}</span>
          {item && <Stars value={item.rating} size={14} />}
        </span>
        {(line || !item?.rating) && <span className="tvt-line-sub">{line || "Rate it, or add it to a list"}</span>}
      </span>
      <span className="tvt-log-go">{item ? "Log" : "Add"}</span>
    </button>
  );
}

/* A title's status, stars, times watched and lists. For one you haven't
   got, picking a status adds it and the rest appears. Every change saves as
   it's made. */
const LISTS_SHOWN = 8;
function LogSheet({ item, title, art, sub, items, d, busy, onStatus, onRate, onTimes, onAgain, onRewatch, onStop, onSetLists, onLists, onClose }) {
  const { ref, closing, close } = useModalDismiss(onClose);
  const lists = item ? allLists(items) : [];
  if (item && !lists.some((l) => l.name.toLowerCase() === FAVOURITES.toLowerCase())) lists.unshift({ name: FAVOURITES, items: [] });
  // Its own lists come first, so they're never among the ones left out.
  const [mine] = React.useState(() => new Set((item?.lists || []).map((l) => l.toLowerCase())));
  const shown = [...lists].sort((a, b) => mine.has(b.name.toLowerCase()) - mine.has(a.name.toLowerCase())).slice(0, Math.max(LISTS_SHOWN, mine.size));
  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} zIndex={75} maxWidth={460} label={`Log ${title}`}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <Poster item={art} size={40} ratio={1.5} radius={8} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="tvt-clamp-2" style={{ fontSize: 17, fontWeight: 600, letterSpacing: "-0.022em", lineHeight: 1.2 }}>{title}</div>
          {sub && <div className="tvt-line-sub">{sub}</div>}
        </div>
        <button type="button" onClick={close} style={{ ...ghostBtn(), flexShrink: 0 }}>Done</button>
      </div>
      <StatusTiles status={item?.status} busy={busy} onPick={onStatus} />
      <Collapse open={!!item}>
        {item && (
          // The sections of a title's page, without its side gutters.
          <div style={{ "--sec-l": "0px", "--sec-r": "0px", "--sec-t": "20px" }}>
            <DetailSection title="Your Rating">
              <RatingInput value={item.rating} onChange={onRate} />
            </DetailSection>
            <TimesWatched item={item} d={d} onTimes={onTimes} onAgain={onAgain} onRewatch={onRewatch} onStop={onStop} />
            <DetailSection title="Lists">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {shown.map((l) => {
                  const on = inList(item, l.name);
                  return (
                    <button key={l.name} type="button" role="checkbox" aria-checked={on} className={"tvt-chip" + (on ? " is-on" : "")}
                      onClick={() => onSetLists(item.id, (on ? withoutList(item, l.name) : withList(item, l.name)).lists || [])}>
                      <span aria-hidden className="tvt-chip-tick"><CheckIcon size={14} /></span><span className="tvt-chip-name">{l.name}</span>
                    </button>
                  );
                })}
                <button type="button" className="tvt-chip" onClick={() => onLists(item.id)}>{lists.length > shown.length ? "All Lists" : <><PlusIcon size={14} />New List</>}</button>
              </div>
            </DetailSection>
          </div>
        )}
      </Collapse>
    </ModalFrame>
  );
}

Object.assign(window, { LogRow, LogSheet });
