/* components.jsx — shared primitives: cards, buttons, segmented control,
   dropdown picker, fold-away sections, screen and section titles, sheets,
   dialogs and action menus, toasts, list-row motion, icons. Ported from the
   Night Shift Calculator so the two apps look and move the same. */
const { useState: useStateC, useEffect: useEffectC, useRef: useRefC } = React;

function Card({ children, style }) {
  return (
    <section style={{
      background: "var(--bg-1)",
      border: "1px solid var(--card-edge)",
      borderRadius: 16,
      padding: 18,
      marginBottom: 14,
      ...style,
    }}>{children}</section>
  );
}

/* A segmented control: a quiet track and a raised pill that slides
   between options. full: the options share the whole width. */
function SegToggle({ options, value, onChange, small, full, label }) {
  const rootRef = useRefC(null);
  const [pill, setPill] = useStateC(null);
  const activeIndex = options.findIndex((o) => o.v === value);
  React.useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelectorAll("[data-seg]")[activeIndex];
      setPill(el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [activeIndex, options.length]);
  return (
    <div ref={rootRef} role="radiogroup" aria-label={label} style={{
      display: full ? "grid" : "inline-grid", gridAutoFlow: "column", gridAutoColumns: full ? "1fr" : undefined,
      position: "relative", isolation: "isolate",
      background: "var(--seg)", borderRadius: 11, padding: 3, gap: 2,
    }}>
      {pill && (
        <span aria-hidden className="tvt-seg-pill" style={{
          position: "absolute", left: 0, top: 0, zIndex: -1,
          width: pill.w, height: pill.h, borderRadius: 8, background: "var(--seg-pill)", boxShadow: "var(--seg-shadow)",
          transform: `translate(${pill.x}px, ${pill.y}px)`,
        }} />
      )}
      {options.map((o) => {
        const active = o.v === value;
        return (
          <button key={String(o.v)} type="button" data-seg role="radio" aria-checked={active} onClick={() => onChange(o.v)} style={{
            padding: small ? "6px 10px" : "8px 12px", minWidth: 0, minHeight: small ? 30 : 34,
            borderRadius: 8, border: "none",
            // Until the pill is measured, paint the active option directly.
            background: active && !pill ? "var(--seg-pill)" : "transparent",
            color: active ? "var(--ink)" : "var(--ink-dim)",
            fontSize: small ? 12.5 : 14, fontWeight: 500,
            cursor: "pointer", whiteSpace: "nowrap",
            transition: "color 0.2s ease, var(--press)",
          }}>{o.l}</button>
        );
      })}
    </div>
  );
}

/* 44px: Apple's minimum comfortable tap target. A round gray button, as
   iOS draws toolbar and close buttons. */
function iconBtn(size = 44) {
  return {
    width: size, height: size, borderRadius: 999, flexShrink: 0,
    background: "var(--fill)", border: "1px solid transparent",
    color: "var(--ink)", cursor: "pointer",
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    fontSize: 16, padding: 0,
  };
}
/* Buttons are round-ended and 40px high. The main one is ink. */
function accentBtn() {
  return {
    padding: "9px 18px", minHeight: 40, borderRadius: 999, border: "none",
    background: "var(--btn)", color: "var(--btn-ink)",
    fontWeight: 500, fontSize: 13.5, cursor: "pointer",
  };
}
const primaryBtn = accentBtn;
/* A quiet (filled, not outlined) button, for what's secondary. */
function ghostBtn() {
  return {
    padding: "9px 16px", minHeight: 40, borderRadius: 999,
    border: "none", background: "var(--fill)",
    color: "var(--ink)", fontSize: 13.5, cursor: "pointer", fontWeight: 500,
  };
}
/* The same two at full size: `wideBtn` across the page, `bigBtn` as the one
   thing to press at the foot of a sheet (.tvt-foot). */
