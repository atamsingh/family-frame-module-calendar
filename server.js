// The server half: keeps the list of calendars, reads them again every quarter of an hour (Google's every minute and a half while
// someone's screen is on), and gives each view only the days it shows. What people see is called an event. In here and in what's
// saved it's a plan, as it has been from the start.
//
// Three things must never leave this file: a calendar's link, Google's key, and the title of a plan that only shows "Busy".
// So links and the key live in `rails.secrets` and in the request that uses them, and hidden titles are dropped while reading,
// before anything keeps them.
//
// Plans from links and from Google are only in memory: they can be read again, and writing them down would keep a free database awake. Plans
// people add here are in the store.
//
// At the bottom of this file is rrule.js 2.8.1, unchanged, which works out repeating plans. It's in here because a module's
// server half is one file. Its licence (BSD) is there too.
import { createHash, createPrivateKey, createSign, randomBytes, randomUUID } from "node:crypto";
import dns from "node:dns";
import https from "node:https";
import net from "node:net";
import { Worker, parentPort, workerData } from "node:worker_threads";
import { createGunzip, gzipSync } from "node:zlib";

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const EVERY = 15 * MINUTE; // how often a calendar is read again
const TIRED = HOUR; // and one that has failed five times in a row
const GOOGLE_EVERY = 95_000; // one in Google, while a screen is on. Asking what's new there is small
const WATCHED = 10 * MINUTE; // how long a screen counts as on after it was last heard from
const STALE = 20 * MINUTE; // older than this when a view asks: the computer slept, so catch up
const PATIENCE = 8_000; // how long a view waits for calendars that haven't been read since the start
const BACK = 62, AHEAD = 400; // the days we keep, about 2 months back and 13 ahead
const NEXT = { events: 12, days: 15, place: 60 }; // the first ones from today on say where they are, for "what's next"
const LONGEST_RANGE = 70; // days a view may ask for at once
const MOST = { calendars: 40, groups: 20, bytes: 10_000_000, redirects: 5, plans: 6000, each: 1000, steps: 60_000 };
const IDEAS = { most: 24, long: 40 }; // titles to choose from when adding an event
const LOOK = { days: 370, plans: 200 }; // for an assistant, at once
const TIME = { download: 30_000, read: 15_000, rules: 8_000, google: 12_000, all: 45_000 };

/** For groups people make. All are dark enough for white text. */
const COLORS = ["#1f6fb2", "#0f766e", "#3f7a2c", "#8a6100", "#b45309", "#b42318", "#b02a6b", "#7c3aa6", "#4f4fc4", "#5b6470"];
const EVERYONE = { id: "everyone", name: "Everyone", color: "#5b6470" };
const SHARED = "shared"; // the calendar made of what other modules share

/** What can be wrong with a link, for people. None of these may ever have the link in them. */
const WORDS = {
  link: "That isn't a calendar link. It has to start with https:// or webcal://, without spaces.",
  private: "That link points to a computer inside a home or to the frame itself. It has to be a link that works everywhere.",
  nowhere: "There's nothing at that address. Check that you copied all of the link.",
  unsafe: "The connection to that address isn't safe, so it wasn't used.",
  redirect: "That link leads on to an address that can't be used. Copy it again from your calendar.",
  gone: "That link doesn't work any more, or it never did. Copy it again from your calendar.",
  page: "That link opens a web page, not a calendar. Copy the iCal link, which often ends in .ics.",
  strange: "What's at that link isn't a calendar.",
  slow: "The calendar took too long to answer. Try again in a bit.",
  away: "The calendar can't be reached right now. Try again in a bit.",
  large: "That calendar is too big. There's room for 10 MB.",
  heavy: "That calendar has repeating events that take too long to work out.",
  lost: "The link can't be opened any more, because the frame's own secret has changed. Paste it again.",
  "g-key": "Google doesn't accept the key. It may have been deleted or switched off. Make a new one with step 4 of the guide.",
  "g-clock": "The clock of the computer your frame runs on is wrong, so Google doesn't accept the key. Set that clock, then try again.",
  "g-off": "Google Calendar isn't switched on for the frame's account yet. That's step 2 of the guide. If you did it just now, wait a few minutes and try again.",
  "g-none": "There's no Google key any more, so this calendar isn't updated.",
  "g-lost": "The Google key can't be opened, because the frame's own secret has changed. Add the key file again.",
  "g-missing": "This calendar isn't shared with the frame. Share it with the frame's address in Google, then try again.",
  "g-forbidden": "Google doesn't let the frame see what's in this calendar. In Google, choose “Make changes and see event details” for the frame's address.",
  "g-busy": "Google is getting too many questions at once. Try again in a minute.",
  "g-away": "Google can't be reached right now. Try again in a bit.",
  "g-strange": "Google didn't accept that.",
};

export class Problem extends Error {
  constructor(code) { super(WORDS[code] ?? WORDS.away); this.code = code; }
}

// ---- Days and clocks ---------------------------------------------------------------------------------------------------
// Three kinds of time. A `moment` is milliseconds since 1970, the same everywhere. A `wall` is what a clock on some wall
// shows, as if that were UTC. A `day` is a whole number of days since 1970. Only moments know about time zones.

const pad = (n, to = 2) => String(n).padStart(to, "0");
export const dayText = (day) => new Date(day * DAY).toISOString().slice(0, 10);
export function toDay(text) {
  if (!/^\d{4}-\d\d-\d\d$/.test(text ?? "")) return null;
  const at = Date.parse(`${text}T00:00:00Z`);
  return Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== text ? null : at / DAY;
}
const wallText = (wall) => new Date(wall).toISOString().slice(0, 16);
/** 0 is Sunday, like in JavaScript. */
const weekday = (day) => (((day + 4) % 7) + 7) % 7;

const clocks = new Map();
function clockOf(zone) {
  if (!clocks.has(zone)) {
    let format = null;
    try {
      format = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", era: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    } catch { /* No such zone. */ }
    clocks.set(zone, { format, known: new Map() });
  }
  return clocks.get(zone);
}
const isZone = (zone) => clockOf(zone).format !== null;

/** How far a zone's clocks are ahead of UTC at a moment. Clocks only ever change on a quarter of an hour. */
export function offsetAt(zone, moment) {
  const { format, known } = clockOf(zone);
  if (!format) return 0;
  const quarter = Math.floor(moment / (15 * MINUTE));
  let offset = known.get(quarter);
  if (offset === undefined) {
    const at = quarter * 15 * MINUTE;
    const p = Object.fromEntries(format.formatToParts(at).map((x) => [x.type, x.value]));
    offset = Date.UTC(p.era === "BC" ? 1 - p.year : +p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
    if (known.size > 60_000) known.clear();
    known.set(quarter, offset);
  }
  return offset;
}
export const wallAt = (zone, moment) => moment + offsetAt(zone, moment);

/**
 * The moment a clock shows this. When clocks go back a time happens twice, and it's the first. When they go forward a time
 * is skipped, and it's as much later as the clocks jumped. Both as iCal wants it.
 */
export function momentOf(wall, offset) {
  const before = offset(wall - 14 * HOUR), after = offset(wall + 14 * HOUR);
  if (before === after) return wall - before;
  const fits = [before, after].map((o) => wall - o).filter((m) => offset(m) === wall - m);
  return fits.length ? Math.min(...fits) : wall - before;
}

// ---- Reading iCal ------------------------------------------------------------------------------------------------------
// This part runs in a worker, so a calendar that never ends can't hold up the frame.

/** What Outlook calls time zones. From the Unicode CLDR, without the ones that only differ in their name. */
const WINDOWS = Object.fromEntries(`Dateline Standard Time=Etc/GMT+12|UTC-11=Etc/GMT+11|Aleutian Standard Time=America/Adak|Hawaiian Standard Time=Pacific/Honolulu|Marquesas Standard Time=Pacific/Marquesas|Alaskan Standard Time=America/Anchorage|UTC-09=Etc/GMT+9|Pacific Standard Time (Mexico)=America/Tijuana|UTC-08=Etc/GMT+8|Pacific Standard Time=America/Los_Angeles|US Mountain Standard Time=America/Phoenix|Mountain Standard Time (Mexico)=America/Mazatlan|Mountain Standard Time=America/Denver|Yukon Standard Time=America/Whitehorse|Central America Standard Time=America/Guatemala|Central Standard Time=America/Chicago|Easter Island Standard Time=Pacific/Easter|Central Standard Time (Mexico)=America/Mexico_City|Canada Central Standard Time=America/Regina|SA Pacific Standard Time=America/Bogota|Eastern Standard Time (Mexico)=America/Cancun|Eastern Standard Time=America/New_York|Haiti Standard Time=America/Port-au-Prince|Cuba Standard Time=America/Havana|US Eastern Standard Time=America/Indianapolis|Turks And Caicos Standard Time=America/Grand_Turk|Paraguay Standard Time=America/Asuncion|Atlantic Standard Time=America/Halifax|Venezuela Standard Time=America/Caracas|Central Brazilian Standard Time=America/Cuiaba|SA Western Standard Time=America/La_Paz|Pacific SA Standard Time=America/Santiago|Newfoundland Standard Time=America/St_Johns|Tocantins Standard Time=America/Araguaina|E. South America Standard Time=America/Sao_Paulo|SA Eastern Standard Time=America/Cayenne|Argentina Standard Time=America/Buenos_Aires|Greenland Standard Time=America/Godthab|Montevideo Standard Time=America/Montevideo|Magallanes Standard Time=America/Punta_Arenas|Saint Pierre Standard Time=America/Miquelon|Bahia Standard Time=America/Bahia|UTC-02=Etc/GMT+2|Azores Standard Time=Atlantic/Azores|Cape Verde Standard Time=Atlantic/Cape_Verde|GMT Standard Time=Europe/London|Greenwich Standard Time=Atlantic/Reykjavik|Sao Tome Standard Time=Africa/Sao_Tome|Morocco Standard Time=Africa/Casablanca|W. Europe Standard Time=Europe/Berlin|Central Europe Standard Time=Europe/Budapest|Romance Standard Time=Europe/Paris|Central European Standard Time=Europe/Warsaw|W. Central Africa Standard Time=Africa/Lagos|Jordan Standard Time=Asia/Amman|GTB Standard Time=Europe/Bucharest|Middle East Standard Time=Asia/Beirut|Egypt Standard Time=Africa/Cairo|E. Europe Standard Time=Europe/Chisinau|Syria Standard Time=Asia/Damascus|West Bank Standard Time=Asia/Hebron|South Africa Standard Time=Africa/Johannesburg|FLE Standard Time=Europe/Kiev|Israel Standard Time=Asia/Jerusalem|South Sudan Standard Time=Africa/Juba|Kaliningrad Standard Time=Europe/Kaliningrad|Sudan Standard Time=Africa/Khartoum|Libya Standard Time=Africa/Tripoli|Namibia Standard Time=Africa/Windhoek|Arabic Standard Time=Asia/Baghdad|Turkey Standard Time=Europe/Istanbul|Arab Standard Time=Asia/Riyadh|Belarus Standard Time=Europe/Minsk|Russian Standard Time=Europe/Moscow|E. Africa Standard Time=Africa/Nairobi|Iran Standard Time=Asia/Tehran|Arabian Standard Time=Asia/Dubai|Astrakhan Standard Time=Europe/Astrakhan|Azerbaijan Standard Time=Asia/Baku|Russia Time Zone 3=Europe/Samara|Mauritius Standard Time=Indian/Mauritius|Saratov Standard Time=Europe/Saratov|Georgian Standard Time=Asia/Tbilisi|Volgograd Standard Time=Europe/Volgograd|Caucasus Standard Time=Asia/Yerevan|Afghanistan Standard Time=Asia/Kabul|West Asia Standard Time=Asia/Tashkent|Ekaterinburg Standard Time=Asia/Yekaterinburg|Pakistan Standard Time=Asia/Karachi|Qyzylorda Standard Time=Asia/Qyzylorda|India Standard Time=Asia/Kolkata|Sri Lanka Standard Time=Asia/Colombo|Nepal Standard Time=Asia/Katmandu|Central Asia Standard Time=Asia/Bishkek|Bangladesh Standard Time=Asia/Dhaka|Omsk Standard Time=Asia/Omsk|Myanmar Standard Time=Asia/Rangoon|SE Asia Standard Time=Asia/Bangkok|Altai Standard Time=Asia/Barnaul|W. Mongolia Standard Time=Asia/Hovd|North Asia Standard Time=Asia/Krasnoyarsk|N. Central Asia Standard Time=Asia/Novosibirsk|Tomsk Standard Time=Asia/Tomsk|China Standard Time=Asia/Shanghai|North Asia East Standard Time=Asia/Irkutsk|Singapore Standard Time=Asia/Singapore|W. Australia Standard Time=Australia/Perth|Taipei Standard Time=Asia/Taipei|Ulaanbaatar Standard Time=Asia/Ulaanbaatar|Aus Central W. Standard Time=Australia/Eucla|Transbaikal Standard Time=Asia/Chita|Tokyo Standard Time=Asia/Tokyo|North Korea Standard Time=Asia/Pyongyang|Korea Standard Time=Asia/Seoul|Yakutsk Standard Time=Asia/Yakutsk|Cen. Australia Standard Time=Australia/Adelaide|AUS Central Standard Time=Australia/Darwin|E. Australia Standard Time=Australia/Brisbane|AUS Eastern Standard Time=Australia/Sydney|West Pacific Standard Time=Pacific/Port_Moresby|Tasmania Standard Time=Australia/Hobart|Vladivostok Standard Time=Asia/Vladivostok|Lord Howe Standard Time=Australia/Lord_Howe|Bougainville Standard Time=Pacific/Bougainville|Russia Time Zone 10=Asia/Srednekolymsk|Magadan Standard Time=Asia/Magadan|Norfolk Standard Time=Pacific/Norfolk|Sakhalin Standard Time=Asia/Sakhalin|Central Pacific Standard Time=Pacific/Guadalcanal|Russia Time Zone 11=Asia/Kamchatka|New Zealand Standard Time=Pacific/Auckland|UTC+12=Etc/GMT-12|Fiji Standard Time=Pacific/Fiji|Chatham Islands Standard Time=Pacific/Chatham|UTC+13=Etc/GMT-13|Tonga Standard Time=Pacific/Tongatapu|Samoa Standard Time=Pacific/Apia|Line Islands Standard Time=Pacific/Kiritimati|tzone://Microsoft/Utc=UTC`
  .split("|").map((pair) => pair.split("=")).map(([name, zone]) => [name.toLowerCase(), zone]));

const WANTED = new Set(["UID", "SEQUENCE", "DTSTART", "DTEND", "DURATION", "RRULE", "RDATE", "EXDATE", "RECURRENCE-ID", "SUMMARY", "DESCRIPTION", "LOCATION", "STATUS", "TRANSP", "X-MICROSOFT-CDO-ALLDAYEVENT", "X-MICROSOFT-CDO-BUSYSTATUS"]);

/** One line of iCal, like `DTSTART;TZID="Europe/Berlin":20270101T100000`, or null when it isn't one. */
function lineOf(line) {
  const [, name, more, value] = /^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^";:,]*)(?:,(?:"[^"]*"|[^";:,]*))*)*):(.*)$/.exec(line) ?? [];
  if (!name) return null;
  const params = {};
  for (const [, key, v] of more.matchAll(/;([\w-]+)=((?:"[^"]*"|[^";:])*)/g)) params[key.toLowerCase()] = v.replaceAll('"', "");
  return { name: name.toLowerCase(), params, value };
}
const words = (value) => value.replace(/\\([nN,;\\])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));

/** The file as text, with its folded lines whole again. They're folded by bytes, so maybe in the middle of a letter. */
function unfold(bytes) {
  const raw = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "");
  return Buffer.from(raw, "latin1").toString("utf8");
}
/** The parts of one kind in a file, like each VEVENT, as their lines. One after the other: a file can have 50,000. */
function* partsOf(text, wanted) {
  let part = null, depth = 0;
  for (let at = 0, end; at < text.length; at = end + 1) {
    end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    if (!part && text.charCodeAt(at) !== 66 && text.charCodeAt(at) !== 98) continue; // a B, for BEGIN
    const line = text.slice(at, end), [, edge, name] = /^(BEGIN|END):\s*([\w-]+)\s*$/i.exec(line.length < 60 ? line : "") ?? [];
    const begins = edge?.length === 5, what = name?.toUpperCase();
    if (!part || what === "VCALENDAR") {
      part = begins && what === wanted ? [] : null;
      depth = 0;
      continue;
    }
    if (edge && !begins && !depth) { yield part; part = null; continue; }
    if (edge) depth += begins ? 1 : -1;
    if (wanted === "VTIMEZONE") part.push(line);
    // Alarms and the like are deeper, and not for a wall.
    else if (!edge && !depth && WANTED.has(/^[\w-]+(?=[:;])/.exec(line)?.[0].toUpperCase())) part.push(line);
  }
}

/** A date or a time as iCal has it: `{ wall, date, utc }`. Lenient, because a lot of files forget VALUE=DATE. */
function timeOf(value) {
  const [, y, m, d, h, min, s, z] = /^(\d{4})-?(\d\d)-?(\d\d)(?:T(\d\d):?(\d\d):?(\d\d)?(Z)?)?/.exec(value ?? "") ?? [];
  if (!y) return null;
  const wall = Date.UTC(+y, m - 1, +d, +(h ?? 0), +(min ?? 0), +(s ?? 0));
  // 31 February isn't a day, and JavaScript would make it one in March.
  return new Date(wall).getUTCDate() !== +d && h !== "24" ? null : { wall, date: h === undefined, utc: !!z };
}
const dayOf = (wall) => Math.floor(wall / DAY);

/** Days follow the clock, so they can have 23 hours. Hours are always as long. */
function lengthOf(text) {
  const [all, sign, w, d, h, m, s] = /^([+-])?P(?:(\d{1,5})W)?(?:(\d{1,5})D)?(?:T(?:(\d{1,6})H)?(?:(\d{1,7})M)?(?:(\d{1,9})S)?)?$/i.exec(text.trim()) ?? [];
  if (!all) return null;
  const n = (x) => Number(x ?? 0);
  return sign === "-" ? { days: 0, ms: 0 } : { days: n(w) * 7 + n(d), ms: (n(h) * 3600 + n(m) * 60 + n(s)) * 1000 };
}

/** The walls a rule gives, in order, until `each` says false. The rule's own end is up to `each`: that needs a time zone. */
function walk(rule, start, each) {
  const about = RRule.parseString(rule.replace(/\s/g, "").toUpperCase().split(";").filter((p) => p && !/^UNTIL=/.test(p)).join(";"));
  if (about.freq === undefined || (about.interval ?? 1) < 1) throw new Error("odd rule");
  new RRule({ ...about, dtstart: new Date(start) }, true).all((at) => each(at.getTime()));
}

/** A zone as the file describes it: when its clocks changed, and how far ahead they've been since. */
function described(lines, last) {
  const changes = [];
  let name = null, part = null;
  for (const text of lines) {
    if (/^BEGIN:/i.test(text)) part = {};
    else if (/^END:/i.test(text)) { if (part) changes.push(...changesOf(part, last)); part = null; }
    else {
      const l = lineOf(text);
      if (l && !part && l.name === "tzid") name = l.value.trim();
      if (l && part) part[l.name] = l.value.trim();
    }
  }
  changes.sort((a, b) => a.at - b.at);
  if (!name || !changes.length) return null;
  return { name, offset: (moment) => (changes.findLast((c) => c.at <= moment) ?? { offset: changes[0].before }).offset };
}
function changesOf(part, last) {
  const ahead = (text) => { const [, sign, h, m, s] = /^([+-])(\d\d)(\d\d)(\d\d)?$/.exec(text ?? "") ?? []; if (!h) throw new Error("no offset"); return (sign === "-" ? -1 : 1) * (h * 3600 + m * 60 + +(s ?? 0)) * 1000; };
  const before = ahead(part.tzoffsetfrom), offset = ahead(part.tzoffsetto), start = timeOf(part.dtstart);
  if (!start) throw new Error("no start");
  const out = [{ at: start.wall - before, before, offset }];
  for (const more of (part.rdate ?? "").split(",").slice(0, 500)) { const t = timeOf(more); if (t) out.push({ at: t.wall - before, before, offset }); }
  if (part.rrule) {
    const until = timeOf(/UNTIL=([^;]+)/i.exec(part.rrule)?.[1]), stop = until ? until.wall + (until.utc ? before : 0) : last;
    walk(part.rrule, start.wall, (wall) => { if (wall > stop || wall > last || out.length > 2000) return false; out.push({ at: wall - before, before, offset }); return true; });
  }
  return out;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”" };
/** Text from outside: without HTML, without characters that turn the line around, and not too long. */
export function plain(text, longest) {
  let t = String(text ?? "").slice(0, 20_000);
  if (/<\/?[a-z][^>]{0,2000}>/i.test(t)) {
    t = t.replace(/<(style|script)\b[^>]{0,2000}>[^]{0,10000}?<\/\1>/gi, "").replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h\d)\b[^>]{0,200}>/gi, "\n").replace(/<\/?[a-z!][^>]{0,2000}>/gi, "");
  }
  t = t.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w{2,8}));/gi, (all, dec, hex, name) => {
    const code = dec ? +dec : hex ? parseInt(hex, 16) : 0;
    return code ? (code > 31 && code < 0x110000 ? String.fromCodePoint(code) : " ") : (ENTITIES[name.toLowerCase()] ?? all);
  });
  t = t.replace(/^-::~[:~-]*$/gm, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const letters = Array.from(t);
  return letters.length > longest ? `${letters.slice(0, longest - 1).join("").trimEnd()}…` : t;
}

/**
 * Every plan in the window, repeats written out. Give it the file's bytes, the family's time zone, the first day and the
 * day after the last, and whether titles may be known at all.
 */
export function readCalendar(bytes, { timezone, from, to, titles }) {
  const started = Date.now();
  const file = unfold(bytes);
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/im.test(file)) throw new Problem("strange");
  const first = from * DAY - DAY, last = to * DAY + DAY; // walls, with room for every time zone
  const family = (m) => offsetAt(timezone, m), utc = () => 0;
  let skipped = 0, steps = 0, dates = 0;

  const own = new Map(); // the file's own zones, for names nobody knows
  for (const lines of partsOf(file, "VTIMEZONE")) {
    try { const zone = described(lines, last + DAY); if (zone) own.set(zone.name, zone.offset); } catch { /* Then its name has to do. */ }
  }
  const resolved = new Map();
  function zoneOf(tzid) {
    if (!tzid) return family;
    if (!resolved.has(tzid)) resolved.set(tzid, findZone(String(tzid)));
    return resolved.get(tzid);
  }
  function findZone(tzid) {
    const name = tzid.replace(/^"|"$/g, "").trim();
    const known = WINDOWS[name.toLowerCase()] ?? [name, /[A-Z][\w+-]+\/[\w+-]+(?:\/[\w+-]+)?$/.exec(name)?.[0]].find((n) => n && isZone(n));
    if (known) return (m) => offsetAt(known, m);
    return own.get(name) ?? family;
  }

  /** One VEVENT, as something we can count with. */
  function understand(lines) {
    const props = lines.map(lineOf).filter(Boolean);
    const all = (name) => props.filter((p) => p.name === name), one = (name) => all(name)[0], text = (name) => words(one(name)?.value ?? "").trim();
    /** With the zone it's in. */
    const time = (p, value = p?.value) => { const t = timeOf(value); return t && { ...t, zone: t.utc ? utc : zoneOf(p.params.tzid) }; };
    /** The dates in a list. A file with a hundred thousand of them isn't a family's calendar. */
    const times = (name, make) => all(name).flatMap((p) => { const list = p.value.split(","); if ((dates += list.length) > 100_000) throw new Error("too many"); return list.map((v) => make(p, v.trim())); }).filter((t) => t?.zone);
    const start = time(one("dtstart"));
    if (!start) throw new Error("no start");
    const end = time(one("dtend")), lasts = one("duration") ? lengthOf(one("duration").value) : null;
    const wholeDays = start.date || (text("x-microsoft-cdo-alldayevent").toUpperCase() === "TRUE" && start.wall % DAY === 0);
    const e = {
      uid: text("uid"), seq: Number(text("sequence")) || 0, start, allDay: wholeDays,
      cancelled: text("status").toUpperCase() === "CANCELLED",
      free: text("transp").toUpperCase() === "TRANSPARENT" || text("x-microsoft-cdo-busystatus").toUpperCase() === "FREE",
      rule: one("rrule")?.value ?? null,
      more: times("rdate", (p, v) => { const [at, to] = v.split("/"); return { ...time(p, at), until: to ? (/^[+-]?P/i.test(to) ? lengthOf(to) : time(p, to)) : null }; }),
      except: times("exdate", time),
      instance: one("recurrence-id") ? time(one("recurrence-id")) : null,
      following: String(one("recurrence-id")?.params.range ?? "").toUpperCase() === "THISANDFUTURE",
    };
    let said = titles ? null : { title: null, place: null, notes: null };
    /** Only worked out for what's in the window, and never when it's to stay hidden. */
    e.about = () => (said ??= { title: plain(text("summary"), 200).replace(/\n/g, " ") || "No title", place: plain(text("location"), 200).replace(/\n+/g, ", ") || null, notes: plain(text("description"), 1000) || null });
    if (wholeDays) {
      const until = end ? Math.ceil((end.date || !end.utc ? end.wall : momentOf(end.wall, utc) + start.zone(end.wall)) / DAY) : lasts ? dayOf(start.wall) + lasts.days + Math.ceil(lasts.ms / DAY) : 0;
      e.days = Math.max(1, until - dayOf(start.wall));
    } else if (end) e.ms = Math.max(0, momentOf(end.wall, end.zone) - momentOf(start.wall, start.zone)); // exactly as long each time
    else Object.assign(e, lasts ?? { ms: 0 });
    return e;
  }

  const byUid = new Map();
  for (const lines of partsOf(file, "VEVENT")) {
    let e;
    try { e = understand(lines); } catch { skipped++; continue; }
    // Most of a calendar is long ago, and none of that has to be kept.
    if (!e.rule && !e.more.length && !e.instance && (e.start.wall > last || e.start.wall + (e.days ?? 0) * DAY + (e.ms ?? 0) < first - DAY)) continue;
    const uid = e.uid || createHash("sha256").update(lines.join("\n")).digest("hex");
    if (!byUid.has(uid)) byUid.set(uid, { uid, masters: new Map(), changes: [] });
    const known = byUid.get(uid);
    if (e.instance) known.changes.push(e);
    else {
      const before = known.masters.get(e.start.wall);
      if (!before || before.seq <= e.seq) known.masters.set(e.start.wall, e);
    }
  }

  const found = [];
  /** `wall` is when it starts on the clock of its own zone. */
  function put(uid, e, wall, rid, until) {
    if (e.cancelled) return;
    const plan = { uid, rid, seq: e.seq, allDay: e.allDay, free: e.free };
    if (e.allDay) {
      const day = dayOf(wall);
      if (day + e.days <= from || day >= to) return;
      found.push({ ...plan, ...e.about(), start: dayText(day), end: dayText(day + e.days) });
      return;
    }
    const start = momentOf(wall, e.start.zone);
    const lasts = until ?? e;
    let end = until?.zone ? momentOf(until.wall, until.zone) : (lasts.days ? momentOf(wall + lasts.days * DAY, e.start.zone) : start) + lasts.ms;
    if (!(end > start)) end = start;
    if (end < first || start >= last) return;
    found.push({ ...plan, ...e.about(), start, end });
  }

  /** Two ways to say the same start: the moment, or the day for whole days and files that leave out the time. */
  const keyOf = (t, e) => (e.allDay ? `d${dayOf(t.utc && !t.date ? t.wall + e.start.zone(t.wall) : t.wall)}` : t.date ? `d${dayOf(t.wall)}` : `m${momentOf(t.wall, t.zone)}`);

  function repeat(uid, e, changes) {
    const gone = new Set(e.except.map((t) => keyOf(t, e)));
    const own = new Map(), later = [];
    for (const c of changes) {
      own.set(keyOf(c.instance, e), c);
      if (c.following) later.push({ at: c.instance.date ? c.instance.wall : momentOf(c.instance.wall, c.instance.zone), c });
    }
    later.sort((a, b) => a.at - b.at);
    const seen = new Set();
    let kept = 0;
    /** False when there's no point in going on. */
    const occur = (wall, until) => {
      if (wall >= last) return false;
      if (seen.has(wall)) return true;
      seen.add(wall);
      const moment = e.allDay ? null : momentOf(wall, e.start.zone), day = `d${dayOf(wall)}`, key = e.allDay ? day : `m${moment}`;
      if (gone.has(key) || gone.has(day) || own.has(key) || own.has(day)) return true;
      const rid = !e.rule && !e.more.length ? null : e.allDay ? dayText(dayOf(wall)) : new Date(moment).toISOString();
      const before = found.length, change = later.findLast((l) => l.at <= (moment ?? wall));
      if (!change) put(uid, e, wall, rid, until);
      else if (change.c.allDay === e.allDay) put(uid, change.c, wall + change.c.start.wall - e.start.zoneWall(change.c.instance), rid);
      if (found.length > before && ++kept >= MOST.each) { skipped++; return false; }
      return true;
    };
    // A change can name its instance in UTC while the plan itself is in some other zone.
    e.start.zoneWall = (t) => (t.utc && !e.allDay ? t.wall + e.start.zone(t.wall) : t.wall);

    occur(e.start.wall);
    for (const t of e.more) occur(e.start.zoneWall(t), t.until);
    if (e.rule) {
      const until = timeOf(/(?:^|;)\s*UNTIL=([^;]+)/i.exec(e.rule)?.[1].trim());
      const stop = !until ? Infinity : until.date || e.allDay ? (dayOf(until.wall) + 1) * DAY - 1 : until.utc ? until.wall + e.start.zone(until.wall) : until.wall;
      let n = 0;
      walk(e.rule, e.start.wall, (wall) => {
        if (++n > MOST.steps || ((++steps & 255) === 0 && Date.now() - started > TIME.rules)) { skipped++; return false; }
        return wall <= stop && occur(wall);
      });
    }
  }

  for (const { uid, masters, changes } of byUid.values()) {
    const before = found.length;
    try {
      for (const e of masters.values()) if (!e.cancelled) repeat(uid, e, changes);
      // When the whole series is gone, so are its changes. Without a series, it's one day of someone else's.
      if (![...masters.values()].some((e) => e.cancelled)) {
        for (const c of changes) put(uid, c, c.start.wall, c.instance.date ? dayText(dayOf(c.instance.wall)) : new Date(momentOf(c.instance.wall, c.instance.zone)).toISOString());
      }
    } catch { found.length = before; skipped++; }
  }

  const when = (p) => (p.allDay ? Date.parse(p.start) - offsetAt(timezone, Date.parse(p.start)) : p.start);
  found.sort((a, b) => when(a) - when(b) || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0));
  const rest = Math.max(0, found.length - MOST.plans);
  // Too many: what's long ago goes first, then what's far away.
  const now = Date.now(), recent = rest ? found.filter((p) => when(p) > now - 7 * DAY) : found;
  const plans = (rest && recent.length < MOST.plans ? found.slice(-MOST.plans) : recent).slice(0, MOST.plans);
  for (const p of plans) p.id = createHash("sha256").update(JSON.stringify([p.uid, p.rid, p.start])).digest("base64url").slice(0, 12);
  return { plans, skipped, left: rest };
}

