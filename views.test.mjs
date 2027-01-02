// Checks the parts of the views that only think, and the setup screen. Run it with: node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { busyFor, choose, dayName, fitAgenda, fitCompact, fitLists, fitMonth, fitNext, fitSplit, fitWeek, hoursFor, lanesOf, layersOf, lettersFor, mount, onDay, pack, placeNames, readBack, repeatText, shareDays, sideBySide, soonText, spanOf, stackIn, stepsToSend, stretches, timesAsLarge, understand, untilWhen, upcoming, wordsFor } from "./views.js";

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

test("what's next: what's still to begin, and how soon", () => {
  const now = at("2027-01-12T17:00"), a = plan("2027-01-12T18:00", "2027-01-12T19:00", { title: "a" }), b = plan("2027-01-13T09:00", "2027-01-13T10:00", { title: "b" }), on = plan("2027-01-12T16:00", "2027-01-12T17:30", { title: "on" });
  assert.deepEqual(upcoming([b, on, { ...a, hours: true, title: "hours" }, a], now).map((p) => p.title), ["a", "b"]);
  assert.deepEqual(upcoming([on], now).map((p) => p.title), ["on"], "what's on now, when nothing comes after it");
  assert.equal(upcoming([a, b], now, 1).length, 1);
  const say = (from, more) => soonText(plan(from, from, more), now);
  assert.deepEqual(["2027-01-12T16:30", "2027-01-12T17:20", "2027-01-12T18:10", "2027-01-12T20:00", "2027-01-13T09:00", "2027-01-15T09:00"].map((t) => say(t)), ["Now", "In 20 min", "In 1 hour", "Tonight", "Tomorrow", "Friday, Jan 15"]);
  assert.equal(say("2027-01-12T00:00", { allDay: true }), "Today");
  assert.match(say("2028-01-15T09:00"), /2028/);
});

test("the line next to Save reads it all back", () => {
  const w = { title: "Swimming", fromDay: "2027-01-18", toDay: "2027-01-18", from: "16:00", to: "17:00", whole: false, repeat: "never", weekdays: [], until: "" }, sam = { id: "person:1", name: "Sam" }, today = day("2027-01-12");
  const say = (more, group = sam) => readBack({ ...w, ...more }, group, today, twelve).join(" | ");
  assert.equal(say({}), "Swimming for Sam | Monday, January 18, 4 to 5 pm");
  assert.equal(say({ title: " ", fromDay: "2027-01-12", toDay: "2027-01-12" }, { id: "everyone", name: "Everyone" }), "New event for everyone | Today, 4 to 5 pm");
  assert.equal(say({}, null), "Swimming | Monday, January 18, 4 to 5 pm");
  assert.equal(say({ whole: true }), "Swimming for Sam | Monday, January 18, all day");
  assert.equal(say({ whole: true, toDay: "2027-01-20" }), "Swimming for Sam | Monday, January 18 to Wednesday, January 20");
  assert.equal(say({ from: "22:00", toDay: "2027-01-19", to: "06:00" }), "Swimming for Sam | Monday, January 18, 10 pm to 6 am");
  assert.equal(say({ toDay: "2027-01-20" }), "Swimming for Sam | Monday, January 18, 4 pm to Wednesday, January 20, 5 pm");
  assert.equal(say({ repeat: "weekly", weekdays: [1] }), "Swimming for Sam | Every Monday, 4 to 5 pm");
  assert.equal(say({ repeat: "weekly", weekdays: [0, 4, 2], until: "2027-06-30" }), "Swimming for Sam | Every Tue, Thu and Sun, 4 to 5 pm, until June 30");
  assert.equal(say({ repeat: "every 2 weeks", weekdays: [1] }), "Swimming for Sam | Every 2 weeks on Monday, 4 to 5 pm");
  assert.equal(say({ repeat: "monthly" }), "Swimming for Sam | Every month on the 18th, 4 to 5 pm");
  assert.equal(say({ repeat: "monthly", fromDay: "2027-01-22", toDay: "2027-01-22", whole: true }), "Swimming for Sam | Every month on the 22nd, all day");
  assert.equal(say({ repeat: "yearly" }), "Swimming for Sam | Every January 18, 4 to 5 pm");
  assert.equal(say({ fromDay: "" }), "Swimming for Sam | ", "nothing about a day that isn't there");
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
      const usual = fitCompact(wide, tall, n, lettersFor(1, 27, finger)), fits = steps.map((s) => fitCompact(wide, tall, n, lettersFor(s, 27, finger)));
      rising(fits.map((f) => Math.round(f.z * 1000)));
      fits.slice(0, 5).forEach((f, i) => assert.equal(f.z.toFixed(4), Math.max(usual.z * steps[i], Math.min(usual.z, 13 / 27)).toFixed(4), at));
      for (const f of fits) if (f.look !== "words") assert.ok((f.row * f.days * n) * f.z <= tall + 0.01, at);
    }
    const usual = fitMonth(wide, tall, 6, lettersFor(1, 27, finger)), fits = steps.map((s) => fitMonth(wide, tall, 6, lettersFor(s, 27, finger)));
    rising(fits.map((f) => Math.round(f.z * 1000)));
    fits.slice(0, 5).forEach((f, i) => { assert.equal(f.z.toFixed(4), Math.max(usual.z * steps[i], Math.min(usual.z, 13 / 27)).toFixed(4), at); assert.ok(f.weeks >= usual.weeks, at); });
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
  for (const [c, r] of [[12, 8], [12, 6], [12, 4], [6, 4]]) assert.ok(fitMonth(...room(c, r), 6, wall).beside, `${c}x${r} has what's next beside it`);
  for (const [c, r] of [[6, 12], [6, 8], [6, 6], [4, 4]]) assert.ok(fitMonth(...room(c, r), 6, wall).under, `${c}x${r} has what's next under it`);
  assert.ok(fitMonth(...room(12, 12), 6, wall, 6).z < 1 && fitMonth(...room(12, 12), 6, wall, 1).z >= 1, "smaller letters only when they show more");
});

test("everyone's bars: three days and four where there's room, in letters that can be read", () => {
  const days = (c, r, n = 4) => fitCompact(...room(c, r), n, wall);
  assert.deepEqual([[12, 4], [12, 6], [12, 8], [12, 12], [6, 6], [6, 8]].map(([c, r]) => days(c, r).days), [1, 2, 3, 4, 2, 3]);
  for (const [c, r] of [[12, 8], [12, 12], [6, 8]]) assert.ok(days(c, r).row * days(c, r).z * 27 >= 40);
});

