// Checks the server half without a frame or the internet. Run it with: node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { test } from "node:test";
import { asked, calendar, names, places, serve } from "./pretend/calendars.mjs";
import start, { Problem, download, isPublic, linkFrom, momentOf, offsetAt, plain, readAside, readCalendar, toDay, wallAt } from "./server.js";

// ---- Reading iCal --------------------------------------------------------------------------------------------------------

const file = (name) => new Uint8Array(readFileSync(new URL(`./pretend/files/${name}.ics`, import.meta.url)));
const bytes = (text) => new Uint8Array(Buffer.from(text));
const options = (more) => ({ timezone: "America/New_York", from: toDay("2026-12-01"), to: toDay("2027-12-31"), titles: true, ...more });
const events = (...list) => bytes(["BEGIN:VCALENDAR", ...list.flatMap((e, i) => ["BEGIN:VEVENT", ...(/^UID/m.test(e) ? [] : [`UID:e${i}`]), e.trim().replace(/\n\s*/g, "\r\n"), "END:VEVENT"]), "END:VCALENDAR"].join("\r\n"));
/** The plans as people would read them, on the family's clock. */
const lines = (out, zone = "America/New_York") => out.plans.map((p) => {
  const show = (t) => (p.allDay ? t : new Date(wallAt(zone, t)).toISOString().slice(0, 16));
  return `${show(p.start)} ${show(p.end)}${p.title ? ` ${p.title}` : ""}${p.free ? " (free)" : ""}`;
});
const read = (list, more) => lines(readCalendar(events(...[list].flat()), options(more)), more?.timezone);

test("a calendar like Google's", () => {
  const out = readCalendar(file("google"), options());
  assert.deepEqual(lines(out), [
    "2027-01-05T09:00 2027-01-05T09:30 Stand-up", "2027-01-07T09:00 2027-01-07T09:30 Stand-up",
    "2027-01-09T20:00 2027-01-09T21:00 Late call",
    "2027-01-12T09:00 2027-01-12T09:30 Stand-up", // not on the 14th (EXDATE)
    "2027-01-19T11:00 2027-01-19T11:30 Stand-up, later", // moved, and the 21st was cancelled
    "2027-01-26T09:00 2027-01-26T09:30 Stand-up", "2027-01-28T09:00 2027-01-28T09:30 Stand-up",
    "2027-02-02T09:00 2027-02-02T09:30 Stand-up", // UNTIL is midnight here, written in UTC
    "2027-02-18 2027-02-22 Trip to the lake 🏕 (free)",
  ]);
  assert.equal(out.skipped, 0);
  assert.equal(out.plans[0].place, "Room 4, second floor");
  assert.equal(out.plans[0].notes, "Join with the link & say hi\nOne\nTwo");
  // What changing an event will need one day.
  assert.deepEqual([out.plans[4].uid, out.plans[4].rid, out.plans[4].seq], ["standup@google.com", "2027-01-19T14:00:00.000Z", 1]);
});

test("a calendar like Apple's", () => {
  assert.deepEqual(lines(readCalendar(file("apple"), options({ timezone: "Europe/Berlin" })), "Europe/Berlin"), [
    "2027-01-12T08:00 2027-01-12T08:00 Bins out", // no end
    "2027-01-13T19:00 2027-01-13T20:00 Read together", // no time zone: the family's
    "2027-03-01 2027-03-02 Grandma’s birthday",
    "2027-03-24T18:00 2027-03-24T19:30 Choir", "2027-03-31T18:00 2027-03-31T19:30 Choir", "2027-04-07T18:00 2027-04-07T19:30 Choir", // over the clock change
  ]);
});

test("a calendar like Outlook's", () => {
  assert.deepEqual(lines(readCalendar(file("outlook"), options())), [
    "2027-03-03T09:00 2027-03-03T10:00 Planning",
    "2027-03-08 2027-03-10 Away", // midnight to midnight, marked as all day
    "2027-03-10T09:00 2027-03-10T10:00 Planning",
    "2027-03-11T07:30 2027-03-11T08:00 Call with the other office (free)", // a zone only the file knows
    "2027-03-31T09:00 2027-03-31T10:00 Planning", // UNTIL is its own start
  ]);
});