/** Reads a file next to the frame instead of in it, and gives up when that takes too long. */
export function readAside(bytes, options, signal, patience = TIME.read) {
  return new Promise((ok, no) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { calendar: "read", bytes, options }, execArgv: [], env: {}, resourceLimits: { maxOldGenerationSizeMb: 300, maxYoungGenerationSizeMb: 16 } });
    const done = (act, value) => { clearTimeout(timer); signal?.removeEventListener("abort", stop); worker.removeAllListeners(); worker.on("error", () => {}); void worker.terminate(); act(value); };
    const stop = () => done(no, new Problem("away"));
    const timer = setTimeout(() => done(no, new Problem("heavy")), patience);
    signal?.addEventListener("abort", stop);
    worker.once("message", (said) => (said.code ? done(no, new Problem(said.code)) : done(ok, said)));
    worker.once("error", () => done(no, new Problem("heavy")));
    worker.once("exit", () => done(no, new Problem("heavy")));
  });
}

// ---- Fetching ----------------------------------------------------------------------------------------------------------

/** webcal:// is https:// under another name. Null when it can't be a calendar's link. */
export function linkFrom(text) {
  const t = typeof text === "string" ? text.trim().replace(/^webcals?:\/\//i, "https://") : "";
  if (!/^https:\/\//i.test(t) || /\s/.test(t) || t.length > 4000) return null;
  try { const url = new URL(t); url.hash = ""; return url.protocol === "https:" && url.hostname ? url.href : null; } catch { return null; }
}

const closed = new net.BlockList();
for (const [address, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]]) closed.addSubnet(address, bits, "ipv4");
for (const [address, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]]) closed.addSubnet(address, bits, "ipv6");
const open = new net.BlockList();
open.addSubnet("2000::", 3, "ipv6");
/** Whether an address is out on the internet, and not this computer, its network, or a cloud's own insides. */
export function isPublic(address) {
  if (net.isIPv4(address)) return !closed.check(address, "ipv4");
  if (!net.isIPv6(address) || address.includes("%")) return false;
  // How a network with only IPv6 writes an IPv4 address.
  const [, a, b] = /^64:ff9b::([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(new URL(`http://[${address}]`).hostname.slice(1, -1)) ?? [];
  if (a) return isPublic([a, b].flatMap((x) => [parseInt(x, 16) >> 8, parseInt(x, 16) & 255]).join("."));
  return open.check(address, "ipv6") && !closed.check(address, "ipv6");
}

/** Looks a name up and leaves out what isn't public. The connection is made to exactly what was checked. */
function lookup(host, options, done) {
  dns.lookup(host, { family: options.family, hints: options.hints, all: true }, (error, found) => {
    if (error) return done(error);
    const fine = found.filter((f) => isPublic(f.address));
    if (!fine.length) return done(new Problem("private"));
    if (options.all) done(null, fine);
    else done(null, fine[0].address, fine[0].family);
  });
}

/** An error from the network has the address in it, so only its kind goes on. */
function problemFrom(error) {
  if (error instanceof Problem) return error;
  if (error?.name === "AbortError" || error?.name === "TimeoutError" || error?.code === "ABORT_ERR") return new Problem("slow");
  const code = String(error?.code ?? "");
  if (code === "ENOTFOUND") return new Problem("nowhere");
  if (/CERT|TLS|SSL|SIGNATURE|ISSUER|SELF_SIGNED|EPROTO/.test(code)) return new Problem("unsafe");
  return new Problem("away");
}

const ask = (url, headers, signal) => new Promise((ok, no) => {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublic(host)) return no(new Problem("private"));
  const request = https.request(url, { headers, lookup, signal, agent: false }, ok);
  request.on("error", no);
  request.end();
});

/** What's at a link: `{ same: true }` when nothing changed, or `{ bytes, etag, modified }`. Fails with a Problem and nothing else. */
export async function download(link, { etag, modified, signal } = {}) {
  const until = AbortSignal.any([AbortSignal.timeout(TIME.download), ...(signal ? [signal] : [])]);
  const headers = { accept: "text/calendar, */*;q=0.1", "accept-encoding": "gzip", "user-agent": "Family Frame calendar", ...(etag ? { "if-none-match": etag } : {}), ...(modified ? { "if-modified-since": modified } : {}) };
  let answer;
  try {
    let url = new URL(link);
    for (let hop = 0; ; hop++) {
      if (url.protocol !== "https:") throw new Problem("redirect");
      answer = await ask(url, headers, until);
      const { statusCode: status, headers: said } = answer;
      if ([301, 302, 303, 307, 308].includes(status)) {
        answer.destroy();
        if (hop >= MOST.redirects || !said.location) throw new Problem("redirect");
        try { url = new URL(said.location, url); } catch { throw new Problem("redirect"); }
        continue;
      }
      if (status === 304 && (etag || modified)) { answer.destroy(); return { same: true }; }
      if ([400, 401, 403, 404, 410].includes(status)) throw new Problem("gone");
      if (status !== 200) throw new Problem("away");
      const how = said["content-encoding"] ?? "identity";
      if (how !== "gzip" && how !== "identity") throw new Problem("strange");
      if (Number(said["content-length"]) > MOST.bytes) throw new Problem("large");
      const pieces = [];
      let size = 0;
      let body = answer;
      if (how === "gzip") { const unzip = createGunzip(); answer.on("error", (e) => unzip.destroy(e)); body = answer.pipe(unzip); }
      for await (const piece of body) {
        size += piece.length;
        if (size > MOST.bytes) throw new Problem("large");
        pieces.push(piece);
      }
      const bytes = new Uint8Array(Buffer.concat(pieces));
      const start = Buffer.from(bytes.buffer, 0, Math.min(size, 4000)).toString("latin1");
      if (!/BEGIN:VCALENDAR/i.test(start)) throw new Problem(/<(!doctype|html|head|body|script)/i.test(start) ? "page" : "strange");
      return { bytes, etag: said.etag ?? null, modified: said["last-modified"] ?? null };
    }
  } catch (error) {
    throw problemFrom(error);
  } finally {
    answer?.destroy();
  }
}

// ---- Google ------------------------------------------------------------------------------------------------------------
// The frame has a robot account at Google, with a key that someone made for it. People share calendars with its address. Only
// these two addresses are ever asked anything, whatever a key file says, and none of Google's own words get to people or logs:
// they can have a calendar's address in them.

const TOKENS = "https://oauth2.googleapis.com/token", GOOGLE = "https://www.googleapis.com/calendar/v3/";
const SCOPES = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist";
/** The roles that may change events. The last one can't see what private ones are. */
const WRITERS = new Set(["owner", "writer", "writerWithoutPrivateAccess"]);
const KEY = "google"; // what the key is called in `rails.secrets`, and its address in the store

/** What we keep of a key file. Everything else in it is left where it was, above all its addresses. */
export function keyFrom(text) {
  let file = null;
  try { file = JSON.parse(String(text ?? "").slice(0, 20_000)); } catch { /* Not JSON. */ }
  if (!file || typeof file !== "object") refuse("That isn't a key file. It's the file that Google downloaded in step 4 of the guide, and its name ends in .json.");
  if (file.installed || file.web) refuse("That's a file for signing in, not a key. Follow step 3 and 4 of the guide: the key belongs to a service account.");
  const { client_email: email, private_key: secret, private_key_id: id } = file;
  if (typeof email !== "string" || !/^[\w.+-]{1,100}@[\w.-]{1,150}\.gserviceaccount\.com$/i.test(email) || typeof secret !== "string") refuse("That file isn't the key of a service account. Make one with step 4 of the guide, and choose JSON.");
  let key = null;
  try { key = createPrivateKey(secret); } catch { /* Said below, without anything of it. */ }
  if (key?.asymmetricKeyType !== "rsa" || secret.length > 4500) refuse("The key in that file is damaged. Make a new one with step 4 of the guide.");
  return { client_email: email, private_key: secret, ...(typeof id === "string" && /^[\w-]{1,100}$/.test(id) ? { private_key_id: id } : {}) };
}

/** A calendar's address, from what people paste: the address itself, or one of Google's links that has it in it. */
export function addressFrom(text) {
  let t = typeof text === "string" ? text.trim().replace(/^mailto:/i, "") : "";
  try {
    const url = new URL(t), cid = url.searchParams.get("cid");
    if (/(^|\.)google\.com$/.test(url.hostname)) t = url.searchParams.get("src") ?? (cid ? (cid.includes("@") ? cid : Buffer.from(cid, "base64").toString()) : decodeURIComponent(/\/ical\/([^/]+)\//.exec(url.pathname)?.[1] ?? ""));
  } catch { /* Not a link, as it should be. */ }
  return /^[^\s@/\\<>"]{1,200}@[\w.-]{3,100}$/.test(t) ? t : null;
}

/** One question. Never follows anything to another address, and gives up on what's slow or too large. */
async function askGoogle(address, { method, headers = {}, body, agent, signal }, again = true) {
  const until = AbortSignal.any([AbortSignal.timeout(TIME.google), signal]);
  let answer, closed = false;
  try {
    answer = await new Promise((ok, no) => {
      const request = https.request(new URL(address), { method, agent, signal: until, headers: { accept: "application/json", "accept-encoding": "gzip", "user-agent": "Family Frame calendar (gzip)", ...headers, ...(body === undefined ? {} : { "content-length": Buffer.byteLength(body) }) } }, ok);
      // A connection that was kept open and just closed: nothing was heard, so on a new one it's asked again.
      request.on("error", (error) => { closed = request.reusedSocket && error.code === "ECONNRESET"; no(error); });
      request.end(body);
    });
    const pieces = [];
    let size = 0, from = answer;
    if (answer.headers["content-encoding"] === "gzip") { const unzip = createGunzip(); answer.on("error", (e) => unzip.destroy(e)); from = answer.pipe(unzip); }
    for await (const piece of from) { if ((size += piece.length) > MOST.bytes) throw new Problem("g-away"); pieces.push(piece); }
    let said = null;
    try { said = JSON.parse(Buffer.concat(pieces).toString("utf8")); } catch { /* A page with an error, or nothing at all. */ }
    return { status: answer.statusCode, said, date: Date.parse(answer.headers.date ?? "") };
  } catch {
    answer?.destroy();
    if (closed && again) return askGoogle(address, { method, headers, body, agent, signal }, false);
    throw new Problem("g-away"); // whatever it was: the error has the address in it
  }
}
/** What an answer that isn't good means for us. */
function troubleIn({ status, said }) {
  const e = said?.error, why = [...(Array.isArray(e?.errors) ? e.errors : []), ...(Array.isArray(e?.details) ? e.details : [])].map((x) => String(x?.reason));
  const is = (...some) => some.some((x) => why.includes(x));
  if (status === 401) return "g-key";
  if (status === 429 || (status === 403 && is("rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded", "dailyLimitExceeded", "RATE_LIMIT_EXCEEDED"))) return "g-busy";
  if (status === 403) return is("accessNotConfigured", "SERVICE_DISABLED") ? "g-off" : is("forbiddenForNonOrganizer") ? "g-guest" : "g-forbidden";
  return { 400: "g-strange", 404: "g-missing", 409: "g-there", 410: "g-gone", 412: "g-changed" }[status] ?? "g-away";
}

/** Google with one key. The key stays in here, and what comes out is an answer or a Problem. */
function connect({ client_email: email, private_key: secret, private_key_id: kid }, signal) {
  const agent = new https.Agent({ keepAlive: true, maxSockets: 4 }), key = createPrivateKey(secret);
  let token = null, getting = null;
  async function newToken() {
    const now = Math.floor(Date.now() / 1000), part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const claim = `${part({ alg: "RS256", typ: "JWT", ...(kid ? { kid } : {}) })}.${part({ iss: email, scope: SCOPES, aud: TOKENS, iat: now, exp: now + 3600 })}`;
    const body = new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${claim}.${createSign("RSA-SHA256").update(claim).sign(key, "base64url")}` }).toString();
    const { status, said, date } = await askGoogle(TOKENS, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, agent, signal });
    if (status === 200 && typeof said?.access_token === "string") return { text: said.access_token, until: Date.now() + (Math.min(Number(said.expires_in) || 0, 3600) - 120) * 1000 };
    if (status !== 400 && status !== 401 && status !== 403) throw new Problem("g-away");
    throw new Problem(Math.abs(date - Date.now()) > 4 * MINUTE ? "g-clock" : "g-key");
  }
  const tokenNow = () => (token && token.until > Date.now() ? token : (getting ??= newToken().then((t) => (token = t)).finally(() => { getting = null; })));
  return {
    email,
    async ask(method, path, { query, body, match } = {}) {
      for (let tries = 0; ; tries++) {
        const mine = await tokenNow();
        const got = await askGoogle(`${GOOGLE}${path}${query ? `?${new URLSearchParams(query)}` : ""}`, { method, agent, signal, headers: { authorization: `Bearer ${mine.text}`, ...(body ? { "content-type": "application/json" } : {}), ...(match ? { "if-match": match } : {}) }, body: body && JSON.stringify(body) });
        if (got.status >= 200 && got.status < 300) return got.said ?? {};
        if (got.status === 401 && !tries) { if (token === mine) token = null; continue; }
        const code = troubleIn(got);
        // Only what surely wasn't done is asked again: a change that got lost is looked up instead.
        if (tries < 2 && (code === "g-busy" || (code === "g-away" && method === "GET" && got.status >= 500))) { await new Promise((ok) => setTimeout(ok, 300 * 3 ** tries + Math.random() * 200)); continue; }
        throw new Problem(code);
      }
    },
    stop: () => agent.destroy(),
  };
}
const inCalendar = (address, ...more) => ["calendars", address, "events", ...more].map(encodeURIComponent).join("/");

/** What we ask for. Of a calendar that only shows "Busy", the titles aren't even asked. */
const fieldsOf = (titles) => `id,etag,status,start,end,recurringEventId,originalStartTime,transparency,visibility,eventType,locked,guestsCanModify,organizer(self)${titles ? ",summary,location,description" : ""}`;
const BRIEFLY = "accessRole,nextPageToken,nextSyncToken,items(id)"; // enough to see that nothing is new
const isPrivate = (e) => e.visibility === "private" || e.visibility === "confidential";
/** Why an event can't be changed from here, or null. */
function fixedIn(e, hidden) {
  if (hidden) return "private";
  if (e.organizer?.self === false && !e.guestsCanModify) return "guest";
  return e.locked || (e.eventType && e.eventType !== "default") ? "kind" : null;
}
/** One of Google's events as a plan, or null for what isn't one. */
function planIn(e, { titles, role }, name) {
  const whole = !!e?.start?.date, start = whole ? toDay(e.start.date) : Date.parse(e?.start?.dateTime), end = whole ? toDay(e.end?.date) : Date.parse(e?.end?.dateTime);
  if (!e?.id || start === null || Number.isNaN(start) || e.eventType === "workingLocation") return null;
  // Someone who may not see a private one gets it without a title.
  const hidden = !titles || isPrivate(e) || role === "freeBusyReader" || (e.summary === undefined && role !== "writer" && role !== "owner");
  const said = hidden ? { title: null, place: null, notes: null } : { title: plain(e.summary, 200).replace(/\n/g, " ") || "No title", place: plain(e.location, 200).replace(/\n+/g, ", ") || null, notes: plain(e.description, 1000) || null };
  const day = e.originalStartTime ?? {}, parent = e.recurringEventId ?? null;
  return {
    id: parent ? `${name(parent)}.${name(e.id)}` : name(e.id), event: e.id, parent, rid: parent && (day.date ?? day.dateTime ?? ""), etag: e.etag, ...said, free: e.transparency === "transparent", repeats: !!parent, fixed: fixedIn(e, hidden),
    ...(whole ? { allDay: true, start: dayText(start), end: dayText(Math.max(start + 1, end || 0)) } : { allDay: false, start, end: Math.max(start, end || start) }),
  };
}

const CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** Whether two zones have the same clock these years. Then a day of the week in one is the same day in the other. */
function sameClock(a, b) {
  if (a === b) return true;
  if (!a || !isZone(a)) return false;
  for (let i = 0, at = Date.now() - 365 * DAY; i < 60; i++, at += 15 * DAY) if (offsetAt(a, at) !== offsetAt(b, at)) return false;
  return true;
}
/** How a series repeats, in the words this frame has for it, or null when it hasn't any. `start` is its first day. */
export function repeatFrom(lines, start, timezone) {
  const [, text] = lines.length === 1 ? (/^RRULE:([A-Z]+=[^;]+(?:;[A-Z]+=[^;]+)*);?$/i.exec(lines[0].trim()) ?? []) : [];
  if (!text) return null;
  const { FREQ: freq, INTERVAL: every = "1", WKST: week = "MO", UNTIL: until, ...rest } = Object.fromEntries(text.toUpperCase().split(";").map((p) => p.split("=")));
  const { date } = monthOf(start.day), month = (monthOf(start.day).months % 12) + 1, only = (...names) => Object.keys(rest).every((k) => names.includes(k)), same = (k, n) => rest[k] === undefined || rest[k] === String(n);
  const out = {};
  if (freq === "WEEKLY" && (every === "1" || every === "2") && only("BYDAY")) {
    const days = rest.BYDAY ? rest.BYDAY.split(",").map((d) => CODES.indexOf(d)) : [weekday(start.day)];
    if (days.includes(-1) || !days.includes(weekday(start.day))) return null;
    // Which days are in the same week depends on what day a week begins.
    if (every === "2" && week !== "MO" && days.length > 1 && (week !== "SU" || days.includes(0))) return null;
    Object.assign(out, { repeat: every === "1" ? "weekly" : "every 2 weeks", weekdays: [...new Set(days)].sort() });
  } else if (every !== "1") return null;
  else if (freq === "DAILY" && only()) out.repeat = "daily";
  else if (freq === "MONTHLY" && only("BYMONTHDAY") && same("BYMONTHDAY", date)) out.repeat = "monthly";
  else if (freq === "YEARLY" && only("BYMONTHDAY", "BYMONTH") && same("BYMONTHDAY", date) && same("BYMONTH", month)) out.repeat = "yearly";
  else return null;
  if (until) {
    const end = timeOf(until);
    if (!end) return null;
    const wall = end.utc ? wallAt(timezone, end.wall) : end.wall, last = dayOf(wall);
    // Its last day is the day before when it ends earlier than it starts.
    out.until = dayText(end.date || start.min === null || wall - last * DAY >= start.min * MINUTE ? last : last - 1);
  }
  return out;
}
/** The same the other way around, for Google. */
export function repeatTo({ start, repeat, weekdays, until }, timezone) {
  const [freq, every] = { daily: ["DAILY"], weekly: ["WEEKLY"], "every 2 weeks": ["WEEKLY", 2], monthly: ["MONTHLY"], yearly: ["YEARLY"] }[repeat];
  const last = until && (whenOf(start).min === null ? until.replaceAll("-", "") : `${new Date(momentOf((toDay(until) + 1) * DAY, (m) => offsetAt(timezone, m)) - 1000).toISOString().replace(/[-:]|\.\d+/g, "")}`);
  return `RRULE:FREQ=${freq}${every ? `;INTERVAL=${every};WKST=MO` : ""}${WEEKLY.has(repeat) ? `;BYDAY=${weekdays.map((d) => CODES[d]).join(",")}` : ""}${last ? `;UNTIL=${last}` : ""}`;
}
/** A time of ours for Google. In words that also take away the other kind, when an event becomes a whole day or stops being one. */
function timeTo(text, timezone, zone, add = 0) {
  const { day, min } = whenOf(text);
  if (min === null) return { date: dayText(day + add), dateTime: null, timeZone: null };
  const at = momentOf((day * 1440 + min) * MINUTE, (m) => offsetAt(timezone, m)), ahead = offsetAt(zone, at), m = Math.abs(ahead) / MINUTE;
  return { date: null, dateTime: `${wallText(at + ahead)}:00${ahead < 0 ? "-" : "+"}${pad(Math.floor(m / 60))}:${pad(Math.floor(m % 60))}`, timeZone: zone };
}
const withoutNulls = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

/** One of Google's events the way the form has it: `makePlan` and Google then speak about the same thing. */
function shapeOf(e, timezone, group) {
  const whole = !!e.start.date, wall = (t) => wallText(wallAt(timezone, Math.floor(Date.parse(t) / MINUTE) * MINUTE));
  const start = whole ? e.start.date : wall(e.start.dateTime), end = whole ? dayText(Math.max(toDay(e.start.date), toDay(e.end.date) - 1)) : wall(e.end.dateTime);
  const lines = e.recurrence?.length ? e.recurrence : null, how = lines && (whole || sameClock(e.start.timeZone, timezone)) ? repeatFrom(lines, whenOf(start), timezone) : null;
  const raw = String(e.description ?? ""), notes = plain(raw, ROOM.notes), flat = (t) => t.replace(/\s+/g, " ").trim();
  const plan = { title: plain(e.summary, 200).replace(/\n/g, " ") || "No title", group, start, end, ...(how ?? {}) };
  const place = plain(e.location, 200).replace(/\n+/g, ", ");
  return { plan: { ...plan, ...(place ? { place } : {}), ...(notes ? { notes } : {}) }, own: !!lines && !how, notesStay: flat(raw) !== flat(notes), guests: !!e.attendees?.some((a) => !a.self) };
}

// ---- Plans kept on the frame -------------------------------------------------------------------------------------------
// Each is one small thing in the store, as `plan:<id>`:
//   { title, group, start, end, place, notes, repeat, weekdays, until, skip, added }
// `start` and `end` are what the clock on the wall shows, like "2027-01-12T15:00", or whole days, like "2027-01-12". The end of
// whole days is the last day itself. Without a time zone, so three o'clock stays three o'clock when the clocks change.
// A day of a repeating plan is called `<id>.<day>`. What isn't there isn't saved, like `place` or `repeat`.

const KEPT = "kept"; // the calendar they're all in
/** How often, and how many days a plan like that can last before it would run into the next. */
const LASTS = { daily: 1, weekly: 7, "every 2 weeks": 14, monthly: 28, yearly: 365 };
const WEEKLY = new Set(["weekly", "every 2 weeks"]);
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const ROOM = { plans: 5000, title: 120, place: 200, notes: 1000, days: 400 };
const FIRST_DAY = toDay("2000-01-01"), LAST_DAY = toDay("2100-12-31");

/** Something that can't be done as asked. Its message says what to do instead, to people and assistants alike. */
export class Refused extends Error {}
const refuse = (message) => { throw new Refused(message); };

/** "2027-01-12T15:00" or "2027-01-12", as a day and the minutes after it began. Null for anything else, also with a time zone. */
function whenOf(text) {
  const [, date, h, m] = /^(\d{4}-\d\d-\d\d)(?:T([01]\d|2[0-3]):([0-5]\d)(?::00)?)?$/.exec(typeof text === "string" ? text.trim() : "") ?? [];
  const day = toDay(date);
  return day === null || day < FIRST_DAY || day > LAST_DAY ? null : { day, min: h === undefined ? null : h * 60 + +m };
}
const minutesOf = ({ day, min }) => day * 1440 + (min ?? 0);
const textOf = (at, wholeDay) => (wholeDay ? dayText(Math.floor(at / 1440)) : wallText(at * MINUTE));

/** When a plan is the first time: the day, the minute (null for whole days), and how many minutes it lasts. */
function spanOf(plan) {
  const start = whenOf(plan.start), end = whenOf(plan.end);
  return { ...start, length: minutesOf(end) - minutesOf(start) + (start.min === null ? 1440 : 0) };
}
const monthOf = (day) => { const d = new Date(day * DAY); return { months: d.getUTCFullYear() * 12 + d.getUTCMonth(), date: d.getUTCDate() }; };
/** A date in a month, or that month's last day when it's too short. */
function dayIn(months, date) {
  const year = Math.floor(months / 12), month = months % 12;
  return Math.min(Date.UTC(year, month, 1) / DAY + date - 1, Date.UTC(year, month + 1, 0) / DAY);
}
const monday = (day) => Math.floor((day + 3) / 7); // day 4 was a Monday

/** Whether a plan starts on a day. */
export function startsOn(plan, day) {
  const first = whenOf(plan.start).day;
  if (!plan.repeat) return day === first;
  if (day < first || (plan.until && day > toDay(plan.until)) || plan.skip?.includes(dayText(day))) return false;
  if (WEEKLY.has(plan.repeat)) return plan.weekdays.includes(weekday(day)) && (plan.repeat === "weekly" || (monday(day) - monday(first)) % 2 === 0);
  if (plan.repeat === "daily") return true;
  const { months, date } = monthOf(first), here = monthOf(day).months;
  return (plan.repeat === "monthly" || (here - months) % 12 === 0) && dayIn(here, date) === day;
}
/** The days a plan starts on, for what's anywhere between two days. */
export function startsBetween(plan, from, to) {
  const { day, length } = spanOf(plan), before = Math.ceil(length / 1440), out = [];
  if (!plan.repeat) return day < to && day + before >= from ? [day] : [];
  for (let d = Math.max(day, from - before), last = plan.until ? Math.min(to, toDay(plan.until) + 1) : to; d < last; d++) if (startsOn(plan, d)) out.push(d);
  return out;
}
/** The first day it starts on from some day on, or null. */
function nextStart(plan, from) {
  const first = whenOf(plan.start).day;
  if (!plan.repeat) return first >= from ? first : null;
  // Without a last day there's always another: at most a year and a bit for each day that was taken out.
  const last = plan.until ? toDay(plan.until) : Math.max(first, from) + 366 * ((plan.skip?.length ?? 0) + 1);
  for (let d = Math.max(first, from); d <= last; d++) if (startsOn(plan, d)) return d;
  return null;
}
const isOver = (plan, today) => (plan.repeat ? !!plan.until && toDay(plan.until) < today : minutesOf(whenOf(plan.end)) < today * 1440);
/** One day of a plan: when it starts and ends, as text. The end of whole days is the last day itself. */
function onDayOf(plan, day) {
  const { min, length } = spanOf(plan), start = day * 1440 + (min ?? 0), whole = min === null;
  return { start: textOf(start, whole), end: textOf(start + length - (whole ? 1440 : 0), whole) };
}

/** Always the same fields in the same order, and only those that say something. */
const tidy = (p) => ({
  title: p.title, group: p.group, start: p.start, end: p.end, ...(p.place ? { place: p.place } : {}), ...(p.notes ? { notes: p.notes } : {}),
  ...(p.repeat ? { repeat: p.repeat, ...(WEEKLY.has(p.repeat) ? { weekdays: p.weekdays } : {}), ...(p.until ? { until: p.until } : {}), ...(p.skip?.length ? { skip: p.skip } : {}) } : {}), added: p.added,
});
/** What was in the store, or null when it isn't something we understand, like from a later version. */
function fromStore(p) {
  const start = whenOf(p?.start), end = whenOf(p?.end);
  if (typeof p?.title !== "string" || !start || !end || (start.min === null) !== (end.min === null) || minutesOf(end) < minutesOf(start)) return null;
  if (p.repeat && !(Object.hasOwn(LASTS, p.repeat) && (!WEEKLY.has(p.repeat) || (Array.isArray(p.weekdays) && p.weekdays.length)) && (!p.until || toDay(p.until) !== null) && (!p.skip || Array.isArray(p.skip)))) return null;
  return tidy(p);
}

const HOW = "Write it like 2027-01-12T15:00, without a time zone, or like 2027-01-12 for a whole day.";
/**
 * A plan made from what someone asked for: a new one, or `old` with only what's given changed. All of a repeating plan changes.
 * With `day`, the times are about that one of its days and all of its days move along; without it, about its first.
 */
export function makePlan(ask, old = null, day = null) {
  const has = (field) => ask[field] !== undefined && ask[field] !== null;
  const title = has("title") ? plain(ask.title, ROOM.title).replace(/\n/g, " ") : old?.title;
  if (!title) refuse("Give it a title.");
  const next = { title, group: has("group") ? ask.group : old?.group, added: old?.added ?? Date.now() };
  for (const field of ["place", "notes"]) next[field] = has(field) ? plain(ask[field], ROOM[field]) : old?.[field];
  if (next.place) next.place = next.place.replace(/\n+/g, ", ");

  const was = old && spanOf(old), at = day ?? was?.day;
  const start = has("start") ? whenOf(ask.start) : was && { day: at, min: was.min };
  if (!start) refuse(has("start") ? `“${String(ask.start).slice(0, 40)}” isn't a time I can use. ${HOW}` : "Say when it starts.");
  const whole = start.min === null;
  let length = whole ? 1440 : 60;
  if (has("end")) {
    const end = whenOf(ask.end);
    if (!end) refuse(`“${String(ask.end).slice(0, 40)}” isn't a time I can use. ${HOW}`);
    if ((end.min === null) !== whole) refuse("Give both the start and the end a time, or neither of them.");
    length = minutesOf(end) - minutesOf(start) + (whole ? 1440 : 0);
    if (length < 0 || (whole && !length)) refuse("It ends before it starts.");
  } else if (was && (was.min === null) === whole) length = was.length;
  if (length > ROOM.days * 1440) refuse(`An event can last ${ROOM.days} days at most.`);

  const repeat = has("repeat") ? ask.repeat : old?.repeat ?? "never";
  let first = start.day;
  if (repeat !== "never") {
    if (!Object.hasOwn(LASTS, repeat)) refuse(`It can repeat ${Object.keys(LASTS).join(", ")}, or never.`);
    const same = old?.repeat === repeat, moved = same ? start.day - at : 0, monthly = !WEEKLY.has(repeat) && repeat !== "daily";
    // Moving one day of it moves them all. In months and years it's about the date, since a number of days would drift.
    const move = (d) => { if (!moved) return d; if (!monthly) return d + moved; const to = monthOf(start.day); return dayIn(monthOf(d).months + to.months - monthOf(at).months, to.date); };
    if (same && day !== null) first = move(was.day);
    next.repeat = repeat;
    if (WEEKLY.has(repeat)) {
      const asked = Array.isArray(ask.weekdays) ? ask.weekdays : [];
      if (asked.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) refuse("Those aren't days of the week.");
      next.weekdays = [...new Set(asked.length ? asked : same ? old.weekdays.map((d) => (((d + moved) % 7) + 7) % 7) : [weekday(first)])].sort();
      while (!next.weekdays.includes(weekday(first))) first++; // it starts on the first of them
    } else if (Array.isArray(ask.weekdays) && ask.weekdays.length) refuse("Weekdays are for what repeats weekly or every 2 weeks.");
    if (has("until") && ask.until !== "" && toDay(ask.until) === null) refuse(`“${String(ask.until).slice(0, 40)}” isn't a day. Write it like 2027-06-30.`);
    next.until = has("until") ? ask.until : old?.until && (same && day !== null ? dayText(move(toDay(old.until))) : old.until);
    if (next.until && toDay(next.until) < first) refuse("Its last day is before its first.");
    if (length > LASTS[repeat] * 1440) refuse("It lasts so long that it would run into the next time.");
    next.skip = same ? (old.skip ?? []).map((d) => dayText(day === null ? toDay(d) : move(toDay(d)))) : [];
  } else if ((has("until") && ask.until !== "") || ask.weekdays?.length) refuse("Say how often it repeats, or leave out its weekdays and last day.");
  Object.assign(next, { start: textOf(first * 1440 + (start.min ?? 0), whole), end: textOf(first * 1440 + (start.min ?? 0) + length - (whole ? 1440 : 0), whole) });
  if (next.skip?.length) { const bare = { ...next, skip: [] }; next.skip = next.skip.filter((d) => startsOn(bare, toDay(d))); }
  if (next.repeat && nextStart(next, first) === null) refuse("That leaves no day for it. Remove it instead.");
  return tidy(next);
}

// ---- The module --------------------------------------------------------------------------------------------------------

const wrong = (error, status = 400) => Response.json({ error }, { status });
const text = (value, longest) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, longest) : "");
const hash = (value) => createHash("sha256").update(value).digest("base64url").slice(0, 16);
const clock = (value) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? "") ? value : null);
const minutes = (value) => value.slice(0, 2) * 60 + +value.slice(3);

export default async function start(rails) {
  /**
   * What people set up, by id. In the store as `calendar:<id>`; the link of one is in `rails.secrets` under its id. One in Google is
   * there as `google:<id>`, with its address in Google. Version 1.3 doesn't know those, and leaves them alone.
   */
  const calendars = new Map();
  const inStore = (id, c) => `${c.kind === "google" ? "google" : "calendar"}:${id}`;
  /**
   * What we read, by id: `{ plans, day, timezone, titles, hash, etag, modified, goodAt, triedAt, fails, problem, skipped }`. For one in
   * Google also `{ events, sync, role, wrote }`: its plans by Google's id, where to go on reading, what we may do there, and how many
   * changes we made.
   */
  const read = new Map();
  let robot = null; // the address of the frame's own account at Google, when there's a key
  let google = null; // the connection with it, or null
  let groups = [];
  /** Plans kept on this frame, by id. In the store as `plan:<id>`. */
  const kept = new Map();
  for (const { key, value } of await rails.store.list()) {
    if (key === "groups" && Array.isArray(value)) groups = value;
    else if (key.startsWith("calendar:") && value?.name) calendars.set(key.slice(9), value);
    else if (key.startsWith("google:") && value?.name && value.address) calendars.set(key.slice(7), value);
    else if (key === KEY && typeof value?.email === "string") robot = value.email;
    else if (key.startsWith("plan:")) { const plan = fromStore(value); if (plan) kept.set(key.slice(5), plan); }
  }
  const stopping = new AbortController();
  const inOrder = () => [...calendars].sort(([, a], [, b]) => a.added - b.added);

  /** A few changes at once are one refresh. */
  let soon = null;
  const refresh = () => { soon ??= setTimeout(() => { soon = null; rails.refresh(); }, 150); };
  /** One change at a time, so that nobody saves over someone else's. */
  let line = Promise.resolve();
  const inLine = (act) => { const mine = line.then(act); line = mine.catch(() => {}); return mine; };
  /** One calendar at a time, so that ten big ones don't need ten times the memory. */
  let desk = Promise.resolve();
  const atDesk = (act) => { const mine = desk.then(act); desk = mine.catch(() => {}); return mine; };

  /** The connection with Google, or a Problem that says why there isn't any. */
  async function toGoogle() {
    if (google) return google;
    if (!robot) throw new Problem("g-none");
    let key;
    try { key = JSON.parse(await rails.secrets.get(KEY)); } catch { throw new Problem("g-lost"); }
    if (!key) throw new Problem("g-lost");
    return (google ??= connect(key, stopping.signal));
  }
  const askThere = async (...a) => (await toGoogle()).ask(...a);

  /** Google's answer to a question with more than one page. Without an end when there's too much. */
  async function pages(path, query) {
    const items = [];
    for (let page = null, n = 0; ; n++) {
      const said = await askThere("GET", path, { query: { ...query, ...(page ? { pageToken: page } : {}) } });
      items.push(...(Array.isArray(said.items) ? said.items : []));
      page = said.nextPageToken;
      if (!page || n > 20 || items.length > MOST.plans * 2) return { items, role: said.accessRole ?? null, sync: page ? null : (said.nextSyncToken ?? null) };
    }
  }
  const windowOf = (day, timezone) => { const at = (d) => new Date(momentOf(d * DAY, (m) => offsetAt(timezone, m))).toISOString(); return { timeMin: at(day - BACK), timeMax: at(day + AHEAD) }; };
  const nameIn = (id) => (event) => hash(`${id} ${event}`).slice(0, 12);

  /** All days of one series in the days we keep. None of them when it's gone. */
  async function daysOfSeries(id, c, parent, range, role) {
    try {
      const { items } = await pages(inCalendar(c.address, parent, "instances"), { ...range, maxResults: 2500, fields: `nextPageToken,items(${fieldsOf(c.titles)})` });
      return items.filter((e) => e.status !== "cancelled").map((e) => planIn(e, { titles: c.titles, role }, nameIn(id))).filter(Boolean);
    } catch (error) {
      if (error.code === "g-missing" || error.code === "g-gone") return [];
      throw error;
    }
  }
  let brief = true; // until Google says that it doesn't take the short question
  /**
   * Reads a calendar in Google: everything the first time and once a day, and only what's new after that. Of a series that changed in
   * any way all days are read again, so it doesn't matter how exactly Google tells about it.
   */
  async function readGoogle(id, c, before, anew = false) {
    const timezone = await rails.timezone(), day = dayOf(wallAt(timezone, Date.now())), range = windowOf(day, timezone), fields = `accessRole,nextPageToken,nextSyncToken,items(${fieldsOf(c.titles)})`;
    const still = !anew && before?.events && before.sync && before.day === day && before.timezone === timezone && before.titles === c.titles;
    let got;
    try {
      // Mostly nothing is new, so that's asked first, in a question that's as short as it can be. What is new is asked in full.
      if (still && brief) {
        const news = await askThere("GET", inCalendar(c.address), { query: { singleEvents: true, maxResults: 2500, fields: BRIEFLY, syncToken: before.sync } })
          // Its documentation isn't clear on whether a question may be shorter than the first one. If it isn't, all of them are asked in full.
          .catch((error) => { if (error.code !== "g-strange") throw error; brief = false; return null; });
        if (news && !news.items?.length && !news.nextPageToken && (news.accessRole ?? null) === before.role) return { sync: news.nextSyncToken ?? null, role: before.role, print: before.print };
      }
      got = await pages(inCalendar(c.address), { singleEvents: true, maxResults: 2500, fields, ...(still ? { syncToken: before.sync } : range) });
    } catch (error) {
      if (still && error.code === "g-gone") return readGoogle(id, c, before, true);
      throw error;
    }
    // With other rights, other things can be seen.
    if (still && got.role !== before.role) return readGoogle(id, c, before, true);
    if (still && !got.items.length) return { sync: got.sync, role: got.role, print: before.print };
    const events = new Map(still ? before.events : []), touched = new Set(), known = new Set([...events.values()].map((p) => p.parent));
    for (const e of got.items) {
      if (still && e.recurringEventId) { touched.add(e.recurringEventId); continue; }
      if (still && known.has(e.id)) touched.add(e.id);
      const p = e.status === "cancelled" ? null : planIn(e, { titles: c.titles, role: got.role }, nameIn(id));
      if (p && inWindow(p, day, timezone)) events.set(e.id, p); else events.delete(e.id);
    }
    if (touched.size > 20) return readGoogle(id, c, before, true);
    for (const parent of touched) await putSeries(events, parent, () => daysOfSeries(id, c, parent, range, got.role));
    return { ...listed(events, timezone), events, sync: got.sync, role: got.role, day, timezone, titles: c.titles };
  }
  async function putSeries(events, parent, days) {
    const now = await days();
    for (const [key, p] of events) if (p.parent === parent || (key === parent && now.length)) events.delete(key);
    for (const p of now) events.set(p.event, p);
  }
  const inWindow = (p, day, timezone) => (p.allDay ? toDay(p.end) > day - BACK && toDay(p.start) < day + AHEAD : wallAt(timezone, p.end) >= (day - BACK) * DAY && wallAt(timezone, p.start) < (day + AHEAD) * DAY);
  /** In order, by the name that goes out, and a mark to see whether anything is different. */
  function listed(events, timezone) {
    const when = (p) => (p.allDay ? Date.parse(p.start) - offsetAt(timezone, Date.parse(p.start)) : p.start);
    const plans = [...events.values()].sort((a, b) => when(a) - when(b) || (a.id < b.id ? -1 : 1)).slice(0, MOST.plans);
    return { plans, byId: new Map(plans.map((p) => [p.id, p])), left: Math.max(0, events.size - plans.length), print: hash(JSON.stringify(plans.map(({ etag: _, ...p }) => p))) };
  }

  /** Fetches and reads a link. `before` is what we have of it, if anything. */
  async function look(link, titles, before) {
    const timezone = await rails.timezone(), day = dayOf(wallAt(timezone, Date.now()));
    // On a new day the window moves, so then all of it is needed again.
    const still = before?.plans && before.day === day && before.timezone === timezone && before.titles === titles;
    const got = await download(link, { signal: stopping.signal, ...(still ? { etag: before.etag, modified: before.modified } : {}) });
    if (got.same) return null;
    const mark = hash(got.bytes);
    if (still && before.hash === mark) return null;
    if (before?.heavy === mark) throw new Problem("heavy");
    let out;
    try {
      out = await atDesk(() => readAside(got.bytes, { timezone, from: day - BACK, to: day + AHEAD, titles }, stopping.signal));
    } catch (error) {
      if (error.code === "heavy" && before) before.heavy = mark;
      throw error;
    }
    return { plans: out.plans, skipped: out.skipped, left: out.left, print: hash(JSON.stringify(out.plans)), day, timezone, titles, hash: mark, etag: got.etag, modified: got.modified };
  }

  const busy = new Map();
  /** Reads one calendar again. Never fails: what's wrong is remembered with it, and its last good plans stay. */
  function update(id) {
    if (!busy.has(id)) busy.set(id, again(id).finally(() => busy.delete(id)));
    return busy.get(id);
  }
  async function again(id) {
    const calendar = calendars.get(id);
    if (!calendar || calendar.kind === "hours") return;
    if (!read.has(id)) read.set(id, { fails: 0 });
    const mine = read.get(id), wasBehind = behind(mine);
    mine.triedAt = Date.now();
    let changed = false;
    try {
      let out;
      if (calendar.kind === "google") {
        // What we changed ourselves meanwhile may not be in the answer yet, so then it's asked again.
        let wrote, tries = 0;
        do { wrote = mine.wrote; out = await readGoogle(id, calendar, mine); } while (wrote !== mine.wrote && ++tries < 3);
      } else {
        const link = await rails.secrets.get(id).catch(() => null);
        if (!link) throw new Problem("lost");
        out = await look(link, calendar.titles, mine);
      }
      // Someone may have changed or removed it meanwhile. Then this answer is an old one.
      const now = calendars.get(id);
      if (stopping.signal.aborted || now?.rev !== calendar.rev || now.titles !== calendar.titles) return;
      changed = !!out && (out.print !== mine.print || out.role !== mine.role);
      Object.assign(mine, out, { goodAt: Date.now(), fails: 0, problem: null, heavy: null });
    } catch (error) {
      if (stopping.signal.aborted) return;
      mine.fails++;
      mine.problem = error instanceof Problem ? error.code : "away";
    }
    if (changed || behind(mine) !== wasBehind) refresh();
  }
  /** One missed turn is nothing to tell anyone about. Google is asked so often that a few aren't either. */
  const PASSING = new Set(["g-away", "g-busy"]);
  const behind = (r) => !!r?.problem && (!r.goodAt || (r.problem.startsWith("g-") ? !PASSING.has(r.problem) || Date.now() - r.goodAt > EVERY : r.fails > 1));

  let seenAt = 0; // when a screen was last heard from
  /** How long until it's read again. */
  function wait(c, r) {
    if (c.kind !== "google") return r.fails >= 5 ? TIRED : EVERY;
    return Date.now() - seenAt < WATCHED && r.fails < 5 && (r.sync || !r.events) ? GOOGLE_EVERY : EVERY;
  }
  /** Links and Google each have their own round, so that a slow link doesn't hold up what's new in Google. */
  const going = { link: null, google: null };
  /** Reads every calendar whose turn it is, one after the other. */
  function round(all = false) {
    return Promise.all(Object.keys(going).map((kind) => (going[kind] ??= (async () => {
      for (const [id, c] of inOrder()) {
        const r = read.get(id);
        if (c.kind === kind && !stopping.signal.aborted && (all || !r?.triedAt || Date.now() - r.triedAt >= wait(c, r) - 5_000)) await update(id);
      }
    })().finally(() => { going[kind] = null; }))));
  }
  const timer = setInterval(round, MINUTE / 3);
  void round();

  rails.on("calendar.entry.set", refresh);
  rails.on("calendar.entry.removed", refresh);

  // ---- What views get ---------------------------------------------------------------------------------------------------

  /** People first, then the groups they made, then Everyone. */
  async function allGroups() {
    return [...(await rails.people()).map((p) => ({ id: `person:${p.id}`, name: p.name, color: p.color, person: p.id })), ...groups.map((g) => ({ id: `own:${g.id}`, name: g.name, color: g.color })), EVERYONE];
  }

  /** What other modules shared, as plans. */
  async function sharedPlans() {
    const rows = await rails.shared.list("calendar.entry").catch(() => []);
    return rows.flatMap(({ id, data }) => {
      const start = timeOf(data?.start), end = timeOf(data?.end);
      if (!start) return [];
      const plan = { id: hash(`shared ${id}`), title: plain(data.title, 200).replace(/\n/g, " ") || "No title", free: false };
      if (start.date || data.allDay === true) {
        const day = dayOf(start.wall); // its end is the last day, not the day after it
        return [{ ...plan, allDay: true, from: day * DAY, to: (Math.max(day, end ? dayOf(end.wall) : day) + 1) * DAY }];
      }
      return [{ ...plan, from: start.wall, to: Math.max(start.wall, end && !end.date ? end.wall : start.wall) }];
    });
  }

  /**
   * Everything between two days, as each wall's own clock shows it, so a view never has to think about time zones. `full` also
   * gives places and notes.
   */
  async function plans(from, to, { onlyBusy = false, full = false } = {}) {
    const timezone = await rails.timezone(), offset = (m) => offsetAt(timezone, m);
    const today = dayOf(wallAt(timezone, Date.now()));
    const known = await allGroups(), ids = new Set(known.map((g) => g.id));
    const first = from * DAY, last = to * DAY, a = momentOf(first, offset), b = momentOf(last, offset);
    const list = [], out = [], where = new Map();
    const about = (p) => (full ? { ...(p.place ? { place: p.place } : {}), ...(p.notes ? { notes: p.notes } : {}) } : p.place || p.notes || p.repeats ? { more: true } : {});
    const add = (cal, p, start, end) => {
      if (start >= last || (end <= first && !(end === start && start >= first))) return;
      if (onlyBusy && (p.allDay || p.free || end === start)) return;
      out.push({ id: p.id, cal, ...(p.title ? { title: p.title } : {}), start: p.allDay ? dayText(start / DAY) : wallText(start), end: p.allDay ? dayText(end / DAY) : wallText(end), ...(p.allDay ? { allDay: true } : {}), ...(p.free ? { free: true } : {}), ...(p.group ? { group: p.group } : {}), ...(p.repeats ? { repeats: p.repeats } : {}), ...(p.fixed ? { fixed: true } : {}), ...about(p) });
      if (p.place && p.title && !full) where.set(out.at(-1), p.place);
    };
    let loading = false;
    for (const [id, c] of inOrder()) {
      const r = read.get(id);
      if (c.kind !== "hours" && !r?.plans && !r?.problem) loading = true;
      if (onlyBusy && !c.counts) continue;
      const late = behind(r) ? { behind: r.goodAt ? wallText(wallAt(timezone, r.goodAt)) : true } : {};
      list.push({ id, name: c.name, group: ids.has(c.group) ? c.group : EVERYONE.id, ...(c.kind === "hours" ? { hours: true } : {}), ...(c.kind === "google" ? { google: true } : {}), ...(writable.get(id)?.open() ? { change: true } : {}), ...(c.counts ? { counts: true } : {}), ...late });
      if (c.kind === "hours") {
        const starts = minutes(c.from) * MINUTE, ends = minutes(c.to) * MINUTE;
        for (let day = from - 1; day < to; day++) {
          if (c.days.includes(weekday(day))) add(id, { id: `${id.slice(0, 8)}${day}`, title: c.name }, day * DAY + starts, day * DAY + ends + (ends <= starts ? DAY : 0));
        }
        continue;
      }
      for (const p of r?.plans ?? []) {
        if (p.allDay) add(id, p, toDay(p.start) * DAY, toDay(p.end) * DAY);
        else if (p.end >= a && p.start < b) {
          const start = p.start + offset(p.start);
          add(id, p, start, Math.max(start, p.end + offset(p.end)));
        }
      }
    }
    // Kept plans each have their own group, and their calendar is there for as long as there are any.
    const forWhom = (p) => (ids.has(p.group) ? p.group : EVERYONE.id), current = new Set(), past = new Set();
    for (const [id, p] of kept) {
      const days = startsBetween(p, from, to), { min, length } = spanOf(p), group = forWhom(p);
      (days.length || !isOver(p, today) ? current : past).add(group);
      for (const day of days) {
        const start = day * DAY + (min ?? 0) * MINUTE;
        add(KEPT, { id: p.repeat ? `${id}.${dayText(day)}` : id, title: p.title, group, allDay: min === null, place: p.place, notes: p.notes, repeats: p.repeat }, start, start + length * MINUTE);
      }
    }
    if (kept.size) list.push({ id: KEPT, name: "Kept on this frame", groups: [...current], counts: true, change: true });
    const shared = await sharedPlans();
    if (shared.length) {
      list.push({ id: SHARED, name: "From other modules", group: EVERYONE.id, counts: true });
      for (const p of shared) add(SHARED, p, p.from, p.to);
    }
    out.sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : x.end > y.end ? -1 : x.end < y.end ? 1 : x.id < y.id ? -1 : 1));
    if (!full) {
      // Counted from the start of today and not from now, so that the answer stays the same all day.
      const day = dayText(today), until = dayText(today + NEXT.days);
      let left = NEXT.events;
      for (const p of out) {
        const place = where.get(p);
        where.delete(p);
        if (place && p.title && p.start >= day && p.start < until && left-- > 0) p.place = place.length > NEXT.place ? `${place.slice(0, NEXT.place - 1).trimEnd()}…` : place;
      }
    }
    const used = new Set(list.flatMap((c) => c.groups ?? [c.group]));
    // Whose plans are all over isn't in the way, but a tile that was set to show them still knows who they are.
    for (const id of past) if (used.has(id)) past.delete(id);
    if (list.length && !used.size) used.add(EVERYONE.id);
    const shown = known.filter((g) => used.has(g.id) || past.has(g.id)).map((g) => (used.has(g.id) ? g : { ...g, past: true }));
    // What's in Google or behind a link is only here for these days. Views say so for other ones, instead of showing them empty.
    const reach = inOrder().some(([, c]) => c.kind !== "hours") ? { reach: [dayText(today - BACK), dayText(today + AHEAD)] } : {};
    return { today: dayText(today), timezone, ...reach, groups: shown, calendars: list, plans: out, any: calendars.size > 0 || shared.length > 0 || kept.size > 0, loading };
  }

  /**
   * Titles this family used before, for adding an event with one touch: those used most first. Those of events people add here or
   * in a Google calendar we may add to come before what's only read from a link. Hidden and private ones have no title here, so they're never among them.
   */
  function ideas() {
    const seen = new Map(), now = Date.now();
    /** A series counts for a few times, however many days it has. */
    const note = (title, rank, when, series) => {
      if (!title || title === "No title" || title.length > IDEAS.long) return;
      const key = title.toLowerCase(), before = seen.get(key) ?? { title, rank, when: -Infinity, times: 0, series: new Set() };
      if (!series || !before.series.has(series)) before.times += series ? 3 : 1;
      if (series) before.series.add(series);
      seen.set(key, Object.assign(before, { rank: Math.min(before.rank, rank), ...(when > before.when ? { when, title } : {}) }));
    };
    for (const [id, p] of kept) note(p.title, 0, Math.min(toDay(p.start.slice(0, 10)) * DAY, now), p.repeat && id);
    for (const [id, c] of inOrder()) {
      if (c.kind === "hours" || !c.titles) continue;
      const rank = writable.get(id)?.open() ? 0 : 1;
      for (const p of read.get(id)?.plans ?? []) {
        const start = p.allDay ? toDay(p.start) * DAY : p.start;
        note(p.title, rank, Math.min(start, now), p.parent ?? (p.rid ? p.title : null));
      }
    }
    return [...seen.values()].sort((a, b) => a.rank - b.rank || b.times - a.times || b.when - a.when || (a.title < b.title ? -1 : 1)).slice(0, IDEAS.most).map((x) => x.title);
  }

  /** Smaller on the way out: the frame's host counts what it sends. */
  function send(request, body) {
    const json = JSON.stringify(body);
    if (json.length < 1000 || !/\bgzip\b/.test(request.headers.get("accept-encoding") ?? "")) return new Response(json, { headers: { "content-type": "application/json" } });
    return new Response(gzipSync(json), { headers: { "content-type": "application/json", "content-encoding": "gzip", vary: "accept-encoding" } });
  }

  /** Reads what's old, after a sleep or a start. Waits only for what has never been read. */
  async function catchUp() {
    seenAt = Date.now();
    const all = inOrder().filter(([, c]) => c.kind !== "hours").map(([id, c]) => [c, read.get(id)]);
    const never = all.some(([, r]) => !r?.plans && !r?.problem);
    if (never || all.some(([c, r]) => r.fails < 5 && Date.now() - r.triedAt > (c.kind === "google" ? GOOGLE_EVERY * 1.5 : STALE))) {
      const reading = round();
      if (never) await Promise.race([reading, new Promise((ok) => setTimeout(ok, PATIENCE))]);
    }
  }

  async function answerPlans(request, params) {
    const from = toDay(params.get("from")), to = toDay(params.get("to"));
    if (from === null || to === null || to <= from || to - from > LONGEST_RANGE) return wrong("Ask for a few days at a time.");
    await catchUp();
    const out = await plans(from, to, { onlyBusy: params.get("busy") === "1" });
    const stamp = hash(JSON.stringify(out));
    return send(request, params.get("have") === stamp ? { same: true, stamp } : { ...out, stamp });
  }

  /**
   * Place and notes, which most plans never need. Of one that can be changed here, everything a form needs. With `edit` it's for a form:
   * for one `day` of a series, or for `all` of it.
   */
  async function details(params) {
    const id = params.get("id"), cal = params.get("cal"), c = calendars.get(cal), home = writable.get(cal), edit = params.get("edit");
    if (c?.kind === "google") {
      await catchUp();
      if (!edit) return Response.json(await home.about(id));
      try { return Response.json(await home.form(id, edit === "day")); } catch (error) { if (error instanceof Refused) return wrong(error.message); throw error; }
    }
    if (home && edit === "day") {
      const one = home.oneDay(id);
      return Response.json(one ? { place: one.place ?? null, notes: one.notes ?? null, repeats: false, plan: one } : { gone: true, place: null, notes: null });
    }
    if (home) {
      const plan = await home.get(id);
      return Response.json(plan ? { place: plan.place ?? null, notes: plan.notes ?? null, repeats: !!plan.repeat, plan } : { gone: true, place: null, notes: null });
    }
    const p = c && read.get(params.get("cal"))?.plans?.find((x) => x.id === id);
    return Response.json(p && c.titles ? { place: p.place, notes: p.notes, repeats: p.rid !== null } : { place: null, notes: null });
  }

  // ---- Setting up -------------------------------------------------------------------------------------------------------

  async function setup() {
    const timezone = await rails.timezone(), known = await allGroups(), ids = new Set(known.map((g) => g.id));
    return {
      today: dayText(dayOf(wallAt(timezone, Date.now()))), groups: known, colors: COLORS, google: robot && { email: robot },
      calendars: inOrder().map(([id, c]) => {
        const r = read.get(id);
        const shown = { id, kind: c.kind, name: c.name, group: ids.has(c.group) ? c.group : EVERYONE.id, counts: c.counts, ...(ids.has(c.group) ? {} : { left: true }) };
        if (c.kind === "hours") return { ...shown, days: c.days, from: c.from, to: c.to };
        return {
          ...shown, ...(c.kind === "google" ? { address: c.address, role: roleOf(r?.role) } : {}), titles: c.titles, found: r?.plans?.length ?? null, skipped: (r?.skipped ?? 0) + (r?.left ?? 0),
          ...(behind(r) ? { problem: r.problem === "lost" ? WORDS.lost : inUse(r.problem), since: r.goodAt ? wallText(wallAt(timezone, r.goodAt)) : null } : {}),
        };
      }),
    };
  }
  /** The same trouble reads differently once a link has worked. */
  const inUse = (code) => ({ gone: "Its link doesn't work any more. Copy a new one from that calendar.", page: "Its link opens a web page now. Copy a new one from that calendar.", slow: "It takes too long to answer.", away: "It can't be reached right now.", "g-missing": "It isn't shared with the frame any more. Share it again with the frame's address, or remove it here.", "g-key": "Google doesn't accept the frame's key any more. Make a new one, and replace it here." })[code] ?? WORDS[code] ?? WORDS.away;

  /** What a role at Google means to people: `change`, `look`, or only `busy`. */
  const roleOf = (role) => (!role ? null : WRITERS.has(role) ? "change" : role === "freeBusyReader" ? "busy" : "look");

  const problem = (error) => {
    if (error instanceof Problem) return wrong(error.message);
    throw error;
  };

  async function saveCalendar(body) {
    const id = body.id === undefined ? randomUUID() : String(body.id), before = calendars.get(id);
    if (body.id !== undefined && !before) return wrong("Someone has removed this calendar.");
    if (!before && calendars.size >= MOST.calendars) return wrong(`There's room for ${MOST.calendars} calendars, and that's how many there are.`);
    const name = text(body.name, 60);
    if (!name) return wrong("Give it a name.");
    if (/:\/\//.test(name)) return wrong("That's a link. It goes in the field for the link, and a name goes here.");
    if (!(await allGroups()).some((g) => g.id === body.group)) return wrong("Choose who or what it's for.");
    const kind = before?.kind ?? (["hours", "google"].includes(body.kind) ? body.kind : "link");
    const next = { kind, name, group: body.group, counts: body.counts !== false, added: before?.added ?? Date.now(), rev: before?.rev ?? 0 };

    if (kind === "hours") {
      const days = [...new Set(Array.isArray(body.days) ? body.days : [])].filter((d) => Number.isInteger(d) && d >= 0 && d < 7).sort();
      if (!days.length) return wrong("Choose at least one day.");
      const from = clock(body.from), to = clock(body.to);
      if (!from || !to) return wrong("Choose from when to when.");
      if (from === to) return wrong("It ends when it starts. Choose another time.");
      Object.assign(next, { days, from, to });
      return inLine(async () => {
        await rails.store.put(`calendar:${id}`, next);
        calendars.set(id, next);
        rails.refresh();
        return Response.json({ ok: true, id });
      });
    }

    next.titles = body.titles !== false;
    let fresh = null, link = null;
    if (kind === "google") {
      next.address = before?.address ?? addressFrom(body.address);
      if (!next.address) return wrong(NO_ADDRESS);
      if (!before) {
        try {
          const entry = await enlist(next.address);
          next.address = entry.id;
          const there = inGoogle(next.address);
          if (there) return wrong(`That calendar is here already, as ${there.name}.`);
          fresh = await readGoogle(id, next, null);
        } catch (error) { return problem(error); }
      }
    } else if (!before || (typeof body.link === "string" && body.link.trim())) {
      link = linkFrom(body.link);
      if (!link) return wrong(WORDS.link);
      for (const [other, c] of calendars) {
        if (other !== id && c.kind === "link" && (await rails.secrets.get(other).catch(() => null)) === link) return wrong(`That calendar is here already, as ${c.name}.`);
      }
      try { fresh = await look(link, next.titles, null); } catch (error) { return problem(error); }
    }
    return inLine(async () => {
      if (before && !calendars.has(id)) return wrong("Someone has removed this calendar.");
      // The link first: when there's nowhere to keep it, nothing else should be there either.
      if (link) {
        try { await rails.secrets.put(id, link); } catch (error) { return wrong(error.message.includes(link) ? "The link couldn't be saved." : error.message); }
        next.rev = (calendars.get(id)?.rev ?? 0) + 1;
      }
      if (kind === "google" && !before && inGoogle(next.address)) return wrong("That calendar is here already.");
      await rails.store.put(inStore(id, next), next);
      calendars.set(id, next);
      if (kind === "google" && !before) writable.set(id, googleHome(id));
      const now = Date.now(), kept = read.get(id);
      if (fresh) read.set(id, { ...fresh, goodAt: now, triedAt: now, fails: 0, problem: null });
      else if (kept?.plans && !next.titles) {
        // Hidden from this moment on, also when the calendar can't be reached.
        kept.plans = kept.plans.map((p) => ({ ...p, title: null, place: null, notes: null, ...(kind === "google" ? { fixed: "private" } : {}) }));
        Object.assign(kept, { titles: false, etag: null, modified: null, hash: null, ...(kind === "google" ? { events: null, sync: null, byId: new Map(kept.plans.map((p) => [p.id, p])) } : {}) });
        shapes.clear();
      }
      rails.refresh();
      if (!fresh && kept?.titles !== next.titles) { await busy.get(id); await update(id); }
      const r = read.get(id);
      return Response.json({ ok: true, id, found: r?.plans?.length ?? null, skipped: (r?.skipped ?? 0) + (r?.left ?? 0), ...(kind === "google" ? { role: roleOf(r?.role) } : {}) });
    });
  }

  const remove = ({ id }) => inLine(async () => {
    const c = calendars.get(id);
    if (!c) return Response.json({ ok: true });
    await rails.store.delete(inStore(id, c));
    if (c.kind === "link") await rails.secrets.delete(id);
    writable.delete(id);
    calendars.delete(id);
    read.delete(id);
    rails.refresh();
    return Response.json({ ok: true });
  });

  // ---- Setting up Google -------------------------------------------------------------------------------------------------

  const NO_ADDRESS = "That isn't a calendar's address. For someone's main calendar it's their Gmail address. Any other one ends in @group.calendar.google.com.";
  const inGoogle = (address) => [...calendars.values()].find((c) => c.kind === "google" && c.address.toLowerCase() === address.toLowerCase());

  /** Puts a calendar that was shared in the robot's own list, which sharing alone doesn't do, and gives its name and role. */
  async function enlist(address) {
    try { return await askThere("GET", `users/me/calendarList/${encodeURIComponent(address)}`, { query: { fields: "id,summary,accessRole" } }); } catch (error) { if (error.code !== "g-missing") throw error; }
    return askThere("POST", "users/me/calendarList", { query: { fields: "id,summary,accessRole" }, body: { id: address } });
  }
  /** Looks an address up before it's added. */
  async function findInGoogle({ address }) {
    const wanted = addressFrom(address);
    if (!wanted) return wrong(NO_ADDRESS);
    try {
      const { id, summary, accessRole } = await enlist(wanted), there = inGoogle(id);
      if (there) return wrong(`That calendar is here already, as ${there.name}.`);
      return Response.json({ address: id, name: text(plain(summary, 60), 60), role: roleOf(accessRole) });
    } catch (error) {
      if (error.code === "g-missing") return Response.json({ unshared: true });
      return problem(error);
    }
  }
  /** What the robot's list has that isn't here. Only a help, so without it nothing is said. */
  async function foundInGoogle() {
    try {
      const { items } = await pages("users/me/calendarList", { maxResults: 250, fields: "nextPageToken,items(id,summary,accessRole)" });
      return Response.json({ found: items.filter((e) => e.id !== robot && !inGoogle(e.id)).map((e) => ({ address: e.id, name: text(plain(e.summary, 60), 60), role: roleOf(e.accessRole) })) });
    } catch (error) {
      if (error instanceof Problem) return Response.json({ found: [] });
      throw error;
    }
  }
  /** Another key, or none. What was read stays until it's read again. */
  function useKey(next, email) {
    google?.stop();
    google = next;
    robot = email;
    for (const [id, c] of calendars) if (c.kind === "google" && read.has(id)) Object.assign(read.get(id), { sync: null, fails: 0, triedAt: 0 });
  }
  /** A key is tried before it's kept: a token first, and then a question, which also says whether the calendars are switched on. */
  async function saveKey({ file }) {
    let key;
    try { key = keyFrom(file); } catch (error) { if (error instanceof Refused) return wrong(error.message); throw error; }
    const next = connect(key, stopping.signal);
    const no = (said) => { next.stop(); return wrong(said); };
    try { await next.ask("GET", "users/me/calendarList", { query: { maxResults: 1, fields: "items(id)" } }); } catch (error) {
      if (error instanceof Problem) return no(error.message);
      next.stop();
      throw error;
    }
    return inLine(async () => {
      try { await rails.secrets.put(KEY, JSON.stringify(key)); } catch (error) { return no(/PRIVATE KEY|\n/.test(error.message) || error.message.includes(key.client_email) ? "The key couldn't be saved." : error.message); }
      await rails.store.put(KEY, { email: key.client_email });
      useKey(next, key.client_email);
      rails.refresh();
      await Promise.race([going.google?.then(() => round()) ?? round(), new Promise((ok) => setTimeout(ok, PATIENCE))]);
      return Response.json({ ok: true, email: robot });
    });
  }
  const forgetKey = () => inLine(async () => {
    await rails.secrets.delete(KEY);
    await rails.store.delete(KEY);
    useKey(null, null);
    for (const [id, c] of calendars) if (c.kind === "google") await update(id);
    rails.refresh();
    return Response.json({ ok: true });
  });

  const saveGroup = (body) => inLine(async () => {
    const name = text(body.name, 30), color = COLORS.includes(body.color) ? body.color : null;
    if (!name) return wrong("Give the group a name.");
    if (!color) return wrong("Choose one of the colours.");
    const same = (g) => g.name.toLowerCase() === name.toLowerCase();
    if ((await allGroups()).some((g) => same(g) && g.id !== body.id)) return wrong("There's a group with that name already.");
    const at = groups.findIndex((g) => `own:${g.id}` === body.id);
    if (body.id !== undefined && at < 0) return wrong("Someone has removed this group.");
    if (at < 0 && groups.length >= MOST.groups) return wrong(`There's room for ${MOST.groups} groups, and that's how many there are.`);
    const group = { id: at < 0 ? randomUUID() : groups[at].id, name, color };
    const next = at < 0 ? [...groups, group] : groups.with(at, group);
    await rails.store.put("groups", next);
    groups = next;
    rails.refresh();
    return Response.json({ ok: true, id: `own:${group.id}` });
  });

  const removeGroup = ({ id }) => inLine(async () => {
    const next = groups.filter((g) => `own:${g.id}` !== id);
    if (next.length === groups.length) return Response.json({ ok: true });
    for (const [key, c] of calendars) {
      if (c.group !== id) continue;
      const moved = { ...c, group: EVERYONE.id };
      await rails.store.put(inStore(key, moved), moved);
      calendars.set(key, moved);
    }
    await rails.store.put("groups", next);
    groups = next;
    rails.refresh();
    return Response.json({ ok: true });
  });

  // ---- Adding, changing and removing plans --------------------------------------------------------------------------------
  // The page and the actions for assistants come through here. Each place that plans can be changed in, by the id of its
  // calendar, has the same few functions: `open` says whether anything can be changed there now, and then there are `has`, `add`,
  // `change` and `remove`. That's this frame, and every calendar in Google. They describe a plan the same way (see `makePlan`).

  /** The same words, however they were typed. */
  const alike = (a, b) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
  const GONE = "Someone has removed this event.";

  const frameHome = {
    open: () => true,
    group: async (plan) => ((await allGroups()).some((g) => g.id === plan.group) ? plan.group : EVERYONE.id),
    split(id) {
      const [, key, date] = /^([\w-]{1,40})(?:\.(\d{4}-\d\d-\d\d))?$/.exec(String(id ?? "")) ?? [];
      const plan = kept.get(key), day = toDay(date);
      return plan && (day === null || (plan.repeat && startsOn(plan, day))) ? { key, day, plan } : null;
    },
    has: (id) => frameHome.split(id) !== null,
    /** One plan, or null. The times are its first, and `day` is which of its days the id is about. */
    async get(id) {
      const found = this.split(id);
      return found && { ...found.plan, id: found.key, group: await this.group(found.plan), ...(found.day === null ? {} : { day: dayText(found.day) }) };
    },
    /** One day of a plan that repeats, as if it were a plan by itself. */
    oneDay(id) {
      const found = this.split(id);
      if (!found || found.day === null) return null;
      const { repeat: _, weekdays: __, until: ___, skip: ____, ...rest } = found.plan;
      return { ...rest, ...onDayOf(found.plan, found.day), id, day: dayText(found.day) };
    },
    async put(key, plan) {
      try { await rails.store.put(`plan:${key}`, plan); } catch { refuse("It couldn't be saved. Try again in a bit."); }
      kept.set(key, plan);
    },
    /** Takes one day out of a plan that repeats. Says whether there are others left. */
    async skip({ key, plan, day }) {
      const next = tidy({ ...plan, skip: [...(plan.skip ?? []), dayText(day)].sort() });
      if (nextStart(next, 0) !== null) { await this.put(key, next); return true; }
      await rails.store.delete(`plan:${key}`);
      kept.delete(key);
      return false;
    },
    /** How a plan is told about: like one from any calendar, with how it repeats. */
    async tell(key, plan, day = null) {
      const at = day ?? nextStart(plan, whenOf(plan.start).day) ?? whenOf(plan.start).day;
      const { skip: _, added: __, ...rest } = plan;
      return { ...rest, id: plan.repeat ? `${key}.${dayText(at)}` : key, group: await this.group(plan), ...onDayOf(plan, at) };
    },
    /** Adds it, unless it's there: the same title, start and group. Then it says which one that is. */
    async add(ask) {
      const plan = makePlan(ask), group = await this.group(plan), { day } = whenOf(plan.start);
      for (const [key, p] of kept) {
        if (alike(p.title, plan.title) && whenOf(p.start).min === whenOf(plan.start).min && startsOn(p, day) && (await this.group(p)) === group) {
          const same = spanOf(p).length === spanOf(plan).length && ["place", "notes", "repeat", "until"].every((f) => (p[f] ?? "") === (plan[f] ?? "")) && String(p.weekdays) === String(plan.weekdays);
          return { there: true, same, plan: await this.tell(key, p, day) };
        }
      }
      if (kept.size >= ROOM.plans) refuse(`There's room for ${ROOM.plans} events on this frame, and that's how many there are. Remove some old ones first.`);
      const key = randomBytes(6).toString("base64url");
      await this.put(key, plan);
      return { plan: await this.tell(key, plan) };
    },
    /** Changes what's given, for all of its days or for `only` one. `near` is the day someone was looking at. */
    async change(id, ask, { near = null, only = false } = {}) {
      const found = this.split(id) ?? refuse(GONE);
      if (only && found.plan.repeat) {
        // That day becomes a plan by itself. It's there before the other one goes, so nothing can get lost in between.
        if (found.day === null) refuse("This one repeats. Say which day it's about.");
        const { id: _, day: __, ...day } = this.oneDay(id), own = makePlan(notRepeating(ask), { ...day, added: Date.now() }), key = randomBytes(6).toString("base64url");
        if (kept.size >= ROOM.plans) refuse(`There's room for ${ROOM.plans} events on this frame, and that's how many there are. Remove some old ones first.`);
        await this.put(key, own);
        try { await this.skip(found); } catch (error) { kept.delete(key); await rails.store.delete(`plan:${key}`).catch(() => {}); throw error; }
        return { plan: await this.tell(key, own) };
      }
      const next = makePlan(ask, found.plan, found.day);
      // Nothing new isn't written: a free database sleeps when it's left alone.
      if (JSON.stringify(next) !== JSON.stringify(found.plan)) await this.put(found.key, next);
      return { plan: await this.tell(found.key, next, nextStart(next, near ?? found.day ?? 0)) };
    },
    /** All of it, or one of its days. */
    async remove(id, all) {
      const found = this.split(id) ?? refuse(GONE), { key, plan, day } = found;
      const said = await this.tell(key, plan, day);
      if (plan.repeat && !all) {
        if (day === null) refuse("This one repeats. Say which day, or that all of them go.");
        return { plan: said, ...((await this.skip(found)) ? { only: dayText(day) } : {}) };
      }
      await rails.store.delete(`plan:${key}`);
      kept.delete(key);
      return { plan: said };
    },
  };
  for (const act of ["add", "change", "remove"]) { const how = frameHome[act].bind(frameHome); frameHome[act] = (...a) => inLine(() => how(...a)); }

  /** An event of which only one day is changed doesn't repeat by itself. */
  function notRepeating({ repeat, weekdays, until, ...rest }) {
    if ((repeat && repeat !== "never") || weekdays?.length || until) refuse("One day by itself can't repeat. Change all of them for that.");
    return rest;
  }

  /** What an event looked like to whoever has it in a form, by its etag: to see what someone else changed meanwhile. */
  const shapes = new Map();
  const remember = (e, shape) => { shapes.delete(e.etag); shapes.set(e.etag, shape); if (shapes.size > 60) shapes.delete(shapes.keys().next().value); return shape; };
  const WHEN = ["start", "end", "repeat", "weekdays", "until"], ALL = ["title", "place", "notes", ...WHEN];
  const differs = (a, b) => (f) => String(a[f] ?? "") !== String(b[f] ?? "");
  const ONLY_THERE = "It repeats in a way that this frame doesn't know, so when it is can only be changed in Google. Its title, place and notes can be changed here, and so can one day by itself.";

  /** A calendar in Google, as a place where plans can be changed. */
  function googleHome(cal) {
    const here = () => calendars.get(cal), mine = () => read.get(cal), name = nameIn(cal), line = { last: Promise.resolve() };
    /** One change at a time in each calendar, without holding up the rest of the frame. */
    const inTurn = (act) => { const turn = line.last.then(act).catch((error) => { throw error instanceof Problem ? new Refused(WORDS[error.code] ?? WORDS["g-away"]) : error; }); line.last = turn.catch(() => {}); return turn; };
    const open = () => !!robot && here()?.titles === true && WRITERS.has(mine()?.role);
    /** What an id is about: one plan, or a whole series when it's the first half of one. */
    function at(id) {
      const p = mine()?.byId?.get(id);
      if (p) return { p, series: p.parent };
      const one = !String(id).includes(".") && mine()?.plans?.find((x) => x.parent && x.id.startsWith(`${id}.`));
      return one ? { p: one, series: one.parent, whole: true } : null;
    }
    const check = () => {
      if (!here()) refuse("Someone has removed this calendar.");
      if (!mine()?.role) refuse(mine()?.problem ? new Problem(mine().problem).message : "Your frame hasn't read that calendar yet. Try again in a moment.");
      if (!open()) refuse(`The frame can only look at the calendar ${here().name}. To change that, choose “Make changes and see event details” for the frame's address in Google.`);
    };
    const group = async () => { const { group: g } = here(); return (await allGroups()).some((x) => x.id === g) ? g : EVERYONE.id; };
    const WHY = { private: "It's private, so it can only be changed in Google.", guest: "Someone else invited you to it, so it can only be changed by them, in Google.", kind: "Google looks after this one itself, so it can only be changed there." };
    const fetched = async (event) => {
      let e;
      try { e = await askThere("GET", inCalendar(here().address, event), { query: { fields: `${fieldsOf(true)},recurrence,attendees(self)` } }); } catch (error) { if (error.code === "g-missing" || error.code === "g-gone") gone(); throw error; }
      if (e.status === "cancelled") gone();
      const why = fixedIn(e, isPrivate(e) || e.summary === undefined && mine()?.role === "writerWithoutPrivateAccess");
      if (why) { behindTheTimes(); refuse(WHY[why]); }
      return e;
    };
    /** Google knows better than we do, so look again. */
    const behindTheTimes = () => { const r = mine(); if (r) r.triedAt = 0; void round(); };
    const gone = () => { behindTheTimes(); refuse(GONE); };

    /** Puts what we changed in what we know, so that it shows at once. `days` is a series that's different now. */
    async function took({ e, lost, parent }) {
      const r = mine(), c = here(), timezone = await rails.timezone();
      if (!r || !c) return;
      r.wrote = (r.wrote ?? 0) + 1;
      if (!r.events) return void behindTheTimes();
      const events = new Map(r.events), day = dayOf(wallAt(timezone, Date.now()));
      try {
        if (lost) for (const [key, p] of events) if (key === lost || p.parent === lost) events.delete(key);
        if (parent) await putSeries(events, parent, () => daysOfSeries(cal, c, parent, windowOf(day, timezone), r.role));
        if (e) { const p = planIn(e, { titles: c.titles, role: r.role }, name); if (p && inWindow(p, day, timezone)) events.set(e.id, p); else events.delete(e.id); }
      } catch { r.sync = null; behindTheTimes(); } // it's saved, only the days of it have to wait
      Object.assign(r, { events, ...listed(events, timezone) });
      r.wrote++;
    }
    /** How one is told about, after a change. Of a series, the day nearest to the one someone was looking at. */
    async function tell(plan, id, near = null) {
      const timezone = await rails.timezone(), dayAt = (p) => (p.allDay ? toDay(p.start) : dayOf(wallAt(timezone, p.start)));
      const days = (mine()?.plans ?? []).filter((p) => p.parent === id), p = mine()?.events?.get(id) ?? days.find((x) => dayAt(x) >= (near ?? whenOf(plan.start).day)) ?? days.at(-1);
      const when = !p ? {} : p.allDay ? { start: p.start, end: dayText(toDay(p.end) - 1) } : { start: wallText(wallAt(timezone, p.start)), end: wallText(wallAt(timezone, p.end)) };
      return { ...plan, ...when, id: p?.id ?? name(id), group: await group(), calendar: here()?.name };
    }
    /** Google only has the days we keep on the wall, so further away would be gone as soon as it's saved. */
    async function inReach(plan) {
      const today = dayOf(wallAt(await rails.timezone(), Date.now())), starts = whenOf(plan.start).day, ends = plan.repeat ? (plan.until ? toDay(plan.until) : Infinity) : whenOf(plan.end).day;
      if (starts >= today + AHEAD || ends < today - BACK) refuse("Your frame shows calendars in Google from 2 months ago to 13 months ahead, and this is outside of that. Put it in Google itself.");
    }
    const bodyOf = (plan, timezone, zone = timezone) => ({ start: timeTo(plan.start, timezone, zone), end: timeTo(plan.end, timezone, zone, 1) });

    return {
      open, at,
      has: (id) => { const found = at(id); return open() && !!found && !found.p.fixed; },
      why: (id) => { const found = at(id); return !found ? null : open() && found.p.fixed ? WHY[found.p.fixed] : "The frame can only look there, so it can only be changed in Google."; },
      /** What a tap shows. How it repeats is asked only then, and not waited for very long. */
      async about(id) {
        const found = at(id), p = found?.p, c = here(), nothing = { place: null, notes: null };
        if (!p || p.title === null || !c.titles) return nothing;
        const out = { place: p.place, notes: p.notes, repeats: !!p.parent };
        if (!p.parent) return out;
        const asking = askThere("GET", inCalendar(c.address, p.parent), { query: { fields: "start,end,recurrence,visibility" } }).then(async (e) => (isPrivate(e) ? null : shapeOf(e, await rails.timezone(), c.group)), () => null);
        const how = await Promise.race([asking, new Promise((ok) => setTimeout(ok, 3_000, null))]);
        return { ...out, ...(how?.plan.repeat ? { plan: { repeat: how.plan.repeat, weekdays: how.plan.weekdays, until: how.plan.until, start: how.plan.start } } : { plan: { repeat: "other" } }) };
      },
      /** What a form needs, fresh from Google: of one `day` of a series, or of all of it. */
      form: (id, day) => inTurn(async () => {
        check();
        const { p, series } = at(id) ?? gone();
        if (p.fixed) refuse(WHY[p.fixed]);
        const e = await fetched(series && !day ? series : p.event), shape = remember(e, shapeOf(e, await rails.timezone(), here().group)), { plan, ...about } = shape;
        return { place: plan.place ?? null, notes: plan.notes ?? null, repeats: !!e.recurrence, plan: { ...plan, ...about, id: series && !day ? p.id.split(".")[0] : p.id, rev: e.etag, ...(series ? { day: dayText(p.allDay ? toDay(p.start) : dayOf(wallAt(await rails.timezone(), p.start))) } : {}) } };
      }),
      /**
       * Adds it. Its id is made from what it is, or from the form it was written in, so that trying again never adds it twice: Google
       * says that it's there.
       */
      add: (asked, once = null) => inTurn(async () => {
        check();
        const plan = makePlan(asked), timezone = await rails.timezone(), c = here(), wanted = whenOf(plan.start);
        await inReach(plan);
        const same = (p) => p.title !== null && alike(p.title, plan.title) && (p.allDay ? wanted.min === null && p.start === dayText(wanted.day) : wanted.min !== null && wallAt(timezone, p.start) === minutesOf(wanted) * MINUTE);
        const answer = async (e, there) => { const now = shapeOf(e, timezone, c.group).plan; return { ...(there ? { there: true, same: ["end", "place", "notes", "repeat", "weekdays", "until"].every((f) => !differs(now, plan)(f)) } : {}), plan: await tell(now, e.id) }; };
        const p = mine().plans?.find(same);
        if (p?.fixed) return { there: true, same: true, plan: await tell({ title: p.title, start: plan.start, end: plan.end }, p.parent ?? p.event) };
        if (p) return answer(await fetched(p.parent ?? p.event), true);
        const words = { summary: plan.title, ...(plan.place ? { location: plan.place } : {}), ...(plan.notes ? { description: plan.notes } : {}) }, times = bodyOf(plan, timezone);
        const body = { ...words, start: withoutNulls(times.start), end: withoutNulls(times.end), ...(plan.repeat ? { recurrence: [repeatTo(plan, timezone)] } : {}) };
        for (let n = 0; n < 6; n++) {
          const id = createHash("sha256").update(JSON.stringify(["family-frame", cal, once ?? [plan.title.toLowerCase().replace(/\s+/g, " "), plan.start], n])).digest("hex").slice(0, 32);
          let e = null, trouble = null;
          try { e = await askThere("POST", inCalendar(c.address), { query: { sendUpdates: "none" }, body: { id, ...body } }); } catch (error) { trouble = error.code; if (!["g-there", "g-away"].includes(trouble)) throw trouble === "g-forbidden" ? new Refused(`Google doesn't let the frame add events to ${c.name}. Nothing is saved.`) : error; }
          if (trouble) {
            // Either it was there, or nobody knows whether it was saved. Looking it up tells.
            let found = null;
            try { found = await askThere("GET", inCalendar(c.address, id), { query: { fields: `${fieldsOf(true)},recurrence` } }); } catch (error) {
              if (error.code === "g-missing") refuse("Google can't be reached right now, so it isn't saved. Try again in a bit.");
              if (error.code === "g-away") refuse("Google doesn't answer right now, so it isn't certain that this is saved. You can press Save again: it won't be added twice.");
              throw error;
            }
            if (found.status === "cancelled" || isPrivate(found)) continue; // it was there once, or nobody should know: another id then
            const now = shapeOf(found, timezone, c.group).plan, equal = ALL.every((f) => !differs(now, plan)(f));
            if (trouble === "g-there" && !equal && !once) { if (!alike(now.title, plan.title) || now.start !== plan.start) continue; await took(found.recurrence ? { parent: id } : { e: found }); return answer(found, true); }
            // The same form with something else in it: it was saved the first time, without anybody hearing of it.
            e = equal ? found : await askThere("PATCH", inCalendar(c.address, id), { query: { sendUpdates: "none" }, match: found.etag, body: { summary: plan.title, location: plan.place ?? "", description: plan.notes ?? "", ...times, recurrence: plan.repeat ? body.recurrence : null } });
          }
          await took(e.recurrence ? { parent: e.id } : { e });
          return answer(e, false);
        }
        refuse("It couldn't be saved. Give it another title, and try again.");
      }),
      /**
       * Changes what's given, and nothing else: a patch leaves guests, reminders and colours alone. `rev` is how someone's form got it.
       * When somebody else changed the same things since, they're told first, with `conflict`.
       */
      change: (id, asked, { near = null, only = false, rev = null } = {}) => inTurn(async () => {
        check();
        const { p, series, whole } = at(id) ?? gone(), all = !!series && !only, event = all ? series : p.event;
        if (p.fixed) refuse(WHY[p.fixed]);
        if (series && only && whole) refuse("This one repeats. Say which day it's about.");
        const timezone = await rails.timezone(), c = here();
        if (asked.group !== undefined && asked.group !== (await group())) refuse(`It's in the calendar ${c.name} in Google. To give it to someone else, add it for them and remove this one.`);
        const { group: _, ...ask0 } = asked, change = series && only ? notRepeating(ask0) : ask0;
        let seen = rev;
        for (let n = 0; ; n++) {
          const e = await fetched(event), shape = shapeOf(e, timezone, c.group), old = shape.plan, asksWhen = WHEN.some((f) => change[f] !== undefined);
          if (seen && seen !== e.etag) {
            // What they want to change is different from what they saw: then it's up to them. Anything else can go together.
            const was = shapes.get(seen)?.plan, touched = ALL.filter((f) => change[f] !== undefined);
            if (!was || (asksWhen && WHEN.some(differs(was, old))) || touched.some(differs(was, old))) { remember(e, shape); behindTheTimes(); return { conflict: { ...old, own: shape.own, notesStay: shape.notesStay, guests: shape.guests, id, rev: e.etag } }; }
          }
          if (shape.notesStay && change.notes !== undefined) refuse("Its notes are longer than fits here, or have links or formatting in them. So those can only be changed in Google. Nothing is changed.");
          if (shape.own && asksWhen) refuse(ONLY_THERE);
          if (e.recurrence && change.repeat === "never") refuse("To stop it from repeating, give it a last day, or remove it.");
          // About one of its days, as it was before anyone moved it, all of them go along.
          const first = all && !whole ? (p.rid.length === 10 ? toDay(p.rid) : dayOf(wallAt(timezone, Date.parse(p.rid)))) : null;
          const next = shape.own ? { ...old, ...makePlan({ title: old.title, group: old.group, place: old.place, notes: old.notes, ...change, start: old.start, end: old.end }), start: old.start, end: old.end } : makePlan(change, { ...old, skip: [], added: 0 }, first);
          const moved = asksWhen && ["start", "end"].some(differs(old, next)), again = asksWhen && ["repeat", "weekdays", "until"].some(differs(old, next));
          const body = {};
          if (change.title !== undefined && differs(old, next)("title")) body.summary = next.title;
          if (change.place !== undefined && differs(old, next)("place")) body.location = next.place ?? "";
          if (change.notes !== undefined && differs(old, next)("notes")) body.description = next.notes ?? "";
          if (moved || (again && !e.recurrence)) {
            await inReach(next);
            const zone = e.start.timeZone && isZone(e.start.timeZone) && !(next.repeat && !sameClock(e.start.timeZone, timezone)) ? e.start.timeZone : timezone;
            Object.assign(body, bodyOf(next, timezone, zone));
          }
          // A last day is a moment in Google, so it also has to follow when whole days become hours, or the other way around.
          if (again || (moved && next.until)) { await inReach(next); body.recurrence = next.repeat ? [repeatTo(next, timezone)] : null; }
          if (!Object.keys(body).length) return { plan: await tell(old, e.id, near) };
          let done;
          try {
            done = await askThere("PATCH", inCalendar(c.address, event), { query: { sendUpdates: "none" }, body, match: e.etag });
          } catch (error) {
            if (error.code === "g-changed" && n < 3) { seen ??= e.etag; remember(e, shape); continue; } // someone was quicker: look again
            if (error.code === "g-guest") refuse(WHY.guest);
            if (error.code === "g-forbidden") refuse("Google doesn't let the frame change this event. Nothing is changed.");
            if (error.code === "g-missing" || error.code === "g-gone") gone();
            if (error.code !== "g-away") throw error;
            // It may have been saved all the same.
            const now = await askThere("GET", inCalendar(c.address, event), { query: { fields: `${fieldsOf(true)},recurrence` } }).catch(() => refuse("Google doesn't answer right now, so it isn't certain that this is changed. Try again in a bit."));
            if (ALL.some(differs(shapeOf(now, timezone, c.group).plan, next))) refuse("Google can't be reached right now, so nothing is changed. Try again in a bit.");
            done = now;
          }
          await took(done.recurrence ? { parent: done.id } : { e: done });
          return { plan: await tell(next, done.id, near ?? first) };
        }
      }),
      /** All of it, or one of its days. */
      remove: (id, all) => inTurn(async () => {
        check();
        const { p, series, whole } = at(id) ?? gone(), c = here();
        if (p.fixed) refuse(WHY[p.fixed]);
        if (series && whole && !all) refuse("This one repeats. Say which day, or that all of them go.");
        const event = series && all ? series : p.event, timezone = await rails.timezone();
        const said = { id, title: p.title, start: p.allDay ? p.start : wallText(wallAt(timezone, p.start)), end: p.allDay ? dayText(toDay(p.end) - 1) : wallText(wallAt(timezone, p.end)), group: await group(), calendar: c.name, ...(series ? { repeat: "other" } : {}) };
        const drop = (match) => askThere("DELETE", inCalendar(c.address, event), { query: { sendUpdates: "none" }, match });
        try {
          try { await drop(event === p.event ? p.etag : undefined); } catch (error) {
            if (error.code !== "g-changed") throw error;
            // Somebody changed it since we read it. When it still looks the same, like when only a guest answered, it can go.
            const e = await fetched(event), now = planIn(e, { titles: true, role: mine().role }, name);
            if (["title", "place", "notes", "start", "end"].some(differs(now ?? {}, p))) { await took({ e }); refuse("Someone changed this event in Google just now, so it isn't removed. Look at it first."); }
            await drop(e.etag);
          }
        } catch (error) {
          if (error.code === "g-guest" || error.code === "g-forbidden") refuse("Google doesn't let the frame remove this event.");
          if (error.code === "g-away") refuse("Google can't be reached right now, so it may not be removed. Try again in a bit.");
          if (error.code === "g-missing") { behindTheTimes(); refuse("Google doesn't know this event any more. Look again in a moment."); }
          if (error.code !== "g-gone") throw error; // gone already is what they wanted
        }
        await took({ lost: event });
        return { plan: said, ...(series && !all ? { only: said.start.slice(0, 10) } : {}) };
      }),
    };
  }

  /** Where plans can be changed, by calendar. */
  const writable = new Map([[KEPT, frameHome]]);
  for (const [id, c] of calendars) if (c.kind === "google") writable.set(id, googleHome(id));

  const homeFor = (cal) => writable.get(cal ?? KEPT) ?? refuse("Events in that calendar can only be changed there.");
  /** The calendars in Google where something for a group can be saved. The first is the one it goes to by itself. */
  const savesFor = (group) => inOrder().filter(([id, c]) => c.kind === "google" && c.group === group && writable.get(id).open()).map(([id, c]) => ({ cal: id, name: c.name }));
  /** The group is one there is, or the plan would end up with everyone without anybody saying so. */
  async function checkGroup(ask, needed) {
    if (needed || ask.group !== undefined) if (!(await allGroups()).some((g) => g.id === ask.group)) refuse("Choose who or what it's for.");
  }
  /** A plan that a linked calendar has already, with the same title, start and group. Hidden titles are never compared. */
  async function linked(ask, but = null) {
    const start = whenOf(ask.start), timezone = await rails.timezone(), title = typeof ask.title === "string" ? ask.title : "";
    if (!start || !title) return null;
    for (const [id, c] of calendars) {
      if (c.group !== ask.group || !c.titles || id === but) continue;
      const p = read.get(id)?.plans?.find((x) => x.title && alike(x.title, title) && (x.allDay ? start.min === null && x.start === dayText(start.day) : start.min !== null && wallAt(timezone, x.start) === minutesOf(start) * MINUTE));
      if (p) return { id: p.id, calendar: c.name, title: p.title };
    }
    return null;
  }

  /** For the page: one plan at a time, and it says in words what's wrong. */
  const forPage = (act) => (async (body) => {
    await catchUp(); // after a start, so that we know what there is in Google
    try { return Response.json({ ok: true, ...(await act(body)) }); } catch (error) {
      if (error instanceof Refused) return wrong(error.message);
      throw error;
    }
  });
  const forPlans = {
    "add-plan": forPage(async ({ cal, once, ...ask }) => {
      await checkGroup(ask, true);
      const home = homeFor(cal);
      if (cal && cal !== KEPT && calendars.get(cal).group !== ask.group) refuse("That calendar is for someone else. Choose again where to save it.");
      const other = ask.repeat && ask.repeat !== "never" ? null : await linked(ask, cal);
      if (other) refuse(`That event is there already, in the calendar ${other.calendar}.`);
      const said = await home.add(ask, typeof once === "string" && once ? once.slice(0, 60) : null);
      if (said.there && !said.same) refuse("There's an event with that title and start already. Change that one, or give this one another title.");
      if (!said.there) rails.refresh();
      return said;
    }),
    "change-plan": forPage(async ({ cal, id, near, only, rev, ...ask }) => {
      await checkGroup(ask, false);
      const said = await homeFor(cal).change(id, ask, { near: toDay(near), only: only === true, rev: typeof rev === "string" ? rev : null });
      rails.refresh();
      return said;
    }),
    // One that's gone already is what they wanted.
    "remove-plan": forPage(async ({ cal, id, all }) => {
      const home = homeFor(cal), said = home.has(id) ? await home.remove(id, all === true) : {};
      rails.refresh();
      return said;
    }),
  };

  // ---- For assistants -------------------------------------------------------------------------------------------------------
  // What goes out here has names instead of ids for groups, and never more than a screen may show.

  /** Who or what a name is about. */
  async function named(name) {
    const all = await allGroups(), found = all.filter((g) => alike(g.name, String(name ?? "")));
    if (found.length === 1) return found[0];
    refuse(found.length ? `There's more than one ${found[0].name}. One of them needs another name first, in the frame's settings.` : `There's nobody and nothing called “${String(name ?? "").slice(0, 40)}”. It's one of: ${all.map((g) => g.name).join(", ")}.`);
  }
  const ON_FRAME = "only on this frame";
  /** The calendar in Google an assistant means, or null for the frame itself. Without a word it's the first one there is. */
  function savedWhere(group, name, whom) {
    const there = savesFor(group);
    if (name === undefined || name === null) return there[0]?.cal ?? null;
    if (alike(name, ON_FRAME)) return null;
    return there.find((c) => alike(c.name, name))?.cal ?? refuse(`There's no calendar “${String(name).slice(0, 40)}” in Google where the frame can save events for ${whom}. It's one of: ${[...there.map((c) => c.name), ON_FRAME].join(", ")}.`);
  }
  const nameOf = (all, id) => all.find((g) => g.id === id)?.name ?? EVERYONE.name;
  /** As the page wants it, from what an assistant says. */
  async function heard({ for: whom, weekdays, until, ...ask }) {
    return { ...ask, ...(whom === undefined ? {} : { group: (await named(whom)).id }), ...(weekdays ? { weekdays: weekdays.map((d) => WEEKDAYS.indexOf(d)) } : {}), ...(until === undefined ? {} : { until }) };
  }
  async function said({ plan: { id, title, start, end, group, repeat, weekdays, until, place, calendar } }) {
    return { id, title, start, end, for: nameOf(await allGroups(), group), saved_in: calendar ? `Google calendar “${calendar}”` : ON_FRAME, ...(repeat ? { repeat, ...(weekdays ? { weekdays: weekdays.map((d) => WEEKDAYS[d]) } : {}), ...(until ? { until } : {}) } : {}), ...(place ? { place } : {}) };
  }
  /** Why a plan that isn't ours can't be changed. */
  async function notHere(id) {
    for (const [key, c] of calendars) {
      if (c.kind === "google" && read.get(key)?.plans?.some((p) => p.id === id)) return `That's from the Google calendar “${c.name}”. ${writable.get(key).why(id)}`;
      if (c.kind === "hours" ? new RegExp(`^${key.slice(0, 8)}-?\\d+$`).test(id) : read.get(key)?.plans?.some((p) => p.id === id)) return c.kind === "hours" ? `That's from the regular hours “${c.name}”. People change those on the frame, in Set up Calendar.` : `That's from the linked calendar “${c.name}”. It can only be changed in that calendar itself, not here.`;
    }
    return (await sharedPlans()).some((p) => p.id === id) ? "That's from another module on the frame, and can't be changed here." : "There's no event with that id. It may have been removed. Look for it with calendar_plans.";
  }
  /** Does something with each of a list, one after the other. One that can't be done doesn't stop the rest. */
  async function each(list, about, act) {
    const problems = [], until = Date.now() + TIME.all;
    let done = 0;
    for (const one of list) {
      // Google can be slow, and whoever asked doesn't wait for more than a minute.
      try { if (Date.now() > until) refuse("There wasn't time for this one. Send it again."); await act(one); done++; } catch (error) {
        if (!(error instanceof Refused)) throw error;
        problems.push({ ...about(one), problem: error.message });
      }
    }
    if (done) rails.refresh();
    return problems.length ? { problems } : {};
  }
  const homeWith = (id) => [...writable.values()].find((h) => h.has(id));
  const idAndTitle = (id) => ({ id });

  const actions = {
    async plans({ from, to, search, for: whom, notes }) {
      const timezone = await rails.timezone(), today = dayOf(wallAt(timezone, Date.now()));
      const first = from === undefined ? today : toDay(from), last = to === undefined ? (first ?? 0) + 6 : toDay(to);
      if (first === null || last === null) refuse("Those aren't days. Write them like 2027-01-12.");
      if (last < first) refuse("The last day is before the first.");
      if (last - first >= LOOK.days) refuse(`That's too long. Ask for ${LOOK.days} days at most.`);
      const group = whom === undefined ? null : await named(whom), wanted = (search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      await catchUp();
      const all = await allGroups(), known = await plans(first, last + 1, { full: true }), cals = new Map(known.calendars.map((c) => [c.id, c]));
      const ofGroup = (p) => p.group ?? cals.get(p.cal).group;
      const fits = (p) => (!group || ofGroup(p) === group.id) && wanted.every((w) => `${p.title ?? "Busy"}\n${p.place ?? ""}\n${p.notes ?? ""}`.toLowerCase().includes(w));
      const found = known.plans.filter((p) => !cals.get(p.cal).hours && fits(p));
      const hours = known.calendars.filter((c) => c.hours && fits({ cal: c.id, title: c.name })).map((c) => ({ c, h: calendars.get(c.id) }));
      const saves = all.map((g) => [g.name, savesFor(g.id).map((c) => c.name)]).filter(([, list]) => list.length);
      const late = known.calendars.filter((c) => c.behind).map((c) => c.name), out = found.slice(0, LOOK.plans);
      return {
        plans: out.map((p) => {
          const c = cals.get(p.cal);
          return {
            id: p.id, title: p.title ?? "Busy", start: p.start, end: p.allDay ? dayText(toDay(p.end) - 1) : p.end, for: nameOf(all, ofGroup(p)), can_change: !!c.change && !p.fixed,
            ...(c.id === KEPT ? {} : { calendar: c.name }), ...(p.repeats ? { repeats: p.repeats } : {}), ...(p.place ? { place: p.place } : {}), ...(p.notes ? (notes ? { notes: p.notes } : { has_notes: true }) : {}),
          };
        }),
        ...(found.length > out.length ? { left_out: found.length - out.length, tip: "Ask for fewer days, or search." } : {}),
        ...(hours.length ? { regular_hours: hours.map(({ c, h }) => ({ title: c.name, for: nameOf(all, c.group), weekdays: h.days.map((d) => WEEKDAYS[d]), from: h.from, to: h.to })) } : {}),
        ...(saves.length ? { google_calendars_to_save_in: Object.fromEntries(saves) } : {}),
        ...(out.some((p) => !cals.get(p.cal).change || p.fixed) ? { note: "Events with can_change false can't be changed here, only in the calendar they come from." } : {}),
        ...(late.length ? { may_be_old: late } : {}), ...(known.loading ? { still_reading: true } : {}),
        groups: all.map((g) => g.name),
      };
    },

    async add({ plans: list }) {
      const added = [], already = [];
      await catchUp();
      const trouble = await each(list, (p) => ({ title: p.title, start: p.start }), async ({ calendar, ...p }) => {
        const ask = await heard(p);
        await checkGroup(ask, true);
        const where = savedWhere(ask.group, calendar, p.for), home = homeFor(where);
        const other = p.repeat && p.repeat !== "never" ? null : await linked(ask, where);
        if (other) return void already.push({ id: other.id, title: other.title, start: p.start, for: p.for, calendar: other.calendar });
        const answer = await home.add(ask);
        if (answer.there) already.push({ ...(await said(answer)), ...(answer.same ? {} : { note: "It's there with other details than you gave. Use calendar_change if they should be different." }) });
        else added.push(await said(answer));
      });
      return { added, ...(already.length ? { already_there: already } : {}), ...trouble };
    },

    async change({ plans: list }) {
      const changed = [];
      await catchUp();
      const trouble = await each(list, (p) => idAndTitle(p.id), async ({ id, only_this_day: only, ...p }) => {
        const home = homeWith(id) ?? refuse(await notHere(id)), ask = await heard(p);
        await checkGroup(ask, false);
        const answer = await home.change(id, ask, { only: only === true });
        if (answer.conflict) refuse("Someone changed this event in Google at the same moment. Look at it again with calendar_plans first.");
        changed.push(await said(answer));
      });
      return { changed, ...trouble };
    },

    async remove({ ids, all }) {
      await catchUp();
      const removed = [], whole = new Set(), keyOf = (id) => id.split(".")[0];
      const trouble = await each([...new Set(ids)], idAndTitle, async (id) => {
        if (whole.has(keyOf(id))) return; // another of its days was in the list, and all of them went with that
        const home = homeWith(id) ?? refuse(await notHere(id)), answer = await home.remove(id, all === true), { title, start, repeat, for: whom } = await said(answer);
        if (!answer.only) whole.add(keyOf(id));
        removed.push({ id, title, for: whom, ...(answer.only ? { start, removed: "only this day" } : repeat ? { removed: "all of them" } : { start }) });
      });
      return { removed, ...trouble };
    },
  };

  let refreshedAt = 0;
  /** Everything again, now. Not more than once in ten seconds, however often someone presses. */
  async function readAll() {
    if (Date.now() - refreshedAt > 10_000) {
      refreshedAt = Date.now();
      await Promise.all(Object.values(going));
      await round(true);
    } else await Promise.all(Object.values(going));
    const late = [...calendars].filter(([id, c]) => c.kind !== "hours" && read.get(id)?.problem).map(([, c]) => c.name);
    return Response.json({ ok: true, late });
  }

  const changes = { ...forPlans, calendar: saveCalendar, remove, group: saveGroup, "remove-group": removeGroup, "google-key": saveKey, "google-forget": forgetKey, "google-find": findInGoogle, refresh: readAll };
  /** What a phone or screen that came in with a link can't do, unless the family switched that on. Plans aren't among them. */
  const settingUp = new Set(["setup", "calendar", "remove", "group", "remove-group", "google-key", "google-forget", "google-find", "google-found"]);

  return {
    actions,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url), path = pathname.slice(1);
      if (settingUp.has(path) && request.headers.get("x-frame-link")) return wrong("Only someone who signs in can change that.", 403);
      if (request.method === "GET") {
        if (path === "plans") return answerPlans(request, searchParams);
        if (path === "plan") return details(searchParams);
        if (path === "for") { await catchUp(); return Response.json((await allGroups()).map((g) => { const saves = savesFor(g.id); return saves.length ? { ...g, saves } : g; })); }
        if (path === "ideas") return Response.json({ ideas: ideas() });
        // A screen that's still on. Then what's new in Google is asked often, and otherwise hardly ever.
        if (path === "here") { void catchUp(); return Response.json({ ok: true }); }
        if (path === "google-found") return foundInGoogle();
        if (path === "setup") return send(request, await setup());
        if (path === "groups") {
          const q = (searchParams.get("q") ?? "").trim().toLowerCase();
          return Response.json((await allGroups()).filter((g) => g.name.toLowerCase().includes(q)).map((g) => ({ value: g.id, label: g.name })));
        }
      }
      if (request.method === "POST" && Object.hasOwn(changes, path)) {
        const body = await request.json().catch(() => null);
        return changes[path](body && typeof body === "object" ? body : {});
      }
      return wrong("Not found", 404);
    },
    stop() {
      clearInterval(timer);
      clearTimeout(soon);
      stopping.abort();
      google?.stop();
    },
  };
}