function wideBtn() {
  return { ...ghostBtn(), display: "flex", alignItems: "center", justifyContent: "center", gap: 7, width: "100%", minHeight: 48, fontSize: 15, fontWeight: 600, letterSpacing: "-0.01em" };
}
function bigBtn() {
  return { ...accentBtn(), padding: "11px 26px", minHeight: 48, fontSize: 15, fontWeight: 600, letterSpacing: "-0.01em" };
}
/* Text fields: 16px, or iOS zooms the page in when one is focused. */
function fieldStyle() {
  return {
    width: "100%", background: "var(--field)", border: "1px solid var(--line)",
    borderRadius: 12, padding: "12px 14px", color: "var(--ink)", fontSize: 16,
  };
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/* useFoldAway — remove a list row after it folds shut, so the rows below
   slide up instead of jumping. Returns [isLeaving(id), remove(id)]; a
   second tap while a row is folding is ignored. */
function useFoldAway(onRemove, ms = 350) {
  const [leaving, setLeaving] = useStateC([]);
  const busy = useRefC(new Set());
  const remove = (id) => {
    if (busy.current.has(id)) return;
    if (prefersReducedMotion()) { onRemove(id); return; }
    busy.current.add(id);
    setLeaving((l) => [...l, id]);
    setTimeout(() => {
      onRemove(id);
      busy.current.delete(id);
      setLeaving((l) => l.filter((x) => x !== id));
    }, ms);
  };
  return [(id) => leaving.includes(id), remove];
}

/* Count — a number that changes in place: the new one comes up as the old
   one goes, or down when it's fewer. Still until it first changes. */
function Count({ value, format = String, style, ...rest }) {
  const was = useRefC({ v: value, old: null, dir: 1 });
  const [, redraw] = useStateC(0);
  if (was.current.v !== value) was.current = { v: value, old: was.current.v, dir: value < was.current.v ? -1 : 1 };
  const { old, dir } = was.current;
  return (
    <span {...rest} className="mono tvt-count" style={{ ...style, "--dir": dir }}>
      <span key={value} className={old != null ? "tvt-count-in" : undefined}>{format(value)}</span>
      {old != null && <span key={`was${old}`} aria-hidden className="tvt-count-out" onAnimationEnd={() => { was.current.old = null; redraw((n) => n + 1); }}>{format(old)}</span>}
    </span>
  );
}

/* useJustLoaded — true once what was still loading when this first drew has
   arrived, so it can fade in over its placeholders. */
function useJustLoaded(loading) {
  const waited = useRefC(loading);
  return waited.current && !loading;
}

/* AnimatedRow — one row of a list: rises in a beat after the row above it
   and folds away when `leaving`. A gap below it, if any, folds with it. */
function AnimatedRow({ index = 0, leaving, gap = 0, children }) {
  return (
    <div className={"tvt-row" + (leaving ? " is-leaving" : "")}>
      <div>
        <div className="tvt-row-in" style={{ paddingBottom: gap, animationDelay: `${Math.min(index, 8) * 40 + 80}ms` }}>
          {children}
        </div>
      </div>
    </div>
  );
}

/* Collapse — animate height open/closed via grid-template-rows (no
   measuring). Closed content is inert, so Tab and screen readers skip it;
   once open, overflow is released so focus rings aren't clipped. */
function Collapse({ open, children }) {
  const [settled, setSettled] = useStateC(open);
  useEffectC(() => {
    if (!open) { setSettled(false); return; }
    if (prefersReducedMotion()) { setSettled(true); return; }
    const t = setTimeout(() => setSettled(true), 420);
    return () => clearTimeout(t);
  }, [open]);
  return (
    <div className={"tvt-collapse" + (open ? " is-open" : "")} style={{ gridTemplateRows: open ? "1fr" : "0fr" }}>
      <div inert={open ? undefined : ""} aria-hidden={open ? undefined : "true"} style={{ overflow: open && settled ? "visible" : "hidden", minHeight: 0 }}>{children}</div>
    </div>
  );
}

/* Toast — any module calls showToast(); ToastHost (mounted once) renders it
   above the tab bar. Pass { action: { label, onClick } } for an Undo
   button; those stay up longer so there's time to reach them. */
function showToast(message, opts) {
  window.dispatchEvent(new CustomEvent("tvt-toast", { detail: { message, action: opts?.action || null } }));
}
const TOAST_EXIT_MS = 200;
function ToastHost() {
  const [toast, setToast] = useStateC(null);
  const toastId = useRefC(0);
  const timerRef = useRefC(null);
  const dismiss = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (prefersReducedMotion()) { setToast(null); return; }
    setToast((t) => (t ? { ...t, leaving: true } : t));
    timerRef.current = setTimeout(() => setToast(null), TOAST_EXIT_MS);
  };
  const dismissRef = useRefC(dismiss);
  dismissRef.current = dismiss;
  useEffectC(() => {
    const onToast = (e) => {
      const d = e.detail || {};
      setToast({ id: ++toastId.current, message: String(d.message || ""), action: d.action });
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => dismissRef.current(), d.action ? 6000 : Math.max(2200, String(d.message || "").length * 55));
    };
    window.addEventListener("tvt-toast", onToast);
    return () => {
      window.removeEventListener("tvt-toast", onToast);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);
  if (!toast) return null;
  const act = () => {
    if (toast.leaving) return;
    // Gone first: the action may show a toast of its own (its Undo).
    clearTimeout(timerRef.current);
    setToast(null);
    toast.action?.onClick?.();
  };
  return (
    <div aria-live="polite" className="tvt-toast-wrap" style={{
      position: "fixed", left: 0, right: 0,
      display: "flex", justifyContent: "center", zIndex: 90, pointerEvents: "none", padding: "0 var(--pad-r) 0 var(--pad-l)",
    }}>
      <div key={toast.id} className={"tvt-toast" + (toast.leaving ? " is-leaving" : "")} style={{
        background: "var(--float)", border: "1px solid var(--glass-edge)",
        color: "var(--ink)", borderRadius: 16, padding: toast.action ? "6px 6px 6px 18px" : "12px 18px", fontSize: 13.5, lineHeight: 1.35,
        boxShadow: "var(--shadow-float)", maxWidth: 420,
        display: "flex", alignItems: "center", gap: 12,
        pointerEvents: toast.action && !toast.leaving ? "auto" : "none",
      }}>
        <span className="tvt-clamp-4" style={{ minWidth: 0, overflowWrap: "anywhere" }}>{toast.message}</span>
        {toast.action && (
          <button type="button" onClick={act} style={{
            ...accentBtn(), padding: "8px 16px", minHeight: 40, flexShrink: 0, fontSize: 13.5,
          }}>{toast.action.label}</button>
        )}
      </div>
    </div>
  );
}

/* askConfirm — in-app window.confirm(). Resolves true on confirm, false on
   cancel / Escape / backdrop. ConfirmHost (mounted once) renders it. */
function askConfirm(opts) {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent("tvt-confirm", { detail: { opts: opts || {}, resolve } }));
  });
}
function ConfirmHost() {
  const [req, setReq] = useStateC(null);
  useEffectC(() => {
    // A second request replaces the first, which is answered "no".
    const onReq = (e) => setReq((cur) => {
      cur?.resolve(false);
      return { id: Date.now(), ...e.detail };
    });
    window.addEventListener("tvt-confirm", onReq);
    return () => window.removeEventListener("tvt-confirm", onReq);
  }, []);
  if (!req) return null;
  return <ConfirmDialog key={req.id} {...req.opts} onDone={(ok) => { req.resolve(ok); setReq(null); }} />;
}
function ConfirmDialog({ title, body, confirmLabel, danger, onDone }) {
  const resultRef = useRefC(false);
  const { ref, closing, close } = useModalDismiss(() => onDone(resultRef.current));
  const answer = (ok) => { resultRef.current = ok; close(); };
  return (
    <ModalFrame dismiss={{ ref, closing, close: () => answer(false) }} zIndex={95} maxWidth={380} role="alertdialog" label={title}>
      <div style={{ fontSize: 16, fontWeight: 500 }}>{title}</div>
      {body && <div style={{ fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.5, marginTop: 6 }}>{body}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 18, justifyContent: "flex-end" }}>
        <button type="button" onClick={() => answer(false)} style={ghostBtn()}>Cancel</button>
        <button type="button" onClick={() => answer(true)} style={danger
          ? { ...primaryBtn(), background: "var(--danger)", color: "var(--danger-ink)" }
          : primaryBtn()}>{confirmLabel || "OK"}</button>
      </div>
    </ModalFrame>
  );
}