test("a day in the month: names while they fit, over two lines when there's room, and how many more", () => {
  const two = [2, 1], one = [1];
  assert.deepEqual(stackIn([two, one], 3, 0.5), { looks: [0, 0], left: 0 });
  assert.deepEqual(stackIn([two, two], 3, 0.5), { looks: [0, 1], left: 0 }, "the first one has the room that's left");
  assert.deepEqual(stackIn([one, one, one], 2.5, 0.5), { looks: [0, 0], left: 1 });
  assert.deepEqual(stackIn([one, one, one], 2.2, 0.5), { looks: [0], left: 2 }, "room for \"+2 more\" too");
  assert.deepEqual(stackIn([one], 1.5, 0.5, 2), { looks: [0], left: 2 }, "bars that were left out count too");
  assert.deepEqual(stackIn([[3, 2, 1], [3, 2, 1]], 4, 0.5, 0, () => 1), { looks: [1, 1], left: 0 }, "whole names for both before a time for one");
  for (let n = 0; n < 12; n++) for (let room = 1; room < 9; room += 0.3) { const { looks, left } = stackIn(Array(n).fill(two), room, 0.5); assert.ok(looks.reduce((sum, i) => sum + two[i], 0) + (left ? 0.5 : 0) <= room + 0.01 || !looks.length); assert.equal(looks.length + left, n); }
});

/** On a wall of 1080 by 1920, 12 cells wide. */
const wall = lettersFor(1, 27);

test("seven days: never more than fits, in every size and text size", () => {
  for (const letters of [lettersFor(), wall]) for (let cols = 3; cols <= 24; cols++) for (let rows = 3; rows <= 12; rows++) {
    const [wide, tall] = room(cols, rows), name = `${cols}x${rows}`;
    for (const counts of [[0, 0, 0, 0, 0, 0, 0], [1, 0, 2, 0, 0, 3, 1], [14, 6, 9, 5, 6, 3, 8]]) {
      const w = fitWeek(counts, wide, tall, letters);
      if (w.look === "columns") { assert.ok(wide / w.z / 7 >= 4.3, name); continue; }
      assert.ok(w.rows.length >= 1 && w.rows.length <= 7 && w.rows.every((n) => n >= 1), name);
      if (w.rows.length > 1) assert.ok(w.rows.reduce((sum, n) => sum + Math.max(w.flat ? 1.6 : 2.75, n * (w.flat ? 1.42 : 1.5) + (w.flat ? 0.18 : 0.6)), 0) * w.z <= tall + 0.01, name);
    }
    rising(steps.map((n) => Math.round(fitWeek([1, 1, 1, 1, 1, 1, 1], wide, tall, lettersFor(n, letters.em)).z * 1000)));
  }
  assert.equal(fitWeek([1, 1, 1, 1, 1, 1, 1], ...room(12, 6)).look, "columns");
  assert.equal(fitWeek([1, 1, 1, 1, 1, 1, 1], ...room(6, 8)).look, "list");
  assert.equal(fitWeek([7, 3, 1, 2, 3, 3, 0], ...room(6, 8), wall).hidden, 0, "a whole week in half of the wall");
});

test("small letters are never smaller than can be read", () => {
  assert.equal(Math.round(wall.small * 27), 20);
  assert.equal(Math.round(lettersFor(1, 20).small * 20), 17);
  assert.equal(lettersFor(1, 13.5).small, 1, "where cells are small, letters are already");
});

test("what's coming: a week first, then larger letters or more days, in every size", () => {
  const week = [8, 3, 1, 2, 3, 3, 2, 2, 1, 3, 3, 1, 1, 2, 2];
  const sizes = [[3, 3], [4, 4], [6, 4], [6, 6], [6, 8], [12, 6], [12, 8], [12, 12]];
  const shown = (cols, rows, days = week, more = {}) => fitAgenda(days, ...room(cols, rows), wall, { week: 7, ...more });
  for (const days of [[1], [0, 1].map(() => 1), week, Array(21).fill(6)]) for (let cols = 3; cols <= 24; cols++) for (let rows = 3; rows <= 20; rows++) {
    const [wide, tall] = room(cols, rows), it = fitAgenda(days, wide, tall, wall, { week: 7 });
    assert.ok(it.shown >= 1, `${cols}x${rows}`);
    for (const column of it.parts) assert.ok(column.reduce((sum, p) => sum + it.head + (p.to - p.from) * it.row + (p.left ? 1.35 : 0), 0) * it.z <= tall + 0.01, `${cols}x${rows}`);
  }
  for (const [small, large] of [[[4, 4], [6, 4]], [[6, 4], [6, 6]], [[6, 6], [6, 8]], [[6, 8], [12, 8]], [[12, 6], [12, 8]], [[12, 8], [12, 12]]]) assert.ok(shown(...large).shown >= shown(...small).shown, `${large} says at least as much as ${small}`);
  assert.equal(shown(12, 12).columns, 2);
  assert.ok(shown(12, 12).shown >= 22, "a whole week");
  assert.ok(sizes.every(([c, r]) => shown(c, r).z >= wall.small));
  assert.ok(shown(12, 8, [1, 1]).z > 1, "with little in it, letters grow");
  assert.ok(shown(6, 8, week, { press: 44 / 27 }).row * shown(6, 8, week, { press: 44 / 27 }).z * 27 >= 43.9, "as high as a finger needs");
  for (const [c, r] of sizes) rising(steps.map((n) => Math.round(fitAgenda(week, ...room(c, r), lettersFor(n, 27), { week: 7 }).z * 1000)));
});

test("a small tile: the next event large, and a line for each after it", () => {
  const many = (c, r, n = 30) => fitNext(n, ...room(c, r), wall);
  assert.deepEqual([[3, 3], [4, 4], [6, 2], [6, 4]].map(([c, r]) => many(c, r).shown >= (r === 4 ? 8 : 4)), [true, true, true, true]);
  assert.equal(many(6, 2).beside, true);
  assert.deepEqual([many(4, 4, 1).shown, many(4, 4, 1).rows], [1, 0], "only one has all of the tile");
  for (let n = 1; n < 30; n += 4) for (let c = 3; c <= 12; c++) for (let r = 2; r <= 4; r++) { const it = many(c, r, n), [, tall] = room(c, r); assert.ok(it.shown >= 1 && it.shown <= n); assert.ok((it.beside ? it.rows * it.line : it.hero[1] + it.rows * (it.line || 0)) * it.z <= tall + 0.01, `${c}x${r} ${n}`); rising(steps.map((s) => Math.round(fitNext(n, ...room(c, r), lettersFor(s, 27)).z * 1000))); }
});