// ---- rrule.js 2.8.1 -------------------------------------------------------------------------------------------------------
// https://github.com/jkbrzt/rrule, dist/es5/rrule.js exactly as published on npm, between two lines that keep its names apart.
/*
rrule.js: Library for working with recurrence rules for calendar dates.
=======================================================================

Copyright 2010, Jakub Roztocil <jakub@roztocil.name> and Lars Schöning

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

    1. Redistributions of source code must retain the above copyright notice,
       this list of conditions and the following disclaimer.

    2. Redistributions in binary form must reproduce the above copyright
       notice, this list of conditions and the following disclaimer in the
       documentation and/or other materials provided with the distribution.

    3. Neither the name of The author nor the names of its contributors may
       be used to endorse or promote products derived from this software
       without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE AUTHOR AND CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.



./rrule.js and ./test/tests.js is based on python-dateutil. LICENCE:

python-dateutil - Extensions to the standard Python datetime module.
====================================================================

Copyright (c) 2003-2011 - Gustavo Niemeyer <gustavo@niemeyer.net>
Copyright (c) 2012 - Tomi Pieviläinen <tomi.pievilainen@iki.fi>

All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

    * Redistributions of source code must retain the above copyright notice,
      this list of conditions and the following disclaimer.
    * Redistributions in binary form must reproduce the above copyright notice,
      this list of conditions and the following disclaimer in the documentation
      and/or other materials provided with the distribution.
    * Neither the name of the copyright holder nor the names of its
      contributors may be used to endorse or promote products derived from
      this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
const { RRule } = (() => {
const module = { exports: {} }, exports = module.exports;
(function webpackUniversalModuleDefinition(root, factory) {
	if(typeof exports === 'object' && typeof module === 'object')
		module.exports = factory();
	else if(typeof define === 'function' && define.amd)
		define([], factory);
	else if(typeof exports === 'object')
		exports["rrule"] = factory();
	else
		root["rrule"] = factory();
})(typeof self !== 'undefined' ? self : this, () => {
return /******/ (() => { // webpackBootstrap
/******/ 	"use strict";
/******/ 	// The require scope
/******/ 	var __webpack_require__ = {};
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/define property getters */
/******/ 	(() => {
/******/ 		// define getter functions for harmony exports
/******/ 		__webpack_require__.d = (exports, definition) => {
/******/ 			for(var key in definition) {
/******/ 				if(__webpack_require__.o(definition, key) && !__webpack_require__.o(exports, key)) {
/******/ 					Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 				}
/******/ 			}
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/hasOwnProperty shorthand */
/******/ 	(() => {
/******/ 		__webpack_require__.o = (obj, prop) => (Object.prototype.hasOwnProperty.call(obj, prop))
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/make namespace object */
/******/ 	(() => {
/******/ 		// define __esModule on exports
/******/ 		__webpack_require__.r = (exports) => {
/******/ 			if(typeof Symbol !== 'undefined' && Symbol.toStringTag) {
/******/ 				Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
/******/ 			}
/******/ 			Object.defineProperty(exports, '__esModule', { value: true });
/******/ 		};
/******/ 	})();
/******/ 	
/************************************************************************/
var __webpack_exports__ = {};
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "ALL_WEEKDAYS": () => (/* reexport */ ALL_WEEKDAYS),
  "Frequency": () => (/* reexport */ Frequency),
  "RRule": () => (/* reexport */ RRule),
  "RRuleSet": () => (/* reexport */ RRuleSet),
  "Weekday": () => (/* reexport */ Weekday),
  "datetime": () => (/* reexport */ datetime),
  "rrulestr": () => (/* reexport */ rrulestr)
});

;// CONCATENATED MODULE: ./src/weekday.ts
// =============================================================================
// Weekday
// =============================================================================
var ALL_WEEKDAYS = [
    'MO',
    'TU',
    'WE',
    'TH',
    'FR',
    'SA',
    'SU',
];
var Weekday = /** @class */ (function () {
    function Weekday(weekday, n) {
        if (n === 0)
            throw new Error("Can't create weekday with n == 0");
        this.weekday = weekday;
        this.n = n;
    }
    Weekday.fromStr = function (str) {
        return new Weekday(ALL_WEEKDAYS.indexOf(str));
    };
    // __call__ - Cannot call the object directly, do it through
    // e.g. RRule.TH.nth(-1) instead,
    Weekday.prototype.nth = function (n) {
        return this.n === n ? this : new Weekday(this.weekday, n);
    };
    // __eq__
    Weekday.prototype.equals = function (other) {
        return this.weekday === other.weekday && this.n === other.n;
    };
    // __repr__
    Weekday.prototype.toString = function () {
        var s = ALL_WEEKDAYS[this.weekday];
        if (this.n)
            s = (this.n > 0 ? '+' : '') + String(this.n) + s;
        return s;
    };
    Weekday.prototype.getJsWeekday = function () {
        return this.weekday === 6 ? 0 : this.weekday + 1;
    };
    return Weekday;
}());


;// CONCATENATED MODULE: ./src/helpers.ts
// =============================================================================
// Helper functions
// =============================================================================

var isPresent = function (value) {
    return value !== null && value !== undefined;
};
var isNumber = function (value) {
    return typeof value === 'number';
};
var isWeekdayStr = function (value) {
    return typeof value === 'string' && ALL_WEEKDAYS.includes(value);
};
var isArray = Array.isArray;
/**
 * Simplified version of python's range()
 */
var range = function (start, end) {
    if (end === void 0) { end = start; }
    if (arguments.length === 1) {
        end = start;
        start = 0;
    }
    var rang = [];
    for (var i = start; i < end; i++)
        rang.push(i);
    return rang;
};
var clone = function (array) {
    return [].concat(array);
};
var repeat = function (value, times) {
    var i = 0;
    var array = [];
    if (isArray(value)) {
        for (; i < times; i++)
            array[i] = [].concat(value);
    }
    else {
        for (; i < times; i++)
            array[i] = value;
    }
    return array;
};
var toArray = function (item) {
    if (isArray(item)) {
        return item;
    }
    return [item];
};
function padStart(item, targetLength, padString) {
    if (padString === void 0) { padString = ' '; }
    var str = String(item);
    targetLength = targetLength >> 0;
    if (str.length > targetLength) {
        return String(str);
    }
    targetLength = targetLength - str.length;
    if (targetLength > padString.length) {
        padString += repeat(padString, targetLength / padString.length);
    }
    return padString.slice(0, targetLength) + String(str);
}
/**
 * Python like split
 */
var split = function (str, sep, num) {
    var splits = str.split(sep);
    return num
        ? splits.slice(0, num).concat([splits.slice(num).join(sep)])
        : splits;
};
/**
 * closure/goog/math/math.js:modulo
 * Copyright 2006 The Closure Library Authors.
 * The % operator in JavaScript returns the remainder of a / b, but differs from
 * some other languages in that the result will have the same sign as the
 * dividend. For example, -1 % 8 == -1, whereas in some other languages
 * (such as Python) the result would be 7. This function emulates the more
 * correct modulo behavior, which is useful for certain applications such as
 * calculating an offset index in a circular list.
 *
 * @param {number} a The dividend.
 * @param {number} b The divisor.
 * @return {number} a % b where the result is between 0 and b (either 0 <= x < b
 * or b < x <= 0, depending on the sign of b).
 */
var pymod = function (a, b) {
    var r = a % b;
    // If r and b differ in sign, add b to wrap the result to the correct sign.
    return r * b < 0 ? r + b : r;
};
/**
 * @see: <http://docs.python.org/library/functions.html#divmod>
 */
var divmod = function (a, b) {
    return { div: Math.floor(a / b), mod: pymod(a, b) };
};
var empty = function (obj) {
    return !isPresent(obj) || obj.length === 0;
};
/**
 * Python-like boolean
 *
 * @return {Boolean} value of an object/primitive, taking into account
 * the fact that in Python an empty list's/tuple's
 * boolean value is False, whereas in JS it's true
 */
var notEmpty = function (obj) {
    return !empty(obj);
};
/**
 * Return true if a value is in an array
 */
var includes = function (arr, val) {
    return notEmpty(arr) && arr.indexOf(val) !== -1;
};

;// CONCATENATED MODULE: ./src/dateutil.ts

var datetime = function (y, m, d, h, i, s) {
    if (h === void 0) { h = 0; }
    if (i === void 0) { i = 0; }
    if (s === void 0) { s = 0; }
    return new Date(Date.UTC(y, m - 1, d, h, i, s));
};
/**
 * General date-related utilities.
 * Also handles several incompatibilities between JavaScript and Python
 *
 */
var MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/**
 * Number of milliseconds of one day
 */
var ONE_DAY = 1000 * 60 * 60 * 24;
/**
 * @see: <http://docs.python.org/library/datetime.html#datetime.MAXYEAR>
 */
var MAXYEAR = 9999;
/**
 * Python uses 1-Jan-1 as the base for calculating ordinals but we don't
 * want to confuse the JS engine with milliseconds > Number.MAX_NUMBER,
 * therefore we use 1-Jan-1970 instead
 */
var ORDINAL_BASE = datetime(1970, 1, 1);
/**
 * Python: MO-SU: 0 - 6
 * JS: SU-SAT 0 - 6
 */
var PY_WEEKDAYS = [6, 0, 1, 2, 3, 4, 5];
/**
 * py_date.timetuple()[7]
 */
var getYearDay = function (date) {
    var dateNoTime = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return (Math.ceil((dateNoTime.valueOf() - new Date(date.getUTCFullYear(), 0, 1).valueOf()) /
        ONE_DAY) + 1);
};
var isLeapYear = function (year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
};
var isDate = function (value) {
    return value instanceof Date;
};
var isValidDate = function (value) {
    return isDate(value) && !isNaN(value.getTime());
};
/**
 * @return {Number} the date's timezone offset in ms
 */
var tzOffset = function (date) {
    return date.getTimezoneOffset() * 60 * 1000;
};
/**
 * @see: <http://www.mcfedries.com/JavaScript/DaysBetween.asp>
 */
var daysBetween = function (date1, date2) {
    // The number of milliseconds in one day
    // Convert both dates to milliseconds
    var date1ms = date1.getTime();
    var date2ms = date2.getTime();
    // Calculate the difference in milliseconds
    var differencems = date1ms - date2ms;
    // Convert back to days and return
    return Math.round(differencems / ONE_DAY);
};
/**
 * @see: <http://docs.python.org/library/datetime.html#datetime.date.toordinal>
 */
var toOrdinal = function (date) {
    return daysBetween(date, ORDINAL_BASE);
};
/**
 * @see - <http://docs.python.org/library/datetime.html#datetime.date.fromordinal>
 */
var fromOrdinal = function (ordinal) {
    return new Date(ORDINAL_BASE.getTime() + ordinal * ONE_DAY);
};
var getMonthDays = function (date) {
    var month = date.getUTCMonth();
    return month === 1 && isLeapYear(date.getUTCFullYear())
        ? 29
        : MONTH_DAYS[month];
};
/**
 * @return {Number} python-like weekday
 */
var getWeekday = function (date) {
    return PY_WEEKDAYS[date.getUTCDay()];
};
/**
 * @see: <http://docs.python.org/library/calendar.html#calendar.monthrange>
 */
var monthRange = function (year, month) {
    var date = datetime(year, month + 1, 1);
    return [getWeekday(date), getMonthDays(date)];
};
/**
 * @see: <http://docs.python.org/library/datetime.html#datetime.datetime.combine>
 */
var combine = function (date, time) {
    time = time || date;
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), time.getHours(), time.getMinutes(), time.getSeconds(), time.getMilliseconds()));
};
var dateutil_clone = function (date) {
    var dolly = new Date(date.getTime());
    return dolly;
};
var cloneDates = function (dates) {
    var clones = [];
    for (var i = 0; i < dates.length; i++) {
        clones.push(dateutil_clone(dates[i]));
    }
    return clones;
};
/**
 * Sorts an array of Date or Time objects
 */
var sort = function (dates) {
    dates.sort(function (a, b) {
        return a.getTime() - b.getTime();
    });
};
var timeToUntilString = function (time, utc) {
    if (utc === void 0) { utc = true; }
    var date = new Date(time);
    return [
        padStart(date.getUTCFullYear().toString(), 4, '0'),
        padStart(date.getUTCMonth() + 1, 2, '0'),
        padStart(date.getUTCDate(), 2, '0'),
        'T',
        padStart(date.getUTCHours(), 2, '0'),
        padStart(date.getUTCMinutes(), 2, '0'),
        padStart(date.getUTCSeconds(), 2, '0'),
        utc ? 'Z' : '',
    ].join('');
};
var untilStringToDate = function (until) {
    var re = /^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2})Z?)?$/;
    var bits = re.exec(until);
    if (!bits)
        throw new Error("Invalid UNTIL value: ".concat(until));
    return new Date(Date.UTC(parseInt(bits[1], 10), parseInt(bits[2], 10) - 1, parseInt(bits[3], 10), parseInt(bits[5], 10) || 0, parseInt(bits[6], 10) || 0, parseInt(bits[7], 10) || 0));
};
var dateTZtoISO8601 = function (date, timeZone) {
    // date format for sv-SE is almost ISO8601
    var dateStr = date.toLocaleString('sv-SE', { timeZone: timeZone });
    // '2023-02-07 10:41:36'
    return dateStr.replace(' ', 'T') + 'Z';
};
var dateInTimeZone = function (date, timeZone) {
    var localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Date constructor can only reliably parse dates in ISO8601 format
    var dateInLocalTZ = new Date(dateTZtoISO8601(date, localTimeZone));
    var dateInTargetTZ = new Date(dateTZtoISO8601(date, timeZone !== null && timeZone !== void 0 ? timeZone : 'UTC'));
    var tzOffset = dateInTargetTZ.getTime() - dateInLocalTZ.getTime();
    return new Date(date.getTime() - tzOffset);
};

