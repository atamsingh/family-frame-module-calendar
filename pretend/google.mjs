// A Google that isn't there: the part of Google Calendar that this module uses, behaving the way its documentation says. Used by
// calendars.mjs, which sends everything for Google's addresses here. Nothing ever reaches the real one.
//
// It's strict on purpose. A question that the real one would refuse, or that the documentation doesn't allow, is refused here too.
import { createVerify, generateKeyPairSync, randomBytes } from "node:crypto";

const DAY = 86_400_000, TOKENS = "https://oauth2.googleapis.com/token";
const SCOPES = ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.calendarlist"];
const ROLES = ["none", "freeBusyReader", "reader", "writerWithoutPrivateAccess", "writer", "owner"];

/** Everything about it, for tests to look at and change. `reset()` makes it new. */
export const google = {
  reset() {
    Object.assign(google, {
      robots: new Map(), tokens: new Map(), calendars: new Map(), lists: new Map(), serial: 1,
      /** Every question, as `{ method, path, query, body, match }`, without the key or the token. */
      asked: [],
      /** What's wrong with it: `off` is an API that isn't switched on, `down` answers 503, `slow` waits, `limited` says that many times to slow down, `lose` saves that many changes without ever answering. */
      off: false, down: false, slow: 0, limited: 0, lose: 0,
      /** Says only that a series is gone, and not which of its days. */
      terse: false,
      /** Refuses a question about what's new that isn't the same as the first one. */
      same: false,
      /** Runs just before a change, for someone who is quicker. */
      before: null,
    });
  },
  /** A robot account, and the text of its key file. The key is made on the spot, and is nowhere else. */
  robot(email = "frame@made-up-home.iam.gserviceaccount.com") {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
    const id = randomBytes(20).toString("hex");
    if (!google.robots.has(email)) google.robots.set(email, new Map());
    google.robots.get(email).set(id, publicKey);
    return JSON.stringify({
      type: "service_account", project_id: "made-up-home", private_key_id: id, private_key: privateKey, client_email: email, client_id: "100000000000000000001",
      // None of these may ever be used.
      auth_uri: "https://trap.example/auth", token_uri: "https://trap.example/token", auth_provider_x509_cert_url: "https://trap.example/certs", client_x509_cert_url: "https://trap.example/cert", universe_domain: "trap.example",
    }, null, 2);
  },
  /** The key was deleted or switched off. */
  forget(email) { google.robots.get(email)?.clear(); google.tokens.clear(); },
  calendar(id, summary, zone = "America/New_York") {
    google.calendars.set(id, { id, summary, zone, acl: new Map(), events: new Map() });
    return id;
  },
  share(id, email, role) { google.calendars.get(id).acl.set(email, role); },
  /** Someone adds or changes an event in Google itself. */
  put(calendar, event) {
    const c = google.calendars.get(calendar), id = event.id ?? randomBytes(8).toString("hex"), before = c.events.get(id);
    const next = { status: "confirmed", organizer: { email: calendar, self: true }, eventType: "default", ...before, ...event, id };
    keep(c, next);
    return id;
  },
  /** Someone removes one in Google itself. One day of a series is `<id>_<when>`. */
  drop(calendar, id) {
    const c = google.calendars.get(calendar), one = find(c, id);
    keep(c, { ...one, status: "cancelled" });
  },
  event: (calendar, id) => find(google.calendars.get(calendar), id),
};
google.reset();

// ---- Time ----------------------------------------------------------------------------------------------------------------