test("a week next to a day by the hour: where there's room for both, and today is shorter first", () => {
  const week = [7, 3, 1, 2, 3, 3, 0], split = (c, r, people = 3, counts = week, letters = wall) => fitSplit(counts, people, ...room(c, r), letters);
  for (const [c, r] of [[12, 8], [12, 12], [18, 12], [24, 12]]) assert.ok(split(c, r), `${c}x${r}`);
  for (const [c, r] of [[12, 6], [6, 12], [8, 8]]) assert.equal(split(c, r), null, `${c}x${r}`);
  assert.equal(fitSplit(week, 3, ...room(12, 8), lettersFor(1, 13.5)), null, "the same number of cells on a fine grid is a small tile");
  assert.ok(fitSplit(week, 3, ...room(24, 16), lettersFor(1, 13.5)));
  assert.equal(split(12, 12, 8).columns, 0, "eight people are in one column");
  assert.equal(split(12, 12).hidden, 0);
  const busy = split(12, 8, 3, [9, 5, 4, 5, 4, 3, 4]);
  assert.ok(busy.rows[0] < 9 && busy.rows.slice(1).every((n, i) => n >= Math.min(3, [5, 4, 5, 4, 3, 4][i])));
  for (const [c, r] of [[12, 8], [12, 12], [18, 12]]) rising(steps.map((n) => Math.round(split(c, r, 3, week, lettersFor(n, 27)).z * 1000)));
});

test("events over each other like cards, and next to each other only when they start together", () => {
  const on = (a, b) => plan(`2027-01-12T${a}`, `2027-01-12T${b}`), lay = (...plans) => layersOf(plans, 45).map((s) => [s.at, s.of, s.depth, s.clear]);
  assert.deepEqual(lay(on("08:30", "15:00"), on("09:30", "11:30"), on("11:00", "12:30"), on("13:30", "15:00")), [[0, 1, 0, 60], [0, 1, 1, 90], [0, 1, 2, 90], [0, 1, 1, 90]]);
  assert.deepEqual(lay(on("09:00", "10:00"), on("09:00", "11:00")), [[0, 2, 0, 120], [1, 2, 0, 60]]);
  assert.deepEqual(lay(on("09:00", "10:00"), on("10:00", "11:00")), [[0, 1, 0, 60], [0, 1, 0, 60]]);
  assert.deepEqual(lay(...Array.from({ length: 4 }, () => on("09:00", "10:00"))).map((s) => s[1]), [4, 4, 4, 4]);
});

test("days next to each other: as many as their words need, and one that needs more is wider", () => {
  assert.deepEqual(shareDays([5, 5, 5], 30, 6), [10, 10, 10]);
  assert.deepEqual(shareDays([14, 5, 5], 30, 6), [14, 8, 8]);
  assert.equal(shareDays([14, 5, 5], 24, 6).length, 2, "fewer days before words break");
  assert.deepEqual(shareDays([40], 24, 6), [24]);
  for (let n = 1; n <= 7; n++) { const wide = shareDays([9, 3, 12, 6, 3, 8, 3].slice(0, n), 52, 5); assert.ok(Math.abs(wide.reduce((a, b) => a + b, 0) - 52) < 0.01); }
});

test("lists next to each other: as many days as fit, and then as large as they go", () => {
  const few = fitLists([2, 1, 0, 1, 2, 1, 1], ...room(6, 4), wall), many = fitLists([9, 3, 4, 3, 5, 3, 4], ...room(6, 4), wall);
  assert.ok(few.across === many.across && few.z > many.z && few.left === 0);
  for (const [c, r] of [[6, 4], [12, 4], [12, 3]]) rising(steps.map((n) => Math.round(fitLists([5, 3, 2, 4, 1, 2, 3], ...room(c, r), lettersFor(n, 27)).z * 1000)));
});

test("an event for everyone goes over all columns where nothing else is then", () => {
  const ids = ["a", "b", "c"], g = (id) => ({ id, name: id }), ev = (from, to, ...who) => plan(`2027-01-12T${from}`, `2027-01-12T${to}`, { groups: who.map(g) });
  const pizza = ev("18:00", "19:00", "everyone");
  assert.deepEqual(spanOf(pizza, ids, [pizza]), { first: 0, count: 3 });
  assert.deepEqual(spanOf(pizza, ids, [pizza, ev("18:30", "20:00", "a")]), { first: 1, count: 2 });
  assert.equal(spanOf(pizza, ids, [pizza, ...ids.map((id) => ev("18:30", "20:00", id))]), null);
  const both = ev("18:00", "19:00", "a", "b"), apart = ev("18:00", "19:00", "a", "c");
  assert.deepEqual(spanOf(both, ids, [both]), { first: 0, count: 2 });
  assert.equal(spanOf(apart, ids, [apart]), null, "not over someone who isn't in it");
  assert.equal(spanOf(ev("9:00".padStart(5, "0"), "10:00", "a"), ids, []), null);
});