;// CONCATENATED MODULE: ./src/iterresult.ts
/**
 * This class helps us to emulate python's generators, sorta.
 */
var IterResult = /** @class */ (function () {
    function IterResult(method, args) {
        this.minDate = null;
        this.maxDate = null;
        this._result = [];
        this.total = 0;
        this.method = method;
        this.args = args;
        if (method === 'between') {
            this.maxDate = args.inc
                ? args.before
                : new Date(args.before.getTime() - 1);
            this.minDate = args.inc ? args.after : new Date(args.after.getTime() + 1);
        }
        else if (method === 'before') {
            this.maxDate = args.inc ? args.dt : new Date(args.dt.getTime() - 1);
        }
        else if (method === 'after') {
            this.minDate = args.inc ? args.dt : new Date(args.dt.getTime() + 1);
        }
    }
    /**
     * Possibly adds a date into the result.
     *
     * @param {Date} date - the date isn't necessarly added to the result
     * list (if it is too late/too early)
     * @return {Boolean} true if it makes sense to continue the iteration
     * false if we're done.
     */
    IterResult.prototype.accept = function (date) {
        ++this.total;
        var tooEarly = this.minDate && date < this.minDate;
        var tooLate = this.maxDate && date > this.maxDate;
        if (this.method === 'between') {
            if (tooEarly)
                return true;
            if (tooLate)
                return false;
        }
        else if (this.method === 'before') {
            if (tooLate)
                return false;
        }
        else if (this.method === 'after') {
            if (tooEarly)
                return true;
            this.add(date);
            return false;
        }
        return this.add(date);
    };
    /**
     *
     * @param {Date} date that is part of the result.
     * @return {Boolean} whether we are interested in more values.
     */
    IterResult.prototype.add = function (date) {
        this._result.push(date);
        return true;
    };
    /**
     * 'before' and 'after' return only one date, whereas 'all'
     * and 'between' an array.
     *
     * @return {Date,Array?}
     */
    IterResult.prototype.getValue = function () {
        var res = this._result;
        switch (this.method) {
            case 'all':
            case 'between':
                return res;
            case 'before':
            case 'after':
            default:
                return (res.length ? res[res.length - 1] : null);
        }
    };
    IterResult.prototype.clone = function () {
        return new IterResult(this.method, this.args);
    };
    return IterResult;
}());
/* harmony default export */ const iterresult = (IterResult);