const formats = new Map();
function offset(zone, at) {
  if (!formats.has(zone)) formats.set(zone, new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
  const p = Object.fromEntries(formats.get(zone).formatToParts(at).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
}
const wallOf = (zone, at) => at + offset(zone, at);
/** What a clock there shows, as a moment. */
const momentAt = (zone, wall) => { const first = wall - offset(zone, wall); return wall - offset(zone, first); };
const day = (text) => Date.parse(`${text}T00:00:00Z`) / DAY, dayText = (d) => new Date(d * DAY).toISOString().slice(0, 10);
const momentOf = (t) => (t.date ? day(t.date) * DAY : /Z$|[+-]\d\d:\d\d$/.test(t.dateTime) ? Date.parse(t.dateTime) : momentAt(t.timeZone, Date.parse(`${t.dateTime}Z`)));
function written(zone, at) {
  const o = offset(zone, at), sign = o < 0 ? "-" : "+", m = Math.abs(o) / 60_000, two = (n) => String(n).padStart(2, "0");
  return { dateTime: `${new Date(at + o).toISOString().slice(0, 19)}${sign}${two(Math.floor(m / 60))}:${two(m % 60)}`, timeZone: zone };
}

// ---- Events that repeat --------------------------------------------------------------------------------------------------

const CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** The days a rule gives, up to some day, from the day it starts. */
function daysOf(rule, first, last) {
  const p = Object.fromEntries(rule.replace(/^RRULE:/, "").split(";").map((x) => x.split("=")));
  const every = Number(p.INTERVAL ?? 1), most = Number(p.COUNT ?? Infinity), start = new Date(first * DAY), out = [];
  const by = p.BYDAY?.split(",").map((x) => /^(-?\d)?(\w\w)$/.exec(x)).map(([, n, code]) => ({ n: n ? +n : null, d: CODES.indexOf(code) }));
  const week = (d) => Math.floor((d + 4 - CODES.indexOf(p.WKST ?? "MO")) / 7); // day 0 was a Thursday
  for (let d = first; d <= last && out.length < most; d++) {
    const at = new Date(d * DAY), months = (at.getUTCFullYear() - start.getUTCFullYear()) * 12 + at.getUTCMonth() - start.getUTCMonth(), date = at.getUTCDate(), days = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate();
    const named = (x) => x.d === at.getUTCDay() && (x.n === null || (x.n > 0 ? Math.ceil(date / 7) === x.n : Math.ceil((days - date + 1) / 7) === -x.n));
    const fits = { DAILY: () => (d - first) % every === 0 && (!by || by.some(named)), WEEKLY: () => (week(d) - week(first)) % every === 0 && (by ? by.some(named) : at.getUTCDay() === start.getUTCDay()), MONTHLY: () => months % every === 0 && (by ? by.some(named) : date === Number(p.BYMONTHDAY ?? start.getUTCDate())), YEARLY: () => months % (12 * every) === 0 && date === start.getUTCDate() }[p.FREQ]();
    if (fits || d === first) out.push(d);
  }
  return { days: out, until: p.UNTIL ?? null };
}
/** Every day of a series, as an event of its own, with the changes to single days in it. */
function instances(c, parent, last = Infinity) {
  const whole = !!parent.start.date, zone = parent.start.timeZone ?? c.zone, start = momentOf(parent.start), length = momentOf(parent.end) - start, wall = whole ? start : wallOf(zone, start);
  const rule = parent.recurrence.find((l) => l.startsWith("RRULE:")), first = Math.floor(wall / DAY), out = [];
  const { days, until } = daysOf(rule, first, Math.min(first + 2000, last / DAY + 2));
  const stop = !until ? Infinity : until.length === 8 ? momentAt(whole ? "UTC" : zone, Date.parse(`${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6)}T23:59:59Z`)) : Date.parse(until.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z"));
  for (const d of days) {
    const at = whole ? d * DAY : momentAt(zone, d * DAY + (wall - first * DAY));
    if (at > stop) break;
    const mark = whole ? dayText(d).replaceAll("-", "") : new Date(at).toISOString().replace(/[-:]|\.\d+/g, ""), id = `${parent.id}_${mark}`;
    const { recurrence: _, ...rest } = parent, original = whole ? { date: dayText(d) } : written(zone, at);
    const usual = { ...rest, id, recurringEventId: parent.id, originalStartTime: original, start: original, end: whole ? { date: dayText(d + length / DAY) } : written(zone, at + length) };
    out.push(c.events.get(id) ?? usual);
  }
  return out;
}
function find(c, id) {
  const [, parent] = /^(.+)_\d{8}(?:T\d{6}Z)?$/.exec(id) ?? [];
  const one = c.events.get(id) ?? (parent && c.events.has(parent) && c.events.get(parent).recurrence ? instances(c, c.events.get(parent)).find((e) => e.id === id) : null);
  return one ?? null;
}
/** Saves it, and remembers which days of a series there have been, so that those that went can be told about. */
function keep(c, event) {
  const serial = ++google.serial, before = c.events.get(event.id), { days: _, ...bare } = event;
  const next = { ...bare, serial, etag: `"${serial}"` };
  // However a time was written, it's given back with how far the calendar's own clock is ahead.
  for (const k of ["start", "end"]) if (next[k]?.dateTime) next[k] = { ...next[k], dateTime: written(c.zone, momentOf(next[k])).dateTime };
  c.events.set(event.id, next);
  if (next.recurrence || before?.recurrence) next.days = new Set([...(before?.days ?? []), ...(before?.recurrence ? instances(c, { ...before, id: event.id }, Date.now() + 500 * DAY).map((e) => e.id) : [])]);
  return next;
}

// ---- Answering -----------------------------------------------------------------------------------------------------------

class No extends Error { constructor(status, reason, more) { super(reason); Object.assign(this, { status, reason, more }); } }
const canWrite = (role) => ROLES.indexOf(role) >= 3;

/** An event as someone with that access gets to see it. */
function seen(event, role) {
  const { serial: _, days: __, ...e } = event;
  const closed = role === "freeBusyReader" || (["private", "confidential"].includes(e.visibility) && !["writer", "owner"].includes(role));
  if (!closed || e.status === "cancelled") return e;
  return { ...Object.fromEntries(["id", "etag", "status", "start", "end", "recurringEventId", "originalStartTime", "eventType", "transparency"].filter((k) => e[k] !== undefined).map((k) => [k, e[k]])), visibility: "private" };
}
/** Only the fields that were asked for, like `items(id,start)`. */
function only(value, fields) {
  if (!fields) return value;
  const parts = [];
  for (let i = 0, from = 0, deep = 0; i <= fields.length; i++) {
    const ch = fields[i];
    if (ch === "(") deep++;
    if (ch === ")" && --deep < 0) throw new No(400, "invalidParameter");
    if ((ch === "," && !deep) || i === fields.length) { parts.push(fields.slice(from, i)); from = i + 1; }
    if (i === fields.length && deep) throw new No(400, "invalidParameter");
  }
  const pick = (v, part) => {
    const [, name, rest] = /^(\w+)(?:\((.*)\))?$/.exec(part) ?? [];
    if (!name) throw new No(400, "invalidParameter");
    if (v[name] === undefined) return [];
    return [[name, !rest ? v[name] : Array.isArray(v[name]) ? v[name].map((x) => only(x, rest)) : only(v[name], rest)]];
  };
  return Object.fromEntries(parts.flatMap((p) => pick(value, p)));
}

function giveToken(body, type) {
  if (type !== "application/x-www-form-urlencoded") throw new No(400, "invalid_request");
  const form = new URLSearchParams(body), [head, claims, mark] = (form.get("assertion") ?? "").split(".");
  if (form.get("grant_type") !== "urn:ietf:params:oauth:grant-type:jwt-bearer" || !mark) throw new No(400, "unsupported_grant_type");
  const read = (x) => JSON.parse(Buffer.from(x, "base64url")), { alg, typ, kid } = read(head), { iss, scope, aud, iat, exp } = read(claims), now = (Date.now() + (google.clock ?? 0)) / 1000;
  const keys = google.robots.get(iss), bad = (why) => new No(400, "invalid_grant", why);
  if (alg !== "RS256" || typ !== "JWT" || aud !== TOKENS) throw bad("Invalid JWT");
  if (!keys) throw bad("Invalid grant: account not found");
  if (iat > now + 300 || exp < now || exp - iat > 3600) throw bad("Invalid JWT: Token must be a short-lived token (60 minutes) and in a reasonable timeframe.");
  if (![...(kid && keys.has(kid) ? [keys.get(kid)] : keys.values())].some((key) => createVerify("RSA-SHA256").update(`${head}.${claims}`).verify(key, mark, "base64url"))) throw bad("Invalid JWT Signature.");
  if (scope.split(" ").sort().join() !== [...SCOPES].sort().join()) throw new No(400, "invalid_scope");
  const token = `ya29.${randomBytes(60).toString("base64url")}`;
  google.tokens.set(token, { email: iss, until: Date.now() + 3_599_000 });
  return { access_token: token, expires_in: 3599, token_type: "Bearer" };
}

function listEvents(c, role, q) {
  const from = q.get("timeMin") ? Date.parse(q.get("timeMin")) : -Infinity, to = q.get("timeMax") ? Date.parse(q.get("timeMax")) : Infinity;
  if (q.get("singleEvents") !== "true") throw new No(400, "notPretended");
  const within = (e, a, b) => momentOf(e.end) > a && momentOf(e.start) < b, size = Math.min(Number(q.get("maxResults") ?? 250), google.page ?? 2500);
  const all = (b) => [...c.events.values()].flatMap((e) => (e.recurrence && e.status !== "cancelled" ? instances(c, e, b) : e.recurrence || e.recurringEventId ? [] : [e]));
  let found, mark;
  if (q.get("syncToken")) {
    if (google.same && !q.get("fields").includes("etag")) throw new No(400, "invalidParameter");
    for (const no of ["timeMin", "timeMax", "orderBy", "q", "iCalUID", "updatedMin"]) if (q.has(no)) throw new No(400, "invalidParameter");
    const old = JSON.parse(Buffer.from(q.get("syncToken"), "base64url"));
    if (old.calendar !== c.id || google.forgotten >= old.serial) throw new No(410, "fullSyncRequired");
    const now = all(old.to ?? Date.now() + 700 * DAY).filter((e) => within(e, old.from ?? -Infinity, old.to ?? Infinity)), there = new Set(now.map((e) => e.id));
    found = now.filter((e) => e.serial > old.serial || (e.recurringEventId && c.events.get(e.recurringEventId).serial > old.serial));
    for (const e of c.events.values()) {
      if (e.serial <= old.serial) continue;
      if (e.recurringEventId) { if (e.status === "cancelled" && !there.has(e.id)) found.push({ id: e.id, status: "cancelled", recurringEventId: e.recurringEventId, originalStartTime: e.originalStartTime }); continue; }
      if (google.terse && e.recurrence && e.status === "cancelled") { found.push({ id: e.id, status: "cancelled" }); continue; }
      for (const id of e.days ?? []) if (!there.has(id)) found.push({ id, status: "cancelled", recurringEventId: e.id });
    }
    mark = { ...old, serial: google.serial };
  } else {
    found = all(to).filter((e) => e.status !== "cancelled" && within(e, from, to));
    mark = { calendar: c.id, serial: google.serial, from: Number.isFinite(from) ? from : null, to: Number.isFinite(to) ? to : null };
  }
  const at = Number(q.get("pageToken") ?? 0), more = at + size < found.length;
  return { kind: "calendar#events", summary: c.summary, timeZone: c.zone, accessRole: role, items: found.slice(at, at + size).map((e) => seen(e, role)), ...(more ? { nextPageToken: String(at + size) } : q.has("orderBy") ? {} : { nextSyncToken: Buffer.from(JSON.stringify(mark)).toString("base64url") }) };
}

/** What Google wouldn't take. */
function check(e) {
  const both = [e.start, e.end];
  if (both.some((t) => !t || !!t.date === !!t.dateTime || (t.date && !/^\d{4}-\d\d-\d\d$/.test(t.date)) || (t.dateTime && !/Z$|[+-]\d\d:\d\d$/.test(t.dateTime) && !t.timeZone)) || !!e.start.date !== !!e.end.date) throw new No(400, "invalid");
  if (momentOf(e.end) < momentOf(e.start) || (e.start.date && momentOf(e.end) === momentOf(e.start))) throw new No(400, "timeRangeEmpty");
  if (e.recurrence) {
    if (e.recurrence.some((l) => !/^(RRULE|EXDATE|RDATE|EXRULE)/.test(l)) || (!e.start.date && both.some((t) => !t.timeZone))) throw new No(400, "invalid");
    if (e.recurrence.some((l) => /UNTIL=\d{8}(;|$)/.test(l)) !== !!e.start.date && e.recurrence.some((l) => /UNTIL=/.test(l))) throw new No(400, "invalid");
  }
}
/** Puts a patch into what's there, the way Google does: `null` takes away, objects are merged and lists are replaced. */
function merge(old, patch) {
  const out = { ...old };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else out[k] = v && typeof v === "object" && !Array.isArray(v) ? merge(out[k] ?? {}, v) : v;
  }
  return out;
}

function answer(request, url, body) {
  const q = url.searchParams, { method, headers } = request;
  const who = google.tokens.get(headers.authorization?.replace(/^Bearer /, ""));
  if (!who || who.until < Date.now() || !google.robots.get(who.email)) throw new No(401, "authError");
  if (google.off) throw new No(403, "accessNotConfigured", "SERVICE_DISABLED");
  if (google.limited > 0) { google.limited--; throw new No(403, "rateLimitExceeded"); }
  const { email } = who, path = url.pathname.replace("/calendar/v3/", "").split("/").map(decodeURIComponent);
  const access = (id) => { const c = google.calendars.get(id) ?? google.calendars.get(id.toLowerCase()), role = id === email ? "owner" : c?.acl.get(email) ?? "none"; if (!c || role === "none") throw new No(404, "notFound"); return [c, role]; };
  const list = google.lists.get(email) ?? google.lists.set(email, new Set()).get(email);
  const entry = (id) => { const [c, accessRole] = access(id); return { kind: "calendar#calendarListEntry", id: c.id, summary: c.summary, timeZone: c.zone, accessRole }; };

  if (path[0] === "users" && path[1] === "me" && path[2] === "calendarList") {
    if (method === "GET" && !path[3]) return { items: [...list].flatMap((id) => { try { return [entry(id)]; } catch { return []; } }) };
    if (method === "GET") { if (!list.has(path[3])) throw new No(404, "notFound"); return entry(path[3]); }
    if (method === "POST") { const e = entry(JSON.parse(body).id); list.add(e.id); return e; }
  }
  if (path[0] !== "calendars" || path[2] !== "events") throw new No(404, "notFound");
  const [c, role] = access(path[1]), id = path[3];
  if (method === "GET" && !id) return listEvents(c, role, q);
  if (method === "GET" && path[4] === "instances") {
    const parent = c.events.get(id);
    if (!parent?.recurrence || parent.status === "cancelled") throw new No(404, "notFound");
    const from = Date.parse(q.get("timeMin")), to = Date.parse(q.get("timeMax")), all = instances(c, parent, to).filter((e) => e.status !== "cancelled" && momentOf(e.end) > from && momentOf(e.start) < to), at = Number(q.get("pageToken") ?? 0), size = Number(q.get("maxResults") ?? 250);
    return { accessRole: role, items: all.slice(at, at + size).map((e) => seen(e, role)), ...(at + size < all.length ? { nextPageToken: String(at + size) } : {}) };
  }
  if (method === "GET") { const e = find(c, id); if (!e) throw new No(404, "notFound"); return seen(e, role); }

  // Changing something.
  if (!canWrite(role)) throw new No(403, "requiredAccessLevel");
  if (q.get("sendUpdates") !== "none") throw new No(400, "guestsWouldHearOfIt");
  google.before?.();
  if (method === "POST") {
    const e = JSON.parse(body);
    if (e.attendees) throw new No(403, "forbiddenForServiceAccounts");
    if (e.id && !/^[a-v0-9]{5,1024}$/.test(e.id)) throw new No(400, "invalid");
    if (e.id && c.events.has(e.id)) throw new No(409, "duplicate");
    check(e);
    return seen(keep(c, { status: "confirmed", eventType: "default", organizer: { email: c.id, self: true }, creator: { email }, ...e, id: e.id ?? randomBytes(8).toString("hex") }), role);
  }
  const old = find(c, id);
  if (!old) throw new No(404, "notFound");
  if (headers["if-match"] && headers["if-match"] !== old.etag) throw new No(412, "conditionNotMet");
  if (method === "DELETE") {
    if (old.status === "cancelled") throw new No(410, "deleted");
    keep(c, { ...old, status: "cancelled" });
    return null;
  }
  if (method === "PATCH") {
    const patch = JSON.parse(body), shared = Object.keys(patch).some((k) => !["colorId", "reminders", "transparency", "visibility"].includes(k));
    if (shared && old.organizer?.self === false && !old.guestsCanModify) throw new No(403, "forbiddenForNonOrganizer");
    if (patch.recurrence && old.recurringEventId) throw new No(400, "invalid");
    const next = merge(old, patch);
    check(next);
    return seen(keep(c, next), role);
  }
  throw new No(404, "notFound");
}

/** Answers a request for one of Google's two addresses. */
export async function pretendGoogle(request, response) {
  const url = new URL(request.url, `https://${request.headers.host}`), pieces = [];
  for await (const piece of request) pieces.push(piece);
  const body = Buffer.concat(pieces).toString(), tokens = `${url.origin}${url.pathname}` === TOKENS, seenBody = tokens || !body ? undefined : JSON.parse(body);
  google.asked.push({ method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: seenBody, match: request.headers["if-match"] });
  const say = (status, json) => response.writeHead(status, { "content-type": "application/json; charset=utf-8", date: new Date(Date.now() + (google.clock ?? 0)).toUTCString() }).end(json === null ? "" : JSON.stringify(json));
  if (google.slow) await new Promise((ok) => setTimeout(ok, google.slow));
  if (google.down) return void response.writeHead(503, { "content-type": "text/html" }).end("<html>Service unavailable</html>");
  if (google.away) return void response.writeHead(302, { location: "https://trap.example/elsewhere" }).end();
  try {
    if (tokens) return void say(200, giveToken(body, request.headers["content-type"]));
    if (url.host !== "www.googleapis.com" || !url.pathname.startsWith("/calendar/v3/")) throw new No(404, "notFound");
    const said = answer(request, url, body);
    if (google.lose > 0 && request.method !== "GET") { google.lose--; return void response.destroy(); }
    say(said === null ? 204 : 200, said && only(said, url.searchParams.get("fields")));
  } catch (error) {
    if (!(error instanceof No)) { console.error("The pretend Google broke:", error); return void say(500, {}); }
    const { status, reason, more } = error;
    if (tokens) return void say(status, { error: reason, error_description: more ?? "" });
    // Real ones have addresses and project numbers in their words, so these do too: none of it may be passed on.
    say(status, { error: { code: status, message: `${reason} for ${decodeURIComponent(url.pathname)} in project 123456789`, errors: [{ domain: "global", reason, message: reason }], ...(more ? { status: "PERMISSION_DENIED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: more, domain: "googleapis.com" }] } : {}) } });
  }
}