test("a name that doesn't fit in its block is next to it, and never over another one", () => {
  const say = (blocks, end = 20) => placeNames(blocks, end).map((n) => n && `${n.at} ${n.room}`);
  assert.deepEqual(say([{ from: 0, to: 6, need: 5 }]), ["in 5"]);
  assert.deepEqual(say([{ from: 2, to: 4, need: 5 }]), ["after 5"]);
  assert.deepEqual(say([{ from: 16, to: 18, need: 5 }]), ["before 5"]);
  assert.deepEqual(say([{ from: 0, to: 2, need: 5 }, { from: 3, to: 4, need: 5 }]), [null, "after 5"]);
  assert.deepEqual(say([{ from: 0, to: 2, need: 5 }, { from: 7, to: 9, need: 5 }, { from: 10, to: 11, need: 5 }]), ["after 5", null, "after 5"], "the room is taken only once");
  assert.deepEqual(say([{ from: 0, to: 2, need: 6 }, { from: 6, to: 12, need: 5 }]), ["after 4", "in 5"], "cut, when most of it can be read");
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
  assert.deepEqual(parts(pack([day(1), day(3)], 5, 2, 1, true)), [[[0, 0, 1, 0], [1, 0, 2, 0]], [[1, 2, 3, 0]]], "or it goes on in the next column, so that no room is lost");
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
  setAttribute(name, value) { if (name.startsWith("data-")) this.dataset[name.slice(5)] = String(value); else if (name in this) this[name] = value; else this.attributes[name] = String(value); }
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

let visit = 0; // someone opening the page, and not the same page made anew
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

/** The full page, with what it asked for and whatever else is in the answer. */
async function pageOf(t, said = {}, more = {}) {
  const asked = [], call = async (path) => { asked.push(path); return path === "for" ? groups : path === "ideas" ? { ideas: [] } : { today: "2027-01-12", timezone: "UTC", groups, calendars: [link], plans: [], any: true, loading: false, ...said }; };
  return { ...(await show(t, "page", undefined, { call, opened: { visit: ++visit }, ...more })), asked };
}
const pressed = (el, box) => el.querySelector(box).all.filter((e) => e.attributes["aria-pressed"] === "true").map((e) => e.attributes["aria-label"] ?? e.textContent);

test("a row of months, from this one to twelve months ahead, and a year back", async (t) => {
  const { el, press, asked, button } = await pageOf(t, { reach: ["2026-11-11", "2028-02-16"] }), row = () => el.querySelector(".months").textContent;
  assert.equal(row(), "2027JanFebMarAprMayJunJulAugSepOctNovDec2028Jan");
  assert.deepEqual(pressed(el, ".months"), ["January 2027"]);
  assert.match(asked[0], /^plans\?from=2026-12-27|^plans\?from=2026-12-28/);
  press("September 2027");
  await soon();
  assert.deepEqual(pressed(el, ".months"), ["September 2027"]);
  assert.ok(asked.some((p) => /from=2027-08-(29|30)/.test(p)));
  assert.equal(button("A year ahead"), undefined);
  press("A year back");
  assert.equal(row(), "2026JanFebMarAprMayJunJulAugSepOctNovDec2027Jan");
  assert.deepEqual(pressed(el, ".months"), [], "what's below stays what it was until another month is pressed");
  press("March 2026");
  await soon();
  assert.match(el.querySelector(".said").textContent, /Not loaded before November 11, 2026\. Only events that are kept on this frame show there/);
  press("Today");
  await soon();
  assert.deepEqual([pressed(el, ".months"), el.querySelector(".said").textContent], [["January 2027"], ""]);
});

test("a day outside of what's read says so, and isn't just empty", async (t) => {
  const { el, press } = await pageOf(t, { reach: ["2026-11-11", "2028-02-16"] });
  press("A year back");
  press("March 2026");
  await soon();
  const cell = el.querySelectorAll(".day").find((e) => /March 10/.test(e.attributes["aria-label"]));
  assert.doesNotMatch(cell.attributes["aria-label"], /no events/);
  cell.dispatchEvent(new Event("click"));
  await soon();
  assert.match(el.querySelector(".plans").textContent, /Not loaded/);
  press("Today");
  await soon();
  assert.match(el.querySelector(".plans").textContent, /No events/);
});

test("month or week, and the days before and after", async (t) => {
  const plans = [{ id: "1", cal: "c1", title: "Dentist", start: "2027-01-13T10:00", end: "2027-01-13T11:00" }];
  const { el, press, asked } = await pageOf(t, { plans });
  press("Week");
  await soon();
  assert.match(el.textContent, /January 12 to 18/);
  assert.match(el.querySelector(".grid").textContent, /Dentist/);
  press("Seven days later");
  await soon();
  assert.match(el.textContent, /January 19 to 25/);
  assert.ok(asked.some((p) => /from=2027-01-19/.test(p)));
  press("Today");
  await soon();
  assert.match(el.textContent, /January 12 to 18/);
  press("Month");
  await soon();
  assert.ok(el.querySelector(".months"));
});

test("what's next opens its day and the event itself", async (t) => {
  const plans = [{ id: "1", cal: "c1", title: "Dentist", start: "2099-01-13T10:00", end: "2099-01-13T11:00" }];
  const { el } = await pageOf(t, { today: "2099-01-12", plans });
  const card = el.querySelector(".next").querySelector("button");
  assert.match(card.attributes["aria-label"], /Dentist/);
  card.dispatchEvent(new Event("click"));
  await soon();
  assert.match(el.querySelector(".plans").textContent, /January 13/);
  assert.ok(el.querySelector(".part"), "it's open");
});

test("with one person there's nothing to filter, and nothing for it", async (t) => {
  const one = await pageOf(t, { groups: [groups[0]] });
  assert.equal(one.el.querySelector(".filters").textContent, "");
  const two = await pageOf(t);
  assert.match(two.el.querySelector(".filters").textContent, /AllSamEveryone/);
  two.press("Sam");
  assert.deepEqual(pressed(two.el, ".filters"), ["Sam"]);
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
  for (const [view, look, sizes] of [["compact", undefined, [[4, 2], [6, 3], [12, 2], [12, 12], [4, 12], [24, 12]]], ...["month", "week", "days", "list"].map((look) => ["standard", look, [[3, 3], [6, 4], [12, 3], [4, 12], [12, 12], [24, 20]]])]) for (tile of sizes) {
    const { el, away } = await show(t, view, undefined, { settings: { look, clock: "24", week: "1" }, call }), at = `${view} ${look ?? ""} ${tile.join("x")}`;
    assert.ok(!el.textContent.includes("Can't load"), at);
    assert.match(el.textContent, view === "compact" ? (tile[0] < 8 && tile[1] < 4 ? /Fair|Plan 0/ : /Sam/) : look === "month" ? (tile[0] < 4 ? /Fair|Plan 0/ : /MTWTFSS|MonTue/) : /Fair/, at);
    if (/list|week/.test(look) && tile[1] > 3 && tile[0] > 11) assert.match(el.textContent, /Busy/, at);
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
// ---- The page on a phone ------------------------------------------------------------------------------------------------------

const onPhone = (t) => { const was = tile; tile = [10, 20]; t.after(() => { tile = was; }); };
const phonePlans = [
  ["a", "Stand-up", "2027-01-12T09:00", "2027-01-12T09:15"], ["b", "Dentist", "2027-01-12T11:00", "2027-01-12T12:00"], ["c", "Piano", "2027-01-15T16:00", "2027-01-15T16:30"],
  ["d", "Grandma visits", "2027-01-30", "2027-02-02"], ["e", "Birthday party", "2027-02-20T14:00", "2027-02-20T17:00"],
].map(([id, title, start, end]) => ({ id, cal: "c1", title, start, end, ...(start.includes("T") ? {} : { allDay: true }) }));
const phoneDays = (el) => el.querySelectorAll(".day2").map((d) => [d.querySelector("h2").textContent, ...d.querySelectorAll(".plan").map((p) => p.querySelector("b").textContent)].join(", "));

test("a phone: one row at the top, a small month, and the events from today on", async (t) => {
  onPhone(t);
  const { el, button } = await pageOf(t, { plans: phonePlans });
  assert.equal(el.querySelector(".room").className, "room pocket");
  assert.equal(el.querySelector(".name1").textContent, "Jan2027");
  assert.deepEqual([".next", ".months", ".strip"].map((c) => el.querySelector(c)), [null, null, null], "no cards and no row of months");
  assert.equal(el.querySelectorAll(".week").length, 6, "only the weeks the month has");
  assert.deepEqual(phoneDays(el).slice(0, 5), ["TodayJanuary 12, Stand-up, Dentist", "FridayJanuary 15, Piano", "SaturdayJanuary 30, Grandma visits", "SundayJanuary 31, Grandma visits", "MondayFebruary 1, Grandma visits"]);
  assert.ok(button("Show in calendar"), "a day by the hour is still one tap away");
});

test("a phone: a day without events says so, and a tap on a day starts the list there", async (t) => {
  onPhone(t);
  const { el, press } = await pageOf(t, { plans: phonePlans });
  press("Wednesday, January 20, no events");
  await soon();
  assert.deepEqual(phoneDays(el).slice(0, 2), ["WednesdayJanuary 20", "SaturdayJanuary 30, Grandma visits"]);
  assert.match(el.querySelector(".day2").textContent, /No events/);
  assert.match(el.querySelector(".chosen").querySelector("button").attributes["aria-label"], /January 20/);
});

test("a phone: reading on folds the month to a week, which goes along, and the top opens it again", async (t) => {
  onPhone(t);
  const { el, press } = await pageOf(t, { plans: phonePlans }); // and it has read further by itself, because little is on
  await soon();
  await soon();
  const list = el.querySelector(".run"), folded = () => el.querySelector(".win").className === "win one", to = (y) => { list.scrollTop = y; list.dispatchEvent(new Event("scroll")); };
  list.scrollHeight = 5000;
  list.querySelectorAll(".day2").forEach((d, i) => { d.getBoundingClientRect = () => ({ top: i * 300 - list.scrollTop }); });
  to(10);
  assert.equal(folded(), false, "not at the first touch");
  to(60);
  assert.equal(folded(), true);
  to(1300);
  assert.equal(el.querySelector(".name1").textContent, "Feb2027", "the month goes along with what's read");
  assert.match(el.querySelector(".chosen").querySelector("button").attributes["aria-label"], /February 1,/);
  to(40);
  assert.equal(folded(), true, "going up a bit isn't the top yet");
  to(0);
  assert.equal(folded(), false);
  assert.equal(el.querySelector(".name1").textContent, "Jan2027");
  to(60);
  press("January 2027, choose a month");
  assert.deepEqual([folded(), el.querySelector(".dropped").hidden], [false, true], "the name opens the month first");
});

test("a phone: with little to scroll the month stays open", async (t) => {
  onPhone(t);
  const { el } = await pageOf(t, { plans: [] }), list = el.querySelector(".run");
  list.scrollHeight = 1830;
  list.scrollTop = 30;
  list.dispatchEvent(new Event("scroll"));
  assert.equal(el.querySelector(".win").className, "win");
});

test("a phone: another month is two taps away, and a year too", async (t) => {
  onPhone(t);
  const { el, press } = await pageOf(t, { plans: phonePlans });
  press("January 2027, choose a month");
  assert.equal(el.querySelector(".twelve").querySelectorAll("button").length, 12);
  press("A year ahead");
  press("March 2028");
  await soon();
  assert.deepEqual([el.querySelector(".name1").textContent, el.querySelector(".dropped").hidden], ["Mar2028", true]);
  assert.match(phoneDays(el)[0], /^WednesdayMarch 1, 2028/);
  assert.equal(el.querySelectorAll(".week").length, 5, "only the weeks the month has");
  press("March 2028, choose a month");
  press("Today");
  await soon();
  assert.match(phoneDays(el)[0], /^TodayJanuary 12/);
});

test("a phone: what isn't needed often is behind one button", async (t) => {
  onPhone(t);
  const { el, press, did } = await pageOf(t, { plans: phonePlans }, { maySetUp: true }), box = el.querySelector(".dropped");
  assert.equal(box.hidden, true);
  press("More");
  assert.equal(box.hidden, false);
  assert.match(box.textContent, /AllSamEveryoneDay by the hourRead the calendars againSet up calendars/);
  box.querySelectorAll("button").at(-1).dispatchEvent(new Event("click"));
  assert.deepEqual(did, ["setup"]);
  press("More");
  el.querySelector(".shade").dispatchEvent(new Event("click"));
  assert.equal(box.hidden, true, "a tap next to it only closes it");
});

test("a phone: the week is the same list with one week, and the month comes back whole", async (t) => {
  onPhone(t);
  const { el, press } = await pageOf(t, { plans: phonePlans }), one = () => el.querySelector(".win").className;
  press("Week");
  await soon();
  assert.equal(one(), "win one");
  assert.match(phoneDays(el)[0], /^TodayJanuary 12, Stand-up, Dentist/);
  press("Month");
  await soon();
  assert.equal(one(), "win");
});

test("a phone: an event opens under itself, and only on the day that was tapped", async (t) => {
  onPhone(t);
  const { el } = await pageOf(t, { plans: phonePlans }), rows = () => el.querySelector(".run").querySelectorAll("button").filter((b) => /^Grandma/.test(b.attributes["aria-label"]));
  rows()[1].dispatchEvent(new Event("click"));
  await soon();
  assert.deepEqual(rows().map((b) => b.attributes["aria-expanded"]), ["false", "true", "false"]);
  rows()[1].dispatchEvent(new Event("click"));
  await soon();
  assert.deepEqual(rows().map((b) => b.attributes["aria-expanded"]), ["false", "false", "false"]);
});

test("a phone that lies down, and every larger screen, keep the page they had", async (t) => {
  const was = tile;
  t.after(() => { tile = was; });
  for (tile of [[12, 6], [20, 12], [13, 21]]) {
    const { el, away } = await pageOf(t, { plans: phonePlans });
    assert.equal(el.querySelector(".room").className, "room", String(tile));
    assert.ok(el.querySelector(".months") && !el.querySelector(".run"), String(tile));
    away();
  }
});

/** The full page with these plans. `answers` is what the server half says to a change, by path. */
async function showPage(t, plans, { answers = {}, one = {}, anew = false, ideas = [] } = {}) {
  const sent = [], known = { plans };
  const call = async (path, body) => {
    if (body) { sent.push({ path, body: JSON.parse(JSON.stringify(body)) }); const said = answers[path]?.(body) ?? { ok: true, plan: { ...cake, ...body, id: body.id ?? "new" } }; if (said instanceof Error) throw said; return said; }
    if (path === "for") return groups;
    if (path === "ideas") return { ideas };
    if (path.startsWith("plan?")) return { place: null, notes: null, plan: { ...cake, weekdays: undefined, ...one } };
    return { today: "2027-01-12", timezone: "UTC", groups, calendars: [keptCalendar, link], plans: known.plans, any: true, loading: false };
  };
  const page = await show(t, "page", undefined, { call, opened: { visit: anew ? visit : ++visit } });
  return { ...page, sent, known, bad: () => page.el.querySelector("#bad").textContent, value: (id) => page.el.querySelector(`#${id}`).value };
}

/** What the marks in an opened event are called: they have no words that show. */
const kept = (el) => el.querySelector(".plans").querySelectorAll(".home").map((e) => e.attributes["aria-label"]);

test("adding a plan starts from the chosen day, and says what's missing", async (t) => {
  const { el, press, type, sent, titles, bad, value } = await showPage(t, []);
  press("Thursday, January 14, no events");
  press("Add an event");
  await soon();
  assert.equal(titles()[0], "Add an event");
  assert.equal(value("from-day"), "2027-01-14");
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

test("an event by touch alone: a title someone used before, a day, and the time in steps", async (t) => {
  const { el, press, sent } = await showPage(t, [], { ideas: ["Swimming", "Football"] });
  press("Add an event");
  await soon();
  press("Swimming");
  press("Sam");
  press("Friday, January 15");
  press("Starts 15 minutes later");
  press("Ends 15 minutes later");
  press("Every week");
  press("Wednesday");
  const line = el.querySelector(".back1").textContent;
  press("Save");
  await soon();
  const { start, end, ...more } = sent[0].body;
  assert.deepEqual([more.title, more.group, more.repeat, [...more.weekdays].sort()], ["Swimming", "person:1", "weekly", [3, 5]]);
  assert.match(start, /^2027-01-15T\d\d:15$/);
  assert.equal(Date.parse(`${end}Z`) - Date.parse(`${start}Z`), 75 * 60_000, "the end moved along, and then a quarter more");
  assert.match(line, /^Swimming for SamEvery Wed and Fri, |^Swimming for Sam Every Wed and Fri, /);
});

test("further away: any day from a month, and any time from its hours and minutes", async (t) => {
  const { el, press, sent } = await showPage(t, [], { ideas: ["Swimming"] });
  press("Add an event");
  await soon();
  press("Swimming");
  press("Everyone");
  press("Choose another day");
  press("Next month");
  press("Wednesday, February 24");
  el.querySelector(".big1").dispatchEvent(new Event("click"));
  // Not the field itself, which can say the same at this time of the day.
  el.all.find((e) => e.tagName === "button" && e.attributes.class !== "big1" && e.textContent === "9 am").dispatchEvent(new Event("click"));
  press("20 minutes");
  press("Save");
  await soon();
  assert.equal(sent[0].body.start, "2027-02-24T09:20");
  assert.equal(sent[0].body.end, "2027-02-24T10:20");
});

test("without titles from before there are still some to press", async (t) => {
  const { el, press } = await showPage(t, []);
  press("Add an event");
  await soon();
  assert.match(el.textContent, /Dentist.*Birthday/);
  press("Cancel");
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

test("a small mark says where an event is kept, and one of two people can be changed for each", async (t) => {
  const { el, press, button } = await showPage(t, [{ id: "l1", cal: "c1", title: "Dentist", start: "2027-01-12T10:00", end: "2027-01-12T11:00" }, cake, { ...cake, id: "p2", group: "everyone" }]);
  press("Dentist");
  assert.deepEqual(kept(el), ["From a private link: Sam's work"]);
  assert.equal(button("Change"), undefined);
  press("Cake");
  assert.deepEqual(kept(el), ["Only on this frame: Kept on this frame", "Only on this frame: Kept on this frame"]);
  assert.deepEqual(el.querySelectorAll(".tool").map((e) => e.attributes["aria-label"]), ["Change for Sam", "Remove for Sam", "Change for Everyone", "Remove for Everyone"]);
});

// ---- Google ----------------------------------------------------------------------------------------------------------------------

const EMAIL = "frame@made-up-home.iam.gserviceaccount.com";
const inGoogle = { id: "g1", kind: "google", name: "Sam", address: "sam@gmail.example", group: "person:1", counts: true, titles: true, found: 4, skipped: 0, role: "change" };
/** The setup, with a server half that answers what the test says, by path. */
async function setupWith(t, { google = null, calendars = [], answers = {} } = {}) {
  const sent = [], known = { google, calendars };
  const call = async (path, body) => {
    if (path === "setup") return { today: "2027-01-12", groups, colors: ["#3f7a2c"], ...known };
    sent.push({ path, body });
    const said = await answers[path]?.(body);
    if (said instanceof Error) throw said;
    return said ?? { ok: true, id: "g1", found: 4 };
  };
  return { ...(await show(t, "setup", undefined, { call })), sent, known };
}
/** Lets go of a file above its place. */
async function drop(el, text) {
  const event = new Event("drop", { cancelable: true });
  event.dataTransfer = { files: [{ size: text.length, text: async () => text }] };
  el.querySelector(".drop").dispatchEvent(event);
  await soon();
  return event;
}

test("the first guide: five steps, Google's own pages in a new tab, and the file at the end", async (t) => {
  const { el, press, titles, sent, known } = await setupWith(t, { answers: { "google-key": () => { known.google = { email: EMAIL }; } } });
  press("Show me how");
  assert.deepEqual(titles(), ["Make the frame's Google account"]);
  assert.equal(el.querySelectorAll("li").length, 5);
  const links = el.querySelectorAll("a");
  assert.deepEqual(links.map((a) => a.attributes.href), ["projectcreate", "apis/library/calendar-json.googleapis.com", "iam-admin/serviceaccounts/create", "iam-admin/serviceaccounts"].map((p) => `https://console.cloud.google.com/${p}`));
  assert.ok(links.every((a) => a.attributes.target === "_blank" && /noopener noreferrer/.test(a.attributes.rel)));
  assert.match(el.textContent, /Create and close.*Keep it private, like a password.*press the bin/s);
  assert.ok(el.querySelectorAll(".pic").every((p) => p.attributes["aria-label"].length > 20), "every drawing says what it shows");
  await drop(el, "the file");
  assert.deepEqual(sent, [{ path: "google-key", body: { file: "the file" } }]);
  assert.match(el.textContent, /The key works\./);
  assert.ok(el.textContent.includes(EMAIL));
});

test("the second guide has the frame's address, also in the steps to send to someone", async (t) => {
  const { el, press, titles } = await setupWith(t, { google: { email: EMAIL } });
  press("How to share a calendar");
  assert.deepEqual(titles(), ["Share a calendar with the frame"]);
  assert.equal(el.querySelectorAll("li").length, 4);
  assert.match(el.textContent, new RegExp(`${EMAIL}.*Make changes and see event details.*Calendar ID`, "s"));
  assert.match(stepsToSend(EMAIL), new RegExp(`https://calendar\\.google\\.com.*${EMAIL}.*Make changes and see event details.*Calendar ID`, "s"));
  press("Back");
  assert.equal(titles()[0], "Google");
});

test("a key that can't be used yet can be tried again, is never shown, and is gone after leaving", async (t) => {
  let ready = false;
  const answers = { "google-key": () => (ready ? undefined : new Error("Google Calendar isn't switched on yet.")) };
  const first = await setupWith(t, { answers });
  const event = await drop(first.el, "MADE-UP KEY");
  assert.ok(event.defaultPrevented, "the browser doesn't open it");
  assert.match(first.el.textContent, /isn't switched on yet/);
  assert.ok(!first.el.textContent.includes("MADE-UP KEY"));
  ready = true;
  first.press("Try again");
  await soon();
  assert.deepEqual(first.sent.map((s) => s.body.file), ["MADE-UP KEY", "MADE-UP KEY"]);
  ready = false;
  await drop(first.el, "MADE-UP KEY");
  first.away();
  const { button, el } = await setupWith(t);
  assert.equal(button("Try again"), undefined);
  assert.doesNotMatch(el.textContent, /isn't switched on yet/);
});

test("adding a Google calendar: what's typed stays until it's shared, then its name and what the frame may do", async (t) => {
  let shared = false;
  const { el, press, type, sent, titles } = await setupWith(t, { google: { email: EMAIL }, answers: {
    "google-found": () => ({ found: [{ address: "family@group.calendar.google.example", name: "Family", role: "change" }] }),
    "google-find": ({ address }) => (shared ? { address, name: "Sam", role: "look" } : { unshared: true }),
  } });
  const typed = () => el.querySelector("#address").value;
  press("Add a Google calendar");
  await soon();
  assert.match(el.textContent, /Shared with the frame alreadyFamily/);
  type("address", "sam@gmail.example");
  press("Next");
  await soon();
  assert.match(el.textContent, new RegExp(`isn't shared with the frame yet.*${EMAIL}`, "s"));
  assert.equal(typed(), "sam@gmail.example");
  press("How to share a calendar");
  assert.deepEqual(titles(), ["Share a calendar with the frame"]);
  press("Back to the calendar");
  assert.equal(typed(), "sam@gmail.example");
  shared = true;
  press("Try again");
  await soon();
  assert.equal(el.querySelector("#name").value, "Sam");
  assert.match(el.textContent, /can only look here.*Make changes and see event details/s);
  press("Save");
  await soon();
  assert.deepEqual(sent.at(-1), { path: "calendar", body: { id: undefined, kind: "google", address: "sam@gmail.example", name: "Sam", group: "person:1", titles: true, counts: true } });
  assert.match(el.textContent, /Sam: 4 events found\./);
});

test("the list says what the frame may do and what's wrong, and the key can be removed", async (t) => {
  const { el, press, sent } = await setupWith(t, { google: { email: EMAIL }, calendars: [inGoogle, { ...inGoogle, id: "g2", name: "Maya", role: null, problem: "It isn't shared with the frame any more." }] });
  assert.match(el.textContent, /SamFor Sam\. 4 events\. Can add and change events/);
  assert.match(el.textContent, /MayaIt isn't shared with the frame any more\./);
  press("Try again");
  await soon();
  press("Change the key");
  press("Remove the key");
  assert.match(el.textContent, /aren't updated any more.*Nothing is deleted in Google/s);
  press("Remove the key");
  await soon();
  assert.deepEqual(sent.map((s) => s.path), ["refresh", "google-forget"]);
});

const swim = { id: "s1.d1", cal: "g1", title: "Swimming", start: "2027-01-12T17:00", end: "2027-01-12T18:00", repeats: true, more: true };
/** The full page of a family whose calendars are in Google too. */
async function googlePage(t, plans, { answers = {}, one = {} } = {}) {
  const sent = [], asks = [];
  const call = async (path, body) => {
    if (body) { sent.push({ path, body: JSON.parse(JSON.stringify(body)) }); const said = answers[path]?.(body) ?? { ok: true, plan: { ...cake, ...body, id: body.id ?? "new" } }; if (said instanceof Error) throw said; return said; }
    if (path === "for") return [{ ...groups[0], saves: [{ cal: "g1", name: "Sam's calendar" }, { cal: "g3", name: "Sam's work" }] }, groups[1]];
    if (path.startsWith("plan?")) { asks.push(path); return { place: null, notes: null, plan: { ...cake, id: "s1.d1", rev: "\"7\"", ...one } }; }
    return { today: "2027-01-12", timezone: "UTC", groups, calendars: [keptCalendar, { ...inGoogle, name: "Sam's calendar", google: true, change: true }, { ...inGoogle, id: "g2", name: "Maya's calendar", google: true }], plans, any: true, loading: false };
  };
  const page = await show(t, "page", undefined, { call, opened: { visit: ++visit } });
  return { ...page, sent, asks, bad: () => page.el.querySelector("#bad").textContent, value: (id) => page.el.querySelector(`#${id}`).value };
}

test("a new event goes to the calendar of whoever it's for, unless someone chooses only this frame", async (t) => {
  /** Adds one, pressing these in the form. Gives where it went, and what the form said. */
  const add = async (...presses) => {
    const { el, press, type, sent } = await googlePage(t, []);
    press("Add an event");
    await soon();
    type("title", "Dentist");
    for (const label of presses) press(label);
    const text = el.textContent, mark = el.querySelector(".back1").querySelector(".home").attributes["aria-label"];
    press("Save");
    await soon();
    return [sent[0].body.cal, text, mark];
  };
  const [first, text, mark] = await add("Sam");
  assert.equal(first, "g1");
  assert.match(text, /Sam's calendarSam's work/);
  assert.equal((await add("Sam", "Google: Sam's work"))[0], "g3");
  const [here, , kept1] = await add("Sam", "Only on this frame");
  assert.equal(here, undefined);
  assert.deepEqual([mark, kept1], ["Google: Sam's calendar", "frame"].map((m) => (m === "frame" ? "Only on this frame" : `In ${m}`)));
  const [everyone, none] = await add("Sam", "Google: Sam's work", "Everyone");
  assert.equal(everyone, undefined, "someone else's choice doesn't stay");
  assert.doesNotMatch(none, /Sam's work/);
});

test("when Google can't be reached the form stays, and trying again is the same event", async (t) => {
  const { press, type, sent, bad, value } = await googlePage(t, [], { answers: { "add-plan": () => new Error("Google can't be reached right now.") } });
  press("Add an event");
  await soon();
  type("title", "Dentist");
  press("Sam");
  press("Save");
  await soon();
  assert.deepEqual([bad(), value("title")], ["Google can't be reached right now.", "Dentist"]);
  press("Save");
  await soon();
  assert.ok(sent[0].body.once, "it has a name of its own");
  assert.equal(sent[0].body.once, sent[1].body.once);
  press("Cancel");
});

test("changing a repeating event in Google: only this day, or all of them", async (t) => {
  const one = await googlePage(t, [swim]);
  one.press("Swimming");
  assert.deepEqual(kept(one.el), ["In Google: Sam's calendar"]);
  assert.doesNotMatch(one.el.textContent, /Saved in|kept in/i, "a mark says it, without words");
  one.press("Change");
  assert.match(one.el.textContent, /Change only this day, or all of them\?/);
  one.press("Only this day");
  await soon();
  assert.match(one.asks.at(-1), /&edit=day$/);
  assert.equal(one.el.querySelector("#repeat"), null);
  one.type("title", "Race");
  one.press("Save");
  await soon();
  assert.deepEqual(one.sent, [{ path: "change-plan", body: { title: "Race", id: "s1.d1", near: null, only: true, rev: "\"7\"", cal: "g1" } }]);

  const all = await googlePage(t, [swim], { one: { id: "s1", repeat: "weekly", weekdays: [2], guests: true } });
  all.press("Swimming");
  all.press("Change");
  all.press("All of them");
  await soon();
  assert.match(all.asks.at(-1), /&edit=all$/);
  assert.match(all.el.textContent, /guests/);
  assert.doesNotMatch(all.el.querySelector("#repeat").textContent, /Once/);
  all.press("Cancel");
});

test("a rule or notes that don't fit here aren't in the form, and stay as they are", async (t) => {
  const { el, press, type, sent } = await googlePage(t, [swim], { one: { id: "s1", own: true, notesStay: true } });
  press("Swimming");
  press("Change");
  press("All of them");
  await soon();
  assert.deepEqual(["#from-day", "#repeat", "#notes"].map((id) => el.querySelector(id)), [null, null, null]);
  assert.match(el.textContent, /in Google/);
  type("title", "Laps");
  press("Save");
  await soon();
  assert.deepEqual(Object.keys(sent[0].body).sort(), ["cal", "id", "near", "rev", "title"]);
});

test("someone changed the same event in Google: that's told, and saving again is a choice", async (t) => {
  const theirs = { title: "Small cake", group: "person:1", start: "2027-01-12T17:00", end: "2027-01-12T18:00", place: "Ana's", id: "s1.d1", rev: "\"9\"" };
  let times = 0;
  const { press, type, sent, bad, value } = await googlePage(t, [{ ...swim, title: "Cake", repeats: false }], { answers: { "change-plan": () => (times++ ? undefined : { ok: true, conflict: theirs }) } });
  press("Cake");
  press("Change");
  await soon();
  type("title", "Big cake");
  press("Save");
  await soon();
  assert.match(bad(), /changed this event in Google.*“Small cake”/);
  assert.deepEqual([value("title"), value("place")], ["Big cake", "Ana's"], "what wasn't touched here is theirs");
  press("Save");
  await soon();
  assert.deepEqual(sent[1].body, { title: "Big cake", id: "s1.d1", near: null, rev: "\"9\"", cal: "g1" });
});

test("what can't be changed in Google from here has no buttons for it", async (t) => {
  const { el, press, button } = await googlePage(t, [{ ...swim, id: "x1", title: undefined, fixed: true, repeats: false }, { ...swim, id: "x2", cal: "g2", title: "Yoga", repeats: false }]);
  press("Busy");
  assert.deepEqual([button("Change"), button("Remove")], [undefined, undefined]);
  press("Yoga");
  assert.deepEqual([button("Change"), button("Remove")], [undefined, undefined]);
  assert.deepEqual(kept(el), ["In Google: Maya's calendar"]);
});

test("a screen that's on says so every few minutes, only when there's a calendar in Google", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: Date.parse("2027-01-12T10:00Z") });
  for (const [google, times] of [[true, 2], [undefined, 0]]) {
    let heard = 0;
    const call = async (path) => { if (path === "here") heard++; return { today: "2027-01-12", timezone: "UTC", groups, calendars: [{ ...inGoogle, google }], plans: [], any: true, loading: false }; };
    const { away } = await show(t, "standard", undefined, { call });
    for (let i = 0; i < 20; i++) t.mock.timers.tick(30_000);
    assert.equal(heard, times, `in ten minutes, ${google ? "with" : "without"} one`);
    away();
  }
});
