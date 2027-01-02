// A calendar service that isn't there, for tests and for trying the module out.
//
// Addresses that end in `.example` are answered by a small server on this computer; everything else goes where it always
// goes. It works from the outside, by standing in for Node's own `https.request` and `dns.lookup`, so the module has no
// setting for it and no way to be told: it still sees https links and public addresses. Only someone who starts the frame
// can do that, with `--import`:
//
//   PORT=4960 DATA_DIR=.data/try npx tsx --import ../family-frame-module-calendar/pretend/calendars.mjs src/server/main.ts
//
// Then add `https://calendar.example/sam.ics`, and also family, holidays, maya and school. `moody.ics` works once and then never
// again, `empty.ics` has nothing in it, and `odd.ics` has very long, strange and hostile events. All made up.
//
// Google is a pretend one too: see google.mjs. With `PRETEND_KEY=<a new file>` a key file is made for it there, for you to drop in
// the setup, and these calendars are shared with it: sam@gmail.example, family@group.calendar.google.example, and
// maya@gmail.example, which the frame may only look at. leo@gmail.example isn't shared.
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { writeFileSync } from "node:fs";
import { google, pretendGoogle } from "./google.mjs";

export { google };

/** What's at an address like `calendar.example/sam.ics`: `(request, response) => {}`. Tests add their own. */
export const places = new Map();
/** Names that lead to an address of your choice, for tests: `names.set("router.example", "192.168.1.1")`. */
export const names = new Map();
/** Every request that came in, as `{ at, headers }`. */
export const asked = [];

/** What's Google's never leaves this computer, whoever asks. */
const GOOGLE = new Set(["oauth2.googleapis.com", "www.googleapis.com"]);
const server = http.createServer((request, response) => {
  const at = `${request.headers.host}${request.url}`;
  asked.push({ at, headers: request.headers });
  if (GOOGLE.has(request.headers.host)) return void pretendGoogle(request, response);
  const place = places.get(at);
  if (place) place(request, response);
  else response.writeHead(404).end("Nothing here");
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
server.unref();
const { port } = server.address();

const realLookup = dns.lookup, realRequest = https.request;
dns.lookup = (host, options, done) => {
  if (!host.endsWith(".example")) return realLookup(host, options, done);
  setImmediate(() => (names.get(host) === null ? done(Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: "ENOTFOUND" })) : done(null, [{ address: names.get(host) ?? "93.184.215.14", family: 4 }])));
};
https.request = (url, options, answered) => {
  if (url instanceof URL && GOOGLE.has(url.host) && url.protocol === "https:") return http.request({ host: "127.0.0.1", port, method: options.method, path: url.pathname + url.search, headers: { ...options.headers, host: url.host }, signal: options.signal, agent: false }, answered);
  if (!(url instanceof URL) || !url.hostname.endsWith(".example")) return realRequest(url, options, answered);
  const { lookup, headers, signal } = options;
  // The same steps as a real one: look the name up the way the module wants, and only then connect. To here, always.
  const connect = (host, o, done) => lookup(url.hostname, { ...o, all: true }, (error) => (error ? done(error) : o.all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4)));
  return http.request({ host: "pretend.invalid", port, path: url.pathname + url.search, headers: { ...headers, host: url.host }, signal, lookup: connect, agent: false }, answered);
};

/** Serves a text, or what a function makes of it each time, with an ETag like real ones do. */
export function serve(at, text, headers = {}) {
  places.set(at, (request, response) => {
    const body = typeof text === "function" ? text() : text, etag = `"${body.length}-${[...body].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7)}"`;
    if (request.headers["if-none-match"] === etag) return response.writeHead(304).end();
    response.writeHead(200, { "content-type": "text/calendar; charset=utf-8", etag, ...headers }).end(body);
  });
}

// ---- A made-up family ----------------------------------------------------------------------------------------------------

const DAY = 86_400_000, pad = (n) => String(n).padStart(2, "0");
const date = (day) => new Date(day * DAY).toISOString().slice(0, 10).replaceAll("-", "");
const here = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
const time = (text) => { const [h, m] = text.split(":"); return `${pad(h)}${pad(m)}00`; };

