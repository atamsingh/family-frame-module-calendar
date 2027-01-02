// Checks calendars in Google against a pretend one. Nothing here knows the real one. Run it with: node --test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { asked, google, places } from "./pretend/calendars.mjs";
import { open as openFrame, wait } from "./pretend/frame.mjs";
import { Refused, addressFrom, keyFrom, repeatFrom, repeatTo, toDay, wallAt } from "./server.js";

const DAY = 86_400_000, ZONE = "America/New_York", ROBOT = "frame@made-up-home.iam.gserviceaccount.com", SAM = "sam@gmail.example", FAMILY = "family@group.calendar.google.example";
const PEOPLE = [{ id: "a", name: "Sam", color: "#b4552d" }, { id: "b", name: "Maya", color: "#2b6cb0" }];
const today = (add = 0) => new Date(Math.floor(wallAt(ZONE, Date.now()) / DAY + add) * DAY).toISOString().slice(0, 10);
const week = (days = 7) => `plans?from=${today()}&to=${today(days)}`;
const at = (day, time, zone = ZONE) => ({ dateTime: `${today(day)}T${time}:00`, timeZone: zone });
const event = (summary, day, from, to, more) => ({ summary, start: at(day, from), end: at(day, to), ...more });
const changes = () => google.asked.filter((q) => q.method !== "GET" && q.path !== "/token");

let file;
beforeEach(() => {
  google.reset();
  asked.length = 0;
  file = google.robot(ROBOT);
  google.calendar(SAM, "Sam", ZONE);
  google.calendar(FAMILY, "Family", ZONE);
});
/** A frame with the key, and Sam's calendar when `role` says what it may do there. */
async function open(t, { role = "writer", ...more } = {}) {
  const m = await openFrame({ people: PEOPLE, timezone: ZONE, ...more });
  t.after(m.stop);
  if (more.kept) return m;
  assert.equal((await m.call("google-key", { file })).email, ROBOT);
  if (role) {
    google.share(SAM, ROBOT, role);
    const said = await m.call("calendar", { kind: "google", address: SAM, name: "Sam's calendar", group: "person:a" });
    assert.equal(said.status, 200, said.error);
    m.cal = said.id;
  }
  m.plans = async (days) => (await m.call(week(days))).plans;
  /** Time goes by, and the frame looks again. */
  m.later = async (ms = 100_000) => { clock.ahead += ms; await m.call("refresh", {}); };
  m.one = async (title, days) => (await m.plans(days)).find((p) => p.title === title);
  const clock = { ahead: 0 }, real = Date.now;
  Date.now = () => real() + clock.ahead;
  t.after(() => { Date.now = real; });
  return m;
}

// ---- The key ---------------------------------------------------------------------------------------------------------------

test("a key is tried before it's kept, and only what's needed is kept", async (t) => {
  const m = await open(t, { role: null }), made = JSON.parse(file);
  assert.deepEqual(Object.keys(JSON.parse(m.secrets.get("google"))).sort(), ["client_email", "private_key", "private_key_id"]);
  assert.deepEqual(m.kept.get("google"), { email: ROBOT });
  assert.deepEqual((await m.call("setup")).google, { email: ROBOT });
  const all = m.answers.join() + JSON.stringify([...m.kept]);
  for (const part of [made.private_key_id, made.private_key.slice(40, 90), "PRIVATE KEY"]) assert.ok(!all.includes(part), part.slice(0, 11));
});

