// Checks the parts of the views that only think, and the setup screen. Run it with: node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { busyFor, choose, dayName, fitCompact, fitMonth, hoursFor, lanesOf, lettersFor, mount, onDay, pack, repeatText, sideBySide, stretches, timesAsLarge, understand, untilWhen, wordsFor } from "./views.js";

const at = (text) => Date.parse(`${text}Z`) / 60_000, day = (text) => Date.parse(text) / 86_400_000;
const plan = (from, to, more) => ({ from: at(from), to: at(to), title: "x", groups: [{ id: "a", name: "Sam" }], ...more });
const twelve = wordsFor({ clock: "12", week: "1" }), full = wordsFor({ clock: "24", week: "0" });

test("times as people say them", () => {
  const range = (a, b, w = twelve) => w.range(at(`2027-01-12T${a}`), at(`2027-01-12T${b}`));
  assert.equal(range("09:00", "11:00"), "9 to 11 am");
  assert.equal(range("09:30", "12:00"), "9:30 am to 12 pm");
  assert.equal(range("12:15", "13:00"), "12:15 to 1 pm");
  assert.equal(range("00:00", "00:30"), "12 to 12:30 am");
  assert.equal(range("09:00", "09:00"), "9 am");
  assert.equal(range("09:00", "11:00", full), "09:00 to 11:00");
});

test("a plan on each of its days", () => {
  const night = plan("2027-01-12T22:00", "2027-01-14T06:00"), on = (d) => twelve.on(night, day(d));
  assert.deepEqual([on("2027-01-12"), on("2027-01-13"), on("2027-01-14")], ["From 10 pm", "All day", "Until 6 am"]);
  assert.equal(onDay(night, day("2027-01-15")), false);
  assert.equal(onDay(plan("2027-01-12T22:00", "2027-01-13T00:00"), day("2027-01-13")), false);
  assert.equal(onDay(plan("2027-01-13T00:00", "2027-01-13T00:00"), day("2027-01-13")), true);
  assert.match(twelve.full(night, day("2027-01-12")), /^Tuesday.*10 pm to Thursday.*6 am$/);
  assert.match(twelve.full(plan("2027-01-12T22:00", "2027-01-13T02:00"), day("2027-01-12")), /^Today, 10 pm to 2 am$/);
});

test("names of days, and what's usual somewhere", () => {
  const today = day("2026-12-31");
  assert.deepEqual([0, 1, -1].map((n) => dayName(today + n, today)), ["Today", "Tomorrow", "Yesterday"]);
  assert.deepEqual(["en-US", "de-DE", "en-GB"].map((l) => wordsFor({}, l).first), [0, 1, 1]);
  assert.deepEqual(["en-US", "de-DE", "en-CA"].map((l) => wordsFor({}, l).hour(15)), ["3 pm", "15:00", "3 pm"]);
});

test("busy until, through what follows right after, and free until", () => {
  const plans = [plan("2027-01-12T09:00", "2027-01-12T10:00"), plan("2027-01-12T10:00", "2027-01-12T11:00"), plan("2027-01-12T10:30", "2027-01-12T10:45"), plan("2027-01-12T15:00", "2027-01-12T16:00")];
  assert.deepEqual(untilWhen(plans, at("2027-01-12T09:30")), { busy: true, until: at("2027-01-12T11:00") });
  assert.deepEqual(untilWhen(plans, at("2027-01-12T11:00")), { busy: false, until: at("2027-01-12T15:00") });
  assert.deepEqual(untilWhen(plans, at("2027-01-12T16:00")), { busy: false, until: null });
  assert.deepEqual(stretches(plans).map((s) => s.plans.length), [1, 2, 1]);
});

test("busy past midnight says until when, and all day only for the whole day", () => {
  const end = at("2027-01-13T00:00"), now = at("2027-01-12T23:00"), say = (...plans) => busyFor(plans, now, end, twelve);
  assert.equal(say(plan("2027-01-12T22:00", "2027-01-13T06:00")), "Busy until 6 am");
  assert.equal(say(plan("2027-01-12T22:00", "2027-01-13T00:00")), "Busy until 12 am");
  assert.equal(say(plan("2027-01-12T22:00", "2027-01-15T00:00")), "Busy from now on");
  assert.equal(say(plan("2027-01-12T00:00", "2027-01-13T00:00")), "Busy all day");
  assert.equal(say(plan("2027-01-11T20:00", "2027-01-13T06:00")), "Busy all day");
  assert.equal(say(plan("2027-01-11T20:00", "2027-01-12T09:00"), plan("2027-01-12T22:00", "2027-01-13T06:00")), "Busy until 6 am");
});