test("Outlook's names for time zones, without a description of them", () => {
  assert.deepEqual(read("DTSTART;TZID=W. Europe Standard Time:20270701T150000\nDTEND;TZID=\"W. Europe Standard Time\":20270701T160000\nSUMMARY:x"), ["2027-07-01T09:00 2027-07-01T10:00 x"]);
  assert.deepEqual(read("DTSTART;TZID=/example.org/20260101/Asia/Kolkata:20270701T150000\nDTEND;TZID=/example.org/20260101/Asia/Kolkata:20270701T160000\nSUMMARY:x"), ["2027-07-01T05:30 2027-07-01T06:30 x"]);
  assert.deepEqual(read("DTSTART;TZID=Nowhere at all:20270701T150000\nSUMMARY:x"), ["2027-07-01T15:00 2027-07-01T15:00 x"]);
});

test("the clocks change", () => {
  // 14 March 2027 has no 2:30 in New York, and 7 November has two.
  assert.deepEqual(read("DTSTART;TZID=America/New_York:20270313T023000\nDTEND;TZID=America/New_York:20270313T033000\nRRULE:FREQ=DAILY;COUNT=3\nSUMMARY:x"), ["2027-03-13T02:30 2027-03-13T03:30 x", "2027-03-14T03:30 2027-03-14T04:30 x", "2027-03-15T02:30 2027-03-15T03:30 x"]);
  const newYork = (m) => offsetAt("America/New_York", m);
  assert.equal(new Date(momentOf(Date.UTC(2027, 10, 7, 1, 30), newYork)).toISOString(), "2027-11-07T05:30:00.000Z");
  // An hour in Berlin moves for three weeks when only New York has changed its clocks.
  assert.deepEqual(read("DTSTART;TZID=Europe/Berlin:20270310T170000\nDTEND;TZID=Europe/Berlin:20270310T180000\nRRULE:FREQ=WEEKLY;COUNT=4\nSUMMARY:x").map((l) => l.slice(5, 16)), ["03-10T11:00", "03-17T12:00", "03-24T12:00", "03-31T11:00"]);
  // DURATION in days follows the clock, and in hours it doesn't.
  assert.deepEqual(read("DTSTART;TZID=America/New_York:20270313T120000\nDURATION:P1D\nSUMMARY:x"), ["2027-03-13T12:00 2027-03-14T12:00 x"]);
  assert.deepEqual(read("DTSTART;TZID=America/New_York:20270313T120000\nDURATION:PT24H\nSUMMARY:x"), ["2027-03-13T12:00 2027-03-14T13:00 x"]);
});

test("whole days", () => {
  assert.deepEqual(read("DTSTART;VALUE=DATE:20270110\nSUMMARY:x"), ["2027-01-10 2027-01-11 x"]);
  assert.deepEqual(read("DTSTART:20270110\nDTEND:20270110\nSUMMARY:x"), ["2027-01-10 2027-01-11 x"]); // without VALUE=DATE, and with an end that isn't after it
  assert.deepEqual(read("DTSTART;VALUE=DATE:20270110\nDURATION:P3D\nSUMMARY:x"), ["2027-01-10 2027-01-13 x"]);
  assert.deepEqual(read("DTSTART;VALUE=DATE:20270129\nDTEND;VALUE=DATE:20270202\nRRULE:FREQ=MONTHLY;UNTIL=20270329T000000Z\nSUMMARY:x"), ["2027-01-29 2027-02-02 x", "2027-03-29 2027-04-02 x"]);
  assert.deepEqual(read("DTSTART;VALUE=DATE:20261101\nDTEND;VALUE=DATE:20261203\nSUMMARY:began before the window"), ["2026-11-01 2026-12-03 began before the window"]);
});