/* showMenu — an iOS action sheet: a list of actions under an optional
   title, and Cancel. Each action is { label, sub, icon, danger, disabled,
   run }; `run` is called once the sheet has slid away, so it can open
   another sheet. Falsy entries are skipped, so a list can use `cond &&`.
   MenuHost (mounted once) renders it. */
function showMenu(opts) {
  window.dispatchEvent(new CustomEvent("tvt-menu", { detail: opts || {} }));
}
function MenuHost() {
  const [menu, setMenu] = useStateC(null);
  useEffectC(() => {
    const onMenu = (e) => setMenu({ id: Date.now(), ...e.detail });
    window.addEventListener("tvt-menu", onMenu);
    return () => window.removeEventListener("tvt-menu", onMenu);
  }, []);
  if (!menu) return null;
  return <ActionSheet key={menu.id} {...menu} onDone={() => setMenu(null)} />;
}
function ActionSheet({ title, sub, actions = [], onDone }) {
  const chosen = useRefC(null);
  const { ref, closing, close } = useModalDismiss(() => {
    onDone();
    chosen.current?.();
  });
  const pick = (a) => {
    if (closing) return;
    chosen.current = a.run;
    close();
  };
  const shown = actions.filter(Boolean);
  return (
    <ModalFrame sheet dismiss={{ ref, closing, close }} zIndex={85} maxWidth={460} label={title || "Actions"}>
      {(title || sub) && (
        <div style={{ textAlign: "center", padding: "0 8px 14px" }}>
          {title && <div className="tvt-clamp-2" style={{ fontSize: 16, fontWeight: 500, letterSpacing: "-0.02em", overflowWrap: "anywhere" }}>{title}</div>}
          {sub && <div className="tvt-clamp-2" style={{ fontSize: 12.5, color: "var(--ink-dim)", marginTop: 3, lineHeight: 1.4 }}>{sub}</div>}
        </div>
      )}
      <div style={{ background: "var(--bg-2)", borderRadius: 14, overflow: "hidden" }}>
        {shown.map((a, i) => (
          <button key={a.label} type="button" className="tvt-wide-btn" disabled={a.disabled} onClick={() => pick(a)} style={{
            width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "10px 16px 10px 12px", margin: 0, minHeight: 58,
            background: "transparent", border: "none", borderTop: i ? "1px solid var(--line-soft)" : "none",
            color: a.danger ? "var(--danger)" : "var(--ink)", textAlign: "left", font: "inherit", cursor: "pointer",
            opacity: a.disabled ? 0.4 : 1,
          }}>
            {a.icon && <span aria-hidden className="tvt-settings-icon" style={a.danger ? { "--tint": "var(--danger)" } : { "--tint": "var(--ink)", background: "var(--bg-1)" }}>{a.icon}</span>}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14 }}>{a.label}</span>
              {a.sub && <span style={{ display: "block", fontSize: 12, color: "var(--ink-dim)", marginTop: 2, lineHeight: 1.35 }}>{a.sub}</span>}
            </span>
          </button>
        ))}
      </div>
      <button type="button" onClick={close} style={{ ...ghostBtn(), width: "100%", marginTop: 10, padding: 14, minHeight: 50, fontSize: 14 }}>Cancel</button>
    </ModalFrame>
  );
}

/* useLongPress — press and hold (about half a second) to run `onLong`,
   as iOS opens a context menu: here, a row's "…" menu. A finger that
   moves (a scroll) cancels it. Returns { ref } for the element and
   guard(fn), which wraps its onClick so the tap that ends a long press
   doesn't also open the row. The listeners are attached by the ref (no
   props to spread), and do nothing without an onLong. */
const LONG_PRESS_MS = 480;
function useLongPress(onLong) {
  const cbRef = useRefC(onLong);
  cbRef.current = onLong;
  const st = useRefC(null);
  if (!st.current) {
    const s = { timer: 0, fired: false, x: 0, y: 0, el: null };
    const cancel = () => { clearTimeout(s.timer); s.timer = 0; };
    const down = (e) => {
      if (e.button > 0 || !cbRef.current) return;
      s.fired = false;
      s.x = e.clientX; s.y = e.clientY;
      cancel();
      s.timer = setTimeout(() => { s.timer = 0; s.fired = true; cbRef.current?.(); }, LONG_PRESS_MS);
    };
    const move = (e) => { if (s.timer && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) cancel(); };
    const menu = (e) => { if (cbRef.current) e.preventDefault(); };
    const on = [["pointerdown", down], ["pointermove", move], ["pointerup", cancel], ["pointercancel", cancel], ["pointerleave", cancel], ["contextmenu", menu]];
    s.ref = (el) => {
      if (s.el) on.forEach(([t, fn]) => s.el.removeEventListener(t, fn));
      cancel();
      s.el = el;
      if (el) on.forEach(([t, fn]) => el.addEventListener(t, fn, t === "pointermove" ? { passive: true } : undefined));
    };
    s.guard = (fn) => (e) => {
      if (s.fired) { s.fired = false; e.preventDefault(); return; }
      fn(e);
    };
    st.current = s;
  }
  return st.current;
}

/* A round "…" button that opens a menu. */
function MoreButton({ onClick, label = "More", size = 36, style }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} style={{ ...iconBtn(size), color: "var(--ink-dim)", ...style }}>
      <MoreIcon size={18} />
    </button>
  );
}

/* useFold — whether a fold-away section is open, remembered on the device
   (tvt:fold:v1) once you've opened or closed it; `fallback` until then. */
const FOLD_KEY = "tvt:fold:v1";
function useFold(id, fallback) {
  const read = () => {
    try { return (JSON.parse(localStorage.getItem(FOLD_KEY) || "{}") || {})[id]; } catch { return undefined; }
  };
  const [saved, setSaved] = useStateC(read);
  const open = typeof saved === "boolean" ? saved : fallback;
  const toggle = () => {
    const next = !open;
    setSaved(next);
    try {
      const all = JSON.parse(localStorage.getItem(FOLD_KEY) || "{}") || {};
      all[id] = next;
      localStorage.setItem(FOLD_KEY, JSON.stringify(all));
    } catch {}
  };
  return [open, toggle];
}