test("plans that overlap are next to each other", () => {
  const spots = sideBySide([plan("2027-01-12T09:00", "2027-01-12T11:00"), plan("2027-01-12T10:00", "2027-01-12T12:00"), plan("2027-01-12T11:00", "2027-01-12T12:00"), plan("2027-01-12T14:00", "2027-01-12T15:00")]);
  assert.deepEqual(spots.map((s) => [s.at, s.of]), [[0, 2], [1, 2], [0, 2], [0, 1]]);
});

test("the same plan in several calendars is one, but two hidden ones are two", () => {
  const said = understand({
    today: "2027-01-12", groups: [{ id: "a", name: "Sam" }, { id: "b", name: "Maya" }], calendars: [{ id: "1", group: "a", counts: true }, { id: "2", group: "b", counts: true }],
    plans: ["1", "2"].flatMap((cal) => [{ id: `p${cal}`, cal, title: "Parents' evening", start: "2027-01-12T18:00", end: "2027-01-12T19:00" }, { id: `h${cal}`, cal, start: "2027-01-12T08:00", end: "2027-01-12T09:00" }]),
  });
  const all = choose(said.plans, () => true);
  assert.deepEqual(all.map((p) => [p.title, p.groups.map((g) => g.name)]), [["Parents' evening", ["Sam", "Maya"]], [undefined, ["Sam"]], [undefined, ["Maya"]]]);
  assert.equal(said.plans[0].groups.length, 1, "what came from the server stays as it was");
  assert.deepEqual(choose(said.plans, (c) => c.group === "b").length, 2);
});

test("a week's plans in lines", () => {
  const whole = (from, to) => plan(`${from}T00:00`, `${to}T00:00`, { allDay: true }), first = day("2027-01-10");
  const lanes = lanesOf([whole("2027-01-08", "2027-01-12"), whole("2027-01-11", "2027-01-13"), whole("2027-01-13", "2027-01-20"), whole("2027-01-17", "2027-01-18"), plan("2027-01-12T23:00", "2027-01-13T00:00")], first);
  assert.deepEqual(lanes.map((l) => [l.lane, l.from, l.to]), [[0, 0, 2], [1, 1, 3], [0, 2, 3], [0, 3, 7]]);
});

// ---- What fits in a tile ------------------------------------------------------------------------------------------------------

/** The room in a tile of some cells, in letters, about as the views measure it. */
const room = (cols, rows) => [(cols - 0.14) / 0.3 - 1.3, (rows - 0.14) / 0.3 - 0.9];

test("compact: every size has something to show, and never more than fits", () => {
  for (let cols = 4; cols <= 24; cols++) for (let rows = 2; rows <= 12; rows++) for (let n = 1; n <= 12; n++) {
    const [wide, tall] = room(cols, rows), fit = fitCompact(wide, tall, n), at = `${cols}x${rows} with ${n}`;
    assert.ok(fit.z >= 1, at);
    if (fit.look === "words") {
      const lines = Math.ceil((fit.shown + (fit.shown < n)) / fit.columns);
      assert.ok(fit.shown >= 1 && fit.shown <= n && lines * 1.29 * fit.z <= tall, at);
    } else {
      const head = !fit.title ? 0 : fit.line ? 1.4 : 1.2 + 1.7 * (n === 1 ? 1 : fit.days);
      assert.ok(fit.row >= 1.29 && (head + fit.row * fit.days * n) * fit.z <= tall + 0.01, at);
    }
  }
});

test("compact: words when it's small, bars when there's room, and then tomorrow and larger letters", () => {
  const fit = (cols, rows, n) => fitCompact(...room(cols, rows), n);
  assert.deepEqual([fit(4, 2, 4).look, fit(4, 2, 4).shown], ["words", 4]);
  assert.deepEqual([fit(4, 2, 8).look, fit(4, 2, 8).shown], ["words", 3], "three, and \"and 5 more\"");
  assert.deepEqual([fit(12, 2, 8).look, fit(12, 2, 8).shown], ["words", 8], "next to each other in a low, wide tile");
  assert.deepEqual([fit(12, 2, 4).look, fit(12, 4, 4).look, fit(4, 8, 4).look], ["beside", "beside", "above"]);
  assert.deepEqual([fit(12, 4, 4).days, fit(12, 6, 4).days, fit(12, 12, 4).days], [1, 2, 2]);
  assert.ok(fit(12, 12, 4).z > fit(12, 6, 4).z);
  assert.equal(fit(6, 12, 1).days, 7, "one person has a row for each day");
});

const steps = Array.from({ length: 11 }, (_, i) => (60 + i * 10) / 100);
const rising = (list) => assert.deepEqual(list, [...list].sort((a, b) => a - b));