test("repeats", () => {
  const starts = (rule, first = "20270104T100000") => read(`DTSTART;TZID=America/New_York:${first}\nRRULE:${rule}\nSUMMARY:x`).map((l) => l.slice(5, 10));
  assert.deepEqual(starts("FREQ=MONTHLY;BYDAY=-1FR;COUNT=3", "20270129T100000"), ["01-29", "02-26", "03-26"]);
  assert.deepEqual(starts("FREQ=MONTHLY;BYMONTHDAY=31;COUNT=3", "20270131T100000"), ["01-31", "03-31", "05-31"]);
  assert.deepEqual(starts("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=3", "20270129T100000"), ["01-29", "02-26", "03-31"]);
  assert.deepEqual(starts("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;WKST=SU;COUNT=4"), ["01-04", "01-06", "01-18", "01-20"]);
  assert.deepEqual(starts("FREQ=YEARLY", "20200229T100000"), []); // 2028 has the next one
  const old = starts("FREQ=DAILY", "19900101T100000").length;
  assert.ok(old >= 395 && old <= 397, "from long ago, only what's in the window");
  assert.deepEqual(starts("FREQ=DAILY;UNTIL=20270106"), ["01-04", "01-05", "01-06"]);
  assert.deepEqual(read("DTSTART:20270104T100000\nDTEND:20270104T110000\nRDATE:20270110T100000,20270112T120000\nRDATE;VALUE=PERIOD:20270115T100000/PT3H\nEXDATE:20270112\nSUMMARY:x"), ["2027-01-04T10:00 2027-01-04T11:00 x", "2027-01-10T10:00 2027-01-10T11:00 x", "2027-01-15T10:00 2027-01-15T13:00 x"]);
});

test("changes to one day of a series", () => {
  const series = "UID:s\nDTSTART;TZID=America/New_York:20270104T100000\nDTEND;TZID=America/New_York:20270104T110000\nRRULE:FREQ=DAILY;COUNT=5\nSUMMARY:x";
  const change = (at, more) => `UID:s\nRECURRENCE-ID${at}\n${more}`;
  assert.deepEqual(read([series, change(";RANGE=THISANDFUTURE;TZID=America/New_York:20270107T100000", "DTSTART;TZID=America/New_York:20270107T120000\nDTEND;TZID=America/New_York:20270107T123000\nSUMMARY:y")]),
    ["2027-01-04T10:00 2027-01-04T11:00 x", "2027-01-05T10:00 2027-01-05T11:00 x", "2027-01-06T10:00 2027-01-06T11:00 x", "2027-01-07T12:00 2027-01-07T12:30 y", "2027-01-08T12:00 2027-01-08T12:30 y"]);
  assert.equal(read([series, change(";VALUE=DATE:20270105", "DTSTART:20270105T200000Z\nSTATUS:CANCELLED")]).length, 4);
  assert.deepEqual(read(change(":20270105T150000Z", "DTSTART:20270105T200000Z\nSUMMARY:invited to one day only")), ["2027-01-05T15:00 2027-01-05T15:00 invited to one day only"]);
  assert.deepEqual(read([`${series}\nSTATUS:CANCELLED`, change(":20270105T150000Z", "DTSTART:20270105T200000Z")]), []);
  // Moved out of what repeats, and into the window from outside it.
  assert.deepEqual(read(["UID:s\nDTSTART:20261110T100000\nRRULE:FREQ=MONTHLY;COUNT=1\nSUMMARY:x", change(":20261110T100000", "DTSTART:20270110T100000\nSUMMARY:y")]), ["2027-01-10T10:00 2027-01-10T10:00 y"]);
});

test("broken lines and broken events don't take the rest with them", () => {
  const out = readCalendar(events("SUMMARY:no start", "DTSTART:20270231T100000\nSUMMARY:no such day", "DTSTART:20270110T100000\nRRULE:FREQ=SOMETIMES\nSUMMARY:odd rule", "DTSTART:20270111T100000\nnonsense\nX-ODD;;;:1\nSUMMARY:fine"), options());
  assert.deepEqual(lines(out), ["2027-01-11T10:00 2027-01-11T10:00 fine"]);
  assert.equal(out.skipped, 3);
  assert.throws(() => readCalendar(bytes("hello"), options()), Problem);
  assert.deepEqual(readCalendar(bytes("BEGIN:VCALENDAR\nEND:VCALENDAR"), options()).plans, []);
});