test("the addresses in a key file are never used, and nothing is followed elsewhere", async (t) => {
  const trap = [];
  for (const at of ["token", "auth", "certs", "cert", "elsewhere"]) places.set(`trap.example/${at}`, (_, r) => { trap.push(at); r.writeHead(200).end("{}"); });
  const m = await open(t);
  google.put(SAM, event("Dentist", 1, "10:00", "11:00"));
  await m.later();
  google.away = true; // now it sends everyone to another address
  t.after(() => { google.away = false; });
  await m.later();
  assert.equal((await m.plans()).length, 1);
  assert.match((await m.call("google-key", { file })).error, /can't be reached/);
  assert.deepEqual(trap, []);
  assert.deepEqual(new Set(asked.map((q) => q.at.split("/")[0])), new Set(["oauth2.googleapis.com", "www.googleapis.com"]));
});

test("says what's wrong with a key, in words of its own, and keeps nothing", async (t) => {
  const m = await openFrame({ people: PEOPLE });
  t.after(m.stop);
  const made = JSON.parse(file), secret = made.private_key.slice(40, 90), key = async (f) => (await m.call("google-key", { file: typeof f === "string" ? f : JSON.stringify(f) })).error;
  assert.match(await key("hello"), /isn't a key file/);
  assert.match(await key({ installed: { client_id: "x" } }), /signing in, not a key/);
  assert.match(await key({ ...made, client_email: "sam@gmail.com" }), /service account/);
  assert.match(await key({ ...made, private_key: made.private_key.replace(secret, "x") }), /damaged/);
  google.off = true;
  assert.match(await key(file), /isn't switched on.*step 2.*few minutes/);
  google.off = false;
  google.down = true;
  assert.match(await key(file), /can't be reached/);
  google.down = false;
  const real = Date.now;
  Date.now = () => real() + 3_600_000 * 5;
  google.clock = -3_600_000 * 5;
  const late = await key(file);
  Date.now = real;
  google.clock = 0;
  assert.match(late, /clock/);
  google.forget(ROBOT);
  assert.match(await key(file), /doesn't accept the key/);
  // A frame that can't keep secrets says so.
  file = google.robot(ROBOT);
  m.rails.secrets.put = async () => { throw new Error("This frame has no KEYS_SECRET."); };
  assert.equal(await key(file), "This frame has no KEYS_SECRET.");
  assert.deepEqual([m.kept.size, m.secrets.size, (await m.call("setup")).google], [0, 0, null]);
  const all = m.answers.join();
  for (const no of [secret, "PRIVATE KEY", "123456789", "trap.example"]) assert.ok(!all.includes(no), no.slice(0, 11));
});

test("another key, and no key: the last events stay, and it says why", async (t) => {
  const m = await open(t);
  google.put(SAM, event("Dentist", 1, "10:00", "11:00"));
  await m.later();
  await m.call("google-forget", {});
  assert.equal(m.secrets.size, 0);
  let { google: key, calendars: [c] } = await m.call("setup");
  assert.deepEqual([key, c.name], [null, "Sam's calendar"]);
  assert.match(c.problem, /no Google key any more/);
  const said = await m.call(week());
  assert.deepEqual([said.plans.map((p) => p.title), said.calendars[0].change], [["Dentist"], undefined]);
  assert.match((await m.call("add-plan", { cal: m.cal, title: "x", group: "person:a", start: today() })).error, /can only look|no Google key/);
  // Another account, that nobody shared anything with.
  file = google.robot("other@made-up-home.iam.gserviceaccount.com");
  await m.call("google-key", { file });
  assert.match((await m.call("setup")).calendars[0].problem, /isn't shared/);
  assert.equal((await m.plans()).length, 1);
  google.share(SAM, "other@made-up-home.iam.gserviceaccount.com", "writer");
  await m.later();
  assert.equal((await m.call("setup")).calendars[0].problem, undefined);
  assert.equal(google.event(SAM, [...google.calendars.get(SAM).events.keys()][0]).status, "confirmed", "nothing went in Google");
});

test("a key that's switched off later, and a token that isn't good any more", async (t) => {
  const m = await open(t);
  google.put(SAM, event("Dentist", 1, "10:00", "11:00"));
  await m.later();
  google.tokens.clear(); // as if it ran out early: a new one is fetched, and nobody notices
  google.put(SAM, event("Haircut", 2, "10:00", "11:00"));
  await m.later();
  assert.equal((await m.plans()).length, 2);
  google.forget(ROBOT);
  await m.later();
  assert.match((await m.call("setup")).calendars[0].problem, /doesn't accept the frame's key any more/);
  assert.equal((await m.plans()).length, 2);
  const tokens = google.asked.filter((q) => q.path === "/token").length;
  assert.ok(tokens <= 4, `${tokens} tokens`);
});

test("a key file, and an address as people paste it", () => {
  assert.equal(keyFrom(file).client_email, ROBOT);
  assert.throws(() => keyFrom("{}"), Refused);
  for (const [text, is] of [[" sam@gmail.com ", "sam@gmail.com"], ["abc123@group.calendar.google.com", "abc123@group.calendar.google.com"], ["en.usa#holiday@group.v.calendar.google.com", "en.usa#holiday@group.v.calendar.google.com"], ["Sam", null], ["", null], [undefined, null], ["sam@gmail.com and more", null], ["a/../b@x.com", null],
    ["https://calendar.google.com/calendar/embed?src=abc%40group.calendar.google.com&ctz=UTC", "abc@group.calendar.google.com"], [`https://calendar.google.com/calendar/u/0?cid=${Buffer.from("sam@gmail.com").toString("base64")}`, "sam@gmail.com"], ["https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/private-123/basic.ics", "abc@group.calendar.google.com"], ["https://calendar.google.com/calendar/u/0/r", null]]) assert.equal(addressFrom(text), is, String(text));
});

// ---- Adding calendars ------------------------------------------------------------------------------------------------------

test("adding a calendar: not shared yet, then shared, with its name and what the frame may do", async (t) => {
  const m = await open(t, { role: null });
  assert.deepEqual(await m.call("google-find", { address: SAM }), { status: 200, unshared: true });
  assert.match((await m.call("calendar", { kind: "google", address: SAM, name: "Sam", group: "person:a" })).error, /isn't shared with the frame/);
  assert.match((await m.call("google-find", { address: "Sam" })).error, /isn't a calendar's address/);
  for (const [role, is] of [["reader", "look"], ["freeBusyReader", "busy"], ["writerWithoutPrivateAccess", "change"], ["writer", "change"]]) {
    google.share(SAM, ROBOT, role);
    assert.deepEqual(await m.call("google-find", { address: SAM.toUpperCase() }), { status: 200, address: SAM, name: "Sam", role: is });
  }
  google.share(FAMILY, ROBOT, "reader");
  await m.call("google-find", { address: FAMILY });
  assert.deepEqual((await m.call("google-found")).found.map((c) => c.name), ["Sam", "Family"], "both are in its list now");
  const { id } = await m.call("calendar", { kind: "google", address: SAM, name: "Sam", group: "person:a" });
  assert.match((await m.call("calendar", { kind: "google", address: SAM, name: "Twice", group: "person:a" })).error, /here already, as Sam/);
  assert.match((await m.call("google-find", { address: SAM })).error, /here already, as Sam/);
  assert.deepEqual((await m.call("google-found")).found, [{ address: FAMILY, name: "Family", role: "look" }]);
  const [c] = (await m.call("setup")).calendars;
  assert.deepEqual([c.kind, c.address, c.role, c.titles, c.counts], ["google", SAM, "change", true, true]);
  assert.ok([...m.kept.keys()].includes(`google:${id}`), "where version 1.3 doesn't look");
  // Its address is for the setup only.
  m.answers.length = 0;
  for (const path of [week(), "for", "groups?q=", "here"]) await m.call(path);
  await m.act("plans");
  assert.doesNotMatch(m.answers.join(), /gmail\.example/);
  await m.call("remove", { id });
  assert.deepEqual([...m.kept.keys()], ["google"]);
  assert.deepEqual(changes().map((q) => q.path.split("/").at(-1)), changes().map(() => "calendarList"), "removing it here doesn't touch Google");
});

test("only someone who signs in can set Google up", async (t) => {
  const m = await open(t);
  for (const [path, body] of [["google-key", { file }], ["google-forget", {}], ["google-find", { address: SAM }], ["google-found"], ["setup"]]) assert.equal((await m.call(path, body, { "x-frame-link": "phone" })).status, 403, path);
  // Events are for everyone.
  assert.equal((await m.call("add-plan", { cal: m.cal, title: "Cake", group: "person:a", start: today() }, { "x-frame-link": "phone" })).status, 200);
});

// ---- Reading ---------------------------------------------------------------------------------------------------------------

test("whole days, other time zones, days of a series, and what isn't an event", async (t) => {
  const m = await open(t);
  google.put(SAM, { summary: "Trip", start: { date: today(1) }, end: { date: today(3) }, transparency: "transparent" });
  google.put(SAM, event("Call", 1, "20:00", "21:00", { start: at(1, "20:00", "Europe/Berlin"), end: at(1, "21:00", "Europe/Berlin"), location: "Online", description: "<b>Bring</b> the form" }));
  const series = google.put(SAM, event("Swimming", 0, "16:00", "17:00", { recurrence: ["RRULE:FREQ=DAILY;COUNT=3"] }));
  google.put(SAM, { summary: "Office", eventType: "workingLocation", start: { date: today(1) }, end: { date: today(2) } });
  await m.later();
  const plans = await m.plans();
  assert.deepEqual(plans.filter((p) => p.title !== "Call").map((p) => [p.title, p.start, p.end, !!p.allDay, !!p.free, !!p.repeats]), [
    ["Swimming", `${today()}T16:00`, `${today()}T17:00`, false, false, true], ["Trip", today(1), today(3), true, true, false], ["Swimming", `${today(1)}T16:00`, `${today(1)}T17:00`, false, false, true], ["Swimming", `${today(2)}T16:00`, `${today(2)}T17:00`, false, false, true]]);
  const call = plans.find((p) => p.title === "Call");
  assert.match(call.start, /T1[345]:00$/);
  assert.deepEqual(await m.call(`plan?cal=${m.cal}&id=${call.id}`), { status: 200, place: "Online", notes: "Bring the form", repeats: false });
  assert.ok(!JSON.stringify(plans).includes(series), "Google's own ids stay here");
});

test("asks only for what's new, and everything again when Google has forgotten or a day has passed", async (t) => {
  const m = await open(t), id = google.put(SAM, event("Dentist", 1, "10:00", "11:00"));
  await m.later();
  const reads = () => google.asked.filter((q) => q.method === "GET" && q.path.endsWith("/events")).map((q) => (!q.query.syncToken ? "all" : q.query.fields.length < 80 ? "new?" : "new"));
  assert.deepEqual(reads(), ["all", "new?", "new"]);
  await wait(200);
  const before = m.refreshed();
  await m.later();
  await wait(200);
  assert.equal(m.refreshed(), before, "nothing new is nothing to tell");
  assert.deepEqual(reads(), ["all", "new?", "new", "new?"], "and only a short question");
  google.put(SAM, { id, summary: "Dentist, later", start: at(1, "12:00"), end: at(1, "13:00") });
  await m.later();
  assert.deepEqual((await m.plans()).map((p) => [p.title, p.start]), [["Dentist, later", `${today(1)}T12:00`]]);
  google.drop(SAM, id);
  await m.later();
  assert.deepEqual(await m.plans(), []);
  google.forgotten = google.serial;
  google.put(SAM, event("After", 1, "10:00", "11:00"));
  await m.later();
  google.forgotten = 0;
  assert.deepEqual(reads().slice(-2), ["new?", "all"]);
  assert.equal((await m.plans()).length, 1);
  await m.later(DAY);
  assert.equal(reads().at(-1), "all");
});

test("when Google doesn't take the short question, it's asked in full from then on", async (t) => {
  const m = await open(t);
  google.same = true;
  google.put(SAM, event("Dentist", 1, "10:00", "11:00"));
  await m.later();
  assert.deepEqual((await m.plans()).map((p) => p.title), ["Dentist"]);
  const from = google.asked.length;
  google.put(SAM, event("Haircut", 2, "10:00", "11:00"));
  await m.later();
  assert.deepEqual((await m.plans()).map((p) => p.title), ["Dentist", "Haircut"]);
  const reads = google.asked.slice(from).filter((q) => q.method === "GET" && q.path.endsWith("/events"));
  assert.ok(reads.length === 1 && reads[0].query.fields.length > 80 && reads[0].query.syncToken, "once, and only what's new");
});

for (const terse of [false, true]) test(`changes to a series in Google${terse ? ", when it only says that the series is gone" : ""}`, async (t) => {
  const m = await open(t), id = google.put(SAM, event("Choir", 0, "18:00", "19:00", { recurrence: ["RRULE:FREQ=DAILY;COUNT=5"] }));
  google.terse = terse;
  await m.later();
  const days = async () => (await m.plans(10)).map((p) => `${p.title} ${p.start.slice(11)}`);
  assert.equal((await days()).length, 5);
  const first = Date.parse(google.event(SAM, id).start.dateTime), [one, two] = [0, 1].map((n) => `${id}_${new Date(first + n * DAY).toISOString().replace(/[-:]|\.\d+/g, "")}`);
  google.put(SAM, { ...google.event(SAM, two), summary: "Concert" });
  google.drop(SAM, one);
  await m.later();
  assert.deepEqual(await days(), ["Concert 18:00", "Choir 18:00", "Choir 18:00", "Choir 18:00"]);
  google.put(SAM, { id, recurrence: ["RRULE:FREQ=DAILY;COUNT=3"] });
  await m.later();
  assert.equal((await days()).length, 2);
  google.put(SAM, { id, recurrence: undefined, summary: "Choir, once" });
  await m.later();
  assert.deepEqual((await days()).filter((x) => /Choir/.test(x)), ["Choir, once 18:00"]);
  google.put(SAM, { id, recurrence: ["RRULE:FREQ=DAILY;COUNT=2"] });
  await m.later();
  google.drop(SAM, id);
  google.drop(SAM, two);
  await m.later();
  assert.deepEqual(await days(), []);
});

test("a lot of events come in pages, and a slow moment or a short refusal is nothing to worry about", async (t) => {
  const m = await open(t);
  google.page = 7;
  t.after(() => { google.page = undefined; });
  for (let i = 0; i < 30; i++) google.put(SAM, event(`E${i}`, i % 7, "10:00", "11:00"));
  google.limited = 2;
  await m.later();
  assert.equal((await m.plans()).length, 30);
  google.down = true;
  await m.later();
  assert.equal((await m.call("setup")).calendars[0].problem, undefined, "one missed turn");
  await m.later(20 * 60_000);
  assert.match((await m.call("setup")).calendars[0].problem, /can't be reached/);
  assert.equal((await m.plans()).length, 30);
  google.down = false;
  await m.later();
  assert.equal((await m.call(week())).calendars[0].behind, undefined);
});

test("sharing that stops keeps the last events, and less of it hides what it should", async (t) => {
  const m = await open(t);
  google.put(SAM, event("Dentist", 1, "10:00", "11:00"));
  await m.later();
  google.share(SAM, ROBOT, "reader");
  await m.later();
  assert.equal((await m.call(week())).calendars[0].change, undefined);
  assert.match((await m.call("change-plan", { cal: m.cal, id: (await m.one("Dentist")).id, title: "x" })).error, /only look.*Make changes and see event details/);
  google.share(SAM, ROBOT, "freeBusyReader");
  await m.later();
  assert.deepEqual((await m.plans()).map((p) => p.title), [undefined]);
  google.share(SAM, ROBOT, "none");
  await m.later();
  const [c] = (await m.call("setup")).calendars;
  assert.match(c.problem, /isn't shared with the frame any more/);
  assert.equal((await m.plans()).length, 1);
});

test("is asked every minute and a half while a screen is on, and hardly ever otherwise", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: Date.now() });
  const m = await openFrame({ people: PEOPLE, timezone: ZONE });
  t.after(m.stop);
  await m.call("google-key", { file });
  google.share(SAM, ROBOT, "writer");
  await m.call("calendar", { kind: "google", address: SAM, name: "Sam", group: "person:a" });
  const asks = () => google.asked.filter((q) => q.path.endsWith("/events")).length;
  const go = async (minutes, on) => { const before = asks(); for (let i = 0; i < minutes * 3; i++) { t.mock.timers.tick(20_000); if (on && i % 12 === 0) await m.call("here"); await new Promise((ok) => setTimeout(ok, 4)); } return asks() - before; };
  await m.call(week());
  const on = await go(20, true);
  assert.ok(on >= 11 && on <= 15, `${on} times in 20 minutes`);
  await go(12, false);
  const off = await go(60, false);
  assert.ok(off >= 3 && off <= 5, `${off} times in an hour`);
});

// ---- What stays hidden -------------------------------------------------------------------------------------------------------

test("private events and hidden titles never leave, not in a list, a form, an error or an answer to an assistant", async (t) => {
  const m = await open(t);
  google.put(SAM, event("Secret surprise", 0, "10:00", "11:00", { visibility: "private", location: "Secret place", description: "Secret notes" }));
  const open1 = google.put(SAM, event("Dentist", 0, "15:00", "16:00", { description: "Secret form" }));
  await m.later();
  const [hidden, dentist] = await m.plans();
  assert.deepEqual([hidden.title, hidden.fixed, dentist.title], [undefined, true, "Dentist"]);
  m.answers.length = 0;
  const everywhere = async (id) => {
    await m.plans();
    await m.call(`plan?cal=${m.cal}&id=${id}`);
    assert.match((await m.call(`plan?cal=${m.cal}&id=${id}&edit=all`)).error, /private|only look/);
    assert.ok((await m.call("change-plan", { cal: m.cal, id, title: "x" })).error);
    const { plans } = await m.act("plans", { notes: true });
    assert.equal(plans.find((p) => p.id === id).can_change, false);
    assert.ok(!(await m.act("plans", { search: "secret" })).plans.some((p) => p.id === id));
    assert.ok((await m.act("change", { plans: [{ id, title: "x" }] })).problems);
    assert.ok((await m.act("remove", { ids: [id] })).problems);
  };
  await everywhere(hidden.id);
  // Asking whether it's there doesn't tell either.
  const said = await m.act("add", { plans: [{ title: "Secret surprise", for: "Sam", start: `${today()}T10:00` }] });
  assert.deepEqual([said.added.length, said.already_there], [1, undefined]);
  await m.act("remove", { ids: [said.added[0].id] });
  assert.doesNotMatch(m.answers.join().replaceAll('"title":"Secret surprise"', ""), /Secret (place|notes)/);

  // It becomes private while someone has it in a form.
  const { plan } = await m.call(`plan?cal=${m.cal}&id=${dentist.id}&edit=all`);
  google.put(SAM, { id: open1, visibility: "private", summary: "Secret now" });
  assert.match((await m.call("change-plan", { cal: m.cal, id: dentist.id, rev: plan.rev, title: "x" })).error, /private/);

  // Only "Busy": the titles aren't even asked for.
  m.answers.length = 0;
  google.put(SAM, { id: open1, visibility: "default", summary: "Secret open one" });
  assert.deepEqual((await m.call("ideas")).ideas, ["Dentist"], "without the private one, and until its titles are hidden");
  await m.call("calendar", { id: m.cal, name: "Sam's calendar", group: "person:a", titles: false });
  await everywhere((await m.plans())[1].id);
  assert.deepEqual((await m.call("ideas")).ideas, []);
  await m.later();
  const all = await m.plans();
  assert.deepEqual(all.map((p) => p.title), [undefined, undefined]);
  await everywhere(all[1].id);
  assert.doesNotMatch(google.asked.filter((q) => q.path.endsWith("/events")).at(-1).query.fields, /summary|description|location/);
  assert.equal(Object.values(await m.call("for")).find((g) => g?.id === "person:a").saves, undefined, "nothing is saved where it can't be seen");
  assert.doesNotMatch(m.answers.join(), /Secret/);
  // The same when it's switched off while Google is away.
  await m.call("calendar", { id: m.cal, name: "Sam's calendar", group: "person:a", titles: true });
  assert.equal((await m.plans())[1].title, "Secret open one");
  google.down = true;
  m.answers.length = 0;
  await m.call("calendar", { id: m.cal, name: "Sam's calendar", group: "person:a", titles: false });
  await everywhere((await m.plans())[1].id);
  assert.doesNotMatch(m.answers.join(), /Secret/);
});

test("with rights that leave out private events, those can't be changed", async (t) => {
  const m = await open(t, { role: "writerWithoutPrivateAccess" });
  google.put(SAM, event("Secret", 0, "10:00", "11:00", { visibility: "private" }));
  google.put(SAM, event("Dentist", 0, "15:00", "16:00"));
  await m.later();
  assert.deepEqual((await m.plans()).map((p) => [p.title, !!p.fixed]), [[undefined, true], ["Dentist", false]]);
  assert.equal((await m.call("change-plan", { cal: m.cal, id: (await m.one("Dentist")).id, title: "Dentist!" })).status, 200);
});

// ---- Adding ------------------------------------------------------------------------------------------------------------------

test("adds an event in Google, where it shows at once, and says where it is", async (t) => {
  const m = await open(t);
  const { saves } = Object.values(await m.call("for")).find((g) => g?.id === "person:a");
  assert.deepEqual(saves, [{ cal: m.cal, name: "Sam's calendar" }]);
  const said = await m.call("add-plan", { cal: m.cal, title: "Dentist", group: "person:a", start: `${today(1)}T15:00`, end: `${today(1)}T15:45`, place: "Elm Street", notes: "Bring the form", repeat: "never", once: "form-1" });
  assert.deepEqual([said.status, said.plan.calendar, said.plan.start], [200, "Sam's calendar", `${today(1)}T15:00`]);
  const shown = await m.one("Dentist");
  assert.deepEqual([shown.id, shown.cal, shown.end], [said.plan.id, m.cal, `${today(1)}T15:45`]);
  assert.ok((await m.call(week())).calendars[0].change);
  const [q] = changes().filter((x) => x.path.endsWith("/events"));
  assert.deepEqual([q.query.sendUpdates, q.body.summary, q.body.location, q.body.start.timeZone, /^[0-9a-f]{32}$/.test(q.body.id)], ["none", "Dentist", "Elm Street", ZONE, true]);
  assert.equal([...m.kept.keys()].filter((k) => k.startsWith("plan:")).length, 0, "and not on the frame too");
  // Whole days: Google's end is the day after the last one.
  await m.call("add-plan", { cal: m.cal, title: "Trip", group: "person:a", start: today(2), end: today(4) });
  assert.deepEqual(changes().at(-1).body.end, { date: today(5) });
  assert.deepEqual([(await m.one("Trip")).end], [today(5)]);
  await m.later();
  assert.equal((await m.plans()).length, 2, "reading it again changes nothing");
});

test("a repeating event, with the last day as Google wants it, over the clock change", async (t) => {
  const m = await open(t);
  const first = today(1), last = today(15), said = await m.call("add-plan", { cal: m.cal, title: "Swimming", group: "person:a", start: `${first}T16:00`, repeat: "weekly", until: last });
  assert.equal(said.status, 200, said.error);
  const { recurrence, start } = changes().at(-1).body;
  assert.match(recurrence[0], /^RRULE:FREQ=WEEKLY;BYDAY=\w\w;UNTIL=\d{8}T0[34]5959Z$/);
  assert.equal(start.timeZone, ZONE);
  assert.deepEqual((await m.plans(30)).map((p) => p.start), [1, 8, 15].map((n) => `${today(n)}T16:00`));
  await m.call("add-plan", { cal: m.cal, title: "Bins", group: "person:a", start: first, repeat: "every 2 weeks", until: today(16) });
  assert.match(changes().at(-1).body.recurrence[0], /^RRULE:FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=\w\w;UNTIL=\d{8}$/);
  assert.equal((await m.plans(30)).filter((p) => p.title === "Bins").length, 2);
  const about = await m.call(`plan?cal=${m.cal}&id=${(await m.one("Swimming")).id}`);
  assert.deepEqual([about.repeats, about.plan.repeat, about.plan.until], [true, "weekly", last]);
  // Half a year of four o'clock is four o'clock on every day.
  await m.call("add-plan", { cal: m.cal, title: "Piano", group: "person:a", start: `${first}T16:00`, repeat: "weekly" });
  const all = (await m.act("plans", { from: first, to: today(360), search: "piano" })).plans;
  assert.ok(all.length > 50 && all.every((p) => p.start.endsWith("T16:00")), String(all.length));
});

test("when Google refuses or can't be reached, it isn't saved anywhere, and it says so", async (t) => {
  const m = await open(t), add = { cal: m.cal, title: "Dentist", group: "person:a", start: `${today(1)}T15:00`, once: "form-2" };
  google.down = true;
  assert.match((await m.call("add-plan", add)).error, /isn't certain|isn't saved/);
  google.down = false;
  google.share(SAM, ROBOT, "reader"); // and the frame doesn't know yet
  assert.match((await m.call("add-plan", add)).error, /doesn't let the frame add events/);
  google.share(SAM, ROBOT, "writer");
  assert.deepEqual([(await m.plans()).length, [...m.kept.keys()].filter((k) => k.startsWith("plan:")).length], [0, 0]);
  // Saved, but the answer got lost: it's looked up.
  google.lose = 1;
  assert.equal((await m.call("add-plan", add)).status, 200);
  assert.equal((await m.plans()).length, 1);
  // The same form again, with and without something else in it: still one event.
  await m.call("add-plan", { ...add, title: "Dentist again" });
  assert.deepEqual((await m.plans()).map((p) => p.title), ["Dentist again"]);
  assert.match((await m.call("add-plan", { ...add, once: "x", start: today(500) })).error, /13 months ahead/);
  assert.match((await m.call("add-plan", { ...add, once: "y", group: "person:b" })).error, /for someone else/);
});

test("the same event isn't added twice, and one that was removed can come back", async (t) => {
  const m = await open(t), plans = [{ title: "Practice", for: "Sam", start: `${today(1)}T17:00` }, { title: "Choir", for: "Sam", start: `${today(1)}T18:00`, repeat: "weekly" }];
  const first = await m.act("add", { plans }), again = await m.act("add", { plans: plans.map((p) => ({ ...p, title: p.title.toUpperCase() })) });
  assert.deepEqual([first.added.map((p) => p.saved_in), again.added.length, again.already_there.length], [["Google calendar “Sam's calendar”", "Google calendar “Sam's calendar”"], 0, 2]);
  await m.act("remove", { ids: [first.added[0].id, first.added[1].id], all: true });
  assert.equal((await m.plans()).length, 0);
  assert.equal((await m.act("add", { plans })).added.length, 2);
  // Somebody puts it in Google before the frame has looked.
  google.put(SAM, event("Haircut", 2, "10:00", "11:00"));
  await m.later();
  assert.match((await m.call("add-plan", { title: "haircut", group: "person:a", start: `${today(2)}T10:00` })).error, /there already, in the calendar Sam's calendar/);
});

test("assistants save in Google by themselves, or where they're told", async (t) => {
  const m = await open(t);
  const { added, problems } = await m.act("add", { plans: [{ title: "One", for: "Sam", start: today() }, { title: "Two", for: "Sam", start: today(), calendar: "only on this frame" }, { title: "Three", for: "Maya", start: today() }, { title: "Four", for: "Maya", start: today(), calendar: "Sam's calendar" }] });
  assert.deepEqual(added.map((p) => p.saved_in), ["Google calendar “Sam's calendar”", "only on this frame", "only on this frame"]);
  assert.match(problems[0].problem, /only on this frame/);
  const said = await m.act("plans");
  assert.deepEqual(said.google_calendars_to_save_in, { Sam: ["Sam's calendar"] });
  assert.deepEqual(said.plans.map((p) => [p.title, p.calendar, p.can_change]).sort(), [["One", "Sam's calendar", true], ["Three", undefined, true], ["Two", undefined, true]]);
});

// ---- Changing and removing -----------------------------------------------------------------------------------------------------

test("changes only what's different, and leaves the rest as it was", async (t) => {
  const m = await open(t), id = google.put(SAM, event("Dinner", 1, "18:00", "20:00", { attendees: [{ email: "ana@x.example", responseStatus: "accepted" }, { email: SAM, self: true }], reminders: { useDefault: false }, colorId: "7", location: "Home" }));
  await m.later();
  const { plan } = await m.call(`plan?cal=${m.cal}&id=${(await m.one("Dinner")).id}&edit=all`);
  assert.deepEqual([plan.start, plan.place, plan.guests], [`${today(1)}T18:00`, "Home", true]);
  await m.call("change-plan", { cal: m.cal, id: plan.id, rev: plan.rev, title: "Big dinner" });
  assert.deepEqual(changes().at(-1).body, { summary: "Big dinner" });
  await m.call("change-plan", { cal: m.cal, id: plan.id, start: `${today(2)}T19:00`, place: "" });
  const e = google.event(SAM, id);
  assert.deepEqual([e.colorId, e.attendees.length, e.reminders.useDefault, e.location, (await m.one("Big dinner")).end], ["7", 2, false, "", `${today(2)}T21:00`]);
  assert.ok(changes().every((q) => q.query.sendUpdates === "none" || q.path.endsWith("calendarList")));
  // Hours become a whole day, and hours again.
  await m.call("change-plan", { cal: m.cal, id: plan.id, start: today(3), end: today(3) });
  assert.deepEqual(google.event(SAM, id).start, { date: today(3) });
  await m.call("change-plan", { cal: m.cal, id: plan.id, start: `${today(3)}T09:00` });
  assert.equal(google.event(SAM, id).start.date, undefined);
  assert.equal((await m.one("Big dinner")).end, `${today(3)}T10:00`);
  const n = changes().length;
  await m.call("change-plan", { cal: m.cal, id: plan.id, title: "Big dinner" });
  assert.equal(changes().length, n, "nothing new isn't sent");
});

test("one day of a repeating event, or all of them", async (t) => {
  const m = await open(t), parent = google.put(SAM, event("Choir", 0, "18:00", "19:00", { recurrence: ["RRULE:FREQ=DAILY;COUNT=4"] }));
  google.put(SAM, { id: parent, recurrence: [`RRULE:FREQ=DAILY;UNTIL=${today(4).replaceAll("-", "")}T030000Z`] });
  await m.later();
  const days = async () => (await m.plans(10)).map((p) => `${p.title} ${(Date.parse(p.start.slice(0, 10)) - Date.parse(today())) / DAY} ${p.start.slice(11)}`);
  assert.deepEqual(await days(), ["Choir 0 18:00", "Choir 1 18:00", "Choir 2 18:00", "Choir 3 18:00"]);
  const ids = (await m.plans()).map((p) => p.id);
  assert.equal(new Set(ids.map((id) => id.split(".")[0])).size, 1);
  const one = (await m.call(`plan?cal=${m.cal}&id=${ids[1]}&edit=day`)).plan, all = (await m.call(`plan?cal=${m.cal}&id=${ids[1]}&edit=all`)).plan;
  assert.deepEqual([one.start, one.repeat, all.start, all.repeat, all.until, all.id], [`${today(1)}T18:00`, undefined, `${today()}T18:00`, "daily", today(3), ids[1].split(".")[0]]);

  let said = await m.call("change-plan", { cal: m.cal, id: one.id, rev: one.rev, only: true, title: "Concert", start: `${today(1)}T20:00` });
  assert.deepEqual([said.plan.title, said.plan.start], ["Concert", `${today(1)}T20:00`]);
  assert.deepEqual(await days(), ["Choir 0 18:00", "Concert 1 20:00", "Choir 2 18:00", "Choir 3 18:00"]);
  said = await m.call("change-plan", { cal: m.cal, id: all.id, near: one.day, title: "Singing" });
  assert.deepEqual([said.status, google.event(SAM, parent).summary], [200, "Singing"]);
  assert.deepEqual((await days()).filter((d) => /Singing/.test(d)).length, 3);
  // An assistant moves one of its days by an hour, and all of them move, with the last day still in.
  const late = (await m.act("plans", { search: "singing" })).plans.at(-1);
  await m.act("change", { plans: [{ id: late.id, start: late.start.replace("18:00", "19:30") }] });
  const moved = (await days()).filter((d) => /Singing/.test(d));
  assert.ok(moved.length >= 3 && moved.every((d) => d.endsWith("19:30")) && moved.at(-1) === "Singing 3 19:30", moved.join());
  assert.match((await m.call("change-plan", { cal: m.cal, id: all.id, repeat: "never" })).error, /last day/);
  assert.match((await m.call("change-plan", { cal: m.cal, id: (await m.one("Singing")).id, only: true, repeat: "weekly" })).error, /can't repeat/);

  const left = (await m.plans()).filter((p) => p.title === "Singing"), before = left.length;
  assert.equal((await m.call("remove-plan", { cal: m.cal, id: left[0].id, all: false })).only, today());
  assert.equal((await m.plans()).filter((p) => p.title === "Singing").length, before - 1);
  assert.ok(changes().at(-1).path.includes(`${parent}_`));
  await m.call("remove-plan", { cal: m.cal, id: left[1].id, all: true });
  assert.equal((await m.plans()).filter((p) => p.title === "Singing").length, 0);
  assert.equal(google.event(SAM, parent).status, "cancelled");
});

test("a rule the frame doesn't know stays as it is", async (t) => {
  const m = await open(t), parent = google.put(SAM, event("Book club", 0, "19:00", "20:00", { recurrence: ["RRULE:FREQ=WEEKLY;INTERVAL=3"] })), rule = ["RRULE:FREQ=WEEKLY;INTERVAL=3"];
  await m.later();
  const shown = await m.one("Book club"), { plan } = await m.call(`plan?cal=${m.cal}&id=${shown.id}&edit=all`);
  assert.deepEqual([plan.own, plan.repeat], [true, undefined]);
  assert.equal((await m.call(`plan?cal=${m.cal}&id=${shown.id}`)).plan.repeat, "other");
  assert.match((await m.call("change-plan", { cal: m.cal, id: plan.id, rev: plan.rev, start: `${today()}T20:00` })).error, /only be changed in Google/);
  assert.equal((await m.call("change-plan", { cal: m.cal, id: plan.id, rev: plan.rev, notes: "Chapter 4" })).status, 200);
  const e = google.event(SAM, parent);
  assert.deepEqual([e.recurrence, e.description, e.summary, changes().at(-1).body], [rule, "Chapter 4", "Book club", { description: "Chapter 4" }]);
  assert.equal((await m.call("change-plan", { cal: m.cal, id: shown.id, only: true, start: `${today()}T20:00` })).status, 200);
  assert.deepEqual(google.event(SAM, parent).recurrence, rule);
});

test("how things repeat, there and back", () => {
  const from = (rule, start = "2027-01-12", min = 960) => repeatFrom([`RRULE:${rule}`], { day: toDay(start), min }, ZONE);
  assert.deepEqual(from("FREQ=WEEKLY;WKST=SU;BYDAY=TU,TH"), { repeat: "weekly", weekdays: [2, 4] });
  assert.deepEqual(from("FREQ=WEEKLY"), { repeat: "weekly", weekdays: [2] });
  assert.deepEqual(from("FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=MO,TU"), { repeat: "every 2 weeks", weekdays: [1, 2] });
  assert.equal(from("FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=SU,TU"), null, "another week");
  assert.deepEqual(from("FREQ=MONTHLY;BYMONTHDAY=12"), { repeat: "monthly" });
  assert.deepEqual(from("FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=12"), { repeat: "yearly" });
  assert.deepEqual(from("FREQ=DAILY;UNTIL=20270131T045959Z"), { repeat: "daily", until: "2027-01-30" });
  assert.deepEqual(from("FREQ=DAILY;UNTIL=20270131T050000Z"), { repeat: "daily", until: "2027-01-30" }, "midnight is before it starts");
  for (const rule of ["FREQ=DAILY;COUNT=5", "FREQ=MONTHLY;BYDAY=2TU", "FREQ=WEEKLY;BYDAY=MO", "FREQ=MONTHLY;BYMONTHDAY=-1", "FREQ=DAILY;INTERVAL=2", "FREQ=HOURLY", "FREQ=WEEKLY;BYDAY=TU;BYSETPOS=1"]) assert.equal(from(rule), null, rule);
  assert.equal(repeatFrom(["RRULE:FREQ=DAILY", "EXDATE:20270113T210000Z"], { day: toDay("2027-01-12"), min: 960 }, ZONE), null);
  for (const plan of [{ start: "2027-01-12T16:00", repeat: "weekly", weekdays: [2, 4], until: "2027-06-30" }, { start: "2027-01-12", repeat: "every 2 weeks", weekdays: [2], until: "2027-06-30" }, { start: "2027-01-31T09:00", repeat: "monthly" }, { start: "2027-01-12T00:00", repeat: "yearly", until: "2030-01-12" }, { start: "2027-01-12T23:30", repeat: "daily", until: "2027-11-07" }]) {
    const { start, ...how } = plan, [day, time] = start.split("T");
    assert.deepEqual(repeatFrom([repeatTo(plan, ZONE)], { day: toDay(day), min: time ? time.slice(0, 2) * 60 + +time.slice(3) : null }, ZONE), how, JSON.stringify(plan));
  }
});

test("someone changes it in Google while it's open here", async (t) => {
  const m = await open(t), id = google.put(SAM, event("Dinner", 1, "18:00", "19:00"));
  await m.later();
  const form = async () => (await m.call(`plan?cal=${m.cal}&id=${(await m.plans())[0].id}&edit=all`)).plan, one = await form();
  // Other things: both stay.
  google.put(SAM, { id, location: "Ana's" });
  assert.equal((await m.call("change-plan", { cal: m.cal, id: one.id, rev: one.rev, title: "Big dinner" })).plan.title, "Big dinner");
  assert.deepEqual([google.event(SAM, id).location, google.event(SAM, id).summary], ["Ana's", "Big dinner"]);
  // The same thing: whoever is here decides, knowing what it is now.
  const two = await form();
  google.put(SAM, { id, summary: "Small dinner" });
  const said = await m.call("change-plan", { cal: m.cal, id: two.id, rev: two.rev, title: "Huge dinner" });
  assert.deepEqual([said.conflict.title, said.plan, google.event(SAM, id).summary], ["Small dinner", undefined, "Small dinner"]);
  await m.call("change-plan", { cal: m.cal, id: two.id, rev: said.conflict.rev, title: "Huge dinner" });
  assert.equal(google.event(SAM, id).summary, "Huge dinner");
  // At the very same moment.
  google.before = () => { google.before = null; google.put(SAM, { id, location: "The lake" }); };
  assert.equal((await m.call("change-plan", { cal: m.cal, id: two.id, title: "Dinner" })).status, 200);
  assert.deepEqual([google.event(SAM, id).location, google.event(SAM, id).summary], ["The lake", "Dinner"]);
  google.before = () => { google.before = null; google.put(SAM, { id, summary: "Lunch" }); };
  assert.match((await m.act("change", { plans: [{ id: two.id, title: "Supper" }] })).problems[0].problem, /at the same moment/);
  await m.later();
  // Removing one that's different now isn't what they meant, and one that's only answered by a guest is.
  google.put(SAM, { id, summary: "Lunch with Ana" });
  assert.match((await m.call("remove-plan", { cal: m.cal, id: two.id })).error, /isn't removed/);
  google.put(SAM, { id, colorId: "3" });
  assert.equal((await m.call("remove-plan", { cal: m.cal, id: two.id })).status, 200);
  assert.equal(google.event(SAM, id).status, "cancelled");
  assert.equal((await m.call("remove-plan", { cal: m.cal, id: two.id })).status, 200, "gone is gone");
  assert.match((await m.call("change-plan", { cal: m.cal, id: two.id, title: "x" })).error, /has removed/);
});

test("invitations from others, and what Google looks after itself, can't be changed here", async (t) => {
  const m = await open(t);
  google.put(SAM, event("Wedding", 1, "10:00", "11:00", { organizer: { email: "ana@x.example", self: false } }));
  google.put(SAM, event("Flight", 2, "10:00", "11:00", { eventType: "fromGmail" }));
  google.put(SAM, event("Potluck", 3, "10:00", "11:00", { organizer: { self: false }, guestsCanModify: true }));
  await m.later();
  const plans = await m.plans();
  assert.deepEqual(plans.map((p) => !!p.fixed), [true, true, false]);
  assert.match((await m.call("change-plan", { cal: m.cal, id: plans[0].id, title: "x" })).error, /invited/);
  assert.match((await m.act("remove", { ids: [plans[1].id] })).problems[0].problem, /itself/);
});

test("notes with formatting, or longer than fits here, are safe", async (t) => {
  const m = await open(t), long = "Packing list. ".repeat(200), id = google.put(SAM, event("Camp", 1, "10:00", "11:00", { description: long }));
  await m.later();
  const { plan } = await m.call(`plan?cal=${m.cal}&id=${(await m.one("Camp")).id}&edit=all`);
  assert.equal(plan.notesStay, true);
  assert.match((await m.call("change-plan", { cal: m.cal, id: plan.id, notes: "x" })).error, /only be changed in Google/);
  await m.call("change-plan", { cal: m.cal, id: plan.id, title: "Summer camp" });
  assert.equal(google.event(SAM, id).description, long);
});

test("an answer that gets lost, and a slow read, don't undo what someone just did", async (t) => {
  const m = await open(t), id = google.put(SAM, event("Dinner", 1, "18:00", "19:00"));
  await m.later();
  const shown = await m.one("Dinner");
  google.lose = 1;
  assert.equal((await m.call("change-plan", { cal: m.cal, id: shown.id, title: "Supper" })).status, 200);
  assert.equal(google.event(SAM, id).summary, "Supper");
  google.slow = 30;
  const reading = m.later();
  await m.call("change-plan", { cal: m.cal, id: shown.id, title: "Brunch" });
  await reading;
  assert.equal((await m.plans())[0].title, "Brunch");
  // Two people at once, with other things.
  await Promise.all([m.call("change-plan", { cal: m.cal, id: shown.id, place: "Home" }), m.call("change-plan", { cal: m.cal, id: shown.id, title: "Tea" })]);
  assert.deepEqual([google.event(SAM, id).summary, google.event(SAM, id).location], ["Tea", "Home"]);
});

test("a slow Google doesn't hold up an event that's kept on the frame", async (t) => {
  const m = await open(t);
  google.slow = 400;
  const slow = m.call("add-plan", { cal: m.cal, title: "Slow", group: "person:a", start: today() }), began = performance.now();
  await m.call("add-plan", { title: "Quick", group: "person:a", start: today() });
  assert.ok(performance.now() - began < 200);
  assert.equal((await slow).status, 200);
});

test("only one day of a repeating event that's kept on the frame", async (t) => {
  const m = await open(t, { role: null });
  const { plan } = await m.call("add-plan", { title: "Swimming", group: "person:a", start: `${today()}T17:00`, repeat: "daily", until: today(2) }), second = `${plan.id.split(".")[0]}.${today(1)}`;
  const { plan: day } = await m.call(`plan?cal=kept&id=${second}&edit=day`);
  assert.deepEqual([day.start, day.repeat], [`${today(1)}T17:00`, undefined]);
  await m.call("change-plan", { cal: "kept", id: second, only: true, title: "Race", start: `${today(1)}T09:00` });
  assert.deepEqual((await m.plans()).map((p) => [p.title, p.start]), [["Swimming", `${today()}T17:00`], ["Race", `${today(1)}T09:00`], ["Swimming", `${today(2)}T17:00`]]);
});

test("after a restart everything is read again, also right before a change", async (t) => {
  const m = await open(t);
  google.put(SAM, event("Dentist", 1, "10:00", "11:00"));
  await m.later();
  const { id } = await m.one("Dentist");
  m.stop();
  const again = await openFrame({ ...m, kept: m.kept, people: PEOPLE, timezone: ZONE });
  t.after(again.stop);
  assert.equal((await again.call("change-plan", { cal: m.cal, id, title: "Dentist!" })).status, 200);
  assert.equal((await again.call(week())).plans[0].title, "Dentist!");
});
