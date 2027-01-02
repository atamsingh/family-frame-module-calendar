// Checks the server half without a frame or the internet. Run it with: node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { test } from "node:test";
import { asked, calendar, names, places, serve } from "./pretend/calendars.mjs";
import { open, wait } from "./pretend/frame.mjs";
import start, { Problem, Refused, download, isPublic, linkFrom, makePlan, momentOf, offsetAt, plain, readAside, readCalendar, startsBetween, startsOn, toDay, wallAt } from "./server.js";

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
  assert.deepEqual(plans.map(({ id: _, cal, ...p }) => p), [{ title: "Dentist", start: `${today()}T15:00`, end: `${today()}T16:00`, more: true, place: "Somewhere" }]);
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

test("a phone or screen with a link uses plans, and sets nothing up", async (t) => {
  serve("cal.example/secret-part.ics", onDay(row("Dentist", 0, "15:00", "16:00", "LOCATION:Somewhere"), 0));
  const m = await open();
  t.after(m.stop);
  const { id: group } = await m.call("group", { name: "School", color: "#1f6fb2" });
  const { id } = await m.call("calendar", { name: "Work", link: "https://cal.example/secret-part.ics", group: "person:a" });
  const { id: hours } = await m.call("calendar", { kind: "hours", name: "Office", days: [1], from: "09:00", to: "17:00", group });
  const before = JSON.stringify([[...m.kept], [...m.secrets]]);
  m.answers.length = 0;
  const setup = [
    ["setup"], ["calendar", { name: "x", link: "https://cal.example/secret-part.ics", group: "everyone" }], ["calendar", { id, name: "x", group: "everyone" }], ["calendar", { id: hours, name: "x", days: [2], from: "09:00", to: "17:00", group }],
    ["remove", { id }], ["remove", { id: hours }], ["group", { name: "x", color: "#1f6fb2" }], ["group", { id: group, name: "x", color: "#1f6fb2" }], ["remove-group", { id: group }],
  ];
  for (const from of ["phone", "screen"]) {
    const linked = (path, body) => m.call(path, body, { "x-frame-link": from });
    for (const [path, body] of setup) assert.deepEqual(await linked(path, body), { status: 403, error: "Only someone who signs in can change that." }, `${from}: ${path}`);
    assert.equal(JSON.stringify([[...m.kept], [...m.secrets]]), before);

    const { plans, calendars } = await linked(week());
    assert.ok(plans.some((p) => p.title === "Dentist"));
    assert.deepEqual(calendars.map((c) => c.name), ["Work", "Office"]);
    assert.equal((await linked(`plan?cal=${id}&id=${plans.find((p) => p.title === "Dentist").id}`)).place, "Somewhere");
    assert.equal((await linked("for"))[1].name, "School");
    assert.equal((await linked("groups?q=sch"))[0].label, "School");
    assert.equal((await linked("refresh", {})).ok, true);
    const { plan } = await linked("add-plan", { title: "Cake", group: "everyone", start: today(1) });
    assert.equal((await linked("change-plan", { id: plan.id, title: "Pie" })).plan.title, "Pie");
    assert.equal((await linked("remove-plan", { id: plan.id })).status, 200);
  }
  assert.doesNotMatch(m.answers.join(), /secret-part|cal\.example/);
  // Without it, or when the family switched it on, which looks the same from here. The link is there already, so that one gets a hint.
  for (const [path, body] of setup) {
    const said = await m.call(path, body && { ...body, ...(body.name && { name: `${body.name} ${path} ${body.id ?? "new"}`.slice(0, 30) }) });
    if (body?.link) assert.match(said.error, /here already, as Work/);
    else assert.equal(said.status, 200, `${path}: ${said.error}`);
  }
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

// ---- Plans kept on the frame ---------------------------------------------------------------------------------------------------

/** The days a plan starts on in a stretch, as text. */
const days = (plan, from, to) => startsBetween(plan, toDay(from), toDay(to)).map((d) => new Date(d * 86_400_000).toISOString().slice(0, 10));
const plan = (more, old, day) => makePlan({ ...(old ? {} : { title: "x", group: "everyone" }), ...more }, old, day === undefined ? null : toDay(day));

test("a plan is an hour or a day unless it says otherwise", () => {
  const ends = (start, end) => { const p = plan({ start, end }); return [p.start, p.end]; };
  assert.deepEqual(ends("2027-01-12T15:00"), ["2027-01-12T15:00", "2027-01-12T16:00"]);
  assert.deepEqual(ends("2027-01-12T23:30"), ["2027-01-12T23:30", "2027-01-13T00:30"]);
  assert.deepEqual(ends("2027-01-12"), ["2027-01-12", "2027-01-12"]);
  assert.deepEqual(ends("2027-01-12", "2027-01-14"), ["2027-01-12", "2027-01-14"]);
  for (const [ask, words] of [[{ start: "2027-01-12T15:00Z" }, /without a time zone/], [{ start: "2027-02-30" }, /isn't a time/], [{ start: "2027-01-12T15:00", end: "2027-01-12" }, /or neither/], [{ start: "2027-01-12T15:00", end: "2027-01-12T14:00" }, /before it starts/], [{}, /when it starts/], [{ title: " ", start: "2027-01-12" }, /title/],
    [{ start: "2027-01-12", until: "2027-02-01" }, /how often/], [{ start: "2027-01-12", repeat: "daily", weekdays: [1] }, /Weekdays/], [{ start: "2027-01-12", repeat: "daily", until: "2027-01-01" }, /before its first/], [{ start: "2027-01-12", end: "2027-01-14", repeat: "daily" }, /so long/], [{ start: "2027-01-12", repeat: "hourly" }, /can repeat/]]) assert.throws(() => plan(ask), (e) => e instanceof Refused && words.test(e.message), JSON.stringify(ask));
});

test("how plans repeat", () => {
  assert.deepEqual(days(plan({ start: "2027-01-31", repeat: "monthly" }), "2027-01-01", "2027-06-01"), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  const leap = plan({ start: "2028-02-29", repeat: "yearly" });
  assert.deepEqual(["2028", "2029", "2032"].map((y) => days(leap, `${y}-01-01`, `${y}-12-31`)), [["2028-02-29"], ["2029-02-28"], ["2032-02-29"]]);
  // From a Wednesday, on Mondays and Fridays: it starts on the first of them.
  const two = plan({ start: "2027-01-13T09:00", repeat: "every 2 weeks", weekdays: [1, 5], until: "2027-02-12" });
  assert.equal(two.start, "2027-01-15T09:00");
  assert.deepEqual(days(two, "2027-01-01", "2027-03-01"), ["2027-01-15", "2027-01-25", "2027-01-29", "2027-02-08", "2027-02-12"]);
  assert.deepEqual(days(plan({ start: "2027-01-12", repeat: "daily", until: "2027-01-14" }), "2027-01-01", "2027-02-01"), ["2027-01-12", "2027-01-13", "2027-01-14"]);
  // One that began before the stretch and is still going on.
  assert.deepEqual(days(plan({ start: "2027-01-12T22:00", end: "2027-01-13T06:00", repeat: "weekly" }), "2027-01-20", "2027-01-21"), ["2027-01-19"]);
});

test("changing a plan, and moving a repeating one from any of its days", () => {
  const one = plan({ start: "2027-01-12T15:00", end: "2027-01-12T17:00", place: "Here" });
  assert.deepEqual(plan({ start: "2027-01-13T10:00" }, one), { ...one, start: "2027-01-13T10:00", end: "2027-01-13T12:00" });
  assert.equal(plan({ place: "" }, one).place, undefined);
  assert.equal(plan({ start: "2027-01-13" }, one).end, "2027-01-13");
  const week = plan({ start: "2027-01-05T16:00", repeat: "weekly", weekdays: [2, 4], until: "2027-02-25" });
  week.skip = ["2027-01-14"];
  const moved = plan({ start: "2027-02-10T17:00" }, week, "2027-02-09");
  assert.deepEqual([moved.start, moved.weekdays, moved.until, moved.skip], ["2027-01-06T17:00", [3, 5], "2027-02-26", ["2027-01-15"]]);
  assert.equal(plan({ start: "2027-02-09T18:00" }, week, "2027-02-09").start, "2027-01-05T18:00");
  assert.deepEqual(plan({ title: "y" }, week, "2027-02-09"), { ...week, title: "y" });
  // About its first day, like the page's form: then it only starts later.
  const later = plan({ start: "2027-01-12T16:00", weekdays: [2, 4] }, week);
  assert.deepEqual([later.start, later.skip], ["2027-01-12T16:00", ["2027-01-14"]]);
  const month = plan({ start: "2027-01-31", repeat: "monthly" });
  assert.equal(plan({ start: "2027-02-28T09:00" }, month, "2027-02-28").start, "2027-01-31T09:00", "only its time");
  assert.equal(plan({ start: "2027-02-27" }, month, "2027-02-28").start, "2027-01-27");
  assert.equal(plan({ repeat: "never" }, week, "2027-02-09").start, "2027-02-09T16:00");
  assert.equal(startsOn(moved, toDay("2027-01-15")), false);
});

test("a frame without any calendar works with plans of its own, also after a restart", async (t) => {
  const m = await open();
  t.after(m.stop);
  assert.equal((await m.call(week())).any, false);
  const { plan: made } = await m.call("add-plan", { title: "Dentist", group: "person:a", start: `${today()}T15:00`, place: "Elm Street" });
  await m.call("add-plan", { title: "Swimming", group: "person:a", start: `${today()}T17:00`, repeat: "daily" });
  await m.call("add-plan", { title: "Visit", group: "everyone", start: today(), end: today(1) });
  assert.deepEqual([...m.kept.keys()].map((k) => k.slice(0, 5)), ["plan:", "plan:", "plan:"]);
  const again = await open(m);
  t.after(again.stop);
  const said = await again.call(week());
  assert.deepEqual([said.any, said.groups.map((g) => g.name), said.calendars.map((c) => [c.name, c.change])], [true, ["Sam", "Everyone"], [["Kept on this frame", true]]]);
  assert.deepEqual(said.plans.find((p) => p.title === "Dentist"), { id: made.id, cal: "kept", title: "Dentist", start: `${today()}T15:00`, end: `${today()}T16:00`, group: "person:a", more: true, place: "Elm Street" });
  assert.deepEqual(said.plans.find((p) => p.title === "Visit"), { id: said.plans.find((p) => p.title === "Visit").id, cal: "kept", title: "Visit", start: today(), end: today(2), allDay: true, group: "everyone" });
  assert.equal(said.plans.filter((p) => p.title === "Swimming").length, 7);
  assert.deepEqual((await again.call(`${week()}&busy=1`)).plans.filter((p) => p.start.startsWith(today())).map((p) => p.title), ["Dentist", "Swimming"]);
  assert.equal((await again.call(`plan?cal=kept&id=${made.id}`)).plan.place, "Elm Street");
});

test("one day of a repeating plan goes, or all of it, and nothing is written twice", async (t) => {
  const m = await open();
  t.after(m.stop);
  let writes = 0;
  const { put } = m.rails.store;
  m.rails.store.put = (...a) => { writes++; return put(...a); };
  const ask = { title: "Swimming", group: "person:a", start: `${today()}T17:00`, repeat: "daily", until: today(2) };
  const { plan: made } = await m.call("add-plan", ask), id = made.id.split(".")[0];
  assert.equal((await m.call("add-plan", ask)).there, true);
  await m.call("change-plan", { id, title: "Swimming", start: ask.start });
  assert.equal(writes, 1);
  const left = async () => (await m.call(week())).plans.map((p) => p.start.slice(0, 10));
  await m.call("remove-plan", { id: `${id}.${today(1)}` });
  await m.call("remove-plan", { id: `${id}.${today(1)}` });
  assert.deepEqual([await left(), writes], [[today(), today(2)], 2]);
  assert.match((await m.call("remove-plan", { id })).error, /which day/);
  // When the last of its days goes, nothing stays behind.
  await m.call("remove-plan", { id: `${id}.${today()}` });
  await m.call("remove-plan", { id: `${id}.${today(2)}` });
  assert.equal(m.kept.size, 0);
  assert.match((await m.call("change-plan", { id, title: "x" })).error, /has removed/);
  assert.match((await m.call("add-plan", { ...ask, group: "own:gone" })).error, /who or what/);
  assert.match((await m.call("add-plan", { ...ask, cal: "other" })).error, /only be changed there/);
});

test("two people change other things about a plan, and both stay", async (t) => {
  const m = await open();
  t.after(m.stop);
  const { plan: { id } } = await m.call("add-plan", { title: "Dinner", group: "everyone", start: `${today()}T18:00` });
  await Promise.all([m.call("change-plan", { id, title: "Big dinner" }), m.call("change-plan", { id, place: "At home" })]);
  const { plan: now } = await m.call(`plan?cal=kept&id=${id}`);
  assert.deepEqual([now.title, now.place], ["Big dinner", "At home"]);
});

test("plans of someone who left are for everyone, and what a later version kept is left alone", async (t) => {
  const kept = new Map([["plan:later", { title: "From later", start: "2030", shape: 2 }], ["calendar:odd", null]]), m = await open({ kept });
  t.after(m.stop);
  await m.call("add-plan", { title: "Dentist", group: "person:a", start: today() });
  await m.call("add-plan", { title: "Long ago", group: "person:a", start: "2020-01-01" });
  m.world.people = [{ id: "b", name: "Maya", color: "#2b6cb0" }];
  const { plans, groups } = await m.call(week());
  assert.deepEqual([plans.map((p) => p.group), groups.map((g) => g.id)], [["everyone"], ["everyone"]]);
  assert.ok(m.kept.has("plan:later"));
});

test("whose plans are all over isn't in the way", async (t) => {
  const m = await open();
  t.after(m.stop);
  await m.call("add-plan", { title: "Long ago", group: "person:a", start: "2020-01-01" });
  const { groups } = await m.call(week());
  assert.deepEqual(groups.map((g) => [g.name, !!g.past]), [["Sam", true], ["Everyone", false]]);
  assert.deepEqual((await m.call("plans?from=2020-01-01&to=2020-01-02")).groups.map((g) => [g.name, !!g.past]), [["Sam", false]]);
});

test("assistants add twenty plans, and doing it again changes nothing", async (t) => {
  const m = await open({ people: [{ id: "a", name: "Sam", color: "#b4552d" }, { id: "b", name: "Maya", color: "#2b6cb0" }] });
  t.after(m.stop);
  const plans = Array.from({ length: 20 }, (_, i) => ({ title: `Practice ${i}`, for: i % 2 ? "sam" : "Maya", start: `2027-02-${String(i + 1).padStart(2, "0")}T17:00` }));
  const first = await m.act("add", { plans }), second = await m.act("add", { plans: plans.map((p) => ({ ...p, title: p.title.toUpperCase() })) });
  assert.deepEqual([first.added.length, second.added.length, second.already_there.length, m.kept.size, first.problems], [20, 0, 20, 20, undefined]);
  assert.deepEqual(second.already_there.map((p) => p.id), first.added.map((p) => p.id));
  // The same start for someone else is another plan, and other details are pointed out.
  const more = await m.act("add", { plans: [{ ...plans[0], for: "Sam" }, { ...plans[0], place: "Gym" }] });
  assert.equal(more.added.length, 1);
  assert.match(more.already_there[0].note, /other details/);
});

test("assistants get what can be done, and a reason for what can't", async (t) => {
  serve("cal.example/linked.ics", onDay(row("Dentist", 0, "15:00", "16:00", "DESCRIPTION:Bring the form"), 0));
  const m = await open();
  t.after(m.stop);
  await m.call("calendar", { name: "Work", link: "https://cal.example/linked.ics", group: "person:a" });
  await m.call("calendar", { kind: "hours", name: "Shop", days: [0, 1, 2, 3, 4, 5, 6], from: "09:00", to: "17:00", group: "person:a" });
  const { added, already_there, problems } = await m.act("add", { plans: [{ title: "dentist", for: "Sam", start: `${today()}T15:00` }, { title: "Swimming", for: "Sam", start: `${today()}T17:00`, repeat: "weekly" }, { title: "x", for: "Nobody", start: today() }, { title: "y", for: "Sam", start: "soon" }] });
  assert.deepEqual([added.map((p) => p.title), already_there.map((p) => p.calendar), problems.map((p) => p.title)], [["Swimming"], ["Work"], ["x", "y"]]);
  assert.match(problems[0].problem, /Sam, Everyone/);
  const { plans, regular_hours, note, groups } = await m.act("plans");
  assert.deepEqual(plans.map((p) => [p.title, p.can_change, p.for]), [["Dentist", false, "Sam"], ["Swimming", true, "Sam"]]);
  assert.deepEqual([regular_hours[0].from, groups, plans[0].notes, plans[0].has_notes], ["09:00", ["Sam", "Everyone"], undefined, true]);
  assert.match(note, /can't be changed here/);
  assert.equal((await m.act("plans", { notes: true, search: "form BRING" })).plans[0].notes, "Bring the form");
  assert.deepEqual((await m.act("plans", { for: "Everyone" })).plans, []);
  const changed = await m.act("change", { plans: [{ id: plans[0].id, title: "x" }, { id: plans[1].id, start: `${today(1)}T18:00` }, { id: "nope", title: "x" }] });
  assert.deepEqual(changed.changed.map((p) => p.start), [`${today(1)}T18:00`]);
  assert.deepEqual(changed.problems.map((p) => /linked calendar “Work”|no event with that id/.test(p.problem)), [true, true]);
  const id = changed.changed[0].id;
  assert.equal((await m.act("remove", { ids: [id] })).removed[0].removed, "only this day");
  assert.equal(m.kept.size, 3);
  const next = (await m.act("plans", { from: today(2), to: today(20), search: "swimming" })).plans.map((p) => p.id);
  assert.equal((await m.act("remove", { ids: next, all: true })).problems, undefined);
  assert.equal(m.kept.size, 2);
  for (const range of [{ from: today(1), to: today() }, { from: today(), to: today(400) }]) await assert.rejects(m.act("plans", range), Refused);
});

test("private titles and links never get to an assistant", async (t) => {
  serve("cal.example/secret-part.ics", onDay(row("Secret title", 0, "10:00", "11:00", "LOCATION:Secret place", "DESCRIPTION:Secret notes"), 0));
  const m = await open();
  t.after(m.stop);
  await m.call("calendar", { name: "Work", link: "https://cal.example/secret-part.ics", group: "person:a", titles: false });
  const { plans } = await m.act("plans", { notes: true });
  assert.deepEqual(plans.map((p) => p.title), ["Busy"]);
  assert.deepEqual((await m.act("plans", { search: "secret" })).plans, []);
  // Asking whether it's there doesn't tell either: it's just added.
  assert.equal((await m.act("add", { plans: [{ title: "Secret title", for: "Sam", start: `${today()}T10:00` }] })).already_there, undefined);
  await m.act("remove", { ids: [plans[0].id] });
  await m.act("change", { plans: [{ id: plans[0].id, title: "x" }] });
  assert.doesNotMatch(m.answers.join().replaceAll('"title":"Secret title","start"', ""), /Secret|secret-part|cal\.example/);
});

test("module.json lists the actions there are", async (t) => {
  const { actions, version } = JSON.parse(readFileSync(new URL("./module.json", import.meta.url), "utf8")), m = await open();
  t.after(m.stop);
  const server = await start(m.rails);
  t.after(() => server.stop());
  assert.deepEqual(actions.map((a) => a.id), Object.keys(server.actions));
  assert.ok(actions.every((a) => a.description.length <= 1000 && a.title.length <= 60));
  assert.match(version, /^\d+\.\d+\.\d+$/);
});

test("the library's licence is with it", () => {
  const all = readFileSync(new URL("./server.js", import.meta.url), "utf8");
  for (const name of ["Jakub Roztocil", "Gustavo Niemeyer", "Redistribution and use in source and binary forms"]) assert.ok(all.includes(name), name);
});

test("only what's next says where it is, and never for a hidden title", async (t) => {
  serve("cal.example/busy.ics", onDay(row("Secret", 0, "15:00", "16:00", "LOCATION:Secret place"), 0));
  const m = await open();
  t.after(m.stop);
  await m.call("calendar", { name: "Work", link: "https://cal.example/busy.ics", group: "person:a", titles: false });
  await m.call("add-plan", { title: "Before", group: "person:a", start: `${today(-1)}T09:00`, place: "Elm Street" });
  for (let i = 0; i < 14; i++) await m.call("add-plan", { title: `Event ${i}`, group: "person:a", start: `${today(1)}T${String(i + 5).padStart(2, "0")}:00`, place: i ? "Elm Street" : "A very long place. ".repeat(6) });
  await m.call("add-plan", { title: "Far away", group: "person:a", start: `${today(20)}T09:00`, place: "Elm Street" });
  const { plans } = await m.call(`plans?from=${today(-3)}&to=${today(30)}`), placed = plans.filter((p) => p.place);
  assert.deepEqual(placed.map((p) => p.title), Array.from({ length: 12 }, (_, i) => `Event ${i}`));
  assert.ok(placed[0].place.length <= 60);
  assert.ok(!plans.some((p) => !p.title && (p.place || p.more)));
  assert.doesNotMatch(m.answers.join(), /Secret/);
});

test("says for which days links are read, and nothing about it without any", async (t) => {
  const m = await open();
  t.after(m.stop);
  await m.call("add-plan", { title: "Cake", group: "person:a", start: today() });
  assert.equal((await m.call(week())).reach, undefined);
  serve("cal.example/reach.ics", row("Dentist", 0, "15:00", "16:00"));
  await m.call("calendar", { name: "Work", link: "https://cal.example/reach.ics", group: "person:a" });
  assert.deepEqual((await m.call(week())).reach, [today(-62), today(400)]);
});

test("titles to choose from: what was used most, from calendars with titles only", async (t) => {
  const m = await open();
  t.after(m.stop);
  serve("cal.example/a.ics", onDay(row("From a link", 0, "15:00", "16:00", "RRULE:FREQ=DAILY;COUNT=9"), 0));
  serve("cal.example/b.ics", onDay(row("Secret", 0, "15:00", "16:00"), 0));
  for (const [file, titles] of [["a", true], ["b", false]]) await m.call("calendar", { name: file, link: `https://cal.example/${file}.ics`, group: "person:a", titles });
  await m.call("calendar", { kind: "hours", name: "Work", group: "person:a", days: [1], from: "09:00", to: "17:00" });
  for (const [title, day, more] of [["Dentist", -3], ["Haircut", -9], ["swimming", -2], ["Swimming", -1], ["Pizza night", -20, { repeat: "weekly" }], ["A title that's so long that nobody would want it on a button", 0]]) await m.call("add-plan", { title, group: "person:a", start: `${today(day)}T10:00`, ...more });
  assert.deepEqual((await m.call("ideas")).ideas, ["Pizza night", "Swimming", "Dentist", "Haircut", "From a link"]);
});