test("text size: smaller is as small as asked, larger is as near to it as something fits", () => {
  /** How many times as large each could be, from the one that shows the most to the one that shows the least. */
  const among = (...most) => (n) => most.findIndex((m) => m >= n);
  assert.deepEqual(steps.map((s) => timesAsLarge(s, () => -1)), [0.6, 0.7, 0.8, 0.9, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([1.1, 1.3, 1.6].map((s) => timesAsLarge(s, among(1, 1.25, 1.5))), [1.1, 1.25, 1.5]);
  assert.equal(timesAsLarge(1.6, among(1.5, 1.6)), 1.5, "a little smaller, with more in it");
  for (const most of [[1, 1.03, 1.3], [1.02, 1.18, 1.22, 1.6], [1.12], [1, 1.44, 1.52]]) rising(steps.map((s) => timesAsLarge(s, among(...most))));
  assert.equal(lettersFor(0.6, 10, true).times(1.5, () => 0).toFixed(2), "0.87", "on a phone, no smaller than 13 pixels");
});

test("text size: what a finger presses stays high enough, and at 100 percent it's as it was", () => {
  assert.equal(lettersFor(0.6, 27, false).press(1.45, 0.6), 1.45);
  assert.equal(lettersFor(1, 27, true).press(1.45, 1), 1.45);
  assert.ok(lettersFor(0.6, 27, true).press(1.45, 0.6) * 0.6 * 27 >= 32);
  assert.equal(Math.round(lettersFor(0.6, 15, true).press(1.45, 0.6) * 0.6 * 15), Math.round(1.45 * 15), "no higher than it was where that was lower");
});

test("text size: compact and a month follow it in every tile, and show more or less", () => {
  for (const finger of [false, true]) for (let cols = 4; cols <= 24; cols += 2) for (let rows = 3; rows <= 12; rows++) {
    const [wide, tall] = room(cols, rows), at = `${cols}x${rows}`;
    for (const n of [1, 4, 9]) {
      const usual = fitCompact(wide, tall, n), fits = steps.map((s) => fitCompact(wide, tall, n, lettersFor(s, 27, finger)));
      rising(fits.map((f) => Math.round(f.z * 1000)));
      fits.slice(0, 5).forEach((f, i) => assert.equal(f.z.toFixed(4), (usual.z * steps[i]).toFixed(4), at));
      for (const f of fits) if (f.look !== "words") assert.ok((f.row * f.days * n) * f.z <= tall + 0.01, at);
    }
    const usual = fitMonth(wide, tall, 6), fits = steps.map((s) => fitMonth(wide, tall, 6, lettersFor(s, 27, finger)));
    rising(fits.map((f) => Math.round(f.z * 1000)));
    fits.slice(0, 5).forEach((f, i) => { assert.equal(f.z.toFixed(4), (usual.z * steps[i]).toFixed(4), at); assert.ok(f.weeks >= usual.weeks, at); });
  }
  assert.ok(fitCompact(...room(12, 6), 1, lettersFor(0.6)).days > fitCompact(...room(12, 6), 1).days, "more days when they're smaller");
  assert.equal(fitCompact(...room(6, 3), 4, lettersFor(1.6)).shown, 2, "fewer people when they're larger, and \"and 2 more\"");
});

test("a month: weeks with titles, or dots with what's next where there's room", () => {
  const fit = (cols, rows) => fitMonth(...room(cols, rows), 6);
  for (let cols = 3; cols <= 24; cols++) for (let rows = 3; rows <= 20; rows++) assert.ok(fit(cols, rows)?.weeks >= 1, `${cols}x${rows}`);
  assert.ok(fit(12, 12).titles && !fit(12, 12).under && fit(12, 20).under);
  assert.ok(fit(12, 6).beside && !fit(12, 6).titles);
  assert.ok(fit(4, 12).under);
  assert.equal(fit(4, 4).weeks, 6);
  assert.ok(fit(3, 3).weeks < 6, "a tile too low for a month has fewer weeks");
});

test("rows: whole ones only, in columns, and how many are left out", () => {
  const day = (n, high = 1) => ({ head: 1, items: Array(n).fill(high) }), parts = (p) => p.columns.map((c) => c.map((x) => [x.day, x.from, x.to, x.left]));
  assert.deepEqual(parts(pack([day(2), day(1)], 5, 1, 1)), [[[0, 0, 2, 0], [1, 0, 1, 0]]]);
  assert.deepEqual(parts(pack([day(5)], 5, 1, 1)), [[[0, 0, 3, 2]]], "a heading, three rows, and \"and 2 more\"");
  assert.deepEqual(parts(pack([day(4)], 5, 1, 1)), [[[0, 0, 4, 0]]], "nothing to say when the last one fits");
  assert.deepEqual(parts(pack([day(2), day(3)], 5, 1, 1)), [[[0, 0, 2, 0]]], "no heading with nothing under it");
  assert.deepEqual(parts(pack([day(2), day(3)], 5, 2, 1)), [[[0, 0, 2, 0]], [[1, 0, 3, 0]]], "a day that fits in the next column stays whole");
  assert.deepEqual(parts(pack([day(6)], 5, 2, 1)), [[[0, 0, 4, 0]], [[0, 4, 6, 0]]]);
  assert.deepEqual(parts(pack([day(15)], 3, 1, 1)), [[[0, 0, 1, 14]]]);
  assert.equal(pack([day(2), day(3)], 5, 1, 1).whole, false);
  assert.equal(pack([day(3)], 5, 1, 1).used, 4);
});

test("the hours of a day: all that's planned, or else from about now", () => {
  assert.deepEqual(hoursFor([[540, 660]], 14), [8, 18]);
  assert.deepEqual(hoursFor([[390, 1290]], 23), [6, 22]);
  assert.deepEqual(hoursFor([[390, 1290]], 14, 10 * 60 + 8), [9, 19]);
  assert.deepEqual(hoursFor([[390, 1290]], 14, 21 * 60), [12, 22]);
  const [from, to] = hoursFor([], 60);
  assert.ok(from <= 8 && to - from >= 19 && to <= 24, "more hours when there's more room");
});

// ---- Setting up, with a stand-in for the page --------------------------------------------------------------------------------

/** As much of an element as the views need to be drawn, pressed and typed in. */
class Element extends EventTarget {
  constructor(tag) {
    super();
    Object.assign(this, { tagName: tag, children: [], parent: null, attributes: {}, dataset: {}, value: "", checked: false, disabled: false, hidden: false, scrollTop: 0 });
    this.style = { setProperty() {} };
    this.classList = { add() {}, remove() {} };
  }
  setAttribute(name, value) { if (name in this) this[name] = value; else this.attributes[name] = String(value); }
  append(...more) { for (const e of more) { if (e instanceof Element) e.parent = this; this.children.push(e); } }
  replaceChildren(...more) { for (const e of this.children) if (e instanceof Element) e.parent = null; this.children = []; this.append(...more.filter((e) => e !== "")); }
  get childElementCount() { return this.children.filter((e) => e instanceof Element).length; }
  get textContent() { return this.children.map((e) => e.textContent ?? e).join(""); }
  get all() { return this.children.flatMap((e) => (e instanceof Element ? [e, ...e.all] : [])); }
  matches(one) { return one[0] === "#" ? this.attributes.id === one.slice(1) : one[0] === "." ? one.slice(1).split(".").every((c) => this.attributes.class?.split(" ").includes(c)) : one === "[data-key]" ? !!this.dataset.key : this.tagName === one; }
  querySelectorAll(some) { return this.all.filter((e) => some.split(", ").some((one) => e.matches(one))); }
  querySelector(some) { return this.querySelectorAll(some)[0] ?? null; }
  getRootNode() { return { activeElement: null }; }
  scrollIntoView() {}
  get clientWidth() { return tile[0] * 90; }
  get clientHeight() { return tile[1] * 90; }
  getBoundingClientRect() { return { top: 0, left: 0, width: 90, height: 40, bottom: 40 }; }
  focus() {}
}
let tile = [12, 8];
globalThis.getComputedStyle = () => ({ fontSize: "27px", paddingLeft: "16px", paddingTop: "12px", paddingBottom: "12px", lineHeight: "30px" });
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { hidden: false, createElement: (tag) => new Element(tag), createElementNS: (_, tag) => new Element(tag) };
const page = new EventTarget(); // for `pointerup` anywhere
globalThis.addEventListener = page.addEventListener.bind(page);
globalThis.removeEventListener = page.removeEventListener.bind(page);

const soon = () => new Promise((ok) => setTimeout(ok, 5));
const groups = [{ id: "person:1", name: "Sam", color: "#b4552d", person: true }, { id: "everyone", name: "Everyone", color: "#5b6470" }];
const link = { id: "c1", kind: "link", name: "Sam's work", group: "person:1", counts: true, titles: true, found: 12, skipped: 0 };

/** Mounts a view, and gives what the tests need. `known` is what the server half says, and can change. */
async function show(t, view, known = { calendars: [] }, more = {}) {
  const el = new Element("div"), did = [], sent = [];
  let refresh;
  const frame = {
    view, settings: {}, opened: null, example: false, face: () => null, onRefresh: (handler) => { refresh = handler; },
    openSetup: () => did.push("setup"), openFull: () => did.push("full"), close: () => did.push("close"),
    call: async (path, body) => {
      if (body) { sent.push({ path, body }); return { id: "new", found: 3, skipped: 0 }; }
      if (known.down) throw new Error("Can't reach your frame.");
      return path === "setup" ? { today: "2027-01-12", groups, colors: ["#3f7a2c"], calendars: known.calendars } : { today: "2027-01-12", timezone: "UTC", groups, calendars: known.calendars, plans: [], any: known.calendars.length > 0, loading: false };
    },
    ...more,
  };
  const leave = mount(el, frame);
  let here = true;
  const away = () => { if (here) leave(); here = false; };
  t.after(away);
  await soon();
  const button = (label) => el.all.find((e) => e.tagName === "button" && (e.attributes["aria-label"] === label || e.textContent.includes(label)));
  return {
    el, did, sent, away, button, titles: () => el.querySelectorAll("h1, h2").map((e) => e.textContent),
    press(label) { assert.ok(button(label), `there's a button "${label}"`); button(label).dispatchEvent(new Event("click")); },
    type(id, text) { const field = el.querySelector(`#${id}`); field.value = text; field.dispatchEvent(new Event("input")); },
    async refresh() { refresh(); await soon(); },
  };
}

test("setting up opens to the list, without a title or a way back of its own", async (t) => {
  const { el, titles, button, did, press } = await show(t, "setup", { calendars: [link] });
  assert.deepEqual(titles(), ["Google", "Other calendars", "Regular hours", "Groups"]);
  assert.match(el.textContent, /Sam's workFor Sam\. 12 events/);
  assert.equal(button("Back"), undefined);
  press("Done");
  assert.deepEqual(did, ["close"]);
});

test("the page has the month's name in full, and a short one for a phone", async (t) => {
  const { el } = await show(t, "page", { calendars: [link] }), [whole, brief] = ["whole", "brief"].map((c) => el.all.find((e) => e.attributes.class === c)?.textContent);
  assert.match(whole, /January 2027/);
  assert.match(brief, /Jan 2027/);
});

test("everything that leads to setting up asks the frame for it", async (t) => {
  for (const [view, label] of [["compact", "Tap to add one"], ["standard", "Tap to add one"], ["page", "Set up calendars"], ["page", "Add a calendar"]]) {
    const { press, did } = await show(t, view);
    press(label);
    assert.deepEqual(did, ["setup"], `${view}: ${label}`);
  }
});

test("where nobody may set up, nothing leads there, and it says who can", async (t) => {
  for (const [view, text] of [["compact", "Someone who signs in can add calendars"], ["standard", "Someone who signs in can add calendars"]]) {
    const { press, did, el } = await show(t, view, undefined, { maySetUp: false });
    assert.match(el.textContent, /Not set up yet/);
    press(text);
    assert.deepEqual(did, ["full"], view); // plans can still be added there
  }
  const empty = await show(t, "page", undefined, { maySetUp: false });
  assert.match(empty.el.textContent, /Someone who signs in can add your calendars\. Or start with an event of your own/);
  assert.equal(empty.button("Add a calendar"), undefined);
  assert.ok(empty.button("Add an event"));
  for (const [maySetUp, hidden] of [[false, true], [true, false], [undefined, false]]) {
    const { button } = await show(t, "page", { calendars: [link] }, { maySetUp });
    assert.deepEqual([button("Set up calendars").hidden, button("Read the calendars again").hidden], [hidden, false], String(maySetUp));
  }
});

test("tiles draw at every size and in every look, and a private plan stays Busy", async (t) => {
  t.after(() => { tile = [12, 8]; });
  const today = Math.floor(Date.now() / 86_400_000), on = (n) => new Date((today + n) * 86_400_000).toISOString().slice(0, 10);
  const calendars = [{ id: "c1", name: "Sam's work", group: "person:1", counts: true }, { id: "c2", name: "Family", group: "everyone", counts: true }];
  const plans = [{ id: "h", cal: "c1", start: `${on(0)}T00:10`, end: `${on(0)}T23:50` }, { id: "p", cal: "c2", title: "Fair", start: on(0), end: on(2), allDay: true }, ...Array.from({ length: 15 }, (_, i) => ({ id: `n${i}`, cal: "c2", title: `Plan ${i}`, start: `${on(1)}T${String(i + 5).padStart(2, "0")}:00`, end: `${on(1)}T${String(i + 6).padStart(2, "0")}:30` }))];
  const call = async () => ({ today: on(0), timezone: "UTC", groups, calendars, plans, any: true, loading: false });
  for (const [view, look, sizes] of [["compact", undefined, [[4, 2], [6, 3], [12, 2], [12, 12], [4, 12], [24, 12]]], ...["month", "days", "list"].map((look) => ["standard", look, [[3, 3], [6, 4], [12, 3], [4, 12], [12, 12], [24, 20]]])]) for (tile of sizes) {
    const { el, away } = await show(t, view, undefined, { settings: { look, clock: "24", week: "1" }, call }), at = `${view} ${look ?? ""} ${tile.join("x")}`;
    assert.ok(!el.textContent.includes("Can't load"), at);
    assert.match(el.textContent, view === "compact" ? /Sam.*ntil 23:50/ : look === "month" ? /MTWTFSS|MonTue/ : /Fair/, at);
    if (look === "list" && tile[1] > 3) assert.match(el.textContent, /Busy/, at);
    assert.doesNotMatch(el.textContent, /undefined|NaN/, at);
    away();
  }
});

test("a refresh changes the list, and never a form", async (t) => {
  const known = { calendars: [link] }, { el, press, type, refresh, titles } = await show(t, "setup", known);
  known.calendars = [link, { ...link, id: "c2", name: "Swimming" }];
  await refresh();
  assert.match(el.textContent, /Swimming/);
  press("Add a calendar");
  type("name", "Work");
  type("link", "https://calendar.example/sam.ics");
  const field = el.querySelector("#name");
  await refresh();
  assert.equal(el.querySelector("#name"), field, "it's still the same field");
  assert.equal(el.querySelector("#link").value, "https://calendar.example/sam.ics");
  press("Cancel");
  assert.deepEqual(titles(), ["Google", "Other calendars", "Regular hours", "Groups"]);
});

test("a refresh waits for a finger to let go of the list", async (t) => {
  const known = { calendars: [link] }, { el, refresh } = await show(t, "setup", known);
  el.dispatchEvent(new Event("pointerdown"));
  known.calendars = [];
  await refresh();
  assert.match(el.textContent, /Sam's work/);
  page.dispatchEvent(new Event("pointerup"));
  await soon();
  assert.doesNotMatch(el.textContent, /Sam's work/);
});

test("what's half typed is there when it's opened again, but not the link", async (t) => {
  const first = await show(t, "setup");
  first.press("Add a calendar");
  first.type("name", "Work");
  first.type("link", "https://calendar.example/sam.ics");
  first.away();
  const { el, press, sent, titles } = await show(t, "setup");
  assert.equal(el.querySelector("#name").value, "Work");
  assert.equal(el.querySelector("#link").value, "");
  assert.match(el.textContent, /Paste the link again/);
  press("Sam");
  press("Save");
  assert.match(el.textContent, /Paste the calendar's link\./);
  assert.equal(sent.length, 0);
  press("Cancel");
  assert.deepEqual(titles(), ["Google", "Other calendars", "Regular hours", "Groups"]);
});

test("a group made from inside a form comes back to it", async (t) => {
  const { el, press, type, sent, titles } = await show(t, "setup");
  press("Add a calendar");
  type("name", "Work");
  type("link", "https://calendar.example/sam.ics");
  press("New group");
  assert.deepEqual(titles(), ["A new group"]);
  type("name", "School");
  press("Save");
  await soon();
  assert.deepEqual(titles(), ["Add a calendar"]);
  assert.equal(el.querySelector("#link").value, "https://calendar.example/sam.ics");
  press("Save");
  await soon();
  assert.deepEqual(sent.map((s) => [s.path, s.body.name, s.body.group]), [["group", "School", undefined], ["calendar", "Work", "new"]]);
  assert.match(el.textContent, /Work: 3 events found\./);
});

test("when the frame can't be reached it says so, and what's half typed comes back later", async (t) => {
  const known = { calendars: [], down: true }, { el, press, refresh, away } = await show(t, "setup", known);
  assert.match(el.textContent, /Can't reach your frame\./);
  known.down = false;
  await refresh();
  press("Add a group");
  away();
  known.down = true;
  const again = await show(t, "setup", known);
  assert.match(again.el.textContent, /Can't reach your frame\./);
  known.down = false;
  await again.refresh();
  assert.deepEqual(again.titles(), ["A new group"]);
  again.press("Cancel");
});

/** Fills in a new calendar and presses Save. The answer comes when the test says so. */
async function saving(t, known) {
  let answer;
  const call = (path, body) => (body ? new Promise((ok, no) => { answer = { ok, no }; }) : Promise.resolve({ today: "2027-01-12", groups, colors: ["#3f7a2c"], calendars: known.calendars }));
  const first = await show(t, "setup", known, { call });
  first.press("Add a calendar");
  first.type("name", "Work");
  first.type("link", "https://calendar.example/sam.ics");
  first.press("Sam");
  first.press("Save");
  return { first, call, done() { known.calendars = [link]; answer.ok({ id: "c1", found: 12, skipped: 0 }); return soon(); }, fail(text) { answer.no(new Error(text)); return soon(); } };
}

test("a calendar saved after someone left doesn't leave its form behind", async (t) => {
  const known = { calendars: [] }, { first, done } = await saving(t, known);
  first.away();
  await done();
  const { el, titles } = await show(t, "setup", known);
  assert.deepEqual(titles(), ["Google", "Other calendars", "Regular hours", "Groups"]);
  assert.match(el.textContent, /Sam's work/);
});

test("coming back while it's still saving shows that, and then the list", async (t) => {
  const known = { calendars: [] }, { first, call, done } = await saving(t, known);
  first.away();
  const { el, titles, button } = await show(t, "setup", known, { call });
  assert.equal(button("One moment").disabled ?? button("One moment").attributes.disabled !== undefined, true);
  assert.match(el.textContent, /Reading the calendar/);
  assert.doesNotMatch(el.textContent, /Paste the link again/);
  await done();
  assert.deepEqual(titles(), ["Google", "Other calendars", "Regular hours", "Groups"]);
  assert.match(el.textContent, /Work: 12 events found\./);
});

test("when saving goes wrong after someone left, the form is there with what went wrong", async (t) => {
  const known = { calendars: [] }, { first, fail } = await saving(t, known);
  first.away();
  await fail("That link doesn't work.");
  const { el, press } = await show(t, "setup", known);
  assert.equal(el.querySelector("#name").value, "Work");
  assert.match(el.textContent, /That link doesn't work\./);
  press("Cancel");
});

test("Cancel while it's saving stays cancelled, also for the next form", async (t) => {
  const known = { calendars: [] }, { first, done } = await saving(t, known);
  first.press("Cancel");
  first.press("Add a calendar");
  first.type("name", "Swimming");
  await done();
  assert.equal(first.el.querySelector("#name").value, "Swimming");
  assert.ok(first.button("Save"));
  first.press("Cancel");
  await soon();
  assert.match(first.el.textContent, /Sam's work/);
});

// ---- Plans kept on the frame ---------------------------------------------------------------------------------------------------

test("how often a plan repeats, in words", () => {
  const say = (p) => repeatText({ start: "2027-01-12T16:00", ...p }, day("2027-01-12"));
  assert.equal(say({ repeat: "weekly", weekdays: [2] }), "Every week on Tuesday");
  assert.equal(say({ repeat: "every 2 weeks", weekdays: [0, 1, 4], until: "2027-06-30" }), "Every 2 weeks on Mon, Thu and Sun, until June 30");
  assert.equal(say({ repeat: "monthly" }), "Every month on day 12");
  assert.equal(say({ repeat: "yearly", until: "2030-01-12" }), "Every year on January 12, until January 12, 2030");
  assert.equal(say({ repeat: "daily" }), "Every day");
});

const keptCalendar = { id: "kept", name: "Kept on this frame", groups: ["person:1", "everyone"], counts: true, change: true };
const cake = { id: "p1", cal: "kept", title: "Cake", start: "2027-01-12T17:00", end: "2027-01-12T18:00", group: "person:1" };
/** The full page with these plans. `answers` is what the server half says to a change, by path. */
let visit = 0; // someone opening the page, and not the same page made anew
async function showPage(t, plans, { answers = {}, one = {}, anew = false } = {}) {
  const sent = [], known = { plans };
  const call = async (path, body) => {
    if (body) { sent.push({ path, body: JSON.parse(JSON.stringify(body)) }); const said = answers[path]?.(body) ?? { ok: true, plan: { ...cake, ...body, id: body.id ?? "new" } }; if (said instanceof Error) throw said; return said; }
    if (path === "for") return groups;
    if (path.startsWith("plan?")) return { place: null, notes: null, plan: { ...cake, weekdays: undefined, ...one } };
    return { today: "2027-01-12", timezone: "UTC", groups, calendars: [keptCalendar, link], plans: known.plans, any: true, loading: false };
  };
  const page = await show(t, "page", undefined, { call, opened: { visit: anew ? visit : ++visit } });
  return { ...page, sent, known, bad: () => page.el.querySelector("#bad").textContent, value: (id) => page.el.querySelector(`#${id}`).value };
}

test("adding a plan starts from the chosen day, and says what's missing", async (t) => {
  const { el, press, type, sent, titles, bad, value } = await showPage(t, []);
  press("Thursday, January 14, no events");
  press("Add an event");
  await soon();
  assert.equal(titles()[0], "Add an event");
  assert.equal(value("from-day"), "2027-01-14");
  assert.match(el.textContent, /doesn't go to anyone's Google or Apple calendar/);
  press("Save");
  assert.equal(bad(), "Give it a title.");
  type("title", "Swimming");
  assert.equal(bad(), "");
  press("Save");
  assert.equal(bad(), "Choose who or what it's for.");
  press("Sam");
  type("from-time", "16:30");
  assert.equal(value("to-time"), "17:30", "it stays as long as it was");
  type("from-day", "2027-01-15");
  assert.equal(value("to-day"), "2027-01-15");
  press("Save");
  await soon();
  assert.deepEqual(sent, [{ path: "add-plan", body: { title: "Swimming", group: "person:1", place: "", notes: "", start: "2027-01-15T16:30", end: "2027-01-15T17:30", repeat: "never", weekdays: [], until: "" } }]);
  assert.equal(titles()[0], "Calendar");
});

test("a half-written plan is there again, until Cancel", async (t) => {
  const first = await showPage(t, []);
  first.press("Add an event");
  await soon();
  first.type("title", "Swimming");
  first.away(); // like a screen that's turned
  const { press, value, titles } = await showPage(t, [], { anew: true });
  assert.deepEqual([titles()[0], value("title")], ["Add an event", "Swimming"]);
  press("Back");
  press("Add an event");
  assert.equal(value("title"), "Swimming");
  press("Cancel");
  press("Add an event");
  assert.equal(value("title"), "");
  press("Cancel");
});

test("changing a plan sends only what's different", async (t) => {
  const { press, type, sent, titles } = await showPage(t, [cake]);
  press("Cake");
  press("Change");
  await soon();
  assert.equal(titles()[0], "Change this event");
  type("title", "Big cake");
  press("Save");
  await soon();
  assert.deepEqual(sent, [{ path: "change-plan", body: { title: "Big cake", id: "p1", near: null, cal: "kept" } }]);
});

test("when it can't be saved, the form stays and says why", async (t) => {
  const { press, type, bad, value } = await showPage(t, [cake], { answers: { "change-plan": () => new Error("Someone has removed this event.") } });
  press("Cake");
  press("Change");
  await soon();
  type("title", "Big cake");
  press("Save");
  await soon();
  assert.deepEqual([bad(), value("title")], ["Someone has removed this event.", "Big cake"]);
  press("Cancel");
});

test("a plan saved after someone left doesn't leave its form behind", async (t) => {
  let done;
  const { press, type, away } = await showPage(t, [cake], { answers: { "add-plan": () => new Promise((ok) => { done = ok; }) } });
  press("Add an event");
  await soon();
  type("title", "Swimming");
  press("Sam");
  press("Save");
  await soon();
  press("Back");
  away();
  done({ ok: true, plan: { ...cake, id: "new" } });
  await soon();
  const next = await showPage(t, [cake]);
  next.press("Add an event");
  assert.equal(next.value("title"), "");
  next.press("Cancel");
});

test("removing asks first: one day of a repeating plan, or all of them", async (t) => {
  const { el, press, sent, button } = await showPage(t, [{ ...cake, id: "p1.2027-01-12", repeats: "weekly", more: true }], { one: { repeat: "weekly", weekdays: [2] } });
  press("Cake");
  await soon();
  assert.match(el.textContent, /Every week on Tuesday/);
  press("Remove");
  assert.equal(sent.length, 0);
  press("Keep it");
  press("Remove");
  press("Only this day");
  await soon();
  press("Remove");
  press("All of them");
  await soon();
  assert.deepEqual(sent.map((s) => [s.path, s.body.id, s.body.all]), [["remove-plan", "p1.2027-01-12", false], ["remove-plan", "p1.2027-01-12", true]]);
  assert.equal(button("Remove"), undefined, "its details are closed");
});

test("a plan from a link says where it's changed, and one of two people can be changed for each", async (t) => {
  const { el, press, button } = await showPage(t, [{ id: "l1", cal: "c1", title: "Dentist", start: "2027-01-12T10:00", end: "2027-01-12T11:00" }, cake, { ...cake, id: "p2", group: "everyone" }]);
  press("Dentist");
  assert.match(el.textContent, /From the calendar Sam's work\. It can only be changed there\./);
  assert.equal(button("Change"), undefined);
  press("Cake");
  assert.match(el.textContent, /Kept on this frame\./);
  assert.equal(el.all.filter((e) => e.tagName === "button" && e.textContent === "Change").length, 2);
});