;// CONCATENATED MODULE: ./node_modules/tslib/tslib.es6.js
/******************************************************************************
Copyright (c) Microsoft Corporation.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
***************************************************************************** */
/* global Reflect, Promise */

var extendStatics = function(d, b) {
    extendStatics = Object.setPrototypeOf ||
        ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
        function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
    return extendStatics(d, b);
};

function __extends(d, b) {
    if (typeof b !== "function" && b !== null)
        throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
    extendStatics(d, b);
    function __() { this.constructor = d; }
    d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
}

var __assign = function() {
    __assign = Object.assign || function __assign(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p)) t[p] = s[p];
        }
        return t;
    }
    return __assign.apply(this, arguments);
}

function __rest(s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
}

function __decorate(decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
}

function __param(paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
}

function __metadata(metadataKey, metadataValue) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(metadataKey, metadataValue);
}

function __awaiter(thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
}

function __generator(thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g;
    return g = { next: verb(0), "throw": verb(1), "return": verb(2) }, typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (_) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
}

var __createBinding = Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
});

function __exportStar(m, o) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(o, p)) __createBinding(o, m, p);
}

function __values(o) {
    var s = typeof Symbol === "function" && Symbol.iterator, m = s && o[s], i = 0;
    if (m) return m.call(o);
    if (o && typeof o.length === "number") return {
        next: function () {
            if (o && i >= o.length) o = void 0;
            return { value: o && o[i++], done: !o };
        }
    };
    throw new TypeError(s ? "Object is not iterable." : "Symbol.iterator is not defined.");
}

function __read(o, n) {
    var m = typeof Symbol === "function" && o[Symbol.iterator];
    if (!m) return o;
    var i = m.call(o), r, ar = [], e;
    try {
        while ((n === void 0 || n-- > 0) && !(r = i.next()).done) ar.push(r.value);
    }
    catch (error) { e = { error: error }; }
    finally {
        try {
            if (r && !r.done && (m = i["return"])) m.call(i);
        }
        finally { if (e) throw e.error; }
    }
    return ar;
}

/** @deprecated */
function __spread() {
    for (var ar = [], i = 0; i < arguments.length; i++)
        ar = ar.concat(__read(arguments[i]));
    return ar;
}

/** @deprecated */
function __spreadArrays() {
    for (var s = 0, i = 0, il = arguments.length; i < il; i++) s += arguments[i].length;
    for (var r = Array(s), k = 0, i = 0; i < il; i++)
        for (var a = arguments[i], j = 0, jl = a.length; j < jl; j++, k++)
            r[k] = a[j];
    return r;
}

function __spreadArray(to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
}

function __await(v) {
    return this instanceof __await ? (this.v = v, this) : new __await(v);
}

function __asyncGenerator(thisArg, _arguments, generator) {
    if (!Symbol.asyncIterator) throw new TypeError("Symbol.asyncIterator is not defined.");
    var g = generator.apply(thisArg, _arguments || []), i, q = [];
    return i = {}, verb("next"), verb("throw"), verb("return"), i[Symbol.asyncIterator] = function () { return this; }, i;
    function verb(n) { if (g[n]) i[n] = function (v) { return new Promise(function (a, b) { q.push([n, v, a, b]) > 1 || resume(n, v); }); }; }
    function resume(n, v) { try { step(g[n](v)); } catch (e) { settle(q[0][3], e); } }
    function step(r) { r.value instanceof __await ? Promise.resolve(r.value.v).then(fulfill, reject) : settle(q[0][2], r); }
    function fulfill(value) { resume("next", value); }
    function reject(value) { resume("throw", value); }
    function settle(f, v) { if (f(v), q.shift(), q.length) resume(q[0][0], q[0][1]); }
}

function __asyncDelegator(o) {
    var i, p;
    return i = {}, verb("next"), verb("throw", function (e) { throw e; }), verb("return"), i[Symbol.iterator] = function () { return this; }, i;
    function verb(n, f) { i[n] = o[n] ? function (v) { return (p = !p) ? { value: __await(o[n](v)), done: n === "return" } : f ? f(v) : v; } : f; }
}

function __asyncValues(o) {
    if (!Symbol.asyncIterator) throw new TypeError("Symbol.asyncIterator is not defined.");
    var m = o[Symbol.asyncIterator], i;
    return m ? m.call(o) : (o = typeof __values === "function" ? __values(o) : o[Symbol.iterator](), i = {}, verb("next"), verb("throw"), verb("return"), i[Symbol.asyncIterator] = function () { return this; }, i);
    function verb(n) { i[n] = o[n] && function (v) { return new Promise(function (resolve, reject) { v = o[n](v), settle(resolve, reject, v.done, v.value); }); }; }
    function settle(resolve, reject, d, v) { Promise.resolve(v).then(function(v) { resolve({ value: v, done: d }); }, reject); }
}

function __makeTemplateObject(cooked, raw) {
    if (Object.defineProperty) { Object.defineProperty(cooked, "raw", { value: raw }); } else { cooked.raw = raw; }
    return cooked;
};

var __setModuleDefault = Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
};

function __importStar(mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
}

function __importDefault(mod) {
    return (mod && mod.__esModule) ? mod : { default: mod };
}