test("a line folded in the middle of a letter", () => {
  const whole = Buffer.from("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20270101T100000\r\nSUMMARY:Café\r\nEND:VEVENT\r\nEND:VCALENDAR");
  const at = whole.indexOf(0xc3) + 1;
  const out = readCalendar(new Uint8Array(Buffer.concat([whole.subarray(0, at), Buffer.from("\r\n "), whole.subarray(at)])), options());
  assert.equal(out.plans[0].title, "Café");
});

test("text from outside becomes plain, short text", () => {
  assert.equal(plain("a < b and <b>bold</b>&#33; &lt;i&gt;", 100), "a < b and bold! <i>");
  assert.equal(plain("<style>x{}</style>one<br/>two</p>\n\n\n\nthree\u202e\u0000", 100), "one\ntwo\n\nthree");
  assert.equal(plain("😀".repeat(50), 10), `${"😀".repeat(9)}…`);
  assert.equal(plain("<".repeat(20_000), 10).length, 10);
});

test("hidden titles aren't even read", () => {
  const out = JSON.stringify(readCalendar(file("google"), options({ titles: false })));
  assert.doesNotMatch(out, /Stand-up|Trip|Room 4|say hi/);
});

test("endless and hostile calendars", async () => {
  const at = Date.now();
  const secondly = readCalendar(events("DTSTART:19700101T000000\nRRULE:FREQ=SECONDLY\nSUMMARY:x", "DTSTART:20270101T000000\nRRULE:FREQ=MINUTELY\nSUMMARY:y", "DTSTART:20270101T100000\nSUMMARY:fine"), options());
  assert.ok(secondly.plans.length <= 1002 && secondly.plans.some((p) => p.title === "fine"));
  assert.equal(secondly.skipped, 2);
  // 30 February never comes. Whatever the library makes of that, the frame goes on.
  let beats = 0;
  const heart = setInterval(() => beats++, 20);
  const never = await readAside(events("DTSTART:20270101T100000\nRRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30\nSUMMARY:x", ...Array.from({ length: 300 }, (_, i) => `DTSTART:19700101T0000${String(i % 60).padStart(2, "0")}\nRRULE:FREQ=SECONDLY;BYMONTH=2;BYMONTHDAY=30\nSUMMARY:x`)), options(), undefined, 1500).catch((e) => e);
  clearInterval(heart);
  assert.equal(never.code, "heavy");
  assert.ok(beats > 3, "the frame's own work goes on meanwhile");
  assert.ok(Date.now() - at < 10_000);
});

// ---- Links ---------------------------------------------------------------------------------------------------------------

test("which links can be calendars", () => {
  assert.equal(linkFrom(" webcal://p1.example/a "), "https://p1.example/a");
  assert.equal(linkFrom("HTTPS://p1.example/a#b"), "https://p1.example/a");
  for (const bad of ["http://p1.example/a", "ftp://p1.example", "file:///etc/passwd", "p1.example/a", "https://a b", "", null, 7, "javascript:alert(1)"]) assert.equal(linkFrom(bad), null, String(bad));
});