/* A turning chevron for anything that opens and closes: down when open,
   right when shut. */
function FoldChevron({ open, size = 13 }) {
  return (
    <span aria-hidden style={{ display: "inline-flex", color: "var(--ink-faint)", transform: open ? "rotate(90deg)" : "none", transition: "transform 0.3s var(--ease-snappy)" }}>
      <ChevronIcon size={size} />
    </span>
  );
}

/* FoldSection — a titled section that folds away under its header, with
   a count, a note and an optional "…" menu beside it. Remembered per `id`. */
function FoldSection({ id, title, count, note, defaultOpen = false, onMenu, menuLabel, children }) {
  const [open, toggle] = useFold(id, defaultOpen);
  return (
    <section style={{ marginBottom: 22 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }}>
        <button type="button" onClick={toggle} aria-expanded={open} style={{
          flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8, padding: "6px 0",
          background: "none", border: "none", textAlign: "left", color: "inherit", font: "inherit", cursor: "pointer",
        }}>
          <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.022em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</span>
          {count != null && <span key={count} className="mono tvt-pop" style={{ fontSize: 12.5, color: "var(--ink-faint)" }}>{count}</span>}
          <span style={{ flex: 1 }} />
          <FoldChevron open={open} />
        </button>
        {onMenu && <MoreButton onClick={onMenu} label={menuLabel || `${title} options`} size={38} style={{ background: "var(--bg-1)" }} />}
      </div>
      <Collapse open={open}>
        {note && <div style={{ fontSize: 12.5, color: "var(--ink-dim)", lineHeight: 1.45, margin: "0 0 12px" }}>{note}</div>}
        {children}
      </Collapse>
    </section>
  );
}

/* Picker — a native dropdown dressed as a tile: a caption, the choice and
   a chevron. The real <select> lies invisibly on top, so a tap opens the
   iPhone's own picker wheel. Options are { v, l } (l: the list's wording;
   `short`, if given, what the tile shows). */
function Picker({ label, value, options, onChange, style }) {
  const cur = options.find((o) => String(o.v) === String(value));
  return (
    <div className="tvt-picker" style={{ position: "relative", background: "var(--bg-2)", borderRadius: 12, padding: "9px 34px 10px 14px", minWidth: 0, ...style }}>
      <div style={{ fontSize: 11, color: "var(--ink-faint)" }}>{label}</div>
      <div key={String(value)} className="mono tvt-pop" style={{ fontSize: 16, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{cur ? cur.short ?? cur.l : String(value)}</div>
      <span aria-hidden style={{ position: "absolute", right: 12, top: "50%", marginTop: -7, display: "inline-flex", color: "var(--ink-dim)" }}>
        <ChevronIcon dir="down" size={14} />
      </span>
      <select value={String(value)} onChange={(e) => onChange(e.target.value)} aria-label={label} style={{
        position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, fontSize: 16, cursor: "pointer", appearance: "none", WebkitAppearance: "none",
      }}>
        {options.map((o) => <option key={String(o.v)} value={String(o.v)}>{o.l}</option>)}
      </select>
    </div>
  );
}

/* ScreenTitle — a tab's large title, or a page's over it: with `back`
   ({ label, onClick }), a round button above it, and `action` ({ icon, label,
   onClick }) as another at the other end. `detail` is small, beside it. */
function ScreenTitle({ title, detail, back, action }) {
  const round = action && (
    <button type="button" onClick={action.onClick} aria-label={action.label} title={action.label} style={iconBtn(40)}>{action.icon}</button>
  );
  return (
    <div style={{ margin: "2px 0 16px" }}>
      {back && (
        <div style={{ display: "flex", justifyContent: "space-between", margin: "0 0 14px" }}>
          <button type="button" onClick={back.onClick} aria-label={`Back to ${back.label}`} title={back.label} style={iconBtn(40)}><ChevronIcon dir="left" size={17} /></button>
          {round}
        </div>
      )}
      <div style={{ display: "flex", alignItems: !back && action ? "center" : "baseline", justifyContent: "space-between", gap: 12 }}>
        <h2 className="tvt-title">{title}</h2>
        {detail != null && <span className="mono" style={{ fontSize: 12.5, color: "var(--ink-faint)", flexShrink: 0 }}>{detail}</span>}
        {!back && round}
      </div>
    </div>
  );
}

/* SectionHeader — a section's bold title, with an optional small line
   above it (eyebrow), a detail beside it, or a "See All" style action. */
function SectionHeader({ title, eyebrow, detail, action }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, margin: "0 0 9px" }}>
      <div style={{ minWidth: 0 }}>
        {eyebrow && <div style={{ fontSize: 12.5, color: "var(--ink-dim)", marginBottom: 1 }}>{eyebrow}</div>}
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: "-0.022em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</h3>
      </div>
      {detail != null && <span className="mono" style={{ fontSize: 12.5, color: "var(--ink-faint)", flexShrink: 0, paddingBottom: 3 }}>{detail}</span>}
      {action && (
        <button type="button" onClick={action.onClick} className="tvt-link" style={{ flexShrink: 0, padding: "6px 0 3px 12px" }}>{action.label}</button>
      )}
    </div>
  );
}

/* A thin rounded bar, filled to `value` (0–1). */
function ProgressBar({ value, color = "var(--sunset)", height = 3, style }) {
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <span role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} style={{
      display: "block", height, borderRadius: height, background: "var(--fill)", overflow: "hidden", ...style,
    }}>
      <span style={{ display: "block", height: "100%", width: `${v * 100}%`, background: color, borderRadius: height, transition: "width 0.6s var(--ease-snappy)" }} />
    </span>
  );
}

/* ModalFrame — the dimmed backdrop and card every modal shares. Pass the
   useModalDismiss() result as `dismiss`. sheet: a bottom sheet you can pull
   down to close; otherwise a centred dialog. Both scroll inside when tall.
   flush: no padding, so artwork can run to the sheet's edges. full: a sheet
   that fills the screen; as well as pulling it down from its top, swiping
   in from the left edge closes it, or calls `onBack` if there is one. */