function __classPrivateFieldGet(receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
}

function __classPrivateFieldSet(receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
}

function __classPrivateFieldIn(state, receiver) {
    if (receiver === null || (typeof receiver !== "object" && typeof receiver !== "function")) throw new TypeError("Cannot use 'in' operator on non-object");
    return typeof state === "function" ? receiver === state : state.has(receiver);
}

;// CONCATENATED MODULE: ./src/callbackiterresult.ts


/**
 * IterResult subclass that calls a callback function on each add,
 * and stops iterating when the callback returns false.
 */
var CallbackIterResult = /** @class */ (function (_super) {
    __extends(CallbackIterResult, _super);
    function CallbackIterResult(method, args, iterator) {
        var _this = _super.call(this, method, args) || this;
        _this.iterator = iterator;
        return _this;
    }
    CallbackIterResult.prototype.add = function (date) {
        if (this.iterator(date, this._result.length)) {
            this._result.push(date);
            return true;
        }
        return false;
    };
    return CallbackIterResult;
}(iterresult));
/* harmony default export */ const callbackiterresult = (CallbackIterResult);

;// CONCATENATED MODULE: ./src/nlp/i18n.ts
// =============================================================================
// i18n
// =============================================================================
var ENGLISH = {
    dayNames: [
        'Sunday',
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
    ],
    monthNames: [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
    ],
    tokens: {
        SKIP: /^[ \r\n\t]+|^\.$/,
        number: /^[1-9][0-9]*/,
        numberAsText: /^(one|two|three)/i,
        every: /^every/i,
        'day(s)': /^days?/i,
        'weekday(s)': /^weekdays?/i,
        'week(s)': /^weeks?/i,
        'hour(s)': /^hours?/i,
        'minute(s)': /^minutes?/i,
        'month(s)': /^months?/i,
        'year(s)': /^years?/i,
        on: /^(on|in)/i,
        at: /^(at)/i,
        the: /^the/i,
        first: /^first/i,
        second: /^second/i,
        third: /^third/i,
        nth: /^([1-9][0-9]*)(\.|th|nd|rd|st)/i,
        last: /^last/i,
        for: /^for/i,
        'time(s)': /^times?/i,
        until: /^(un)?til/i,
        monday: /^mo(n(day)?)?/i,
        tuesday: /^tu(e(s(day)?)?)?/i,
        wednesday: /^we(d(n(esday)?)?)?/i,
        thursday: /^th(u(r(sday)?)?)?/i,
        friday: /^fr(i(day)?)?/i,
        saturday: /^sa(t(urday)?)?/i,
        sunday: /^su(n(day)?)?/i,
        january: /^jan(uary)?/i,
        february: /^feb(ruary)?/i,
        march: /^mar(ch)?/i,
        april: /^apr(il)?/i,
        may: /^may/i,
        june: /^june?/i,
        july: /^july?/i,
        august: /^aug(ust)?/i,
        september: /^sep(t(ember)?)?/i,
        october: /^oct(ober)?/i,
        november: /^nov(ember)?/i,
        december: /^dec(ember)?/i,
        comma: /^(,\s*|(and|or)\s*)+/i,
    },
};
/* harmony default export */ const i18n = (ENGLISH);

;// CONCATENATED MODULE: ./src/nlp/totext.ts



// =============================================================================
// Helper functions
// =============================================================================
/**
 * Return true if a value is in an array
 */
var contains = function (arr, val) {
    return arr.indexOf(val) !== -1;
};
var defaultGetText = function (id) { return id.toString(); };
var defaultDateFormatter = function (year, month, day) { return "".concat(month, " ").concat(day, ", ").concat(year); };
/**
 *
 * @param {RRule} rrule
 * Optional:
 * @param {Function} gettext function
 * @param {Object} language definition
 * @constructor
 */
var ToText = /** @class */ (function () {
    function ToText(rrule, gettext, language, dateFormatter) {
        if (gettext === void 0) { gettext = defaultGetText; }
        if (language === void 0) { language = i18n; }
        if (dateFormatter === void 0) { dateFormatter = defaultDateFormatter; }
        this.text = [];
        this.language = language || i18n;
        this.gettext = gettext;
        this.dateFormatter = dateFormatter;
        this.rrule = rrule;
        this.options = rrule.options;
        this.origOptions = rrule.origOptions;
        if (this.origOptions.bymonthday) {
            var bymonthday = [].concat(this.options.bymonthday);
            var bynmonthday = [].concat(this.options.bynmonthday);
            bymonthday.sort(function (a, b) { return a - b; });
            bynmonthday.sort(function (a, b) { return b - a; });
            // 1, 2, 3, .., -5, -4, -3, ..
            this.bymonthday = bymonthday.concat(bynmonthday);
            if (!this.bymonthday.length)
                this.bymonthday = null;
        }
        if (isPresent(this.origOptions.byweekday)) {
            var byweekday = !isArray(this.origOptions.byweekday)
                ? [this.origOptions.byweekday]
                : this.origOptions.byweekday;
            var days = String(byweekday);
            this.byweekday = {
                allWeeks: byweekday.filter(function (weekday) {
                    return !weekday.n;
                }),
                someWeeks: byweekday.filter(function (weekday) {
                    return Boolean(weekday.n);
                }),
                isWeekdays: days.indexOf('MO') !== -1 &&
                    days.indexOf('TU') !== -1 &&
                    days.indexOf('WE') !== -1 &&
                    days.indexOf('TH') !== -1 &&
                    days.indexOf('FR') !== -1 &&
                    days.indexOf('SA') === -1 &&
                    days.indexOf('SU') === -1,
                isEveryDay: days.indexOf('MO') !== -1 &&
                    days.indexOf('TU') !== -1 &&
                    days.indexOf('WE') !== -1 &&
                    days.indexOf('TH') !== -1 &&
                    days.indexOf('FR') !== -1 &&
                    days.indexOf('SA') !== -1 &&
                    days.indexOf('SU') !== -1,
            };
            var sortWeekDays = function (a, b) {
                return a.weekday - b.weekday;
            };
            this.byweekday.allWeeks.sort(sortWeekDays);
            this.byweekday.someWeeks.sort(sortWeekDays);
            if (!this.byweekday.allWeeks.length)
                this.byweekday.allWeeks = null;
            if (!this.byweekday.someWeeks.length)
                this.byweekday.someWeeks = null;
        }
        else {
            this.byweekday = null;
        }
    }
    /**
     * Test whether the rrule can be fully converted to text.
     *
     * @param {RRule} rrule
     * @return {Boolean}
     */
    ToText.isFullyConvertible = function (rrule) {
        var canConvert = true;
        if (!(rrule.options.freq in ToText.IMPLEMENTED))
            return false;
        if (rrule.origOptions.until && rrule.origOptions.count)
            return false;
        for (var key in rrule.origOptions) {
            if (contains(['dtstart', 'tzid', 'wkst', 'freq'], key))
                return true;
            if (!contains(ToText.IMPLEMENTED[rrule.options.freq], key))
                return false;
        }
        return canConvert;
    };
    ToText.prototype.isFullyConvertible = function () {
        return ToText.isFullyConvertible(this.rrule);
    };
    /**
     * Perform the conversion. Only some of the frequencies are supported.
     * If some of the rrule's options aren't supported, they'll
     * be omitted from the output an "(~ approximate)" will be appended.
     *
     * @return {*}
     */
    ToText.prototype.toString = function () {
        var gettext = this.gettext;
        if (!(this.options.freq in ToText.IMPLEMENTED)) {
            return gettext('RRule error: Unable to fully convert this rrule to text');
        }
        this.text = [gettext('every')];
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        this[RRule.FREQUENCIES[this.options.freq]]();
        if (this.options.until) {
            this.add(gettext('until'));
            var until = this.options.until;
            this.add(this.dateFormatter(until.getUTCFullYear(), this.language.monthNames[until.getUTCMonth()], until.getUTCDate()));
        }
        else if (this.options.count) {
            this.add(gettext('for'))
                .add(this.options.count.toString())
                .add(this.plural(this.options.count) ? gettext('times') : gettext('time'));
        }
        if (!this.isFullyConvertible())
            this.add(gettext('(~ approximate)'));
        return this.text.join('');
    };
    ToText.prototype.HOURLY = function () {
        var gettext = this.gettext;
        if (this.options.interval !== 1)
            this.add(this.options.interval.toString());
        this.add(this.plural(this.options.interval) ? gettext('hours') : gettext('hour'));
    };
    ToText.prototype.MINUTELY = function () {
        var gettext = this.gettext;
        if (this.options.interval !== 1)
            this.add(this.options.interval.toString());
        this.add(this.plural(this.options.interval)
            ? gettext('minutes')
            : gettext('minute'));
    };
    ToText.prototype.DAILY = function () {
        var gettext = this.gettext;
        if (this.options.interval !== 1)
            this.add(this.options.interval.toString());
        if (this.byweekday && this.byweekday.isWeekdays) {
            this.add(this.plural(this.options.interval)
                ? gettext('weekdays')
                : gettext('weekday'));
        }
        else {
            this.add(this.plural(this.options.interval) ? gettext('days') : gettext('day'));
        }
        if (this.origOptions.bymonth) {
            this.add(gettext('in'));
            this._bymonth();
        }
        if (this.bymonthday) {
            this._bymonthday();
        }
        else if (this.byweekday) {
            this._byweekday();
        }
        else if (this.origOptions.byhour) {
            this._byhour();
        }
    };
    ToText.prototype.WEEKLY = function () {
        var gettext = this.gettext;
        if (this.options.interval !== 1) {
            this.add(this.options.interval.toString()).add(this.plural(this.options.interval) ? gettext('weeks') : gettext('week'));
        }
        if (this.byweekday && this.byweekday.isWeekdays) {
            if (this.options.interval === 1) {
                this.add(this.plural(this.options.interval)
                    ? gettext('weekdays')
                    : gettext('weekday'));
            }
            else {
                this.add(gettext('on')).add(gettext('weekdays'));
            }
        }
        else if (this.byweekday && this.byweekday.isEveryDay) {
            this.add(this.plural(this.options.interval) ? gettext('days') : gettext('day'));
        }
        else {
            if (this.options.interval === 1)
                this.add(gettext('week'));
            if (this.origOptions.bymonth) {
                this.add(gettext('in'));
                this._bymonth();
            }
            if (this.bymonthday) {
                this._bymonthday();
            }
            else if (this.byweekday) {
                this._byweekday();
            }
            if (this.origOptions.byhour) {
                this._byhour();
            }
        }
    };
    ToText.prototype.MONTHLY = function () {
        var gettext = this.gettext;
        if (this.origOptions.bymonth) {
            if (this.options.interval !== 1) {
                this.add(this.options.interval.toString()).add(gettext('months'));
                if (this.plural(this.options.interval))
                    this.add(gettext('in'));
            }
            else {
                // this.add(gettext('MONTH'))
            }
            this._bymonth();
        }
        else {
            if (this.options.interval !== 1) {
                this.add(this.options.interval.toString());
            }
            this.add(this.plural(this.options.interval)
                ? gettext('months')
                : gettext('month'));
        }
        if (this.bymonthday) {
            this._bymonthday();
        }
        else if (this.byweekday && this.byweekday.isWeekdays) {
            this.add(gettext('on')).add(gettext('weekdays'));
        }
        else if (this.byweekday) {
            this._byweekday();
        }
    };
    ToText.prototype.YEARLY = function () {
        var gettext = this.gettext;
        if (this.origOptions.bymonth) {
            if (this.options.interval !== 1) {
                this.add(this.options.interval.toString());
                this.add(gettext('years'));
            }
            else {
                // this.add(gettext('YEAR'))
            }
            this._bymonth();
        }
        else {
            if (this.options.interval !== 1) {
                this.add(this.options.interval.toString());
            }
            this.add(this.plural(this.options.interval) ? gettext('years') : gettext('year'));
        }
        if (this.bymonthday) {
            this._bymonthday();
        }
        else if (this.byweekday) {
            this._byweekday();
        }
        if (this.options.byyearday) {
            this.add(gettext('on the'))
                .add(this.list(this.options.byyearday, this.nth, gettext('and')))
                .add(gettext('day'));
        }
        if (this.options.byweekno) {
            this.add(gettext('in'))
                .add(this.plural(this.options.byweekno.length)
                ? gettext('weeks')
                : gettext('week'))
                .add(this.list(this.options.byweekno, undefined, gettext('and')));
        }
    };
    ToText.prototype._bymonthday = function () {
        var gettext = this.gettext;
        if (this.byweekday && this.byweekday.allWeeks) {
            this.add(gettext('on'))
                .add(this.list(this.byweekday.allWeeks, this.weekdaytext, gettext('or')))
                .add(gettext('the'))
                .add(this.list(this.bymonthday, this.nth, gettext('or')));
        }
        else {
            this.add(gettext('on the')).add(this.list(this.bymonthday, this.nth, gettext('and')));
        }
        // this.add(gettext('DAY'))
    };
    ToText.prototype._byweekday = function () {
        var gettext = this.gettext;
        if (this.byweekday.allWeeks && !this.byweekday.isWeekdays) {
            this.add(gettext('on')).add(this.list(this.byweekday.allWeeks, this.weekdaytext));
        }
        if (this.byweekday.someWeeks) {
            if (this.byweekday.allWeeks)
                this.add(gettext('and'));
            this.add(gettext('on the')).add(this.list(this.byweekday.someWeeks, this.weekdaytext, gettext('and')));
        }
    };
    ToText.prototype._byhour = function () {
        var gettext = this.gettext;
        this.add(gettext('at')).add(this.list(this.origOptions.byhour, undefined, gettext('and')));
    };
    ToText.prototype._bymonth = function () {
        this.add(this.list(this.options.bymonth, this.monthtext, this.gettext('and')));
    };
    ToText.prototype.nth = function (n) {
        n = parseInt(n.toString(), 10);
        var nth;
        var gettext = this.gettext;
        if (n === -1)
            return gettext('last');
        var npos = Math.abs(n);
        switch (npos) {
            case 1:
            case 21:
            case 31:
                nth = npos + gettext('st');
                break;
            case 2:
            case 22:
                nth = npos + gettext('nd');
                break;
            case 3:
            case 23:
                nth = npos + gettext('rd');
                break;
            default:
                nth = npos + gettext('th');
        }
        return n < 0 ? nth + ' ' + gettext('last') : nth;
    };
    ToText.prototype.monthtext = function (m) {
        return this.language.monthNames[m - 1];
    };
    ToText.prototype.weekdaytext = function (wday) {
        var weekday = isNumber(wday) ? (wday + 1) % 7 : wday.getJsWeekday();
        return ((wday.n ? this.nth(wday.n) + ' ' : '') +
            this.language.dayNames[weekday]);
    };
    ToText.prototype.plural = function (n) {
        return n % 100 !== 1;
    };
    ToText.prototype.add = function (s) {
        this.text.push(' ');
        this.text.push(s);
        return this;
    };
    ToText.prototype.list = function (arr, callback, finalDelim, delim) {
        var _this = this;
        if (delim === void 0) { delim = ','; }
        if (!isArray(arr)) {
            arr = [arr];
        }
        var delimJoin = function (array, delimiter, finalDelimiter) {
            var list = '';
            for (var i = 0; i < array.length; i++) {
                if (i !== 0) {
                    if (i === array.length - 1) {
                        list += ' ' + finalDelimiter + ' ';
                    }
                    else {
                        list += delimiter + ' ';
                    }
                }
                list += array[i];
            }
            return list;
        };
        callback =
            callback ||
                function (o) {
                    return o.toString();
                };
        var realCallback = function (arg) {
            return callback && callback.call(_this, arg);
        };
        if (finalDelim) {
            return delimJoin(arr.map(realCallback), delim, finalDelim);
        }
        else {
            return arr.map(realCallback).join(delim + ' ');
        }
    };
    return ToText;
}());
/* harmony default export */ const totext = (ToText);

;// CONCATENATED MODULE: ./src/nlp/parsetext.ts


// =============================================================================
// Parser
// =============================================================================
var Parser = /** @class */ (function () {
    function Parser(rules) {
        this.done = true;
        this.rules = rules;
    }
    Parser.prototype.start = function (text) {
        this.text = text;
        this.done = false;
        return this.nextSymbol();
    };
    Parser.prototype.isDone = function () {
        return this.done && this.symbol === null;
    };
    Parser.prototype.nextSymbol = function () {
        var best;
        var bestSymbol;
        this.symbol = null;
        this.value = null;
        do {
            if (this.done)
                return false;
            var rule = void 0;
            best = null;
            for (var name_1 in this.rules) {
                rule = this.rules[name_1];
                var match = rule.exec(this.text);
                if (match) {
                    if (best === null || match[0].length > best[0].length) {
                        best = match;
                        bestSymbol = name_1;
                    }
                }
            }
            if (best != null) {
                this.text = this.text.substr(best[0].length);
                if (this.text === '')
                    this.done = true;
            }
            if (best == null) {
                this.done = true;
                this.symbol = null;
                this.value = null;
                return;
            }
        } while (bestSymbol === 'SKIP');
        this.symbol = bestSymbol;
        this.value = best;
        return true;
    };
    Parser.prototype.accept = function (name) {
        if (this.symbol === name) {
            if (this.value) {
                var v = this.value;
                this.nextSymbol();
                return v;
            }
            this.nextSymbol();
            return true;
        }
        return false;
    };
    Parser.prototype.acceptNumber = function () {
        return this.accept('number');
    };
    Parser.prototype.expect = function (name) {
        if (this.accept(name))
            return true;
        throw new Error('expected ' + name + ' but found ' + this.symbol);
    };
    return Parser;
}());
function parseText(text, language) {
    if (language === void 0) { language = i18n; }
    var options = {};
    var ttr = new Parser(language.tokens);
    if (!ttr.start(text))
        return null;
    S();
    return options;
    function S() {
        // every [n]
        ttr.expect('every');
        var n = ttr.acceptNumber();
        if (n)
            options.interval = parseInt(n[0], 10);
        if (ttr.isDone())
            throw new Error('Unexpected end');
        switch (ttr.symbol) {
            case 'day(s)':
                options.freq = RRule.DAILY;
                if (ttr.nextSymbol()) {
                    AT();
                    F();
                }
                break;
            // FIXME Note: every 2 weekdays != every two weeks on weekdays.
            // DAILY on weekdays is not a valid rule
            case 'weekday(s)':
                options.freq = RRule.WEEKLY;
                options.byweekday = [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR];
                ttr.nextSymbol();
                AT();
                F();
                break;
            case 'week(s)':
                options.freq = RRule.WEEKLY;
                if (ttr.nextSymbol()) {
                    ON();
                    AT();
                    F();
                }
                break;
            case 'hour(s)':
                options.freq = RRule.HOURLY;
                if (ttr.nextSymbol()) {
                    ON();
                    F();
                }
                break;
            case 'minute(s)':
                options.freq = RRule.MINUTELY;
                if (ttr.nextSymbol()) {
                    ON();
                    F();
                }
                break;
            case 'month(s)':
                options.freq = RRule.MONTHLY;
                if (ttr.nextSymbol()) {
                    ON();
                    F();
                }
                break;
            case 'year(s)':
                options.freq = RRule.YEARLY;
                if (ttr.nextSymbol()) {
                    ON();
                    F();
                }
                break;
            case 'monday':
            case 'tuesday':
            case 'wednesday':
            case 'thursday':
            case 'friday':
            case 'saturday':
            case 'sunday':
                options.freq = RRule.WEEKLY;
                var key = ttr.symbol
                    .substr(0, 2)
                    .toUpperCase();
                options.byweekday = [RRule[key]];
                if (!ttr.nextSymbol())
                    return;
                // TODO check for duplicates
                while (ttr.accept('comma')) {
                    if (ttr.isDone())
                        throw new Error('Unexpected end');
                    var wkd = decodeWKD();
                    if (!wkd) {
                        throw new Error('Unexpected symbol ' + ttr.symbol + ', expected weekday');
                    }
                    options.byweekday.push(RRule[wkd]);
                    ttr.nextSymbol();
                }
                AT();
                MDAYs();
                F();
                break;
            case 'january':
            case 'february':
            case 'march':
            case 'april':
            case 'may':
            case 'june':
            case 'july':
            case 'august':
            case 'september':
            case 'october':
            case 'november':
            case 'december':
                options.freq = RRule.YEARLY;
                options.bymonth = [decodeM()];
                if (!ttr.nextSymbol())
                    return;
                // TODO check for duplicates
                while (ttr.accept('comma')) {
                    if (ttr.isDone())
                        throw new Error('Unexpected end');
                    var m = decodeM();
                    if (!m) {
                        throw new Error('Unexpected symbol ' + ttr.symbol + ', expected month');
                    }
                    options.bymonth.push(m);
                    ttr.nextSymbol();
                }
                ON();
                F();
                break;
            default:
                throw new Error('Unknown symbol');
        }
    }
    function ON() {
        var on = ttr.accept('on');
        var the = ttr.accept('the');
        if (!(on || the))
            return;
        do {
            var nth = decodeNTH();
            var wkd = decodeWKD();
            var m = decodeM();
            // nth <weekday> | <weekday>
            if (nth) {
                // ttr.nextSymbol()
                if (wkd) {
                    ttr.nextSymbol();
                    if (!options.byweekday)
                        options.byweekday = [];
                    options.byweekday.push(RRule[wkd].nth(nth));
                }
                else {
                    if (!options.bymonthday)
                        options.bymonthday = [];
                    options.bymonthday.push(nth);
                    ttr.accept('day(s)');
                }
                // <weekday>
            }
            else if (wkd) {
                ttr.nextSymbol();
                if (!options.byweekday)
                    options.byweekday = [];
                options.byweekday.push(RRule[wkd]);
            }
            else if (ttr.symbol === 'weekday(s)') {
                ttr.nextSymbol();
                if (!options.byweekday) {
                    options.byweekday = [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR];
                }
            }
            else if (ttr.symbol === 'week(s)') {
                ttr.nextSymbol();
                var n = ttr.acceptNumber();
                if (!n) {
                    throw new Error('Unexpected symbol ' + ttr.symbol + ', expected week number');
                }
                options.byweekno = [parseInt(n[0], 10)];
                while (ttr.accept('comma')) {
                    n = ttr.acceptNumber();
                    if (!n) {
                        throw new Error('Unexpected symbol ' + ttr.symbol + '; expected monthday');
                    }
                    options.byweekno.push(parseInt(n[0], 10));
                }
            }
            else if (m) {
                ttr.nextSymbol();
                if (!options.bymonth)
                    options.bymonth = [];
                options.bymonth.push(m);
            }
            else {
                return;
            }
        } while (ttr.accept('comma') || ttr.accept('the') || ttr.accept('on'));
    }
    function AT() {
        var at = ttr.accept('at');
        if (!at)
            return;
        do {
            var n = ttr.acceptNumber();
            if (!n) {
                throw new Error('Unexpected symbol ' + ttr.symbol + ', expected hour');
            }
            options.byhour = [parseInt(n[0], 10)];
            while (ttr.accept('comma')) {
                n = ttr.acceptNumber();
                if (!n) {
                    throw new Error('Unexpected symbol ' + ttr.symbol + '; expected hour');
                }
                options.byhour.push(parseInt(n[0], 10));
            }
        } while (ttr.accept('comma') || ttr.accept('at'));
    }
    function decodeM() {
        switch (ttr.symbol) {
            case 'january':
                return 1;
            case 'february':
                return 2;
            case 'march':
                return 3;
            case 'april':
                return 4;
            case 'may':
                return 5;
            case 'june':
                return 6;
            case 'july':
                return 7;
            case 'august':
                return 8;
            case 'september':
                return 9;
            case 'october':
                return 10;
            case 'november':
                return 11;
            case 'december':
                return 12;
            default:
                return false;
        }
    }
    function decodeWKD() {
        switch (ttr.symbol) {
            case 'monday':
            case 'tuesday':
            case 'wednesday':
            case 'thursday':
            case 'friday':
            case 'saturday':
            case 'sunday':
                return ttr.symbol.substr(0, 2).toUpperCase();
            default:
                return false;
        }
    }
    function decodeNTH() {
        switch (ttr.symbol) {
            case 'last':
                ttr.nextSymbol();
                return -1;
            case 'first':
                ttr.nextSymbol();
                return 1;
            case 'second':
                ttr.nextSymbol();
                return ttr.accept('last') ? -2 : 2;
            case 'third':
                ttr.nextSymbol();
                return ttr.accept('last') ? -3 : 3;
            case 'nth':
                var v = parseInt(ttr.value[1], 10);
                if (v < -366 || v > 366)
                    throw new Error('Nth out of range: ' + v);
                ttr.nextSymbol();
                return ttr.accept('last') ? -v : v;
            default:
                return false;
        }
    }
    function MDAYs() {
        ttr.accept('on');
        ttr.accept('the');
        var nth = decodeNTH();
        if (!nth)
            return;
        options.bymonthday = [nth];
        ttr.nextSymbol();
        while (ttr.accept('comma')) {
            nth = decodeNTH();
            if (!nth) {
                throw new Error('Unexpected symbol ' + ttr.symbol + '; expected monthday');
            }
            options.bymonthday.push(nth);
            ttr.nextSymbol();
        }
    }
    function F() {
        if (ttr.symbol === 'until') {
            var date = Date.parse(ttr.text);
            if (!date)
                throw new Error('Cannot parse until date:' + ttr.text);
            options.until = new Date(date);
        }
        else if (ttr.accept('for')) {
            options.count = parseInt(ttr.value[0], 10);
            ttr.expect('number');
            // ttr.expect('times')
        }
    }
}

;// CONCATENATED MODULE: ./src/types.ts
var Frequency;
(function (Frequency) {
    Frequency[Frequency["YEARLY"] = 0] = "YEARLY";
    Frequency[Frequency["MONTHLY"] = 1] = "MONTHLY";
    Frequency[Frequency["WEEKLY"] = 2] = "WEEKLY";
    Frequency[Frequency["DAILY"] = 3] = "DAILY";
    Frequency[Frequency["HOURLY"] = 4] = "HOURLY";
    Frequency[Frequency["MINUTELY"] = 5] = "MINUTELY";
    Frequency[Frequency["SECONDLY"] = 6] = "SECONDLY";
})(Frequency || (Frequency = {}));
function freqIsDailyOrGreater(freq) {
    return freq < Frequency.HOURLY;
}

;// CONCATENATED MODULE: ./src/nlp/index.ts





/* !
 * rrule.js - Library for working with recurrence rules for calendar dates.
 * https://github.com/jakubroztocil/rrule
 *
 * Copyright 2010, Jakub Roztocil and Lars Schoning
 * Licenced under the BSD licence.
 * https://github.com/jakubroztocil/rrule/blob/master/LICENCE
 *
 */
/**
 *
 * Implementation of RRule.fromText() and RRule::toText().
 *
 *
 * On the client side, this file needs to be included
 * when those functions are used.
 *
 */
// =============================================================================
// fromText
// =============================================================================
/**
 * Will be able to convert some of the below described rules from
 * text format to a rule object.
 *
 *
 * RULES
 *
 * Every ([n])
 * day(s)
 * | [weekday], ..., (and) [weekday]
 * | weekday(s)
 * | week(s)
 * | month(s)
 * | [month], ..., (and) [month]
 * | year(s)
 *
 *
 * Plus 0, 1, or multiple of these:
 *
 * on [weekday], ..., (or) [weekday] the [monthday], [monthday], ... (or) [monthday]
 *
 * on [weekday], ..., (and) [weekday]
 *
 * on the [monthday], [monthday], ... (and) [monthday] (day of the month)
 *
 * on the [nth-weekday], ..., (and) [nth-weekday] (of the month/year)
 *
 *
 * Plus 0 or 1 of these:
 *
 * for [n] time(s)
 *
 * until [date]
 *
 * Plus (.)
 *
 *
 * Definitely no supported for parsing:
 *
 * (for year):
 * in week(s) [n], ..., (and) [n]
 *
 * on the [yearday], ..., (and) [n] day of the year
 * on day [yearday], ..., (and) [n]
 *
 *
 * NON-TERMINALS
 *
 * [n]: 1, 2 ..., one, two, three ..
 * [month]: January, February, March, April, May, ... December
 * [weekday]: Monday, ... Sunday
 * [nth-weekday]: first [weekday], 2nd [weekday], ... last [weekday], ...
 * [monthday]: first, 1., 2., 1st, 2nd, second, ... 31st, last day, 2nd last day, ..
 * [date]:
 * - [month] (0-31(,) ([year])),
 * - (the) 0-31.(1-12.([year])),
 * - (the) 0-31/(1-12/([year])),
 * - [weekday]
 *
 * [year]: 0000, 0001, ... 01, 02, ..
 *
 * Definitely not supported for parsing:
 *
 * [yearday]: first, 1., 2., 1st, 2nd, second, ... 366th, last day, 2nd last day, ..
 *
 * @param {String} text
 * @return {Object, Boolean} the rule, or null.
 */
var fromText = function (text, language) {
    if (language === void 0) { language = i18n; }
    return new RRule(parseText(text, language) || undefined);
};
var common = [
    'count',
    'until',
    'interval',
    'byweekday',
    'bymonthday',
    'bymonth',
];
totext.IMPLEMENTED = [];
totext.IMPLEMENTED[Frequency.HOURLY] = common;
totext.IMPLEMENTED[Frequency.MINUTELY] = common;
totext.IMPLEMENTED[Frequency.DAILY] = ['byhour'].concat(common);
totext.IMPLEMENTED[Frequency.WEEKLY] = common;
totext.IMPLEMENTED[Frequency.MONTHLY] = common;
totext.IMPLEMENTED[Frequency.YEARLY] = ['byweekno', 'byyearday'].concat(common);
// =============================================================================
// Export
// =============================================================================
var toText = function (rrule, gettext, language, dateFormatter) {
    return new totext(rrule, gettext, language, dateFormatter).toString();
};
var isFullyConvertible = totext.isFullyConvertible;


;// CONCATENATED MODULE: ./src/datetime.ts




var Time = /** @class */ (function () {
    function Time(hour, minute, second, millisecond) {
        this.hour = hour;
        this.minute = minute;
        this.second = second;
        this.millisecond = millisecond || 0;
    }
    Time.prototype.getHours = function () {
        return this.hour;
    };
    Time.prototype.getMinutes = function () {
        return this.minute;
    };
    Time.prototype.getSeconds = function () {
        return this.second;
    };
    Time.prototype.getMilliseconds = function () {
        return this.millisecond;
    };
    Time.prototype.getTime = function () {
        return ((this.hour * 60 * 60 + this.minute * 60 + this.second) * 1000 +
            this.millisecond);
    };
    return Time;
}());