test("addresses that aren't out on the internet", () => {
  for (const bad of ["127.0.0.1", "10.1.2.3", "172.31.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "fe80::1", "fe80::1%en0", "fd00::1", "ff02::1", "64:ff9b::a00:1", "2002:7f00:1::", "2001:db8::1", "nonsense"]) assert.equal(isPublic(bad), false, bad);
  for (const good of ["93.184.215.14", "8.8.8.8", "2606:2800:21f:cb07:6820:80da:af6b:8b2c", "64:ff9b::808:808"]) assert.equal(isPublic(good), true, good);
});

const code = (link, before) => download(link, before).then(() => "fine", (e) => { assert.ok(e instanceof Problem); assert.doesNotMatch(`${e.message}${e.stack}`, /secret-part/); return e.code; });

test("refuses to go inside, also by name and after being sent on", async () => {
  // Real connections, that would be refused before they're made.
  for (const link of ["https://127.0.0.1/secret-part", "https://2130706433/secret-part", "https://0x7f.1/secret-part", "https://[::1]/secret-part", "https://[::ffff:7f00:1]/secret-part", "https://localhost/secret-part", "https://169.254.169.254/latest/secret-part"]) assert.equal(await code(link), "private", link);
  names.set("router.example", "192.168.1.1");
  assert.equal(await code("https://router.example/secret-part"), "private");
  const on = (from, to) => places.set(from, (_, r) => r.writeHead(302, { location: to }).end());
  on("on.example/inside", "https://router.example/secret-part");
  on("on.example/ip", "https://10.0.0.1/secret-part");
  on("on.example/plain", "http://calendar.example/sam.ics?secret-part");
  on("on.example/round", "/round");
  on("on.example/fine", "https://calendar.example/sam.ics");
  assert.equal(await code("https://on.example/inside"), "private");
  assert.equal(await code("https://on.example/ip"), "private");
  assert.equal(await code("https://on.example/plain"), "redirect");
  assert.equal(await code("https://on.example/round"), "redirect");
  assert.equal(await code("https://on.example/fine"), "fine");
});

test("what else can be at a link", async () => {
  names.set("nobody.example", null);
  serve("odd.example/page", "<!DOCTYPE html><html><body>BEGIN</body></html>");
  serve("odd.example/text", "hello");
  places.set("odd.example/big", (_, r) => { r.writeHead(200); const more = () => { while (r.write("x".repeat(65_536))); r.once("drain", more); }; more(); });
  places.set("odd.example/bomb", (_, r) => r.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(Buffer.alloc(40_000_000, "x"))));
  places.set("odd.example/down", (_, r) => r.writeHead(503).end());
  places.set("odd.example/cut", (_, r) => { r.writeHead(200, { "content-length": "500" }); r.write("BEGIN:VCALENDAR"); setTimeout(() => r.destroy(), 20); });
  places.set("odd.example/zip", (_, r) => r.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync("BEGIN:VCALENDAR\r\nEND:VCALENDAR")));
  const all = {};
  for (const at of ["page", "text", "big", "bomb", "down", "cut", "zip", "missing"]) all[at] = await code(`https://odd.example/${at}?`.replace("?", ""));
  assert.deepEqual(all, { page: "page", text: "strange", big: "large", bomb: "large", down: "away", cut: "away", zip: "fine", missing: "gone" });
  assert.equal(await code("https://nobody.example/secret-part"), "nowhere");
  assert.equal(await code("https://odd.example/zip", { signal: AbortSignal.abort() }), "slow");
});

// ---- The module ----------------------------------------------------------------------------------------------------------