function ModalFrame({ dismiss, sheet, flush, full, onBack, zIndex = 70, maxWidth = 520, role = "dialog", label, children }) {
  const { ref, closing, close } = dismiss;
  const backdropRef = useRefC(null);
  const pulled = useSheetDrag(sheet || full ? ref : null, backdropRef, close);
  const swiped = useEdgeSwipe(full ? ref : null, backdropRef, close, onBack);
  const flung = pulled || swiped;
  const c = (closing ? " is-closing" : "") + (flung ? " is-flung" : "");
  // Only a press that starts on the backdrop closes the modal (a text
  // selection dragged out of a field also ends with a click there).
  const downOnBackdrop = useRefC(false);
  // Rendered on <body>: a screen still rising in (transform mid-animation)
  // would otherwise become the box the fixed backdrop sits in.
  return ReactDOM.createPortal(
    <div ref={backdropRef}
      onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) close(); }}
      className={"tvt-backdrop" + (full ? " is-full" : sheet ? " is-bottom" : "") + c} style={{ zIndex }}>
      <div ref={ref} tabIndex={-1} onClick={(e) => e.stopPropagation()} role={role} aria-modal="true" aria-label={label}
        className={"tvt-modal " + (full ? "tvt-full" : sheet ? "tvt-sheet" : "tvt-center") + (flush ? " tvt-flush" : "") + c} style={full ? undefined : { maxWidth }}>
        {sheet && !full && <span className="tvt-grabber" aria-hidden />}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/* ModalHead — small label, title and a close button, with an optional
   `lead` (a poster) before them. */
function ModalHead({ eyebrow, title, onClose, lead }) {
  return (
    <div style={{ display: "flex", alignItems: eyebrow && !lead ? "flex-start" : "center", gap: 12, marginBottom: 14 }}>
      {lead}
      <div style={{ minWidth: 0, flex: 1 }}>
        {eyebrow && <div className="label tvt-clamp-2">{eyebrow}</div>}
        <div className="tvt-clamp-3" style={{ fontSize: eyebrow ? 17 : 20, fontWeight: 600, letterSpacing: "-0.022em", lineHeight: 1.2, marginTop: eyebrow ? 2 : 0, overflowWrap: "anywhere" }}>{title}</div>
      </div>
      <button type="button" onClick={onClose} style={{ ...iconBtn(36), color: "var(--ink-dim)" }} aria-label="Close"><XIcon size={11} /></button>
    </div>
  );
}

/* springTo — move a value to `to` as a mass on a damped spring, starting
   at `from` with `velocity` (units/s). Returns a function that stops it.
   The defaults (damping ratio ~0.75) settle in about a third of a second. */
function springTo({ from, to, velocity = 0, stiffness = 520, damping = 34, onUpdate, onDone }) {
  let x = from, v = velocity, last = null, raf = 0;
  const step = (now) => {
    // Fixed small steps (semi-implicit Euler) keep it stable on a slow frame.
    let dt = last == null ? 1 / 60 : Math.min(0.064, (now - last) / 1000);
    last = now;
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240);
      v += (-stiffness * (x - to) - damping * v) * h;
      x += v * h;
      dt -= h;
    }
    if (Math.abs(x - to) < 0.3 && Math.abs(v) < 8) { onUpdate(to); onDone?.(); return; }
    onUpdate(x);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}

/* useSheetDrag — pull a bottom sheet down to close it, as on iOS. Only
   when the sheet is scrolled to its top and the finger moves mostly down.
   The sheet follows the finger (rubber-banding if pulled up) and the
   backdrop lightens with it. On release, a flick or a pull past a third of
   its height flings it away at the finger's speed; anything less springs
   it back, carrying the release velocity into the spring. Touch events,
   because only a non-passive touchmove can stop the page scrolling. */