var DateTime = /** @class */ (function (_super) {
    __extends(DateTime, _super);
    function DateTime(year, month, day, hour, minute, second, millisecond) {
        var _this = _super.call(this, hour, minute, second, millisecond) || this;
        _this.year = year;
        _this.month = month;
        _this.day = day;
        return _this;
    }
    DateTime.fromDate = function (date) {
        return new this(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.valueOf() % 1000);
    };
    DateTime.prototype.getWeekday = function () {
        return getWeekday(new Date(this.getTime()));
    };
    DateTime.prototype.getTime = function () {
        return new Date(Date.UTC(this.year, this.month - 1, this.day, this.hour, this.minute, this.second, this.millisecond)).getTime();
    };
    DateTime.prototype.getDay = function () {
        return this.day;
    };
    DateTime.prototype.getMonth = function () {
        return this.month;
    };
    DateTime.prototype.getYear = function () {
        return this.year;
    };
    DateTime.prototype.addYears = function (years) {
        this.year += years;
    };
    DateTime.prototype.addMonths = function (months) {
        this.month += months;
        if (this.month > 12) {
            var yearDiv = Math.floor(this.month / 12);
            var monthMod = pymod(this.month, 12);
            this.month = monthMod;
            this.year += yearDiv;
            if (this.month === 0) {
                this.month = 12;
                --this.year;
            }
        }
    };
    DateTime.prototype.addWeekly = function (days, wkst) {
        if (wkst > this.getWeekday()) {
            this.day += -(this.getWeekday() + 1 + (6 - wkst)) + days * 7;
        }
        else {
            this.day += -(this.getWeekday() - wkst) + days * 7;
        }
        this.fixDay();
    };
    DateTime.prototype.addDaily = function (days) {
        this.day += days;
        this.fixDay();
    };
    DateTime.prototype.addHours = function (hours, filtered, byhour) {
        if (filtered) {
            // Jump to one iteration before next day
            this.hour += Math.floor((23 - this.hour) / hours) * hours;
        }
        for (;;) {
            this.hour += hours;
            var _a = divmod(this.hour, 24), dayDiv = _a.div, hourMod = _a.mod;
            if (dayDiv) {
                this.hour = hourMod;
                this.addDaily(dayDiv);
            }
            if (empty(byhour) || includes(byhour, this.hour))
                break;
        }
    };
    DateTime.prototype.addMinutes = function (minutes, filtered, byhour, byminute) {
        if (filtered) {
            // Jump to one iteration before next day
            this.minute +=
                Math.floor((1439 - (this.hour * 60 + this.minute)) / minutes) * minutes;
        }
        for (;;) {
            this.minute += minutes;
            var _a = divmod(this.minute, 60), hourDiv = _a.div, minuteMod = _a.mod;
            if (hourDiv) {
                this.minute = minuteMod;
                this.addHours(hourDiv, false, byhour);
            }
            if ((empty(byhour) || includes(byhour, this.hour)) &&
                (empty(byminute) || includes(byminute, this.minute))) {
                break;
            }
        }
    };
    DateTime.prototype.addSeconds = function (seconds, filtered, byhour, byminute, bysecond) {
        if (filtered) {
            // Jump to one iteration before next day
            this.second +=
                Math.floor((86399 - (this.hour * 3600 + this.minute * 60 + this.second)) /
                    seconds) * seconds;
        }
        for (;;) {
            this.second += seconds;
            var _a = divmod(this.second, 60), minuteDiv = _a.div, secondMod = _a.mod;
            if (minuteDiv) {
                this.second = secondMod;
                this.addMinutes(minuteDiv, false, byhour, byminute);
            }
            if ((empty(byhour) || includes(byhour, this.hour)) &&
                (empty(byminute) || includes(byminute, this.minute)) &&
                (empty(bysecond) || includes(bysecond, this.second))) {
                break;
            }
        }
    };
    DateTime.prototype.fixDay = function () {
        if (this.day <= 28) {
            return;
        }
        var daysinmonth = monthRange(this.year, this.month - 1)[1];
        if (this.day <= daysinmonth) {
            return;
        }
        while (this.day > daysinmonth) {
            this.day -= daysinmonth;
            ++this.month;
            if (this.month === 13) {
                this.month = 1;
                ++this.year;
                if (this.year > MAXYEAR) {
                    return;
                }
            }
            daysinmonth = monthRange(this.year, this.month - 1)[1];
        }
    };
    DateTime.prototype.add = function (options, filtered) {
        var freq = options.freq, interval = options.interval, wkst = options.wkst, byhour = options.byhour, byminute = options.byminute, bysecond = options.bysecond;
        switch (freq) {
            case Frequency.YEARLY:
                return this.addYears(interval);
            case Frequency.MONTHLY:
                return this.addMonths(interval);
            case Frequency.WEEKLY:
                return this.addWeekly(interval, wkst);
            case Frequency.DAILY:
                return this.addDaily(interval);
            case Frequency.HOURLY:
                return this.addHours(interval, filtered, byhour);
            case Frequency.MINUTELY:
                return this.addMinutes(interval, filtered, byhour, byminute);
            case Frequency.SECONDLY:
                return this.addSeconds(interval, filtered, byhour, byminute, bysecond);
        }
    };
    return DateTime;
}(Time));


;// CONCATENATED MODULE: ./src/parseoptions.ts







function initializeOptions(options) {
    var invalid = [];
    var keys = Object.keys(options);
    // Shallow copy for options and origOptions and check for invalid
    for (var _i = 0, keys_1 = keys; _i < keys_1.length; _i++) {
        var key = keys_1[_i];
        if (!includes(defaultKeys, key))
            invalid.push(key);
        if (isDate(options[key]) && !isValidDate(options[key])) {
            invalid.push(key);
        }
    }
    if (invalid.length) {
        throw new Error('Invalid options: ' + invalid.join(', '));
    }
    return __assign({}, options);
}
function parseOptions(options) {
    var opts = __assign(__assign({}, DEFAULT_OPTIONS), initializeOptions(options));
    if (isPresent(opts.byeaster))
        opts.freq = RRule.YEARLY;
    if (!(isPresent(opts.freq) && RRule.FREQUENCIES[opts.freq])) {
        throw new Error("Invalid frequency: ".concat(opts.freq, " ").concat(options.freq));
    }
    if (!opts.dtstart)
        opts.dtstart = new Date(new Date().setMilliseconds(0));
    if (!isPresent(opts.wkst)) {
        opts.wkst = RRule.MO.weekday;
    }
    else if (isNumber(opts.wkst)) {
        // cool, just keep it like that
    }
    else {
        opts.wkst = opts.wkst.weekday;
    }
    if (isPresent(opts.bysetpos)) {
        if (isNumber(opts.bysetpos))
            opts.bysetpos = [opts.bysetpos];
        for (var i = 0; i < opts.bysetpos.length; i++) {
            var v = opts.bysetpos[i];
            if (v === 0 || !(v >= -366 && v <= 366)) {
                throw new Error('bysetpos must be between 1 and 366,' + ' or between -366 and -1');
            }
        }
    }
    if (!(Boolean(opts.byweekno) ||
        notEmpty(opts.byweekno) ||
        notEmpty(opts.byyearday) ||
        Boolean(opts.bymonthday) ||
        notEmpty(opts.bymonthday) ||
        isPresent(opts.byweekday) ||
        isPresent(opts.byeaster))) {
        switch (opts.freq) {
            case RRule.YEARLY:
                if (!opts.bymonth)
                    opts.bymonth = opts.dtstart.getUTCMonth() + 1;
                opts.bymonthday = opts.dtstart.getUTCDate();
                break;
            case RRule.MONTHLY:
                opts.bymonthday = opts.dtstart.getUTCDate();
                break;
            case RRule.WEEKLY:
                opts.byweekday = [getWeekday(opts.dtstart)];
                break;
        }
    }
    // bymonth
    if (isPresent(opts.bymonth) && !isArray(opts.bymonth)) {
        opts.bymonth = [opts.bymonth];
    }
    // byyearday
    if (isPresent(opts.byyearday) &&
        !isArray(opts.byyearday) &&
        isNumber(opts.byyearday)) {
        opts.byyearday = [opts.byyearday];
    }
    // bymonthday
    if (!isPresent(opts.bymonthday)) {
        opts.bymonthday = [];
        opts.bynmonthday = [];
    }
    else if (isArray(opts.bymonthday)) {
        var bymonthday = [];
        var bynmonthday = [];
        for (var i = 0; i < opts.bymonthday.length; i++) {
            var v = opts.bymonthday[i];
            if (v > 0) {
                bymonthday.push(v);
            }
            else if (v < 0) {
                bynmonthday.push(v);
            }
        }
        opts.bymonthday = bymonthday;
        opts.bynmonthday = bynmonthday;
    }
    else if (opts.bymonthday < 0) {
        opts.bynmonthday = [opts.bymonthday];
        opts.bymonthday = [];
    }
    else {
        opts.bynmonthday = [];
        opts.bymonthday = [opts.bymonthday];
    }
    // byweekno
    if (isPresent(opts.byweekno) && !isArray(opts.byweekno)) {
        opts.byweekno = [opts.byweekno];
    }
    // byweekday / bynweekday
    if (!isPresent(opts.byweekday)) {
        opts.bynweekday = null;
    }
    else if (isNumber(opts.byweekday)) {
        opts.byweekday = [opts.byweekday];
        opts.bynweekday = null;
    }
    else if (isWeekdayStr(opts.byweekday)) {
        opts.byweekday = [Weekday.fromStr(opts.byweekday).weekday];
        opts.bynweekday = null;
    }
    else if (opts.byweekday instanceof Weekday) {
        if (!opts.byweekday.n || opts.freq > RRule.MONTHLY) {
            opts.byweekday = [opts.byweekday.weekday];
            opts.bynweekday = null;
        }
        else {
            opts.bynweekday = [[opts.byweekday.weekday, opts.byweekday.n]];
            opts.byweekday = null;
        }
    }
    else {
        var byweekday = [];
        var bynweekday = [];
        for (var i = 0; i < opts.byweekday.length; i++) {
            var wday = opts.byweekday[i];
            if (isNumber(wday)) {
                byweekday.push(wday);
                continue;
            }
            else if (isWeekdayStr(wday)) {
                byweekday.push(Weekday.fromStr(wday).weekday);
                continue;
            }
            if (!wday.n || opts.freq > RRule.MONTHLY) {
                byweekday.push(wday.weekday);
            }
            else {
                bynweekday.push([wday.weekday, wday.n]);
            }
        }
        opts.byweekday = notEmpty(byweekday) ? byweekday : null;
        opts.bynweekday = notEmpty(bynweekday) ? bynweekday : null;
    }
    // byhour
    if (!isPresent(opts.byhour)) {
        opts.byhour = opts.freq < RRule.HOURLY ? [opts.dtstart.getUTCHours()] : null;
    }
    else if (isNumber(opts.byhour)) {
        opts.byhour = [opts.byhour];
    }
    // byminute
    if (!isPresent(opts.byminute)) {
        opts.byminute =
            opts.freq < RRule.MINUTELY ? [opts.dtstart.getUTCMinutes()] : null;
    }
    else if (isNumber(opts.byminute)) {
        opts.byminute = [opts.byminute];
    }
    // bysecond
    if (!isPresent(opts.bysecond)) {
        opts.bysecond =
            opts.freq < RRule.SECONDLY ? [opts.dtstart.getUTCSeconds()] : null;
    }
    else if (isNumber(opts.bysecond)) {
        opts.bysecond = [opts.bysecond];
    }
    return { parsedOptions: opts };
}
function buildTimeset(opts) {
    var millisecondModulo = opts.dtstart.getTime() % 1000;
    if (!freqIsDailyOrGreater(opts.freq)) {
        return [];
    }
    var timeset = [];
    opts.byhour.forEach(function (hour) {
        opts.byminute.forEach(function (minute) {
            opts.bysecond.forEach(function (second) {
                timeset.push(new Time(hour, minute, second, millisecondModulo));
            });
        });
    });
    return timeset;
}

;// CONCATENATED MODULE: ./src/parsestring.ts





function parseString(rfcString) {
    var options = rfcString
        .split('\n')
        .map(parseLine)
        .filter(function (x) { return x !== null; });
    return __assign(__assign({}, options[0]), options[1]);
}
function parseDtstart(line) {
    var options = {};
    var dtstartWithZone = /DTSTART(?:;TZID=([^:=]+?))?(?::|=)([^;\s]+)/i.exec(line);
    if (!dtstartWithZone) {
        return options;
    }
    var tzid = dtstartWithZone[1], dtstart = dtstartWithZone[2];
    if (tzid) {
        options.tzid = tzid;
    }
    options.dtstart = untilStringToDate(dtstart);
    return options;
}
function parseLine(rfcString) {
    rfcString = rfcString.replace(/^\s+|\s+$/, '');
    if (!rfcString.length)
        return null;
    var header = /^([A-Z]+?)[:;]/.exec(rfcString.toUpperCase());
    if (!header) {
        return parseRrule(rfcString);
    }
    var key = header[1];
    switch (key.toUpperCase()) {
        case 'RRULE':
        case 'EXRULE':
            return parseRrule(rfcString);
        case 'DTSTART':
            return parseDtstart(rfcString);
        default:
            throw new Error("Unsupported RFC prop ".concat(key, " in ").concat(rfcString));
    }
}
function parseRrule(line) {
    var strippedLine = line.replace(/^RRULE:/i, '');
    var options = parseDtstart(strippedLine);
    var attrs = line.replace(/^(?:RRULE|EXRULE):/i, '').split(';');
    attrs.forEach(function (attr) {
        var _a = attr.split('='), key = _a[0], value = _a[1];
        switch (key.toUpperCase()) {
            case 'FREQ':
                options.freq = Frequency[value.toUpperCase()];
                break;
            case 'WKST':
                options.wkst = Days[value.toUpperCase()];
                break;
            case 'COUNT':
            case 'INTERVAL':
            case 'BYSETPOS':
            case 'BYMONTH':
            case 'BYMONTHDAY':
            case 'BYYEARDAY':
            case 'BYWEEKNO':
            case 'BYHOUR':
            case 'BYMINUTE':
            case 'BYSECOND':
                var num = parseNumber(value);
                var optionKey = key.toLowerCase();
                // eslint-disable-next-line @typescript-eslint/ban-ts-comment
                // @ts-ignore
                options[optionKey] = num;
                break;
            case 'BYWEEKDAY':
            case 'BYDAY':
                options.byweekday = parseWeekday(value);
                break;
            case 'DTSTART':
            case 'TZID':
                // for backwards compatibility
                var dtstart = parseDtstart(line);
                options.tzid = dtstart.tzid;
                options.dtstart = dtstart.dtstart;
                break;
            case 'UNTIL':
                options.until = untilStringToDate(value);
                break;
            case 'BYEASTER':
                options.byeaster = Number(value);
                break;
            default:
                throw new Error("Unknown RRULE property '" + key + "'");
        }
    });
    return options;
}
function parseNumber(value) {
    if (value.indexOf(',') !== -1) {
        var values = value.split(',');
        return values.map(parseIndividualNumber);
    }
    return parseIndividualNumber(value);
}
function parseIndividualNumber(value) {
    if (/^[+-]?\d+$/.test(value)) {
        return Number(value);
    }
    return value;
}
function parseWeekday(value) {
    var days = value.split(',');
    return days.map(function (day) {
        if (day.length === 2) {
            // MO, TU, ...
            return Days[day]; // wday instanceof Weekday
        }
        // -1MO, +3FR, 1SO, 13TU ...
        var parts = day.match(/^([+-]?\d{1,2})([A-Z]{2})$/);
        if (!parts || parts.length < 3) {
            throw new SyntaxError("Invalid weekday string: ".concat(day));
        }
        var n = Number(parts[1]);
        var wdaypart = parts[2];
        var wday = Days[wdaypart].weekday;
        return new Weekday(wday, n);
    });
}

;// CONCATENATED MODULE: ./src/datewithzone.ts

var DateWithZone = /** @class */ (function () {
    function DateWithZone(date, tzid) {
        if (isNaN(date.getTime())) {
            throw new RangeError('Invalid date passed to DateWithZone');
        }
        this.date = date;
        this.tzid = tzid;
    }
    Object.defineProperty(DateWithZone.prototype, "isUTC", {
        get: function () {
            return !this.tzid || this.tzid.toUpperCase() === 'UTC';
        },
        enumerable: false,
        configurable: true
    });
    DateWithZone.prototype.toString = function () {
        var datestr = timeToUntilString(this.date.getTime(), this.isUTC);
        if (!this.isUTC) {
            return ";TZID=".concat(this.tzid, ":").concat(datestr);
        }
        return ":".concat(datestr);
    };
    DateWithZone.prototype.getTime = function () {
        return this.date.getTime();
    };
    DateWithZone.prototype.rezonedDate = function () {
        if (this.isUTC) {
            return this.date;
        }
        return dateInTimeZone(this.date, this.tzid);
    };
    return DateWithZone;
}());


;// CONCATENATED MODULE: ./src/optionstostring.ts





function optionsToString(options) {
    var rrule = [];
    var dtstart = '';
    var keys = Object.keys(options);
    var defaultKeys = Object.keys(DEFAULT_OPTIONS);
    for (var i = 0; i < keys.length; i++) {
        if (keys[i] === 'tzid')
            continue;
        if (!includes(defaultKeys, keys[i]))
            continue;
        var key = keys[i].toUpperCase();
        var value = options[keys[i]];
        var outValue = '';
        if (!isPresent(value) || (isArray(value) && !value.length))
            continue;
        switch (key) {
            case 'FREQ':
                outValue = RRule.FREQUENCIES[options.freq];
                break;
            case 'WKST':
                if (isNumber(value)) {
                    outValue = new Weekday(value).toString();
                }
                else {
                    outValue = value.toString();
                }
                break;
            case 'BYWEEKDAY':
                /*
                  NOTE: BYWEEKDAY is a special case.
                  RRule() deconstructs the rule.options.byweekday array
                  into an array of Weekday arguments.
                  On the other hand, rule.origOptions is an array of Weekdays.
                  We need to handle both cases here.
                  It might be worth change RRule to keep the Weekdays.
        
                  Also, BYWEEKDAY (used by RRule) vs. BYDAY (RFC)
        
                  */
                key = 'BYDAY';
                outValue = toArray(value)
                    .map(function (wday) {
                    if (wday instanceof Weekday) {
                        return wday;
                    }
                    if (isArray(wday)) {
                        return new Weekday(wday[0], wday[1]);
                    }
                    return new Weekday(wday);
                })
                    .toString();
                break;
            case 'DTSTART':
                dtstart = buildDtstart(value, options.tzid);
                break;
            case 'UNTIL':
                outValue = timeToUntilString(value, !options.tzid);
                break;
            default:
                if (isArray(value)) {
                    var strValues = [];
                    for (var j = 0; j < value.length; j++) {
                        strValues[j] = String(value[j]);
                    }
                    outValue = strValues.toString();
                }
                else {
                    outValue = String(value);
                }
        }
        if (outValue) {
            rrule.push([key, outValue]);
        }
    }
    var rules = rrule
        .map(function (_a) {
        var key = _a[0], value = _a[1];
        return "".concat(key, "=").concat(value.toString());
    })
        .join(';');
    var ruleString = '';
    if (rules !== '') {
        ruleString = "RRULE:".concat(rules);
    }
    return [dtstart, ruleString].filter(function (x) { return !!x; }).join('\n');
}
function buildDtstart(dtstart, tzid) {
    if (!dtstart) {
        return '';
    }
    return 'DTSTART' + new DateWithZone(new Date(dtstart), tzid).toString();
}

;// CONCATENATED MODULE: ./src/cache.ts



function argsMatch(left, right) {
    if (Array.isArray(left)) {
        if (!Array.isArray(right))
            return false;
        if (left.length !== right.length)
            return false;
        return left.every(function (date, i) { return date.getTime() === right[i].getTime(); });
    }
    if (left instanceof Date) {
        return right instanceof Date && left.getTime() === right.getTime();
    }
    return left === right;
}
var Cache = /** @class */ (function () {
    function Cache() {
        this.all = false;
        this.before = [];
        this.after = [];
        this.between = [];
    }
    /**
     * @param {String} what - all/before/after/between
     * @param {Array,Date} value - an array of dates, one date, or null
     * @param {Object?} args - _iter arguments
     */
    Cache.prototype._cacheAdd = function (what, value, args) {
        if (value) {
            value = value instanceof Date ? dateutil_clone(value) : cloneDates(value);
        }
        if (what === 'all') {
            this.all = value;
        }
        else {
            args._value = value;
            this[what].push(args);
        }
    };
    /**
     * @return false - not in the cache
     * @return null  - cached, but zero occurrences (before/after)
     * @return Date  - cached (before/after)
     * @return []    - cached, but zero occurrences (all/between)
     * @return [Date1, DateN] - cached (all/between)
     */
    Cache.prototype._cacheGet = function (what, args) {
        var cached = false;
        var argsKeys = args ? Object.keys(args) : [];
        var findCacheDiff = function (item) {
            for (var i = 0; i < argsKeys.length; i++) {
                var key = argsKeys[i];
                if (!argsMatch(args[key], item[key])) {
                    return true;
                }
            }
            return false;
        };
        var cachedObject = this[what];
        if (what === 'all') {
            cached = this.all;
        }
        else if (isArray(cachedObject)) {
            // Let's see whether we've already called the
            // 'what' method with the same 'args'
            for (var i = 0; i < cachedObject.length; i++) {
                var item = cachedObject[i];
                if (argsKeys.length && findCacheDiff(item))
                    continue;
                cached = item._value;
                break;
            }
        }
        if (!cached && this.all) {
            // Not in the cache, but we already know all the occurrences,
            // so we can find the correct dates from the cached ones.
            var iterResult = new iterresult(what, args);
            for (var i = 0; i < this.all.length; i++) {
                if (!iterResult.accept(this.all[i]))
                    break;
            }
            cached = iterResult.getValue();
            this._cacheAdd(what, cached, args);
        }
        return isArray(cached)
            ? cloneDates(cached)
            : cached instanceof Date
                ? dateutil_clone(cached)
                : cached;
    };
    return Cache;
}());


;// CONCATENATED MODULE: ./src/masks.ts


// =============================================================================
// Date masks
// =============================================================================
// Every mask is 7 days longer to handle cross-year weekly periods.
var M365MASK = __spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray([], repeat(1, 31), true), repeat(2, 28), true), repeat(3, 31), true), repeat(4, 30), true), repeat(5, 31), true), repeat(6, 30), true), repeat(7, 31), true), repeat(8, 31), true), repeat(9, 30), true), repeat(10, 31), true), repeat(11, 30), true), repeat(12, 31), true), repeat(1, 7), true);
var M366MASK = __spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray([], repeat(1, 31), true), repeat(2, 29), true), repeat(3, 31), true), repeat(4, 30), true), repeat(5, 31), true), repeat(6, 30), true), repeat(7, 31), true), repeat(8, 31), true), repeat(9, 30), true), repeat(10, 31), true), repeat(11, 30), true), repeat(12, 31), true), repeat(1, 7), true);
var M28 = range(1, 29);
var M29 = range(1, 30);
var M30 = range(1, 31);
var M31 = range(1, 32);
var MDAY366MASK = __spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray([], M31, true), M29, true), M31, true), M30, true), M31, true), M30, true), M31, true), M31, true), M30, true), M31, true), M30, true), M31, true), M31.slice(0, 7), true);
var MDAY365MASK = __spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray([], M31, true), M28, true), M31, true), M30, true), M31, true), M30, true), M31, true), M31, true), M30, true), M31, true), M30, true), M31, true), M31.slice(0, 7), true);
var NM28 = range(-28, 0);
var NM29 = range(-29, 0);
var NM30 = range(-30, 0);
var NM31 = range(-31, 0);
var NMDAY366MASK = __spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray([], NM31, true), NM29, true), NM31, true), NM30, true), NM31, true), NM30, true), NM31, true), NM31, true), NM30, true), NM31, true), NM30, true), NM31, true), NM31.slice(0, 7), true);
var NMDAY365MASK = __spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray(__spreadArray([], NM31, true), NM28, true), NM31, true), NM30, true), NM31, true), NM30, true), NM31, true), NM31, true), NM30, true), NM31, true), NM30, true), NM31, true), NM31.slice(0, 7), true);
var M366RANGE = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335, 366];
var M365RANGE = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
var WDAYMASK = (function () {
    var wdaymask = [];
    for (var i = 0; i < 55; i++)
        wdaymask = wdaymask.concat(range(7));
    return wdaymask;
})();


;// CONCATENATED MODULE: ./src/iterinfo/yearinfo.ts




function rebuildYear(year, options) {
    var firstyday = datetime(year, 1, 1);
    var yearlen = isLeapYear(year) ? 366 : 365;
    var nextyearlen = isLeapYear(year + 1) ? 366 : 365;
    var yearordinal = toOrdinal(firstyday);
    var yearweekday = getWeekday(firstyday);
    var result = __assign(__assign({ yearlen: yearlen, nextyearlen: nextyearlen, yearordinal: yearordinal, yearweekday: yearweekday }, baseYearMasks(year)), { wnomask: null });
    if (empty(options.byweekno)) {
        return result;
    }
    result.wnomask = repeat(0, yearlen + 7);
    var firstwkst;
    var wyearlen;
    var no1wkst = (firstwkst = pymod(7 - yearweekday + options.wkst, 7));
    if (no1wkst >= 4) {
        no1wkst = 0;
        // Number of days in the year, plus the days we got
        // from last year.
        wyearlen = result.yearlen + pymod(yearweekday - options.wkst, 7);
    }
    else {
        // Number of days in the year, minus the days we
        // left in last year.
        wyearlen = yearlen - no1wkst;
    }
    var div = Math.floor(wyearlen / 7);
    var mod = pymod(wyearlen, 7);
    var numweeks = Math.floor(div + mod / 4);
    for (var j = 0; j < options.byweekno.length; j++) {
        var n = options.byweekno[j];
        if (n < 0) {
            n += numweeks + 1;
        }
        if (!(n > 0 && n <= numweeks)) {
            continue;
        }
        var i = void 0;
        if (n > 1) {
            i = no1wkst + (n - 1) * 7;
            if (no1wkst !== firstwkst) {
                i -= 7 - firstwkst;
            }
        }
        else {
            i = no1wkst;
        }
        for (var k = 0; k < 7; k++) {
            result.wnomask[i] = 1;
            i++;
            if (result.wdaymask[i] === options.wkst)
                break;
        }
    }
    if (includes(options.byweekno, 1)) {
        // Check week number 1 of next year as well
        // orig-TODO : Check -numweeks for next year.
        var i = no1wkst + numweeks * 7;
        if (no1wkst !== firstwkst)
            i -= 7 - firstwkst;
        if (i < yearlen) {
            // If week starts in next year, we
            // don't care about it.
            for (var j = 0; j < 7; j++) {
                result.wnomask[i] = 1;
                i += 1;
                if (result.wdaymask[i] === options.wkst)
                    break;
            }
        }
    }
    if (no1wkst) {
        // Check last week number of last year as
        // well. If no1wkst is 0, either the year
        // started on week start, or week number 1
        // got days from last year, so there are no
        // days from last year's last week number in
        // this year.
        var lnumweeks = void 0;
        if (!includes(options.byweekno, -1)) {
            var lyearweekday = getWeekday(datetime(year - 1, 1, 1));
            var lno1wkst = pymod(7 - lyearweekday.valueOf() + options.wkst, 7);
            var lyearlen = isLeapYear(year - 1) ? 366 : 365;
            var weekst = void 0;
            if (lno1wkst >= 4) {
                lno1wkst = 0;
                weekst = lyearlen + pymod(lyearweekday - options.wkst, 7);
            }
            else {
                weekst = yearlen - no1wkst;
            }
            lnumweeks = Math.floor(52 + pymod(weekst, 7) / 4);
        }
        else {
            lnumweeks = -1;
        }
        if (includes(options.byweekno, lnumweeks)) {
            for (var i = 0; i < no1wkst; i++)
                result.wnomask[i] = 1;
        }
    }
    return result;
}
function baseYearMasks(year) {
    var yearlen = isLeapYear(year) ? 366 : 365;
    var firstyday = datetime(year, 1, 1);
    var wday = getWeekday(firstyday);
    if (yearlen === 365) {
        return {
            mmask: M365MASK,
            mdaymask: MDAY365MASK,
            nmdaymask: NMDAY365MASK,
            wdaymask: WDAYMASK.slice(wday),
            mrange: M365RANGE,
        };
    }
    return {
        mmask: M366MASK,
        mdaymask: MDAY366MASK,
        nmdaymask: NMDAY366MASK,
        wdaymask: WDAYMASK.slice(wday),
        mrange: M366RANGE,
    };
}

;// CONCATENATED MODULE: ./src/iterinfo/monthinfo.ts


function rebuildMonth(year, month, yearlen, mrange, wdaymask, options) {
    var result = {
        lastyear: year,
        lastmonth: month,
        nwdaymask: [],
    };
    var ranges = [];
    if (options.freq === RRule.YEARLY) {
        if (empty(options.bymonth)) {
            ranges = [[0, yearlen]];
        }
        else {
            for (var j = 0; j < options.bymonth.length; j++) {
                month = options.bymonth[j];
                ranges.push(mrange.slice(month - 1, month + 1));
            }
        }
    }
    else if (options.freq === RRule.MONTHLY) {
        ranges = [mrange.slice(month - 1, month + 1)];
    }
    if (empty(ranges)) {
        return result;
    }
    // Weekly frequency won't get here, so we may not
    // care about cross-year weekly periods.
    result.nwdaymask = repeat(0, yearlen);
    for (var j = 0; j < ranges.length; j++) {
        var rang = ranges[j];
        var first = rang[0];
        var last = rang[1] - 1;
        for (var k = 0; k < options.bynweekday.length; k++) {
            var i = void 0;
            var _a = options.bynweekday[k], wday = _a[0], n = _a[1];
            if (n < 0) {
                i = last + (n + 1) * 7;
                i -= pymod(wdaymask[i] - wday, 7);
            }
            else {
                i = first + (n - 1) * 7;
                i += pymod(7 - wdaymask[i] + wday, 7);
            }
            if (first <= i && i <= last)
                result.nwdaymask[i] = 1;
        }
    }
    return result;
}

;// CONCATENATED MODULE: ./src/iterinfo/easter.ts
function easter(y, offset) {
    if (offset === void 0) { offset = 0; }
    var a = y % 19;
    var b = Math.floor(y / 100);
    var c = y % 100;
    var d = Math.floor(b / 4);
    var e = b % 4;
    var f = Math.floor((b + 8) / 25);
    var g = Math.floor((b - f + 1) / 3);
    var h = Math.floor(19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4);
    var k = c % 4;
    var l = Math.floor(32 + 2 * e + 2 * i - h - k) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31);
    var day = ((h + l - 7 * m + 114) % 31) + 1;
    var date = Date.UTC(y, month - 1, day + offset);
    var yearStart = Date.UTC(y, 0, 1);
    return [Math.ceil((date - yearStart) / (1000 * 60 * 60 * 24))];
}

;// CONCATENATED MODULE: ./src/iterinfo/index.ts