/** A copy like the database gives: the same, with the fields in another order. */
const copy = (value) => JSON.parse(JSON.stringify(value) ?? "null", (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function open({ kept = new Map(), secrets = new Map(), shared = [], people = [{ id: "a", name: "Sam", color: "#b4552d" }], timezone = "America/New_York" } = {}) {
  let refreshed = 0;
  const answers = [], world = { people, timezone };
  const box = (map) => ({
    get: async (key) => (map.has(key) ? copy(map.get(key)) : undefined), put: async (key, value) => void map.set(key, copy(value)),
    list: async () => [...map].map(([key, value]) => ({ key, value: copy(value) })), delete: async (key) => void map.delete(key),
  });
  const rails = { store: box(kept), secrets: box(secrets), shared: { list: async () => shared }, on: () => {}, people: async () => world.people, timezone: async () => world.timezone, refresh: () => refreshed++ };
  const server = await start(rails);
  const call = async (path, body, headers) => {
    const r = await server.fetch(new Request(`http://frame/${path}`, { headers, ...(body && { method: "POST", body: JSON.stringify(body) }) }));
    const text = await r.text();
    answers.push(text);
    return { status: r.status, ...JSON.parse(text) };
  };
  return { call, kept, secrets, answers, world, rails, refreshed: () => refreshed, stop: () => server.stop() };
}
const today = (add = 0) => new Date(Math.floor(wallAt("America/New_York", Date.now()) / 86_400_000 + add) * 86_400_000).toISOString().slice(0, 10);
const week = () => `plans?from=${today()}&to=${today(7)}`;
const row = (title, day, from, to, ...more) => calendar([[title, day, from, to, ...more]], "America/New_York");
const onDay = (text, day) => text.replace(/(DTSTART|DTEND)([^:]*):\d{8}/g, (_, a, b) => `${a}${b}:${today(day).replaceAll("-", "")}`);

test("adds a calendar, shows it, and never says its link", async (t) => {
  serve("cal.example/secret-part.ics", onDay(row("Dentist", 0, "15:00", "16:00", "LOCATION:Somewhere", "DESCRIPTION:Bring the form"), 0));
  const m = await open();
  t.after(m.stop);
  const { id, found } = await m.call("calendar", { name: "Work", link: "webcal://cal.example/secret-part.ics", group: "person:a" });
  assert.equal(found, 1);
  const { plans, groups, calendars } = await m.call(week());
  assert.deepEqual(plans.map(({ id: _, cal, ...p }) => p), [{ title: "Dentist", start: `${today()}T15:00`, end: `${today()}T16:00`, more: true }]);
  assert.deepEqual([groups, calendars], [[{ id: "person:a", name: "Sam", color: "#b4552d", person: "a" }], [{ id, name: "Work", group: "person:a", counts: true }]]);
  assert.deepEqual(await m.call(`plan?cal=${id}&id=${plans[0].id}`), { status: 200, place: "Somewhere", notes: "Bring the form", repeats: false });
  await m.call("setup");
  await m.call("groups?q=");
  assert.match((await m.call("calendar", { name: "Again", link: "https://cal.example/secret-part.ics", group: "everyone" })).error, /here already, as Work/);
  assert.equal(m.secrets.get(id), "https://cal.example/secret-part.ics");
  assert.doesNotMatch(m.answers.join() + JSON.stringify([...m.kept]), /secret-part|cal\.example/);

  // After a restart it's read again, and the first view waits for it.
  const again = await open(m);
  t.after(again.stop);
  assert.equal((await again.call(week())).plans[0].title, "Dentist");
  await again.call("remove", { id });
  assert.deepEqual([again.kept.size, again.secrets.size, (await again.call(week())).plans.length], [0, 0, 0]);
});

test("says what's wrong with a link, and keeps nothing", async (t) => {
  const m = await open();
  t.after(m.stop);
  serve("cal.example/page", "<html>secret-part</html>");
  const add = async (more) => (await m.call("calendar", { name: "x", group: "everyone", ...more })).error;
  assert.match(await add({ link: "http://cal.example/secret-part" }), /https:\/\//);
  assert.match(await add({ link: "https://cal.example/page" }), /opens a web page/);
  assert.match(await add({ link: "https://cal.example/secret-part-gone" }), /doesn't work/);
  assert.match(await add({ link: "https://192.168.1.1/secret-part" }), /inside a home/);
  assert.match(await add({ link: "https://cal.example/a", group: "person:gone" }), /who or what/);
  assert.match(await add({ name: " " }), /name/);
  assert.deepEqual([m.kept.size, m.secrets.size], [0, 0]);
  assert.doesNotMatch(m.answers.join(), /secret-part/);
  // A frame that can't keep secrets says so in its own words, and nothing is half saved.
  serve("cal.example/fine.ics", row("x", 0));
  m.rails.secrets.put = async () => { throw new Error("This frame has no KEYS_SECRET."); };
  assert.equal(await add({ link: "https://cal.example/fine.ics" }), "This frame has no KEYS_SECRET.");
  assert.equal(m.kept.size, 0);
});

test("a busy calendar's titles never leave the server", async (t) => {
  serve("cal.example/work.ics", onDay(row("Secret title", 0, "10:00", "11:00", "LOCATION:Secret place", "DESCRIPTION:Secret notes"), 0));
  const m = await open();
  t.after(m.stop);
  const { id } = await m.call("calendar", { name: "Work", link: "https://cal.example/work.ics", group: "person:a", titles: false });
  const { plans } = await m.call(week());
  assert.deepEqual(Object.keys(plans[0]).sort(), ["cal", "end", "id", "start"]);
  await m.call(`plan?cal=${id}&id=${plans[0].id}`);
  await m.call("setup");
  assert.doesNotMatch(m.answers.join(), /Secret/);
  // On, and off again while the calendar can't be reached.
  await m.call("calendar", { id, name: "Work", group: "person:a", titles: true });
  assert.equal((await m.call(week())).plans[0].title, "Secret title");
  places.delete("cal.example/work.ics");
  m.answers.length = 0;
  await m.call("calendar", { id, name: "Work", group: "person:a", titles: false });
  const after = await m.call(week());
  await m.call(`plan?cal=${id}&id=${after.plans[0].id}`);
  assert.equal(after.plans.length, 1);
  assert.doesNotMatch(m.answers.join(), /Secret/);
});

test("one that fails keeps its last plans and leaves the others alone", async (t) => {
  let good = true;
  const text = onDay(row("Piano", 0, "10:00", "11:00"), 0);
  places.set("cal.example/moody.ics", (_, r) => (good ? r.writeHead(200).end(text) : r.writeHead(500).end()));
  serve("cal.example/steady.ics", onDay(row("Choir", 0, "12:00", "13:00"), 0));
  const m = await open();
  t.after(m.stop);
  await m.call("calendar", { name: "Moody", link: "https://cal.example/moody.ics", group: "everyone" });
  await m.call("calendar", { name: "Steady", link: "https://cal.example/steady.ics", group: "everyone" });
  good = false;
  const { rounds } = { rounds: [] };
  const real = Date.now;
  t.after(() => { Date.now = real; });
  let ahead = 0;
  Date.now = () => real() + ahead;
  for (let i = 0; i < 2; i++) { ahead += 60_000; rounds.push((await m.call("refresh", {})).late); }
  assert.deepEqual(rounds, [["Moody"], ["Moody"]]);
  const { plans, calendars } = await m.call(week());
  assert.deepEqual(plans.map((p) => p.title), ["Piano", "Choir"]);
  assert.match(calendars[0].behind, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
  assert.equal(calendars[1].behind, undefined);
  assert.match((await m.call("setup")).calendars[0].problem, /can't be reached/);
  good = true;
  ahead += 60_000;
  await m.call("refresh", {});
  assert.equal((await m.call(week())).calendars[0].behind, undefined);
});

test("asks only for what's new, and tells the screens only about changes", async (t) => {
  let text = onDay(row("One", 0, "10:00", "11:00"), 0);
  serve("cal.example/etag.ics", () => text);
  const m = await open();
  t.after(m.stop);
  const real = Date.now;
  t.after(() => { Date.now = real; });
  let ahead = 0;
  Date.now = () => real() + ahead;
  await m.call("calendar", { name: "x", link: "https://cal.example/etag.ics", group: "everyone" });
  await wait(200);
  const before = m.refreshed(), { stamp } = await m.call(week());
  ahead += 20_000;
  await m.call("refresh", {});
  await wait(200);
  assert.ok(asked.at(-1).headers["if-none-match"]);
  assert.equal(m.refreshed(), before);
  assert.deepEqual(await m.call(`${week()}&have=${stamp}`), { status: 200, same: true, stamp });
  text = text.replace("One", "Two");
  ahead += 20_000;
  await m.call("refresh", {});
  await wait(200);
  assert.equal(m.refreshed(), before + 1);
  assert.equal((await m.call(`${week()}&have=${stamp}`)).plans[0].title, "Two");
});

test("regular hours, groups people make, and someone who left", async (t) => {
  const m = await open();
  t.after(m.stop);
  const { id: group } = await m.call("group", { name: "School", color: "#1f6fb2" });
  assert.match((await m.call("group", { name: "sam", color: "#1f6fb2" })).error, /already/);
  assert.match((await m.call("group", { name: "x", color: "url(//x)" })).error, /colours/);
  await m.call("calendar", { kind: "hours", name: "Night shift", days: [1], from: "22:00", to: "06:00", group: "person:a" });
  await m.call("calendar", { kind: "hours", name: "School", days: [1, 2, 3, 4, 5], from: "08:30", to: "15:00", group });
  assert.match((await m.call("calendar", { kind: "hours", name: "x", days: [], from: "08:30", to: "15:00", group })).error, /one day/);
  // Monday 4 January 2027.
  const { plans } = await m.call("plans?from=2027-01-05&to=2027-01-06");
  assert.deepEqual(plans.map((p) => [p.title, p.start, p.end]), [["Night shift", "2027-01-04T22:00", "2027-01-05T06:00"], ["School", "2027-01-05T08:30", "2027-01-05T15:00"]]);
  assert.deepEqual((await m.call("groups?q=")).status, 200);
  await m.call("remove-group", { id: group });
  m.world.people = [];
  const { calendars, groups } = await m.call(week());
  assert.deepEqual([calendars.map((c) => c.group), groups.map((g) => g.id)], [["everyone", "everyone"], ["everyone"]]);
  assert.equal((await m.call("setup")).calendars[0].left, true);
});

test("what other modules share", async (t) => {
  const m = await open({ shared: [{ id: "x:1", data: { title: "Dentist", start: "2027-01-12T10:00" } }, { id: "x:2", data: { title: "Camp", start: "2027-01-12", end: "2027-01-14" } }, { id: "x:3", data: { title: "?", start: "soon" } }] });
  t.after(m.stop);
  const { plans, calendars } = await m.call("plans?from=2027-01-12&to=2027-01-13");
  assert.deepEqual(plans.map((p) => [p.title, p.start, p.end, !!p.allDay]), [["Camp", "2027-01-12", "2027-01-15", true], ["Dentist", "2027-01-12T10:00", "2027-01-12T10:00", false]]);
  assert.equal(calendars[0].group, "everyone");
  assert.equal((await m.call("plans?from=2027-01-01&to=2028-01-01")).status, 400);
});

test("the compact view only gets what makes someone busy", async (t) => {
  serve("cal.example/mix.ics", onDay(calendar([["Busy one", 0, "10:00", "11:00"], ["Free one", 0, "12:00", "13:00", "TRANSP:TRANSPARENT"], ["Whole day", 0, null]], "America/New_York"), 0).replace(/(SUMMARY:Whole day\r\nDTSTART[^:]*:\d+\r\nDTEND[^:]*):\d+/, `$1:${today(1).replaceAll("-", "")}`));
  const m = await open();
  t.after(m.stop);
  await m.call("calendar", { name: "x", link: "https://cal.example/mix.ics", group: "everyone" });
  const { id } = await m.call("calendar", { kind: "hours", name: "Holidays", days: [0, 1, 2, 3, 4, 5, 6], from: "08:00", to: "09:00", group: "everyone", counts: false });
  const said = await m.call(`${week()}&busy=1`);
  assert.deepEqual(said.plans.map((p) => p.title), ["Busy one"]);
  assert.ok(!said.calendars.some((c) => c.id === id));
  assert.equal((await m.call(week())).plans.filter((p) => p.start.startsWith(today())).length, 4);
});

test("the library's licence is with it", () => {
  const all = readFileSync(new URL("./server.js", import.meta.url), "utf8");
  for (const name of ["Jakub Roztocil", "Gustavo Niemeyer", "Redistribution and use in source and binary forms"]) assert.ok(all.includes(name), name);
});