function useSheetDrag(sheetRef, backdropRef, close) {
  const [flung, setFlung] = useStateC(false);
  const closeRef = useRefC(close);
  closeRef.current = close;
  useEffectC(() => {
    const el = sheetRef?.current;
    if (!el) return;
    let start = null, dragging = false, offset = 0, samples = [], stopSpring = null, done = false;
    const setY = (y) => {
      offset = y;
      el.style.transform = y ? `translateY(${y}px)` : "";
      el.classList.toggle("is-pulled", y > 0);
      const bd = backdropRef.current;
      if (bd) bd.style.opacity = y > 0 ? String(Math.max(0.25, 1 - y / (el.offsetHeight * 1.4))) : "";
    };
    const onStart = (e) => {
      if (done || e.touches.length !== 1) { start = null; return; }
      stopSpring?.(); stopSpring = null;
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, base: offset };
      dragging = false;
      samples = [{ y: t.clientY, t: e.timeStamp }];
    };
    const onMove = (e) => {
      if (!start || done) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x, dy = t.clientY - start.y;
      if (!dragging) {
        // Claim a downward move at the top from the first event: iOS won't
        // let a scroll that has already started be cancelled. Not a mostly
        // sideways one, which may be a shelf in the sheet being swiped.
        if (el.scrollTop <= 0 && dy > 0 && dy >= Math.abs(dx) && e.cancelable) e.preventDefault();
        if (el.scrollTop > 0 || dy < 8 || Math.abs(dy) < Math.abs(dx) * 1.2) {
          if (Math.abs(dx) > 10 || dy < -8 || el.scrollTop > 0) start = null;
          return;
        }
        dragging = true;
        start.y = t.clientY; // no jump by the slop distance
        // An unfinished entrance would fight the finger: skip to its end.
        el.getAnimations?.().forEach((an) => { try { an.finish(); } catch {} });
      }
      e.preventDefault();
      const raw = start.base + (t.clientY - start.y);
      setY(raw >= 0 ? raw : -(1 - 1 / (1 + (-raw * 0.55) / 120)) * 120);
      samples.push({ y: t.clientY, t: e.timeStamp });
      while (samples.length > 2 && e.timeStamp - samples[0].t > 90) samples.shift();
    };
    const onEnd = (e) => {
      if (!start) return;
      start = null;
      if (!dragging) return;
      dragging = false;
      const a = samples[0], b = samples[samples.length - 1];
      const ms = Math.max(1, (b?.t ?? 0) - (a?.t ?? 0));
      // Lifted after holding still: no fling left in it.
      const stale = e.timeStamp - (b?.t ?? 0) > 80;
      const v = stale ? 0 : ((b?.y ?? 0) - (a?.y ?? 0)) / ms; // px per ms
      const h = el.offsetHeight;
      if (offset > 0 && (v > 0.5 || offset > h / 3)) {
        done = true;
        setFlung(true);
        // Leave at (at least) the finger's speed.
        const dist = h + 140 - offset;
        const dur = Math.round(Math.max(110, Math.min(180, dist / Math.max(v, 1.6))));
        el.style.transition = `transform ${dur}ms cubic-bezier(0.3, 0.7, 0.6, 1)`;
        const bd = backdropRef.current;
        if (bd) { bd.style.transition = `opacity ${dur + 40}ms ease-out`; bd.style.opacity = "0"; }
        requestAnimationFrame(() => { el.style.transform = `translateY(${h + 140}px)`; });
        closeRef.current();
        return;
      }
      if (prefersReducedMotion()) { setY(0); return; }
      stopSpring = springTo({ from: offset, to: 0, velocity: v * 1000, onUpdate: setY, onDone: () => { stopSpring = null; } });
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      stopSpring?.();
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);
  return flung;
}

/* useEdgeSwipe — swipe in from the screen's left edge to go back, as iOS
   does between screens. The page follows the finger; past a third of the
   way, or flicked, it goes, and otherwise slides home. With `onBack` it
   slides home either way, onto the page before. */
const EDGE = 26; // how near the edge the swipe has to start
function useEdgeSwipe(pageRef, backdropRef, close, onBack) {
  const [swiped, setSwiped] = useStateC(false);
  const fns = useRefC({});
  fns.current = { close, onBack };
  useEffectC(() => {
    const el = pageRef?.current;
    if (!el) return;
    let start = null, x = 0, on = false, done = false, last = null;
    const setX = (v) => {
      x = v;
      el.style.transform = v ? `translateX(${v}px)` : "";
      el.classList.toggle("is-pulled", v > 0);
      if (backdropRef.current) backdropRef.current.style.opacity = v ? String(Math.max(0.25, 1 - v / (el.offsetWidth * 1.3))) : "";
    };
    const home = () => {
      if (prefersReducedMotion()) { setX(0); return; }
      springTo({ from: x, to: 0, onUpdate: setX });
    };
    const onStart = (e) => {
      const t = e.touches[0];
      start = !done && e.touches.length === 1 && t.clientX <= EDGE ? { x: t.clientX, y: t.clientY } : null;
      on = false;
    };
    const onMove = (e) => {
      if (!start) return;
      const t = e.touches[0], dx = t.clientX - start.x, dy = t.clientY - start.y;
      if (!on) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > dx) { start = null; return; }
        if (dx > 0 && dx >= Math.abs(dy) && e.cancelable) e.preventDefault();
        if (dx < 8) return;
        on = true;
        el.getAnimations?.().forEach((an) => { try { an.finish(); } catch {} });
      }
      e.preventDefault();
      last = { v: last ? (t.clientX - last.x) / Math.max(1, e.timeStamp - last.t) : 0, x: t.clientX, t: e.timeStamp };
      setX(Math.max(0, dx));
    };
    const onEnd = (e) => {
      if (!start || !on) { start = null; return; }
      start = null; on = false;
      const fast = last && e.timeStamp - last.t < 80 && last.v > 0.5;
      last = null;
      if (!fast && x < el.offsetWidth / 3) { home(); return; }
      if (fns.current.onBack) { fns.current.onBack(); home(); return; }
      done = true;
      setSwiped(true);
      el.style.transition = "transform 170ms cubic-bezier(0.3, 0.7, 0.6, 1)";
      const bd = backdropRef.current;
      if (bd) { bd.style.transition = "opacity 200ms ease-out"; bd.style.opacity = "0"; }
      requestAnimationFrame(() => { el.style.transform = `translateX(${el.offsetWidth + 20}px)`; });
      fns.current.close();
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);
  return swiped;
}

/* useModalDismiss — close on Escape, lock background scroll, trap focus,
   and drive the exit animation. Returns { ref, closing, close }: attach
   `ref` to the dialog; call close() to play the exit, then onClose runs
   after MODAL_EXIT_MS. Modals can stack, so only the top one handles keys. */
const MODAL_EXIT_MS = 180;
const modalStack = [];
function useModalDismiss(onClose) {
  const cbRef = useRefC(onClose);
  cbRef.current = onClose;
  const dialogRef = useRefC(null);
  const [closing, setClosing] = useStateC(false);
  const closingRef = useRefC(false);

  const close = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (prefersReducedMotion()) { cbRef.current?.(); return; }
    setClosing(true);
    setTimeout(() => cbRef.current?.(), MODAL_EXIT_MS);
  };
  const closeRef = useRefC(close);
  closeRef.current = close;

  useEffectC(() => {
    const prevFocus = document.activeElement;
    const token = {};
    modalStack.push(token);
    const focusables = () => {
      const root = dialogRef.current;
      if (!root) return [];
      return Array.from(root.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter((el) => el.offsetParent !== null || el === document.activeElement);
    };
    dialogRef.current?.focus?.();
    const onKey = (e) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      if (e.key === "Escape") { closeRef.current?.(); return; }
      if (e.key === "Tab" && dialogRef.current) {
        const f = focusables();
        if (f.length === 0) { e.preventDefault(); return; }
        const first = f[0], last = f[f.length - 1], active = document.activeElement;
        if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
          e.preventDefault(); first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      modalStack.splice(modalStack.indexOf(token), 1);
      document.removeEventListener("keydown", onKey);
      // Modals can close in any order: the page scrolls again after the last.
      if (!modalStack.length) document.body.style.overflow = "";
      prevFocus?.focus?.();
    };
  }, []);
  // closingRef flips in the same tap as close(), so a modal can freeze its
  // content for the exit before the state update lands.
  return { ref: dialogRef, closing: closing || closingRef.current, close };
}

/* PullToRefresh — pull down from the top of the page to refresh, as in
   iOS Mail. The page follows the finger with growing resistance while a
   spinner fills in above it; let go past PULL_TRIGGER and it holds open,
   spinning, until onRefresh's promise settles, then springs shut. Only a
   pull that starts at the very top and goes mostly down counts, so
   scrolling and swiping along a shelf work as before; off while a sheet is
   open. The listeners are passive: html has overscroll-behavior: none, so
   there's no native bounce to stop. */
const PULL_TRIGGER = 72;
const PULL_HOLD = 54;
function PullToRefresh({ onRefresh, children }) {
  const bodyRef = useRefC(null);
  const spinRef = useRefC(null);
  const ticksRef = useRefC(null);
  const [busy, setBusy] = useStateC(false);
  const cbRef = useRefC(onRefresh);
  cbRef.current = onRefresh;

  useEffectC(() => {
    let dist = 0, busyNow = false, stop = null;
    let startX = 0, startY = 0, tracking = false, decided = false, pulling = false;
    const paint = (d) => {
      dist = d;
      if (bodyRef.current) bodyRef.current.style.transform = d > 0.5 ? `translateY(${d}px)` : "";
      const spin = spinRef.current;
      if (!spin) return;
      const p = Math.min(1, d / PULL_TRIGGER);
      spin.style.opacity = String(p);
      spin.style.transform = `translate(-50%, ${Math.max(0, (d - 28) / 2)}px) scale(${0.7 + 0.3 * p})`;
      // The ticks light up one by one as you pull, as iOS draws it.
      if (!busyNow) ticksRef.current?.querySelectorAll("line").forEach((l, i) => { l.style.visibility = i < Math.ceil(p * 8) ? "" : "hidden"; });
    };
    const settle = (to, done) => {
      stop?.();
      if (prefersReducedMotion()) { stop = null; paint(to); done?.(); return; }
      stop = springTo({ from: dist, to, onUpdate: paint, onDone: () => { stop = null; done?.(); } });
    };
    const refresh = () => {
      busyNow = true;
      setBusy(true);
      ticksRef.current?.querySelectorAll("line").forEach((l) => { l.style.visibility = ""; });
      settle(PULL_HOLD);
      const t0 = Date.now();
      Promise.resolve()
        .then(() => cbRef.current?.())
        .catch(() => {})
        .then(() => {
          // Long enough to see it spin, even when the refresh is instant.
          setTimeout(() => settle(0, () => { busyNow = false; setBusy(false); }), Math.max(0, 600 - (Date.now() - t0)));
        });
    };
    const onStart = (e) => {
      tracking = false;
      if (busyNow || dist > 0.5 || e.touches.length !== 1 || modalStack.length || window.scrollY > 0) return;
      if (e.target.closest?.(".tvt-tabbar")) return;
      tracking = true; decided = false; pulling = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    };
    const onMove = (e) => {
      if (!tracking) return;
      const t = e.touches[0];
      if (!decided) {
        const dx = t.clientX - startX, dy = t.clientY - startY;
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        decided = true;
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || window.scrollY > 0) { tracking = false; return; }
        pulling = true;
        startY = t.clientY; // from here, so the page doesn't jump
      }
      const y = Math.max(0, t.clientY - startY);
      paint((y * 0.55) / (1 + y / 600));
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (!pulling) return;
      if (dist >= PULL_TRIGGER) refresh();
      else settle(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      stop?.();
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  return (
    <div style={{ position: "relative" }}>
      <div ref={spinRef} aria-hidden style={{ position: "absolute", top: 0, left: "50%", opacity: 0, color: "var(--ink-dim)", pointerEvents: "none" }}>
        <span ref={ticksRef} className={busy ? "tvt-ptr-spin" : undefined} style={{ display: "inline-flex" }}><ActivityIcon /></span>
      </div>
      {busy && <span role="status" className="sr-only">Refreshing</span>}
      <div ref={bodyRef}>{children}</div>
    </div>
  );
}

/* downloadBlob — save a Blob as a file. Revoking the URL in the same tick
   as click() can cancel the download in Safari, so release it later. */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Icons: 1.6px strokes on a 24 grid, like SF Symbols at regular weight. */
function Svg({ size = 20, children, sw = 1.6 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{children}</svg>
  );
}
function XIcon({ size = 13 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M2 2l10 10M12 2L2 12" />
    </svg>
  );
}
function PlusIcon({ size = 18 }) {
  return <Svg size={size} sw={2}><path d="M12 5v14M5 12h14" /></Svg>;
}
function MinusIcon({ size = 18 }) {
  return <Svg size={size} sw={2}><path d="M5 12h14" /></Svg>;
}
function GearIcon({ size = 18 }) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </Svg>
  );
}
function PlayIcon({ size }) {
  return <Svg size={size}><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5.5-3.5z" /></Svg>;
}
function BookmarkIcon({ size }) {
  return <Svg size={size}><path d="M7 4h10v16l-5-3.6L7 20z" /></Svg>;
}
function CheckCircleIcon({ size }) {
  return <Svg size={size}><circle cx="12" cy="12" r="9" /><path d="M8 12.3l2.7 2.7L16 9.6" /></Svg>;
}
const STAR_PATH = "M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z";
const STAR_HALF_PATH = "M12 3.2L9.3 8.8l-6.1.8 4.5 4.2-1.1 6 5.4-2.9z"; // its left half
/* half: an outline with its left half filled, for a half-star rating. */
function StarIcon({ size = 14, filled, half }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      {half && !filled && <path d={STAR_HALF_PATH} fill="currentColor" stroke="none" />}
      <path d={STAR_PATH} />
    </svg>
  );
}
function CompassIcon({ size }) {
  return <Svg size={size}><circle cx="12" cy="12" r="9" /><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z" /></Svg>;
}
function PersonIcon({ size }) {
  return <Svg size={size}><circle cx="12" cy="8.5" r="3.6" /><path d="M5 19.6c1.3-3.3 3.9-4.9 7-4.9s5.7 1.6 7 4.9" /></Svg>;
}
function CameraIcon({ size = 18 }) {
  return <Svg size={size} sw={2}><path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4z" /><circle cx="12" cy="13.2" r="3.2" /></Svg>;
}
function SearchIcon({ size = 17 }) {
  return <Svg size={size} sw={2}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></Svg>;
}
function CheckIcon({ size = 18 }) {
  return <Svg size={size} sw={2.4}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
}
/* iOS's activity indicator: eight ticks fading round the circle. */
function ActivityIcon({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1="12" y1="2.5" x2="12" y2="7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
          opacity={1 - i * 0.11} transform={`rotate(${-i * 45} 12 12)`} />
      ))}
    </svg>
  );
}
const CHEVRONS = { left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", down: "M5 9l7 7 7-7", up: "M5 15l7-7 7 7" };
function ChevronIcon({ size = 14, dir = "right" }) {
  return <Svg size={size} sw={2.2}><path d={CHEVRONS[dir] || CHEVRONS.right} /></Svg>;
}
function MoreIcon({ size = 18 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5.5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="18.5" cy="12" r="1.9" />
    </svg>
  );
}
function TvIcon({ size }) {
  return <Svg size={size}><rect x="3" y="5.5" width="18" height="12.5" rx="2.5" /><path d="M8.5 21h7" /></Svg>;
}
function FilmIcon({ size }) {
  return <Svg size={size}><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="M8 3.5v17M16 3.5v17M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4" /></Svg>;
}
function TrashIcon({ size }) {
  return <Svg size={size}><path d="M4.5 7h15M10 4h4M6.5 7l1 13h9l1-13M10 11v6M14 11v6" /></Svg>;
}
function PencilIcon({ size }) {
  return <Svg size={size}><path d="M15.5 5.5l3 3L8 19l-4 1 1-4z" /></Svg>;
}
function ForwardIcon({ size }) {
  return <Svg size={size}><path d="M5 6l7 6-7 6zM13 6l7 6-7 6z" /></Svg>;
}
function UploadIcon({ size }) {
  return <Svg size={size}><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v5h14v-5" /></Svg>;
}
function PaletteIcon({ size }) {
  return <Svg size={size}><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.3-1.6-1.3-2.8 0-1 .8-1.6 1.8-1.6h2a4.2 4.2 0 0 0 4.2-4.2c0-3.7-3.8-6.7-8.5-6.7z" /><circle cx="7.6" cy="11.5" r="1" /><circle cx="10" cy="7.6" r="1" /><circle cx="14.6" cy="7.8" r="1" /></Svg>;
}
function KeyIcon({ size }) {
  return <Svg size={size}><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2" /></Svg>;
}
function CloudIcon({ size }) {
  return <Svg size={size}><path d="M7 18.5h10.5a4 4 0 0 0 .4-8A6 6 0 0 0 6.3 9.6 4.5 4.5 0 0 0 7 18.5z" /></Svg>;
}
function InfoIcon({ size }) {
  return <Svg size={size}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.1" /></Svg>;
}
/* A sparkle, for anime (AniList). */
function AnimeIcon({ size }) {
  return <Svg size={size}><path d="M12 3.5l1.9 5.2 5.6 1.8-5.6 1.9L12 17.6l-1.9-5.2-5.6-1.9 5.6-1.8z" /><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" /></Svg>;
}
function CalendarIcon({ size }) {
  return <Svg size={size}><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Svg>;
}
function GridIcon({ size }) {
  return <Svg size={size}><rect x="4" y="4" width="6.5" height="7.5" rx="1.6" /><rect x="13.5" y="4" width="6.5" height="7.5" rx="1.6" /><rect x="4" y="14.5" width="6.5" height="5.5" rx="1.6" /><rect x="13.5" y="14.5" width="6.5" height="5.5" rx="1.6" /></Svg>;
}
function EyeOffIcon({ size }) {
  return <Svg size={size}><path d="M4 4l16 16M9.9 6.2A9.6 9.6 0 0 1 12 6c5 0 8 4 9 6a14 14 0 0 1-2.7 3.4M6.4 7.8A14 14 0 0 0 3 12c1 2 4 6 9 6a9 9 0 0 0 4-.9M10 10.2a2.8 2.8 0 0 0 3.9 3.9" /></Svg>;
}
function GlobeIcon({ size }) {
  return <Svg size={size}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.5 3.8 5.6 3.8 9s-1.2 6.5-3.8 9c-2.6-2.5-3.8-5.6-3.8-9S9.4 5.5 12 3z" /></Svg>;
}
function RowsIcon({ size }) {
  return <Svg size={size}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>;
}
function ArchiveIcon({ size }) {
  return <Svg size={size}><rect x="3.5" y="4.5" width="17" height="4.5" rx="1" /><path d="M5 9v10.5h14V9M10 13h4" /></Svg>;
}

Object.assign(window, {
  Card, SegToggle, iconBtn, primaryBtn, ghostBtn, accentBtn, wideBtn, bigBtn, fieldStyle,
  prefersReducedMotion, useFoldAway, Count, useJustLoaded, AnimatedRow, Collapse,
  showToast, ToastHost, askConfirm, ConfirmHost, showMenu, MenuHost, MoreButton,
  useFold, FoldChevron, FoldSection, Picker, ScreenTitle, SectionHeader, ProgressBar,
  ModalFrame, ModalHead, springTo, useModalDismiss, PullToRefresh, downloadBlob, useLongPress,
  XIcon, PlusIcon, MinusIcon, GearIcon, PlayIcon, BookmarkIcon, CheckCircleIcon, StarIcon,
  CompassIcon, PersonIcon, CameraIcon, SearchIcon, CheckIcon, ChevronIcon, ActivityIcon, MoreIcon,
  TvIcon, FilmIcon, TrashIcon, PencilIcon, ForwardIcon, UploadIcon, PaletteIcon, KeyIcon, CloudIcon, ArchiveIcon, CalendarIcon, GridIcon, RowsIcon, EyeOffIcon, GlobeIcon, InfoIcon, AnimeIcon,
});