// =============================================================================
// Iterinfo
// =============================================================================
var Iterinfo = /** @class */ (function () {
    // eslint-disable-next-line no-empty-function
    function Iterinfo(options) {
        this.options = options;
    }
    Iterinfo.prototype.rebuild = function (year, month) {
        var options = this.options;
        if (year !== this.lastyear) {
            this.yearinfo = rebuildYear(year, options);
        }
        if (notEmpty(options.bynweekday) &&
            (month !== this.lastmonth || year !== this.lastyear)) {
            var _a = this.yearinfo, yearlen = _a.yearlen, mrange = _a.mrange, wdaymask = _a.wdaymask;
            this.monthinfo = rebuildMonth(year, month, yearlen, mrange, wdaymask, options);
        }
        if (isPresent(options.byeaster)) {
            this.eastermask = easter(year, options.byeaster);
        }
    };
    Object.defineProperty(Iterinfo.prototype, "lastyear", {
        get: function () {
            return this.monthinfo ? this.monthinfo.lastyear : null;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "lastmonth", {
        get: function () {
            return this.monthinfo ? this.monthinfo.lastmonth : null;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "yearlen", {
        get: function () {
            return this.yearinfo.yearlen;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "yearordinal", {
        get: function () {
            return this.yearinfo.yearordinal;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "mrange", {
        get: function () {
            return this.yearinfo.mrange;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "wdaymask", {
        get: function () {
            return this.yearinfo.wdaymask;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "mmask", {
        get: function () {
            return this.yearinfo.mmask;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "wnomask", {
        get: function () {
            return this.yearinfo.wnomask;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "nwdaymask", {
        get: function () {
            return this.monthinfo ? this.monthinfo.nwdaymask : [];
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "nextyearlen", {
        get: function () {
            return this.yearinfo.nextyearlen;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "mdaymask", {
        get: function () {
            return this.yearinfo.mdaymask;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Iterinfo.prototype, "nmdaymask", {
        get: function () {
            return this.yearinfo.nmdaymask;
        },
        enumerable: false,
        configurable: true
    });
    Iterinfo.prototype.ydayset = function () {
        return [range(this.yearlen), 0, this.yearlen];
    };
    Iterinfo.prototype.mdayset = function (_, month) {
        var start = this.mrange[month - 1];
        var end = this.mrange[month];
        var set = repeat(null, this.yearlen);
        for (var i = start; i < end; i++)
            set[i] = i;
        return [set, start, end];
    };
    Iterinfo.prototype.wdayset = function (year, month, day) {
        // We need to handle cross-year weeks here.
        var set = repeat(null, this.yearlen + 7);
        var i = toOrdinal(datetime(year, month, day)) - this.yearordinal;
        var start = i;
        for (var j = 0; j < 7; j++) {
            set[i] = i;
            ++i;
            if (this.wdaymask[i] === this.options.wkst)
                break;
        }
        return [set, start, i];
    };
    Iterinfo.prototype.ddayset = function (year, month, day) {
        var set = repeat(null, this.yearlen);
        var i = toOrdinal(datetime(year, month, day)) - this.yearordinal;
        set[i] = i;
        return [set, i, i + 1];
    };
    Iterinfo.prototype.htimeset = function (hour, _, second, millisecond) {
        var _this = this;
        var set = [];
        this.options.byminute.forEach(function (minute) {
            set = set.concat(_this.mtimeset(hour, minute, second, millisecond));
        });
        sort(set);
        return set;
    };
    Iterinfo.prototype.mtimeset = function (hour, minute, _, millisecond) {
        var set = this.options.bysecond.map(function (second) { return new Time(hour, minute, second, millisecond); });
        sort(set);
        return set;
    };
    Iterinfo.prototype.stimeset = function (hour, minute, second, millisecond) {
        return [new Time(hour, minute, second, millisecond)];
    };
    Iterinfo.prototype.getdayset = function (freq) {
        switch (freq) {
            case Frequency.YEARLY:
                return this.ydayset.bind(this);
            case Frequency.MONTHLY:
                return this.mdayset.bind(this);
            case Frequency.WEEKLY:
                return this.wdayset.bind(this);
            case Frequency.DAILY:
                return this.ddayset.bind(this);
            default:
                return this.ddayset.bind(this);
        }
    };
    Iterinfo.prototype.gettimeset = function (freq) {
        switch (freq) {
            case Frequency.HOURLY:
                return this.htimeset.bind(this);
            case Frequency.MINUTELY:
                return this.mtimeset.bind(this);
            case Frequency.SECONDLY:
                return this.stimeset.bind(this);
        }
    };
    return Iterinfo;
}());
/* harmony default export */ const iterinfo = (Iterinfo);

;// CONCATENATED MODULE: ./src/iter/poslist.ts


function buildPoslist(bysetpos, timeset, start, end, ii, dayset) {
    var poslist = [];
    for (var j = 0; j < bysetpos.length; j++) {
        var daypos = void 0;
        var timepos = void 0;
        var pos = bysetpos[j];
        if (pos < 0) {
            daypos = Math.floor(pos / timeset.length);
            timepos = pymod(pos, timeset.length);
        }
        else {
            daypos = Math.floor((pos - 1) / timeset.length);
            timepos = pymod(pos - 1, timeset.length);
        }
        var tmp = [];
        for (var k = start; k < end; k++) {
            var val = dayset[k];
            if (!isPresent(val))
                continue;
            tmp.push(val);
        }
        var i = void 0;
        if (daypos < 0) {
            i = tmp.slice(daypos)[0];
        }
        else {
            i = tmp[daypos];
        }
        var time = timeset[timepos];
        var date = fromOrdinal(ii.yearordinal + i);
        var res = combine(date, time);
        // XXX: can this ever be in the array?
        // - compare the actual date instead?
        if (!includes(poslist, res))
            poslist.push(res);
    }
    sort(poslist);
    return poslist;
}

;// CONCATENATED MODULE: ./src/iter/index.ts









function iter(iterResult, options) {
    var dtstart = options.dtstart, freq = options.freq, interval = options.interval, until = options.until, bysetpos = options.bysetpos;
    var count = options.count;
    if (count === 0 || interval === 0) {
        return emitResult(iterResult);
    }
    var counterDate = DateTime.fromDate(dtstart);
    var ii = new iterinfo(options);
    ii.rebuild(counterDate.year, counterDate.month);
    var timeset = makeTimeset(ii, counterDate, options);
    for (;;) {
        var _a = ii.getdayset(freq)(counterDate.year, counterDate.month, counterDate.day), dayset = _a[0], start = _a[1], end = _a[2];
        var filtered = removeFilteredDays(dayset, start, end, ii, options);
        if (notEmpty(bysetpos)) {
            var poslist = buildPoslist(bysetpos, timeset, start, end, ii, dayset);
            for (var j = 0; j < poslist.length; j++) {
                var res = poslist[j];
                if (until && res > until) {
                    return emitResult(iterResult);
                }
                if (res >= dtstart) {
                    var rezonedDate = rezoneIfNeeded(res, options);
                    if (!iterResult.accept(rezonedDate)) {
                        return emitResult(iterResult);
                    }
                    if (count) {
                        --count;
                        if (!count) {
                            return emitResult(iterResult);
                        }
                    }
                }
            }
        }
        else {
            for (var j = start; j < end; j++) {
                var currentDay = dayset[j];
                if (!isPresent(currentDay)) {
                    continue;
                }
                var date = fromOrdinal(ii.yearordinal + currentDay);
                for (var k = 0; k < timeset.length; k++) {
                    var time = timeset[k];
                    var res = combine(date, time);
                    if (until && res > until) {
                        return emitResult(iterResult);
                    }
                    if (res >= dtstart) {
                        var rezonedDate = rezoneIfNeeded(res, options);
                        if (!iterResult.accept(rezonedDate)) {
                            return emitResult(iterResult);
                        }
                        if (count) {
                            --count;
                            if (!count) {
                                return emitResult(iterResult);
                            }
                        }
                    }
                }
            }
        }
        if (options.interval === 0) {
            return emitResult(iterResult);
        }
        // Handle frequency and interval
        counterDate.add(options, filtered);
        if (counterDate.year > MAXYEAR) {
            return emitResult(iterResult);
        }
        if (!freqIsDailyOrGreater(freq)) {
            timeset = ii.gettimeset(freq)(counterDate.hour, counterDate.minute, counterDate.second, 0);
        }
        ii.rebuild(counterDate.year, counterDate.month);
    }
}
function isFiltered(ii, currentDay, options) {
    var bymonth = options.bymonth, byweekno = options.byweekno, byweekday = options.byweekday, byeaster = options.byeaster, bymonthday = options.bymonthday, bynmonthday = options.bynmonthday, byyearday = options.byyearday;
    return ((notEmpty(bymonth) && !includes(bymonth, ii.mmask[currentDay])) ||
        (notEmpty(byweekno) && !ii.wnomask[currentDay]) ||
        (notEmpty(byweekday) && !includes(byweekday, ii.wdaymask[currentDay])) ||
        (notEmpty(ii.nwdaymask) && !ii.nwdaymask[currentDay]) ||
        (byeaster !== null && !includes(ii.eastermask, currentDay)) ||
        ((notEmpty(bymonthday) || notEmpty(bynmonthday)) &&
            !includes(bymonthday, ii.mdaymask[currentDay]) &&
            !includes(bynmonthday, ii.nmdaymask[currentDay])) ||
        (notEmpty(byyearday) &&
            ((currentDay < ii.yearlen &&
                !includes(byyearday, currentDay + 1) &&
                !includes(byyearday, -ii.yearlen + currentDay)) ||
                (currentDay >= ii.yearlen &&
                    !includes(byyearday, currentDay + 1 - ii.yearlen) &&
                    !includes(byyearday, -ii.nextyearlen + currentDay - ii.yearlen)))));
}
function rezoneIfNeeded(date, options) {
    return new DateWithZone(date, options.tzid).rezonedDate();
}
function emitResult(iterResult) {
    return iterResult.getValue();
}
function removeFilteredDays(dayset, start, end, ii, options) {
    var filtered = false;
    for (var dayCounter = start; dayCounter < end; dayCounter++) {
        var currentDay = dayset[dayCounter];
        filtered = isFiltered(ii, currentDay, options);
        if (filtered)
            dayset[currentDay] = null;
    }
    return filtered;
}
function makeTimeset(ii, counterDate, options) {
    var freq = options.freq, byhour = options.byhour, byminute = options.byminute, bysecond = options.bysecond;
    if (freqIsDailyOrGreater(freq)) {
        return buildTimeset(options);
    }
    if ((freq >= RRule.HOURLY &&
        notEmpty(byhour) &&
        !includes(byhour, counterDate.hour)) ||
        (freq >= RRule.MINUTELY &&
            notEmpty(byminute) &&
            !includes(byminute, counterDate.minute)) ||
        (freq >= RRule.SECONDLY &&
            notEmpty(bysecond) &&
            !includes(bysecond, counterDate.second))) {
        return [];
    }
    return ii.gettimeset(freq)(counterDate.hour, counterDate.minute, counterDate.second, counterDate.millisecond);
}

;// CONCATENATED MODULE: ./src/rrule.ts











// =============================================================================
// RRule
// =============================================================================
var Days = {
    MO: new Weekday(0),
    TU: new Weekday(1),
    WE: new Weekday(2),
    TH: new Weekday(3),
    FR: new Weekday(4),
    SA: new Weekday(5),
    SU: new Weekday(6),
};
var DEFAULT_OPTIONS = {
    freq: Frequency.YEARLY,
    dtstart: null,
    interval: 1,
    wkst: Days.MO,
    count: null,
    until: null,
    tzid: null,
    bysetpos: null,
    bymonth: null,
    bymonthday: null,
    bynmonthday: null,
    byyearday: null,
    byweekno: null,
    byweekday: null,
    bynweekday: null,
    byhour: null,
    byminute: null,
    bysecond: null,
    byeaster: null,
};
var defaultKeys = Object.keys(DEFAULT_OPTIONS);
/**
 *
 * @param {Options?} options - see <http://labix.org/python-dateutil/#head-cf004ee9a75592797e076752b2a889c10f445418>
 * - The only required option is `freq`, one of RRule.YEARLY, RRule.MONTHLY, ...
 * @constructor
 */
var RRule = /** @class */ (function () {
    function RRule(options, noCache) {
        if (options === void 0) { options = {}; }
        if (noCache === void 0) { noCache = false; }
        // RFC string
        this._cache = noCache ? null : new Cache();
        // used by toString()
        this.origOptions = initializeOptions(options);
        var parsedOptions = parseOptions(options).parsedOptions;
        this.options = parsedOptions;
    }
    RRule.parseText = function (text, language) {
        return parseText(text, language);
    };
    RRule.fromText = function (text, language) {
        return fromText(text, language);
    };
    RRule.fromString = function (str) {
        return new RRule(RRule.parseString(str) || undefined);
    };
    RRule.prototype._iter = function (iterResult) {
        return iter(iterResult, this.options);
    };
    RRule.prototype._cacheGet = function (what, args) {
        if (!this._cache)
            return false;
        return this._cache._cacheGet(what, args);
    };
    RRule.prototype._cacheAdd = function (what, value, args) {
        if (!this._cache)
            return;
        return this._cache._cacheAdd(what, value, args);
    };
    /**
     * @param {Function} iterator - optional function that will be called
     * on each date that is added. It can return false
     * to stop the iteration.
     * @return Array containing all recurrences.
     */
    RRule.prototype.all = function (iterator) {
        if (iterator) {
            return this._iter(new callbackiterresult('all', {}, iterator));
        }
        var result = this._cacheGet('all');
        if (result === false) {
            result = this._iter(new iterresult('all', {}));
            this._cacheAdd('all', result);
        }
        return result;
    };
    /**
     * Returns all the occurrences of the rrule between after and before.
     * The inc keyword defines what happens if after and/or before are
     * themselves occurrences. With inc == True, they will be included in the
     * list, if they are found in the recurrence set.
     *
     * @return Array
     */
    RRule.prototype.between = function (after, before, inc, iterator) {
        if (inc === void 0) { inc = false; }
        if (!isValidDate(after) || !isValidDate(before)) {
            throw new Error('Invalid date passed in to RRule.between');
        }
        var args = {
            before: before,
            after: after,
            inc: inc,
        };
        if (iterator) {
            return this._iter(new callbackiterresult('between', args, iterator));
        }
        var result = this._cacheGet('between', args);
        if (result === false) {
            result = this._iter(new iterresult('between', args));
            this._cacheAdd('between', result, args);
        }
        return result;
    };
    /**
     * Returns the last recurrence before the given datetime instance.
     * The inc keyword defines what happens if dt is an occurrence.
     * With inc == True, if dt itself is an occurrence, it will be returned.
     *
     * @return Date or null
     */
    RRule.prototype.before = function (dt, inc) {
        if (inc === void 0) { inc = false; }
        if (!isValidDate(dt)) {
            throw new Error('Invalid date passed in to RRule.before');
        }
        var args = { dt: dt, inc: inc };
        var result = this._cacheGet('before', args);
        if (result === false) {
            result = this._iter(new iterresult('before', args));
            this._cacheAdd('before', result, args);
        }
        return result;
    };
    /**
     * Returns the first recurrence after the given datetime instance.
     * The inc keyword defines what happens if dt is an occurrence.
     * With inc == True, if dt itself is an occurrence, it will be returned.
     *
     * @return Date or null
     */
    RRule.prototype.after = function (dt, inc) {
        if (inc === void 0) { inc = false; }
        if (!isValidDate(dt)) {
            throw new Error('Invalid date passed in to RRule.after');
        }
        var args = { dt: dt, inc: inc };
        var result = this._cacheGet('after', args);
        if (result === false) {
            result = this._iter(new iterresult('after', args));
            this._cacheAdd('after', result, args);
        }
        return result;
    };
    /**
     * Returns the number of recurrences in this set. It will have go trough
     * the whole recurrence, if this hasn't been done before.
     */
    RRule.prototype.count = function () {
        return this.all().length;
    };
    /**
     * Converts the rrule into its string representation
     *
     * @see <http://www.ietf.org/rfc/rfc2445.txt>
     * @return String
     */
    RRule.prototype.toString = function () {
        return optionsToString(this.origOptions);
    };
    /**
     * Will convert all rules described in nlp:ToText
     * to text.
     */
    RRule.prototype.toText = function (gettext, language, dateFormatter) {
        return toText(this, gettext, language, dateFormatter);
    };
    RRule.prototype.isFullyConvertibleToText = function () {
        return isFullyConvertible(this);
    };
    /**
     * @return a RRule instance with the same freq and options
     * as this one (cache is not cloned)
     */
    RRule.prototype.clone = function () {
        return new RRule(this.origOptions);
    };
    // RRule class 'constants'
    RRule.FREQUENCIES = [
        'YEARLY',
        'MONTHLY',
        'WEEKLY',
        'DAILY',
        'HOURLY',
        'MINUTELY',
        'SECONDLY',
    ];
    RRule.YEARLY = Frequency.YEARLY;
    RRule.MONTHLY = Frequency.MONTHLY;
    RRule.WEEKLY = Frequency.WEEKLY;
    RRule.DAILY = Frequency.DAILY;
    RRule.HOURLY = Frequency.HOURLY;
    RRule.MINUTELY = Frequency.MINUTELY;
    RRule.SECONDLY = Frequency.SECONDLY;
    RRule.MO = Days.MO;
    RRule.TU = Days.TU;
    RRule.WE = Days.WE;
    RRule.TH = Days.TH;
    RRule.FR = Days.FR;
    RRule.SA = Days.SA;
    RRule.SU = Days.SU;
    RRule.parseString = parseString;
    RRule.optionsToString = optionsToString;
    return RRule;
}());


;// CONCATENATED MODULE: ./src/iterset.ts



function iterSet(iterResult, _rrule, _exrule, _rdate, _exdate, tzid) {
    var _exdateHash = {};
    var _accept = iterResult.accept;
    function evalExdate(after, before) {
        _exrule.forEach(function (rrule) {
            rrule.between(after, before, true).forEach(function (date) {
                _exdateHash[Number(date)] = true;
            });
        });
    }
    _exdate.forEach(function (date) {
        var zonedDate = new DateWithZone(date, tzid).rezonedDate();
        _exdateHash[Number(zonedDate)] = true;
    });
    iterResult.accept = function (date) {
        var dt = Number(date);
        if (isNaN(dt))
            return _accept.call(this, date);
        if (!_exdateHash[dt]) {
            evalExdate(new Date(dt - 1), new Date(dt + 1));
            if (!_exdateHash[dt]) {
                _exdateHash[dt] = true;
                return _accept.call(this, date);
            }
        }
        return true;
    };
    if (iterResult.method === 'between') {
        evalExdate(iterResult.args.after, iterResult.args.before);
        iterResult.accept = function (date) {
            var dt = Number(date);
            if (!_exdateHash[dt]) {
                _exdateHash[dt] = true;
                return _accept.call(this, date);
            }
            return true;
        };
    }
    for (var i = 0; i < _rdate.length; i++) {
        var zonedDate = new DateWithZone(_rdate[i], tzid).rezonedDate();
        if (!iterResult.accept(new Date(zonedDate.getTime())))
            break;
    }
    _rrule.forEach(function (rrule) {
        iter(iterResult, rrule.options);
    });
    var res = iterResult._result;
    sort(res);
    switch (iterResult.method) {
        case 'all':
        case 'between':
            return res;
        case 'before':
            return ((res.length && res[res.length - 1]) || null);
        case 'after':
        default:
            return ((res.length && res[0]) || null);
    }
}

;// CONCATENATED MODULE: ./src/rrulestr.ts






/**
 * RRuleStr
 * To parse a set of rrule strings
 */
var rrulestr_DEFAULT_OPTIONS = {
    dtstart: null,
    cache: false,
    unfold: false,
    forceset: false,
    compatible: false,
    tzid: null,
};
function parseInput(s, options) {
    var rrulevals = [];
    var rdatevals = [];
    var exrulevals = [];
    var exdatevals = [];
    var parsedDtstart = parseDtstart(s);
    var dtstart = parsedDtstart.dtstart;
    var tzid = parsedDtstart.tzid;
    var lines = splitIntoLines(s, options.unfold);
    lines.forEach(function (line) {
        var _a;
        if (!line)
            return;
        var _b = breakDownLine(line), name = _b.name, parms = _b.parms, value = _b.value;
        switch (name.toUpperCase()) {
            case 'RRULE':
                if (parms.length) {
                    throw new Error("unsupported RRULE parm: ".concat(parms.join(',')));
                }
                rrulevals.push(parseString(line));
                break;
            case 'RDATE':
                var _c = (_a = /RDATE(?:;TZID=([^:=]+))?/i.exec(line)) !== null && _a !== void 0 ? _a : [], rdateTzid = _c[1];
                if (rdateTzid && !tzid) {
                    tzid = rdateTzid;
                }
                rdatevals = rdatevals.concat(parseRDate(value, parms));
                break;
            case 'EXRULE':
                if (parms.length) {
                    throw new Error("unsupported EXRULE parm: ".concat(parms.join(',')));
                }
                exrulevals.push(parseString(value));
                break;
            case 'EXDATE':
                exdatevals = exdatevals.concat(parseRDate(value, parms));
                break;
            case 'DTSTART':
                break;
            default:
                throw new Error('unsupported property: ' + name);
        }
    });
    return {
        dtstart: dtstart,
        tzid: tzid,
        rrulevals: rrulevals,
        rdatevals: rdatevals,
        exrulevals: exrulevals,
        exdatevals: exdatevals,
    };
}
function buildRule(s, options) {
    var _a = parseInput(s, options), rrulevals = _a.rrulevals, rdatevals = _a.rdatevals, exrulevals = _a.exrulevals, exdatevals = _a.exdatevals, dtstart = _a.dtstart, tzid = _a.tzid;
    var noCache = options.cache === false;
    if (options.compatible) {
        options.forceset = true;
        options.unfold = true;
    }
    if (options.forceset ||
        rrulevals.length > 1 ||
        rdatevals.length ||
        exrulevals.length ||
        exdatevals.length) {
        var rset_1 = new RRuleSet(noCache);
        rset_1.dtstart(dtstart);
        rset_1.tzid(tzid || undefined);
        rrulevals.forEach(function (val) {
            rset_1.rrule(new RRule(groomRruleOptions(val, dtstart, tzid), noCache));
        });
        rdatevals.forEach(function (date) {
            rset_1.rdate(date);
        });
        exrulevals.forEach(function (val) {
            rset_1.exrule(new RRule(groomRruleOptions(val, dtstart, tzid), noCache));
        });
        exdatevals.forEach(function (date) {
            rset_1.exdate(date);
        });
        if (options.compatible && options.dtstart)
            rset_1.rdate(dtstart);
        return rset_1;
    }
    var val = rrulevals[0] || {};
    return new RRule(groomRruleOptions(val, val.dtstart || options.dtstart || dtstart, val.tzid || options.tzid || tzid), noCache);
}
function rrulestr(s, options) {
    if (options === void 0) { options = {}; }
    return buildRule(s, rrulestr_initializeOptions(options));
}
function groomRruleOptions(val, dtstart, tzid) {
    return __assign(__assign({}, val), { dtstart: dtstart, tzid: tzid });
}
function rrulestr_initializeOptions(options) {
    var invalid = [];
    var keys = Object.keys(options);
    var defaultKeys = Object.keys(rrulestr_DEFAULT_OPTIONS);
    keys.forEach(function (key) {
        if (!includes(defaultKeys, key))
            invalid.push(key);
    });
    if (invalid.length) {
        throw new Error('Invalid options: ' + invalid.join(', '));
    }
    return __assign(__assign({}, rrulestr_DEFAULT_OPTIONS), options);
}
function extractName(line) {
    if (line.indexOf(':') === -1) {
        return {
            name: 'RRULE',
            value: line,
        };
    }
    var _a = split(line, ':', 1), name = _a[0], value = _a[1];
    return {
        name: name,
        value: value,
    };
}
function breakDownLine(line) {
    var _a = extractName(line), name = _a.name, value = _a.value;
    var parms = name.split(';');
    if (!parms)
        throw new Error('empty property name');
    return {
        name: parms[0].toUpperCase(),
        parms: parms.slice(1),
        value: value,
    };
}
function splitIntoLines(s, unfold) {
    if (unfold === void 0) { unfold = false; }
    s = s && s.trim();
    if (!s)
        throw new Error('Invalid empty string');
    // More info about 'unfold' option
    // Go head to http://www.ietf.org/rfc/rfc2445.txt
    if (!unfold) {
        return s.split(/\s/);
    }
    var lines = s.split('\n');
    var i = 0;
    while (i < lines.length) {
        // TODO
        var line = (lines[i] = lines[i].replace(/\s+$/g, ''));
        if (!line) {
            lines.splice(i, 1);
        }
        else if (i > 0 && line[0] === ' ') {
            lines[i - 1] += line.slice(1);
            lines.splice(i, 1);
        }
        else {
            i += 1;
        }
    }
    return lines;
}
function validateDateParm(parms) {
    parms.forEach(function (parm) {
        if (!/(VALUE=DATE(-TIME)?)|(TZID=)/.test(parm)) {
            throw new Error('unsupported RDATE/EXDATE parm: ' + parm);
        }
    });
}
function parseRDate(rdateval, parms) {
    validateDateParm(parms);
    return rdateval.split(',').map(function (datestr) { return untilStringToDate(datestr); });
}

;// CONCATENATED MODULE: ./src/rruleset.ts







function createGetterSetter(fieldName) {
    var _this = this;
    return function (field) {
        if (field !== undefined) {
            _this["_".concat(fieldName)] = field;
        }
        if (_this["_".concat(fieldName)] !== undefined) {
            return _this["_".concat(fieldName)];
        }
        for (var i = 0; i < _this._rrule.length; i++) {
            var field_1 = _this._rrule[i].origOptions[fieldName];
            if (field_1) {
                return field_1;
            }
        }
    };
}
var RRuleSet = /** @class */ (function (_super) {
    __extends(RRuleSet, _super);
    /**
     *
     * @param {Boolean?} noCache
     * The same stratagy as RRule on cache, default to false
     * @constructor
     */
    function RRuleSet(noCache) {
        if (noCache === void 0) { noCache = false; }
        var _this = _super.call(this, {}, noCache) || this;
        _this.dtstart = createGetterSetter.apply(_this, ['dtstart']);
        _this.tzid = createGetterSetter.apply(_this, ['tzid']);
        _this._rrule = [];
        _this._rdate = [];
        _this._exrule = [];
        _this._exdate = [];
        return _this;
    }
    RRuleSet.prototype._iter = function (iterResult) {
        return iterSet(iterResult, this._rrule, this._exrule, this._rdate, this._exdate, this.tzid());
    };
    /**
     * Adds an RRule to the set
     *
     * @param {RRule}
     */
    RRuleSet.prototype.rrule = function (rrule) {
        _addRule(rrule, this._rrule);
    };
    /**
     * Adds an EXRULE to the set
     *
     * @param {RRule}
     */
    RRuleSet.prototype.exrule = function (rrule) {
        _addRule(rrule, this._exrule);
    };
    /**
     * Adds an RDate to the set
     *
     * @param {Date}
     */
    RRuleSet.prototype.rdate = function (date) {
        _addDate(date, this._rdate);
    };
    /**
     * Adds an EXDATE to the set
     *
     * @param {Date}
     */
    RRuleSet.prototype.exdate = function (date) {
        _addDate(date, this._exdate);
    };
    /**
     * Get list of included rrules in this recurrence set.
     *
     * @return List of rrules
     */
    RRuleSet.prototype.rrules = function () {
        return this._rrule.map(function (e) { return rrulestr(e.toString()); });
    };
    /**
     * Get list of excluded rrules in this recurrence set.
     *
     * @return List of exrules
     */
    RRuleSet.prototype.exrules = function () {
        return this._exrule.map(function (e) { return rrulestr(e.toString()); });
    };
    /**
     * Get list of included datetimes in this recurrence set.
     *
     * @return List of rdates
     */
    RRuleSet.prototype.rdates = function () {
        return this._rdate.map(function (e) { return new Date(e.getTime()); });
    };
    /**
     * Get list of included datetimes in this recurrence set.
     *
     * @return List of exdates
     */
    RRuleSet.prototype.exdates = function () {
        return this._exdate.map(function (e) { return new Date(e.getTime()); });
    };
    RRuleSet.prototype.valueOf = function () {
        var result = [];
        if (!this._rrule.length && this._dtstart) {
            result = result.concat(optionsToString({ dtstart: this._dtstart }));
        }
        this._rrule.forEach(function (rrule) {
            result = result.concat(rrule.toString().split('\n'));
        });
        this._exrule.forEach(function (exrule) {
            result = result.concat(exrule
                .toString()
                .split('\n')
                .map(function (line) { return line.replace(/^RRULE:/, 'EXRULE:'); })
                .filter(function (line) { return !/^DTSTART/.test(line); }));
        });
        if (this._rdate.length) {
            result.push(rdatesToString('RDATE', this._rdate, this.tzid()));
        }
        if (this._exdate.length) {
            result.push(rdatesToString('EXDATE', this._exdate, this.tzid()));
        }
        return result;
    };
    /**
     * to generate recurrence field such as:
     * DTSTART:19970902T010000Z
     * RRULE:FREQ=YEARLY;COUNT=2;BYDAY=TU
     * RRULE:FREQ=YEARLY;COUNT=1;BYDAY=TH
     */
    RRuleSet.prototype.toString = function () {
        return this.valueOf().join('\n');
    };
    /**
     * Create a new RRuleSet Object completely base on current instance
     */
    RRuleSet.prototype.clone = function () {
        var rrs = new RRuleSet(!!this._cache);
        this._rrule.forEach(function (rule) { return rrs.rrule(rule.clone()); });
        this._exrule.forEach(function (rule) { return rrs.exrule(rule.clone()); });
        this._rdate.forEach(function (date) { return rrs.rdate(new Date(date.getTime())); });
        this._exdate.forEach(function (date) { return rrs.exdate(new Date(date.getTime())); });
        return rrs;
    };
    return RRuleSet;
}(RRule));

function _addRule(rrule, collection) {
    if (!(rrule instanceof RRule)) {
        throw new TypeError(String(rrule) + ' is not RRule instance');
    }
    if (!includes(collection.map(String), String(rrule))) {
        collection.push(rrule);
    }
}
function _addDate(date, collection) {
    if (!(date instanceof Date)) {
        throw new TypeError(String(date) + ' is not Date instance');
    }
    if (!includes(collection.map(Number), Number(date))) {
        collection.push(date);
        sort(collection);
    }
}
function rdatesToString(param, rdates, tzid) {
    var isUTC = !tzid || tzid.toUpperCase() === 'UTC';
    var header = isUTC ? "".concat(param, ":") : "".concat(param, ";TZID=").concat(tzid, ":");
    var dateString = rdates
        .map(function (rdate) { return timeToUntilString(rdate.valueOf(), isUTC); })
        .join(',');
    return "".concat(header).concat(dateString);
}

;// CONCATENATED MODULE: ./src/index.ts
/* !
 * rrule.js - Library for working with recurrence rules for calendar dates.
 * https://github.com/jakubroztocil/rrule
 *
 * Copyright 2010, Jakub Roztocil and Lars Schoning
 * Licenced under the BSD licence.
 * https://github.com/jakubroztocil/rrule/blob/master/LICENCE
 *
 * Based on:
 * python-dateutil - Extensions to the standard Python datetime module.
 * Copyright (c) 2003-2011 - Gustavo Niemeyer <gustavo@niemeyer.net>
 * Copyright (c) 2012 - Tomi Pieviläinen <tomi.pievilainen@iki.fi>
 * https://github.com/jakubroztocil/rrule/blob/master/LICENCE
 *
 */







/******/ 	return __webpack_exports__;
/******/ })()
;
});

return module.exports;
})();

// ---- In the worker -----------------------------------------------------------------------------------------------------
// Last, because it needs everything above.
if (workerData?.calendar === "read" && parentPort) {
  let said;
  try { said = readCalendar(workerData.bytes, workerData.options); } catch (error) { said = { code: error instanceof Problem ? error.code : "strange" }; }
  parentPort.postMessage(said);
}
