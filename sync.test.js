/* sync.test.js — the promise sync makes, checked on each push: a list is
   never emptied or overwritten by signing in, or by either side losing its
   copy. Runs the merge rules from cloud.jsx on made-up titles.
   Run: npm install --no-save @babel/standalone@7.29.0 && node sync.test.js */
"use strict";
const fs = require("fs");
const assert = require("assert");
const Babel = require("@babel/standalone");

const code = Babel.transform(fs.readFileSync("cloud.jsx", "utf8"), { presets: ["react"] }).code;
const store = {};
const { mergeRemote, pendingRows, needsFullPull } = new Function("React", "localStorage", "window", "normaliseItem",
  `${code}; return { mergeRemote, pendingRows, needsFullPull };`)(
  {}, { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, {}, (x) => (x && x.title ? x : null));

const at = (day) => `2026-01-${String(day).padStart(2, "0")}T00:00:00.000Z`;
const item = (id, day, title = id) => ({ id, title, updated: at(day) });
const row = (id, day, title) => ({ id, data: item(id, day, title), deleted: false });
const gone = (id, day) => ({ id, data: { id, updated: at(day) }, deleted: true });
const ids = (list) => list.map((i) => i.id).sort().join();
const sent = (list) => list.map((r) => (r.deleted ? "-" : "+") + r.id).sort().join();
// One sync: what this device holds after it, and what it sends.
const sync = (local, rows, synced = {}, graves = {}, full = true) => {
  const m = mergeRemote(local, rows, synced, graves, full);
  return { has: ids(m.items), items: m.items, sends: sent(pendingRows(m.items, m.synced, m.graves)), graves: ids(Object.keys(m.graves).map((id) => ({ id }))) };
};
const test = (name, fn) => { fn(); console.log("✓ " + name); };

test("first sign-in, empty account: everything is kept and sent", () => {
  const r = sync([item("a", 1), item("b", 2)], []);
  assert.deepStrictEqual([r.has, r.sends], ["a,b", "+a,+b"]);
});
test("a new device gets the account's list and sends nothing", () => {
  const r = sync([], [row("a", 1), row("b", 2)]);
  assert.deepStrictEqual([r.has, r.sends], ["a,b", ""]);
});
test("two lists merge, and the newer edit wins each way", () => {
  const r = sync([item("a", 5, "mine"), item("b", 1, "mine"), item("c", 1)], [row("a", 2, "theirs"), row("b", 3, "theirs"), row("d", 1)]);
  assert.deepStrictEqual([r.has, r.sends], ["a,b,c,d", "+a,+c"]);
  assert.deepStrictEqual(r.items.filter((i) => i.id < "c").map((i) => i.title), ["mine", "theirs"]);
});
test("a list lost from this device comes back; nothing is deleted online", () => {
  const synced = { a: at(1), b: at(1) };
  assert.ok(needsFullPull([], synced, {}));
  const r = sync([], [row("a", 1), row("b", 1)], synced);
  assert.deepStrictEqual([r.has, r.sends], ["a,b", ""]);
});
test("an online copy that lost its rows is filled again from here", () => {
  const r = sync([item("a", 1), item("b", 1)], [], { a: at(1), b: at(1) });
  assert.deepStrictEqual([r.has, r.sends], ["a,b", "+a,+b"]);
});
test("a delete made here is sent, and only that one", () => {
  const synced = { a: at(1), b: at(1) };
  assert.ok(!needsFullPull([item("b", 1)], synced, { a: at(2) }));
  const r = sync([item("b", 1)], [], synced, { a: at(2) }, false);
  assert.deepStrictEqual([r.has, r.sends], ["b", "-a"]);
});
test("a delete made elsewhere is followed, unless it was edited here since", () => {
  assert.strictEqual(sync([item("a", 1)], [gone("a", 2)], { a: at(1) }, {}, false).has, "");
  const r = sync([item("a", 3)], [gone("a", 2)], { a: at(1) }, {}, false);
  assert.deepStrictEqual([r.has, r.sends], ["a", "+a"]);
});
test("deleted here but edited elsewhere since: it stays", () => {
  const r = sync([], [row("a", 5)], { a: at(1) }, { a: at(2) }, false);
  assert.deepStrictEqual([r.has, r.sends, r.graves], ["a", "", ""]);
});
test("an old copy here (a save that failed) isn't sent over the newer one", () => {
  assert.ok(needsFullPull([item("a", 1)], { a: at(4) }, {}));
  assert.strictEqual(sent(pendingRows([item("a", 1)], { a: at(4) }, {})), "");
});

/* ---- The watch history: dates are only ever added together ---- */
const both = [code, Babel.transform(fs.readFileSync("watchlog.jsx", "utf8"), { presets: ["react"] }).code].join("\n");
// The account's side, as neon/schema.sql has it.
const account = () => {
  const rows = new Map();
  let clock = 1;
  return {
    rows,
    call: (merge) => async (uid, path, body) => {
      if (path === "/rpc/tvt_pull_watches") {
        const list = [...rows].filter(([k, r]) => k > body.p_after && (!body.p_since || r.at > Number(body.p_since))).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, body.p_limit);
        return { at: String(clock), live: rows.size, rows: list.map(([k, r]) => [k, r.dates]) };
      }
      for (const [k, dates] of body.p_rows) {
        const was = rows.get(k)?.dates, now = merge(was || {}, dates);
        if (JSON.stringify(was) !== JSON.stringify(now)) rows.set(k, { dates: now, at: ++clock });
      }
      return body.p_rows.length;
    },
  };
};
const device = (server) => {
  const d = new Function("React", "localStorage", "window", "nowIso", "server", `${both};
    const kept = {}; const m = { log: null, skipLog: {} };
    return { log: () => JSON.parse(JSON.stringify(watchLogData())), mergeDates, setWatchTimes, mergeWatchLog, use: (f) => { cloudData = f; },
      forget: () => { watchLog = {}; watchMarks = {}; m.log = null; }, crash: () => { watchLog = {}; watchMarks = {}; },
      sync: () => syncWatches("u", m, () => true, () => {}) };`)({}, { getItem: () => null, setItem: () => {} }, {}, () => new Date().toISOString(), null);
  d.use(server.call(d.mergeDates));
  return d;
};
const later = async (name, fn) => { await fn(); console.log("✓ " + name); };
(async () => {
  const E = "t:a:1:1", M = "m:b";
  await later("watch dates: a full history uploads by itself, and an empty device is filled", async () => {
    const s = account(), phone = device(s), pad = device(s);
    phone.mergeWatchLog({ [E]: [100, 200], [M]: [300] });
    await phone.sync();
    assert.strictEqual(s.rows.size, 2);
    await pad.sync();
    assert.deepStrictEqual(pad.log(), phone.log());
    await phone.sync();
    assert.deepStrictEqual(phone.log(), { [E]: [100, 200], [M]: [300] });
  });
  await later("watch dates: two devices' dates are added together", async () => {
    const s = account(), phone = device(s), pad = device(s);
    phone.mergeWatchLog({ [E]: [100] });
    pad.mergeWatchLog({ [E]: [200], [M]: [300] });
    await phone.sync(); await pad.sync(); await phone.sync();
    assert.deepStrictEqual(phone.log(), { [E]: [100, 200], [M]: [300] });
    assert.deepStrictEqual(pad.log(), phone.log());
  });
  await later("watch dates: one you take off goes everywhere, and an old device can't bring it back", async () => {
    const s = account(), phone = device(s), pad = device(s);
    phone.mergeWatchLog({ [E]: [100, 200] });
    await phone.sync(); await pad.sync();
    const undo = phone.setWatchTimes([[E, [200]]]);
    await phone.sync(); await pad.sync();
    assert.deepStrictEqual(pad.log(), { [E]: [200] });
    pad.forget(); pad.mergeWatchLog({ [E]: [100, 200] });
    await pad.sync(); await phone.sync();
    assert.deepStrictEqual(phone.log(), { [E]: [200] });
    phone.setWatchTimes(undo); // Undo puts it back, everywhere
    await phone.sync(); await pad.sync();
    assert.deepStrictEqual([phone.log(), pad.log()], [{ [E]: [100, 200] }, { [E]: [100, 200] }]);
  });
  await later("watch dates: a device that lost its history gets it back; the account keeps every date", async () => {
    const s = account(), phone = device(s);
    phone.mergeWatchLog({ [E]: [100], [M]: [300] });
    await phone.sync();
    phone.crash();
    await phone.sync();
    assert.deepStrictEqual(phone.log(), { [E]: [100], [M]: [300] });
    s.rows.clear(); // and the other way round
    await phone.sync();
    assert.strictEqual(s.rows.size, 2);
  });
  await later("watch dates: 4,500 entries go up and come down in pages", async () => {
    const s = account(), phone = device(s), pad = device(s);
    phone.mergeWatchLog(Object.fromEntries(Array.from({ length: 4500 }, (_, i) => [`t:s${i % 90}:1:${i}`, [1000 + i]])));
    await phone.sync(); await pad.sync();
    assert.strictEqual(Object.keys(pad.log()).length, 4500);
    await phone.sync();
    assert.strictEqual(await phone.sync(), false);
  });
})().catch((e) => { console.error(e); process.exit(1); });
