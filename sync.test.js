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