/** `[title, days from today, from, to, more]`, or without times for a whole day. `more` is other lines of the event. */
export function calendar(rows, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const today = here();
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Made up//EN", ...rows.flatMap(([title, day, from, to, ...more], i) => [
    "BEGIN:VEVENT", `UID:${i}-${title.length}@calendar.example`, `SUMMARY:${title.replace(/[,;]/g, "\\$&")}`,
    ...(from ? [`DTSTART;TZID=${zone}:${date(today + day)}T${time(from)}`, `DTEND;TZID=${zone}:${date(today + day)}T${time(to)}`] : [`DTSTART;VALUE=DATE:${date(today + day)}`, `DTEND;VALUE=DATE:${date(today + (to ?? day + 1))}`]),
    ...more, "END:VEVENT",
  ]), "END:VCALENDAR", ""].join("\r\n");
}
const weekly = "RRULE:FREQ=WEEKLY";
serve("calendar.example/sam.ics", () => calendar([
  ["Stand-up", -28, "9:15", "9:30", "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"], ["Dentist", 0, "15:00", "16:00", "LOCATION:Smile Studio\\, 12 Made-up Street", "DESCRIPTION:Bring the form.<br>Park at the <b>back</b>."],
  ["Lunch with Ana", 1, "12:00", "13:00"], ["Running club", -21, "18:30", "19:45", weekly], ["Budget review", 0, "13:30", "15:30"], ["Parents' evening", 2, "18:00", "19:00"],
  ["Car service", 6, "8:30", "9:30"], ["Haircut", 9, "17:00", "17:45"], ["Conference", 14, null, 17], ["Budget review", 20, "10:00", "12:00"],
]));
serve("calendar.example/maya.ics", () => calendar([
  ["Yoga", -20, "7:00", "8:00", weekly], ["Client visit", 0, "10:00", "12:00", "LOCATION:Their office"], ["Design review", 0, "11:00", "12:30"], ["Call with the printer", 0, "16:00", "16:30"],
  ["Parents' evening", 2, "18:00", "19:00"], ["Book club", 3, "19:30", "21:30"], ["Workshop", 1, "9:00", "16:00"], ["Flight to Lisbon", 11, "6:40", "9:30"], ["Lisbon", 11, null, 15, "TRANSP:TRANSPARENT"], ["Dinner with the neighbours", 8, "19:00", "22:00"],
]));
serve("calendar.example/school.ics", () => calendar([
  ["Swimming lesson", -14, "16:00", "17:00", weekly], ["Piano", -13, "15:30", "16:15", weekly], ["Class trip to the science museum with packed lunch", 3, "8:30", "15:00"], ["No school", 10, null], ["Birthday party at the climbing hall", 5, "14:00", "17:00"], ["Football", -19, "10:00", "11:30", weekly],
]));
serve("calendar.example/family.ics", () => calendar([
  ["Parents' evening", 2, "18:00", "19:00"], ["Pizza night", -14, "18:00", "19:00", weekly], ["Grandma visits", 4, null, 7], ["Recycling", -14, null, undefined, weekly], ["Cinema", 1, "19:00", "21:15"], ["Trip to the lake", 24, null, 27],
]));
serve("calendar.example/holidays.ics", () => calendar([["New Year's Day", 3, null, undefined, "TRANSP:TRANSPARENT"], ["Winter festival", 12, null, undefined, "TRANSP:TRANSPARENT"], ["Family Day", 40, null, undefined, "TRANSP:TRANSPARENT"]]));

let times = 0;
places.set("calendar.example/moody.ics", (_, response) => (times++ ? response.writeHead(503).end() : response.writeHead(200).end(calendar([["Moody plan", 0, "20:00", "21:00"]]))));
serve("calendar.example/empty.ics", "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n");
serve("calendar.example/odd.ics", () => calendar([
  ["<img src=x onerror=alert(1)><b>Not bold</b>", 0, "8:00", "8:10"], ["Donaudampfschifffahrtsgesellschaftskapitänsversammlung", 0, "8:00", "9:00"], ["A plan whose title goes on and on, about everything that will happen, in which order and who brings what, until nobody reads it any more", 0, "8:30", "12:00", `DESCRIPTION:<p>${"Very long notes with <script>alert(1)</script> in them. ".repeat(60)}</p>`],
  ["Night shift", -1, "22:00", "23:59"], ["No end", 0, "12:00", "12:00"], ["🎉🎂", 0, "13:00", "14:00"], ["Three at once", 0, "13:00", "14:00"], ["Four at once", 0, "13:15", "14:30"], ["Five at once", 0, "13:30", "15:00"], ["", 0, "17:00", "18:00"], ["Endless", -900, "3:00", "3:01", "RRULE:FREQ=SECONDLY"], ["Two weeks away", -6, null, 8], ["Late night", 0, "23:30", "23:50"],
]));

// ---- A made-up family's Google ---------------------------------------------------------------------------------------------

if (process.env.PRETEND_KEY) {
  const email = "family-frame@made-up-home.iam.gserviceaccount.com", zone = Intl.DateTimeFormat().resolvedOptions().timeZone, today = here(), day = (n) => new Date((today + n) * DAY).toISOString().slice(0, 10);
  writeFileSync(process.env.PRETEND_KEY, google.robot(email), { mode: 0o600 });
  const at = (n, t) => ({ dateTime: `${day(n)}T${t}:00`, timeZone: zone }), add = (calendar, summary, n, from, to, more) => google.put(calendar, { summary, start: from ? at(n, from) : { date: day(n) }, end: from ? at(n, to) : { date: day(n + (to ?? 1)) }, ...more });
  for (const [id, name, role] of [["sam@gmail.example", "Sam", "writer"], ["maya@gmail.example", "Maya", "reader"], ["family@group.calendar.google.example", "Family", "writer"], ["leo@gmail.example", "Leo", null]]) {
    google.calendar(id, name, zone);
    if (role) google.share(id, email, role);
  }
  google.lists.set(email, new Set(["family@group.calendar.google.example"]));
  add("sam@gmail.example", "Dentist", 0, "15:00", "16:00", { location: "Smile Studio, 12 Made-up Street", description: "Bring the form" });
  add("sam@gmail.example", "Running club", -14, "18:30", "19:45", { recurrence: ["RRULE:FREQ=WEEKLY"] });
  add("sam@gmail.example", "A surprise", 0, "12:00", "13:00", { visibility: "private" });
  add("sam@gmail.example", "First Monday lunch", -20, "12:00", "13:00", { recurrence: ["RRULE:FREQ=MONTHLY;BYDAY=1MO"] });
  add("maya@gmail.example", "Yoga", 1, "07:00", "08:00", { recurrence: ["RRULE:FREQ=WEEKLY"] });
  add("maya@gmail.example", "Client visit", 0, "10:00", "12:00");
  add("family@group.calendar.google.example", "Pizza night", -7, "18:00", "19:00", { recurrence: ["RRULE:FREQ=WEEKLY"] });
  add("family@group.calendar.google.example", "Trip to the lake", 4, null, 3);
}
