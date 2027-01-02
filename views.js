// The views: who's busy (compact), a month, a few days or a list (standard), a full page, and the setup screen that the
// frame shows in Settings.
//
// The server half has already put everything on the family's clock. So here a time is a number of minutes since 1970 as that
// clock shows them, a day is a whole number of days, and no time zone ever comes into it except for what time it is now.
//
// Everything in a plan was written by someone else, so it only ever goes in as text: see `h`.

const DAY = 1440;
const dayOf = (min) => Math.floor(min / DAY);
const toMin = (text) => Date.parse(text.length === 10 ? `${text}T00:00Z` : `${text}Z`) / 60_000;
const dayText = (day) => new Date(day * 86_400_000).toISOString().slice(0, 10);
/** 0 is Sunday. */
const weekday = (day) => (((day + 4) % 7) + 7) % 7;

/** An element. Text goes in as text, whatever is in it. */
function h(tag, props, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style") for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x);
    else if (k === "key") e.dataset.key = v;
    else if (k in e && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return e;
}
const ICONS = {
  back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", on: "M5 12.5l4.5 4.5L19 7.5", close: "M6 6l12 12M18 6L6 18", less: "M5 12h14", pin: "M12 21s6.800-6.300 6.800-11.300A6.800 6.800 0 0 0 5.200 9.700C5.200 14.700 12 21 12 21zM14.300 9.700a2.300 2.300 0 1 1-4.600 0 2.300 2.300 0 0 1 4.600 0", note: "M5 6h14M5 12h14M5 18h8", again: "M4 11a7.500 7.500 0 0 1 13-4.500L19.500 9M19.500 4.500V9H15M20 13a7.500 7.500 0 0 1-13 4.500L4.500 15M4.500 19.500V15H9",
  pencil: "M4.500 19.500l.9-4.100L16.200 4.600a1.600 1.600 0 0 1 2.300 0l.9.9a1.600 1.600 0 0 1 0 2.300L8.600 18.600zM14 6.800l3.200 3.200", bin: "M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.9 12.500h9.200L17.500 7M10.300 10.500v5.500M13.700 10.500v5.500", side: "M4 5h16v14H4zM9.300 5v14M14.700 5v14",
  google: "M21.200 12a9.200 9.200 0 1 1-18.400 0 9.200 9.200 0 0 1 18.400 0M15.300 9.100a4.400 4.400 0 1 0 1.100 3.200H12.600", frame: "M3.500 4.500h17v15h-17zM7.800 8.800h8.400v6.400H7.800z", link: "M10 14a4 4 0 0 0 5.700.2l3.100-3.100a4 4 0 0 0-5.700-5.700l-1.400 1.400M14 10a4 4 0 0 0-5.700-.2l-3.100 3.100a4 4 0 0 0 5.700 5.700l1.400-1.400", hours: "M12 7.500V12l3 2M20.500 12a8.500 8.500 0 1 1-17 0 8.500 8.500 0 0 1 17 0", add: "M12 5v14M5 12h14", down: "M6 9.5l6 6 6-6",
  more: "M6 12h.01M12 12h.01M18 12h.01", out: "M14 5h5v5M19 5l-8 8M17 14v5H5V7h5", file: "M12 15.5V4.5M7.5 9L12 4.5 16.5 9M5 15v4.5h14V15",
  setup: "M4 7h9M19 7h1M4 17h1M11 17h9M18.5 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M10.5 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0",
  refresh: "M20 11.5a8 8 0 1 0-2 6M20 5v6.5h-6.5", late: "M12 7.5V12l3 2M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

// ---- Words ---------------------------------------------------------------------------------------------------------------

/** The words are English, so its dates are too, but in the order this screen is used to. */
const LANG = /^en\b/i.test(globalThis.navigator?.language ?? "") ? navigator.language : "en-US";
const formats = new Map();
function dated(day, style) {
  const key = JSON.stringify(style);
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat(LANG, { timeZone: "UTC", ...style }));
  return formats.get(key).format(day * 86_400_000);
}
const longDay = (day, today) => dated(day, { weekday: "long", month: "long", day: "numeric", ...(Math.abs(day - today) > 300 ? { year: "numeric" } : {}) });
export const dayName = (day, today) => (day === today ? "Today" : day === today + 1 ? "Tomorrow" : day === today - 1 ? "Yesterday" : longDay(day, today));

/** How this tile says times. */
export function wordsFor(settings, language = globalThis.navigator?.language ?? "en-US") {
  let h12 = settings?.clock === "12";
  if (settings?.clock !== "12" && settings?.clock !== "24") {
    try { h12 = !!new Intl.DateTimeFormat(language, { hour: "numeric" }).resolvedOptions().hour12; } catch { h12 = true; }
  }
  let first = settings?.week === undefined || settings.week === "auto" ? null : Number(settings.week);
  if (first === null) {
    try { const l = new Intl.Locale(language); first = (l.getWeekInfo?.() ?? l.weekInfo).firstDay % 7; } catch { first = /-(US|CA|IN|JP|BR|MX|IL|KR|TW|PH|ZA)\b/i.test(language) ? 0 : 1; }
  }
  const parts = (min) => { const m = ((min % DAY) + DAY) % DAY; return { hour: Math.floor(m / 60), minute: m % 60 }; };
  const pad = (n) => String(n).padStart(2, "0");
  const number = (min) => { const { hour, minute } = parts(min); return h12 ? `${hour % 12 || 12}${minute ? `:${pad(minute)}` : ""}` : `${pad(hour)}:${pad(minute)}`; };
  const half = (min) => (h12 ? (parts(min).hour < 12 ? " am" : " pm") : "");
  const time = (min) => number(min) + half(min);
  const range = (from, to) => (to <= from ? time(from) : dayOf(from) === dayOf(to) && half(from) === half(to) ? `${number(from)} to ${time(to)}` : `${time(from)} to ${time(to)}`);
  return {
    first, time, range,
    /** For the side of a day: "3 pm" or "15:00". */
    hour: (n) => time(n * 60),
    /** When a plan is, on one day of it. */
    on(p, day) {
      const a = day * DAY, b = a + DAY;
      if (p.allDay || (p.from <= a && p.to >= b)) return "All day";
      if (p.from < a) return `Until ${time(p.to)}`;
      if (p.to > b) return `From ${time(p.from)}`;
      return range(p.from, p.to);
    },
    /** When a plan is, in full. */
    full(p, today) {
      const last = p.allDay ? dayOf(p.to) - 1 : dayOf(p.to);
      if (p.allDay) return last > dayOf(p.from) ? `${longDay(dayOf(p.from), today)} to ${longDay(last, today)}` : `${dayName(dayOf(p.from), today)}, all day`;
      if (p.to - p.from < DAY && (last === dayOf(p.from) || p.to % DAY < 720)) return `${dayName(dayOf(p.from), today)}, ${range(p.from, p.to)}`;
      return `${longDay(dayOf(p.from), today)}, ${time(p.from)} to ${longDay(last, today)}, ${time(p.to)}`;
    },
  };
}
const names = (list) => list.map((g) => g.name).join(", ");

// ---- Plans ---------------------------------------------------------------------------------------------------------------

/** What the server half said, ready to draw. The same plan in several calendars becomes one, with all of their groups. */
export function understand(said) {
  const groups = new Map(said.groups.map((g) => [g.id, g])), calendars = new Map(said.calendars.map((c) => [c.id, c]));
  // Plans kept on the frame each have a group of their own. The others have their calendar's.
  const plans = said.plans.map((p) => { const cal = calendars.get(p.cal), c = p.group ? { ...cal, group: p.group } : cal; return { ...p, from: toMin(p.start), to: toMin(p.end), cals: [c], groups: [groups.get(c.group)], parts: [{ id: p.id, cal: p.cal, group: groups.get(c.group), change: !!c.change && !p.fixed, google: !!c.google, repeats: !!p.repeats }], hours: !!c.hours, busy: !p.allDay && !p.free && !!c.counts && p.end > p.start, key: `${p.id}` }; });
  return { ...said, today: Date.parse(said.today) / 86_400_000, plans };
}
/** Plans of the calendars someone wants to see, with the same ones together. */
export function choose(plans, wanted) {
  const same = new Map(), out = [];
  for (const p of plans) {
    if (!wanted(p.cals[0])) continue;
    const key = p.title && !p.hours ? `${p.title}\n${p.from}\n${p.to}\n${!!p.allDay}` : null, before = key && same.get(key);
    if (!before) { const mine = { ...p }; out.push(mine); if (key) same.set(key, mine); continue; }
    before.cals = [...before.cals, p.cals[0]];
    before.parts = [...before.parts, ...p.parts];
    if (!before.groups.includes(p.groups[0])) before.groups = [...before.groups, p.groups[0]];
    before.busy ||= p.busy;
    if (p.more && !before.more) Object.assign(before, { more: true, id: p.id, cal: p.cal });
  }
  return out;
}
/** On a day, also when it began earlier. What ends at midnight isn't on the day after. */
export const onDay = (p, day) => p.from < (day + 1) * DAY && (p.to > day * DAY || p.from === day * DAY || (p.to === p.from && p.from >= day * DAY));
const inOrder = (plans, day) => plans.filter((p) => onDay(p, day)).sort((a, b) => !!b.allDay - !!a.allDay || Math.max(a.from, day * DAY) - Math.max(b.from, day * DAY) || b.hours - a.hours || a.to - b.to);
const titleOf = (p) => p.title ?? "Busy";

/** Busy stretches, with everything that overlaps in the same one. */
export function stretches(plans) {
  const out = [];
  for (const p of [...plans].sort((a, b) => a.from - b.from || b.to - a.to)) {
    const last = out.at(-1);
    if (last && p.from < last.to) { last.to = Math.max(last.to, p.to); last.plans.push(p); }
    else out.push({ from: p.from, to: p.to, plans: [p] });
  }
  return out;
}
/** Whether it's busy at `now` and until when, going on through whatever starts the minute something else ends. */
export function untilWhen(plans, now) {
  let to = now;
  const sorted = [...plans].sort((a, b) => a.from - b.from);
  for (const p of sorted) if (p.from <= to && p.to > to) to = p.to;
  if (to > now) return { busy: true, until: to };
  return { busy: false, until: sorted.find((p) => p.from > now)?.from ?? null };
}
/** How long someone who's busy now stays that way. `end` is when today ends. What only started this evening isn't all day. */
export function busyFor(plans, now, end, words) {
  const { until } = untilWhen(plans, now), sinceMorning = untilWhen(plans, end - DAY);
  if (sinceMorning.busy && sinceMorning.until >= end) return "Busy all day";
  return until >= end + DAY ? "Busy from now on" : `Busy until ${words.time(until)}`;
}
/** Plans next to each other when they overlap: each gets `at`, which column, and `of`, how many there are. */
export function sideBySide(plans, shortest = 25) {
  const out = [];
  let cluster = [], ends = [], until = -Infinity;
  const close = () => { for (const c of cluster) c.of = ends.length; cluster = []; ends = []; };
  for (const p of [...plans].sort((a, b) => a.from - b.from || b.to - a.to)) {
    const to = Math.max(p.to, p.from + shortest);
    if (p.from >= until) { close(); until = -Infinity; }
    let at = ends.findIndex((e) => e <= p.from);
    if (at < 0) at = ends.length;
    ends[at] = to;
    until = Math.max(until, to);
    const spot = { plan: p, at, of: 1, to };
    cluster.push(spot);
    out.push(spot);
  }
  close();
  return out;
}

const zones = new Map();
/** What time it is on the family's clock. */
function nowIn(timezone) {
  if (!zones.has(timezone)) zones.set(timezone, new Intl.DateTimeFormat("en-US", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }));
  const p = Object.fromEntries(zones.get(timezone).formatToParts(Date.now()).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 60_000;
}

/** A made-up family, for choosing between views and for pictures. */
function example() {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone, today = dayOf(nowIn(timezone));
  const groups = [{ id: "a", name: "Sam", color: "#b4552d" }, { id: "b", name: "Maya", color: "#1f6fb2" }, { id: "c", name: "School", color: "#3f7a2c" }, { id: "everyone", name: "Everyone", color: "#5b6470" }];
  const calendars = [{ id: "a", name: "Sam's work", group: "a", counts: true }, { id: "b", name: "Maya", group: "b", counts: true }, { id: "c", name: "School", group: "c", counts: true }, { id: "e", name: "Family", group: "everyone", counts: true }, { id: "w", name: "Work", group: "a", counts: true, hours: true }];
  const plans = [], places = { Swimming: "Pool on Elm Street", "Running club": "Riverside Park", Football: "Riverside Park", "Parents' evening": "School hall", Dentist: "12 Hill Road", "Lunch with Ana": "Corner Café", Concert: "Town hall" };
  const add = (cal, title, day, from, to) => {
    const at = (d, t) => (t ? `${dayText(today + d)}T${t}` : dayText(today + d));
    plans.push({ id: `${cal}${plans.length}`, cal, title, ...(places[title] && { place: places[title] }), ...(typeof from === "string" ? { start: at(day, from), end: at(day, to) } : { start: at(day), end: at(day + (from ?? 1)), allDay: true }) });
  };
  for (let d = -40; d < 60; d++) {
    const w = weekday(today + d);
    if (w > 0 && w < 6) add("w", "Work", d, "09:00", "17:00");
    if (w === 2) { add("c", "Swimming", d, "16:00", "17:00"); add("a", "Running club", d, "18:30", "19:45"); }
    if (w === 5) add("e", "Pizza night", d, "18:00", "19:00");
    if (w === 6) add("c", "Football", d, "10:00", "11:30");
    if (w === 1 && d % 2) add("b", "Yoga", d, "07:30", "08:30");
    if (w === 3) add("b", "Book club", d, "19:30", "21:00");
  }
  add("a", "Budget review", 0, "13:30", "15:00"); add("a", "Dentist", 0, "15:30", "16:15"); add("b", "Client visit", 0, "09:30", "11:30"); add("b", "Design review", 0, "11:00", "12:30"); add("b", "Call the printer", 0, "16:00", "16:45"); add("c", "School", 0, "08:30", "15:00");
  add("b", "Workshop", 1, "09:00", "15:30"); add("a", "Lunch with Ana", 1, "12:00", "13:00"); add("e", "Grandma visits", 3, 3); add("a", "Conference", 10, 3); add("c", "No school", 7); add("a", "Parents' evening", 2, "18:00", "19:00"); add("b", "Parents' evening", 2, "18:00", "19:00");
  add("e", "Trip to the lake", 17, 4); add("a", "Car service", 5, "08:30", "09:30"); add("b", "Dinner with friends", 8, "19:00", "22:00"); add("c", "Class trip", 12, "08:30", "15:00"); add("e", "Concert", -6, "19:00", "21:30"); add("a", "Haircut", -4, "17:00", "17:45"); add("b", "Flight home", -9, "09:00", "12:00");
  plans.sort((a, b) => (a.start < b.start ? -1 : 1));
  return { today: dayText(today), timezone, groups, calendars, plans, any: true, loading: false };
}

// ---- What every view does ------------------------------------------------------------------------------------------------

/** Draws, but not under a finger: a button that's replaced between touching and letting go loses the tap. */
function steady(el, draw) {
  let pressing = false, waiting = false;
  const down = () => { pressing = true; };
  const up = () => { pressing = false; if (waiting) { waiting = false; setTimeout(draw); } };
  el.addEventListener("pointerdown", down);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
  return {
    draw() { if (pressing) waiting = true; else draw(); },
    done() { el.removeEventListener("pointerdown", down); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); },
  };
}

/** When the server half last heard from this screen, whichever tile it was. */
let heardAt = 0;

/**
 * Loads the days a view shows, again when something changed or a new day began, and draws. `range(today)` gives the days
 * as `[from, to]`. `today` is a guess until the server half has said it.
 */
function live(el, frame, { range, busy = false, draw, heard }) {
  let data = null, asked = "", problem = null, gone = false, turn = 0, again = null;
  const kept = new Map(); // answers by their days, so that going back a month is quick and costs next to nothing
  const calm = steady(el, () => {
    if (gone) return;
    const root = el.getRootNode(), key = root.activeElement?.dataset?.key;
    draw(data, problem);
    if (key && !root.activeElement) [...el.querySelectorAll("[data-key]")].find((e) => e.dataset.key === key)?.focus({ preventScroll: true });
  }), redraw = calm.draw;

  const guess = () => data?.today ?? dayOf(-new Date().getTimezoneOffset() + Date.now() / 60_000);
  async function load() {
    clearTimeout(again);
    if (frame.example) { data ??= understand(example()); return redraw(); }
    const mine = ++turn, [from, to] = range(guess()), key = `${from} ${to}`, before = kept.get(key);
    asked = key;
    if (before && data !== before) { data = before; redraw(); }
    try {
      const said = await frame.call(`plans?from=${dayText(from)}&to=${dayText(to)}${busy ? "&busy=1" : ""}${before ? `&have=${before.stamp}` : ""}`);
      if (gone || mine !== turn) return;
      heardAt = Date.now();
      const news = !said.same || problem || data !== before;
      problem = null;
      if (!said.same) {
        data = { ...understand(said), has: [from, to] };
        kept.delete(key);
        kept.set(key, data);
        if (kept.size > 6) kept.delete(kept.keys().next().value);
      }
      if (range(data.today).join(" ") !== key) return void load(); // the family's day is another one than this screen's
      if (news) redraw();
      if (data.loading) again = setTimeout(load, 5_000);
    } catch (e) {
      if (gone || mine !== turn) return;
      problem = e.message || "Something went wrong.";
      redraw();
      again = setTimeout(load, 20_000);
    }
  }
  frame.onRefresh(() => { if (gone) return; heard?.(); void load(); });
  const timer = setInterval(() => {
    if (!data || document.hidden) return;
    // What's new in Google is only asked often while a screen is on, so say that this one is. All tiles together do that.
    if (!frame.example && data.calendars.some((c) => c.google) && Date.now() - heardAt > 240_000) { heardAt = Date.now(); frame.call("here").catch(() => {}); }
    if (!frame.example && dayOf(nowIn(data.timezone)) !== data.today) void load();
    else if (el.checkVisibility?.({ visibilityProperty: true }) ?? true) redraw();
  }, 30_000);
  return {
    load, redraw,
    /** For when other days are wanted. Asks only when they are other days. */
    move() { const [from, to] = range(guess()); if (`${from} ${to}` !== asked) void load(); else redraw(); },
    get data() { return data; },
    now: () => (data ? nowIn(data.timezone) : 0),
    done() { gone = true; clearInterval(timer); clearTimeout(again); calm.done(); },
  };
}

const tint = (p) => (p.groups.length < 2 ? p.groups[0].color : `linear-gradient(100deg, ${p.groups.map((g, i) => `${g.color} ${(i * 100) / p.groups.length}% ${((i + 1) * 100) / p.groups.length}%`).join(", ")})`);
/** The same colour, soft enough to read the theme's own ink on. */
const soft = (p, share = 40) => { const mix = (g) => `color-mix(in srgb, ${g.color} ${share}%, var(--card))`, n = p.groups.length; return n < 2 ? mix(p.groups[0]) : `linear-gradient(100deg, ${p.groups.map((g, i) => `${mix(g)} ${(i * 100) / n}% ${((i + 1) * 100) / n}%`).join(", ")})`; };
const dots = (groups) => h("span", { class: "dots", "aria-hidden": "true" }, groups.map((g) => h("i", { style: { "--c": g.color } })));
/** In a day that's too small for names: a little dash for everyone who has something. */
const marks = (groups) => h("span", { class: "marks", "aria-hidden": "true" }, groups.map((g) => h("i", { style: { "--c": g.color } })));
const who = (frame, g) => frame.face({ name: g.name, color: g.color }) ?? h("i", { class: "spot", style: { "--c": g.color } });
/** Everyone something is for, as their faces, a bit over each other. */
const faces = (frame, groups, most = 3) => h("span", { class: "faces", "aria-hidden": "true" }, groups.slice(0, most).map((g) => who(frame, g)));

// ---- What's next ---------------------------------------------------------------------------------------------------------

/** What's still to begin, the first one first. When nothing is, what's going on now. Regular hours aren't events. */
export function upcoming(plans, now, most = Infinity) {
  const some = plans.filter((p) => !p.hours), later = some.filter((p) => p.from > now), list = later.length ? later : some.filter((p) => p.to > now);
  return list.sort((a, b) => a.from - b.from || !!b.allDay - !!a.allDay || a.to - b.to).slice(0, most);
}
/** How soon something is, the way people say it: "In 20 min", "Tonight", "Friday, Jan 15". */
export function soonText(p, now) {
  const left = p.from - now, day = dayOf(p.from), today = dayOf(now);
  if (left <= 0) return p.allDay ? "Today" : "Now";
  if (!p.allDay && left < 60) return `In ${left} min`;
  if (!p.allDay && left < 90) return "In 1 hour";
  if (day === today) return p.from % DAY >= 17 * 60 ? "Tonight" : "Today";
  return day === today + 1 ? "Tomorrow" : dated(day, { weekday: "long", month: "short", day: "numeric", ...(day - today > 300 ? { year: "numeric" } : {}) });
}
/** When something is on its day, or until when it lasts. */
function timeText(words, p) {
  const last = p.allDay ? dayOf(p.to) - 1 : dayOf(p.to), short = (day) => dated(day, { weekday: "short", month: "short", day: "numeric" });
  if (p.allDay) return last > dayOf(p.from) ? `Until ${short(last)}` : "All day";
  return p.to - p.from < DAY ? words.range(p.from, p.to) : `${words.time(p.from)}, until ${short(last)}`;
}
/** One event that's coming, on a card. `brief` is without its time and place. */
const soonCard = (frame, words, p, now, { act, key, brief = false }) => h("button", { class: `soon${brief ? " brief" : ""}`, key, "aria-label": `${soonText(p, now)}: ${titleOf(p)}, ${timeText(words, p)}, ${names(p.groups)}`, onclick: act },
  h("span", { class: "soon-top" }, h("b", null, soonText(p, now)), h("span", { class: "soon-who" }, h("span", null, names(p.groups)), faces(frame, p.groups))), h("b", { class: "soon-title" }, titleOf(p)), !brief && h("span", { class: "soon-meta" }, [timeText(words, p), p.place].filter(Boolean).join(" · ")));

/** Whether calendars can be set up from this screen. A phone or screen with a link can't, unless the family lets it. */
const maySetUp = (frame) => frame.maySetUp !== false; // an older frame doesn't say

/** Where an event is kept, as one small mark: a G for Google, a frame for only here, a link for a private link, and a clock for regular hours. */
const homeOf = (c) => (c.hours ? "hours" : c.google ? "google" : c.id === "shared" ? null : c.change ? "frame" : "link");
const HOMES = { google: "In Google", frame: "Only on this frame", link: "From a private link", hours: "Regular hours" };
const homeMark = (home, name) => home && h("span", { class: "home", role: "img", "aria-label": name ? `${HOMES[home]}: ${name}` : HOMES[home], title: HOMES[home] }, icon(home));
/** Who one is for, and where it's kept. Which calendar is only worth saying for someone who has more than one. */
function whoseLine(data, p, i) {
  const c = p.cals[i], g = p.parts[i].group, many = data.calendars.filter((o) => o.group === g.id && !o.hours).length > 1;
  return h("span", { class: "whose" }, h("span", null, g.name), homeMark(homeOf(c), c.name), many && !c.hours && !(c.change && !c.google) && h("span", { class: "dim" }, c.name));
}
/** "Every week on Tue and Thu, until June 30". */
export function repeatText({ repeat, weekdays, until, start }, today) {
  if (!repeat) return "";
  if (repeat === "other") return "It repeats.";
  const day = Date.parse(start.slice(0, 10)) / 86_400_000, days = (weekdays ?? []).map((d) => (d + 6) % 7).sort().map((d) => dated(4 + d, { weekday: weekdays.length > 1 ? "short" : "long" })); // day 4 was a Monday
  const on = days.length === 7 ? "" : days.length ? ` on ${days.slice(0, -1).join(", ")}${days.length > 1 ? " and " : ""}${days.at(-1)}` : repeat === "monthly" ? ` on day ${dated(day, { day: "numeric" })}` : repeat === "yearly" ? ` on ${dated(day, { month: "long", day: "numeric" })}` : "";
  return `${{ daily: "Every day", weekly: days.length === 7 ? "Every day" : "Every week", "every 2 weeks": "Every 2 weeks", monthly: "Every month", yearly: "Every year" }[repeat]}${on}${until ? `, until ${dated(Date.parse(until) / 86_400_000, { month: "long", day: "numeric", ...(Math.abs(Date.parse(until) / 86_400_000 - today) > 300 ? { year: "numeric" } : {}) })}` : ""}`;
}

/**
 * Everything about one: in a tile with its title and when it is. On the full page that's in its row already, so there it's only what's new. Place and
 * notes are asked for when someone wants them. `loaded` is told when they're there.
 */
function detailsOf(frame, words, data, p, { page = false, heading = !page, loaded } = {}) {
  const more = h("div", { class: "more" }), line = (name, text, kind) => h("p", { class: `about${kind ?? ""}` }, icon(name), h("span", null, text));
  const box = h("div", { class: "details" }, heading && h("h3", null, titleOf(p)), (heading || isLong(p)) && h("p", { class: "when" }, words.full(p, data.today)), more,
    !page && p.parts.map((_, i) => h("div", { class: "part" }, faces(frame, [p.parts[i].group]), whoseLine(data, p, i))));
  if (p.more) {
    more.append(h("p", { class: "dim" }, "…"));
    frame.call(`plan?cal=${encodeURIComponent(p.cal)}&id=${encodeURIComponent(p.id)}`).then(
      ({ place, notes, plan }) => (more.replaceChildren(...[place && line("pin", place), plan?.repeat && line("again", repeatText(plan, data.today)), notes && line("note", notes, " notes")].filter(Boolean)), loaded?.()),
      () => more.replaceChildren(h("p", { class: "dim" }, "The rest can't be loaded right now.")));
  }
  return box;
}

/** What to say when there's nothing to draw, or null. */
function emptyWords(data, problem, shown, may) {
  if (!data) return problem ? ["Can't load your calendars", "Trying again soon…"] : [];
  if (!data.any) return may ? ["No calendars yet", "Tap to add one"] : ["Not set up yet", "Someone who signs in can add calendars"];
  if (data.loading && !data.plans.length) return ["Reading your calendars…"];
  if (!shown) return ["No calendars here", "Choose others in this tile's settings"];
  return null;
}

const BASE = `
  *, ::before, ::after { box-sizing: border-box; }
  button, input, select { font: inherit; color: inherit; }
  button { cursor: pointer; border: 0; background: none; padding: 0; margin: 0; text-align: inherit; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
  h1, h2, h3, p { margin: 0; font-weight: inherit; font-size: inherit; }
  [hidden] { display: none !important; }
  svg { flex: none; width: 1.3em; height: 1.3em; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  :focus-visible { outline: .14em solid var(--accent); outline-offset: .06em; }
  .dim { color: var(--dim); }
  .dots { display: inline-flex; flex: none; gap: .18em; align-items: center; }
  .dots i, .spot { flex: none; width: .55em; height: .55em; border-radius: 50%; background: color-mix(in oklab, var(--c) 80%, var(--ink)); }
  .empty { width: 100%; height: 100%; display: grid; place-content: center; justify-items: center; gap: .3em; padding: .6em; text-align: center; line-height: 1.3; text-wrap: balance; border-radius: inherit; }
  .empty b { font: 700 1.2em/1.2 var(--font-display); } .empty span { color: var(--dim); }
  .details { display: grid; gap: .45em; line-height: 1.4; overflow-wrap: anywhere; }
  .details h3 { font: 700 1.3em/1.2 var(--font-display); }
  .details .notes { white-space: pre-line; margin-top: .3em; } .more { display: grid; gap: .3em; } .more:empty { display: none; }
  .details .about { display: flex; gap: .5em; } .details .about svg { width: 1.15em; height: 1.15em; margin-top: .12em; color: var(--dim); stroke-width: 2; }
  .whose { min-width: 0; display: flex; flex-wrap: wrap; gap: .1em .45em; align-items: center; } .home { flex: none; display: inline-flex; vertical-align: -.2em; color: var(--dim); } .home svg, .chips button > svg { width: 1.3em; height: 1.3em; stroke-width: 1.9; } .part { display: flex; gap: .5em; align-items: center; }

  .hoursbox { position: relative; min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .daygrid { position: relative; display: grid; min-width: 100%; }
  .daygrid .label { position: absolute; left: 0; width: 3.3em; padding-right: .5em; text-align: right; font-size: .8em; line-height: 1; transform: translateY(-50%); color: var(--dim); white-space: nowrap; }
  .daygrid .rule { position: absolute; right: 0; left: var(--side); border-top: 1px solid var(--line); opacity: .7; }
  .col { position: relative; border-left: 1px solid var(--line); min-width: 0; }
  .block { position: absolute; overflow: hidden; border-radius: .42em; background: var(--c); color: var(--ink); padding: .2em .4em; font-size: .85em; line-height: 1.18; display: flex; flex-direction: column; justify-content: flex-start; box-shadow: 0 0 0 1px var(--card); }
  .block b { flex: none; font-weight: 600; overflow-wrap: break-word; } .block small { font-size: .9em; }
  .block.thin { padding-block: 0; justify-content: center; } .block.thin b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .block.free { background: color-mix(in srgb, var(--one) 16%, transparent); color: var(--ink); box-shadow: inset 0 0 0 .1em var(--one); }
  .band { position: absolute; inset-inline: 0; overflow: hidden; padding: .15em .35em; font-size: .8em; line-height: 1.2; color: var(--ink); background: color-mix(in srgb, var(--one) 20%, transparent); border-left: .2em solid var(--one); display: flex; align-items: flex-start; }
  .nowline { position: absolute; z-index: 2; height: 0; border-top: .14em solid var(--danger); pointer-events: none; }
  .nowline.first::before { content: ""; position: absolute; left: -.25em; top: -.32em; width: .5em; height: .5em; border-radius: 50%; background: var(--danger); }
  .chip { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: .42em; background: var(--c); color: var(--ink); font-weight: 600; padding: 0 .45em; line-height: 1.45; font-size: .85em; }
  .marks { display: flex; justify-content: center; gap: .16em; min-height: .32em; width: 100%; padding: 0 .22em; } .marks i { flex: 0 1 .72em; width: .72em; height: .32em; border-radius: .16em; background: color-mix(in oklab, var(--c) 86%, var(--ink)); }
  .faces { flex: none; display: inline-flex; align-items: center; } .faces > * + * { margin-left: -.35em; box-shadow: 0 0 0 .1em var(--card); } .faces .spot { margin-inline: .2em; }

  .soon { flex: none; width: 100%; min-width: 0; display: grid; align-content: center; gap: .12em; padding: .6em .75em; border-radius: calc(var(--radius) * .9); background: var(--field); line-height: 1.25; container-type: inline-size; } @container (max-width: 11em) { .soon-who > span:first-child { display: none; } .soon-meta { white-space: normal; } }
  .soon-top { display: flex; align-items: center; justify-content: space-between; gap: .6em; font-size: .88em; min-height: 1.5em; } .soon-top > b { flex: none; color: var(--accent); font-weight: 700; } .soon-who { min-width: 0; display: flex; align-items: center; gap: .4em; } .soon-who > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .soon-title { font: 700 1.18em/1.2 var(--font-display); overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines, 1); overflow-wrap: anywhere; } .soon-meta { color: var(--dim); font-size: .88em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .soon.brief { padding-block: .45em; }

  .large { width: 100%; height: 100%; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: .15em; line-height: 1.25; border-radius: .4em; }
  .large-top { display: flex; align-items: center; justify-content: space-between; gap: .6em; } .large-top b { font-weight: 700; color: var(--accent); font-size: 1.1em; white-space: nowrap; } .large-top .faces { font-size: 1.1em; }
  .large-title { font: 700 1em/1.12 var(--font-display); overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); overflow-wrap: anywhere; padding: .08em .1em .22em; margin: -.08em -.1em -.22em; }
  .large-meta { display: grid; color: var(--dim); } .large-meta span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .agenda { height: 100%; min-height: 0; display: grid; grid-template-columns: repeat(var(--columns, 1), minmax(0, 1fr)); gap: 0 1.2em; } .agenda.lists { gap: 0 .8em; } .agenda > div { min-width: 0; } .agenda.lists > div + div { box-shadow: -.4em 0 0 -.4em, -.42em 0 0 -.38em var(--line); }
  .head3 { display: flex; align-items: flex-end; max-width: 100%; padding: 0 .2em .12em; border-radius: .3em; min-width: 0; } .head3 b { font: 700 1.05em/1.3 var(--font-display); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .head3.today b { color: var(--accent); } .agenda > div > .head3:first-child, .part1:first-child > .head3 { align-items: center; }
  .line1 { width: 100%; min-width: 0; display: flex; align-items: center; gap: .5em; padding: 0 .25em; border-radius: .3em; line-height: 1.25; white-space: nowrap; } .line1 .faces { font-size: .8em; } .line1 b { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; } .t1 { flex: none; color: var(--dim); font-size: .84em; } .soonest .t1 { color: var(--accent); font-weight: 700; }
  .and1 { display: block; height: 1.35em; padding: 0 .29em; font-size: .9em; line-height: 1.35; color: var(--dim); white-space: nowrap; } .part1 { display: block; width: 100%; border-radius: .4em; }
  .nextlines { width: 100%; align-self: start; display: grid; grid-auto-flow: column; grid-template: repeat(var(--rows), auto) / repeat(var(--columns), minmax(0, 1fr)); gap: 0 .9em; border-radius: .4em; } .plus1 { flex: none; padding: 0 .4em; border-radius: .7em; background: color-mix(in srgb, var(--ink) 9%, transparent); font-size: .84em; line-height: 1.5; }
  .small1 { height: 100%; display: grid; gap: .3em; } .small1.beside { gap: .9em; } .small1.beside .nextlines { align-self: center; } .small1.beside .hero1 { padding-right: .6em; border-right: 1px solid var(--line); border-radius: 0; } .small1:not(.beside) .nextlines { border-top: 1px solid var(--line); border-radius: 0; } .small1 > * { min-width: 0; min-height: 0; }

  .weeks { height: 100%; min-height: 0; display: grid; grid-template-rows: auto; grid-auto-rows: minmax(0, 1fr); }
  .names { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); color: var(--dim); font-size: .8em; line-height: 1.5; text-align: center; }
  .week { position: relative; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-template-rows: minmax(0, 1fr); border-top: 1px solid var(--line); }
  .cell, .col7, .row7 { position: relative; min-width: 0; min-height: 0; } .day { position: absolute; inset: 0; width: 100%; border-radius: .4em; } .day:focus-visible { outline-offset: -.16em; z-index: 3; } .day ~ * { pointer-events: none; }
  .cell { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .2em; } .cell .n { position: relative; min-width: 1.6em; height: 1.55em; line-height: 1.55em; border-radius: 1em; text-align: center; font-weight: 600; font-size: .95em; padding: 0 .15em; }
  .cell.other > :not(.day) { opacity: .5; } .cell.today .n { background: var(--accent); color: var(--on-accent); font-weight: 700; } .cell.today > :not(.day) { opacity: 1; } .cell.chosen, .col7.chosen { background: var(--field); border-radius: .4em; }
  .cell.unknown .n { opacity: .35; }
  .titles .cell { justify-content: flex-start; align-items: stretch; gap: 0; padding-top: .12em; } .titles .cell .n { align-self: center; margin-bottom: .1em; } .titles .cell + .cell { box-shadow: inset 1px 0 0 color-mix(in srgb, var(--line) 55%, transparent); }
  .lab { flex: none; display: block; margin: 0 .24em .175em .14em; padding: .17em .4em; border-radius: .42em; font-size: .8em; line-height: 1.2; font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .lab i { font-style: normal; font-weight: 400; }
  .lab.two { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: break-word; height: 2.74em; padding-block: 0; border-block: .12em solid transparent; line-height: 1.25; }
  .bar1 { position: absolute; margin: 0; pointer-events: none; border: 0 solid transparent; border-width: 0 .24em 0 .14em; background-clip: padding-box !important; } .bar1.from { border-left: 0; border-top-left-radius: 0; border-bottom-left-radius: 0; } .bar1.on { border-right: 0; border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .plus { flex: none; padding-left: .5em; font-size: .74em; line-height: 1.2; color: var(--dim); white-space: nowrap; } .gap { flex: none; }
  .lines7 .dots { font-size: 1.2em; } .tight .cell { gap: 0; } .tight .cell .n { font-size: .85em; min-width: 1.5em; height: 1.2em; line-height: 1.2em; } .tight .marks { font-size: .6em; }

  .seven { position: relative; height: 100%; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); overflow: hidden; }
  .col7 { display: flex; flex-direction: column; padding-top: .35em; border-radius: .7em; overflow: hidden; } .col7.today { background: var(--field); } .col7.chosen { box-shadow: inset 0 0 0 .13em var(--accent); } .col7.unknown .head7 { opacity: .4; }
  .head7 { display: grid; justify-items: center; align-content: start; line-height: 1.2; } .head7 span { color: var(--dim); font-size: .88em; white-space: nowrap; } .head7 b { font: 700 1.55em/1.15 var(--font-display); } .today > .head7 b { color: var(--accent); }
  .col7 > .head7 { flex: none; height: 3.15em; }
  .low .head7 { display: flex; justify-content: center; align-items: baseline; gap: .35em; height: 1.7em; } .low .head7 b { font-size: 1.15em; }
  .box7 { flex: none; margin: 0 .14em .28em; padding: .31em .25em .31em .45em; border-radius: .55em; line-height: 1.12; overflow: hidden; } .box7 span { display: block; font-size: .85em; line-height: 1.2; white-space: nowrap; } .box7 b { display: block; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .box7.two b { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: break-word; } .box7.over { opacity: .55; }
  .seven .bar1 { font-size: .95em; height: 1.58em; line-height: 1.58em; padding-block: 0; border-radius: .5em; } .seven .plus { font-size: .88em; line-height: 1.3; }
  .under7 { height: 100%; display: flex; flex-direction: column; overflow: hidden; } .row7 { flex: 1 0 auto; display: grid; grid-template-columns: 3em minmax(0, 1fr); gap: .6em; align-items: center; } .row7 + .row7 { border-top: 1px solid var(--line); } .row7 .head7 b { font-size: 1.3em; line-height: 1.1; } .row7 .head7 span { font-size: .8em; }
  .flat .row7 { grid-template-columns: 4.3em minmax(0, 1fr); } .flat .head7 { display: flex; gap: .35em; align-items: baseline; justify-content: space-between; } .flat .head7 b { font-size: 1.1em; } .slim7.flat .row7 { grid-template-columns: 3.5em minmax(0, 1fr); gap: .45em; } .flat .lines7 { padding-block: .06em; } .flat .lines7 > * { height: 1.42em; }
  .lines7 { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); padding-block: .25em; } .lines7 > * { display: flex; align-items: center; gap: .5em; height: 1.5em; line-height: 1.25; } .lines7 > div b { flex: 1; min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .lines7 > div .dim { flex: none; font-size: .9em; } .lines7 .faces { font-size: .84em; }
`;

/**
 * One or more days or groups next to each other, with the hours running down. Places are in percent of the whole day,
 * because the texts in it have other sizes, and `em` would be another one in each.
 */
function hoursGrid({ columns, words, now, today, hourHeight, side, open, chosen, lowest = 1.3 }) {
  const grid = h("div", { class: "daygrid", style: { "--side": `${side}em`, height: `${24 * hourHeight}em`, "grid-template-columns": `${side}em repeat(${columns.length}, minmax(var(--least, 0), 1fr))` } });
  const at = (min) => `${(min / DAY) * 100}%`;
  for (let i = 1; i < 24; i++) grid.append(h("span", { class: "rule", style: { top: at(i * 60) } }), h("span", { class: "label", style: { top: at(i * 60) } }, words.hour(i)));
  grid.append(h("span"));
  for (const { day, plans, label } of columns) {
    const col = h("div", { class: "col", role: "group", "aria-label": label }), a = day * DAY, b = a + DAY;
    const timed = plans.filter((p) => !p.allDay && onDay(p, day) && !(p.from <= a && p.to >= b)).map((p) => ({ ...p, from: Math.max(a, p.from), to: Math.min(b, p.to), real: p.real ?? p }));
    const button = (p, props, ...inside) => h("button", { ...props, key: `${label}${p.key}`, "aria-pressed": chosen ? String(chosen === p.key) : null, "aria-label": `${titleOf(p)}, ${words.range(p.real.from, p.real.to)}`, onclick: () => open(p.real) }, inside);
    // Regular hours are behind the plans, so that a day at work still shows its meetings. Their title goes where there's none.
    const front = stretches(timed.filter((x) => !x.hours)), little = 75 / hourHeight;
    const clear = (p) => { let at = p.from; for (const f of front) { if (f.from - at >= little) break; at = Math.max(at, f.to, f.from + little); } return at + little <= p.to ? at - p.from : 0; };
    for (const p of timed.filter((x) => x.hours)) col.append(button(p, { class: "band", style: { "--one": p.groups[0].color, top: at(p.from - a), height: at(p.to - p.from), "padding-top": `${(clear(p) / 60) * hourHeight / 0.8 + 0.15}em` } }, titleOf(p)));
    for (const { plan: p, at: nth, of, to } of sideBySide(timed.filter((x) => !x.hours), (lowest / hourHeight) * 60)) {
      const long = to - p.from, tall = (long / 60) * hourHeight;
      col.append(button(p, { class: `block${tall < 2 ? " thin" : ""}${p.free ? " free" : ""}`, style: { "--c": soft(p, 46), "--one": p.groups[0].color, top: at(Math.min(p.from - a, DAY - long)), height: `calc(${at(long)} - 1px)`, left: `calc(${(nth * 100) / of}% + 1px)`, width: `calc(${100 / of}% - 3px)` } },
        h("b", null, titleOf(p)), tall >= 2.6 && h("small", null, words.range(p.real.from, p.real.to))));
    }
    if (day === today) col.append(h("span", { class: `nowline${columns[0].label === label ? " first" : ""}`, style: { top: at(now - a), left: "0", right: "0" } }));
    grid.append(col);
  }
  return grid;
}
/** The hour to start at: a bit before now, or before the first plan. */
function firstHour(columns, now, today) {
  const one = columns.find((c) => c.day === today);
  if (one) return Math.max(0, (now % DAY) / 60 - 1.6);
  const starts = columns.flatMap((c) => c.plans.filter((p) => !p.allDay && !p.hours && onDay(p, c.day)).map((p) => Math.max(0, p.from - c.day * DAY)));
  return Math.max(0, Math.min(8 * 60, ...starts) / 60 - 0.6);
}

// ---- Fitting a tile's room ---------------------------------------------------------------------------------------------------
//
// These only count, in `em`: `wide` and `tall` are the room there is, and `z` is how much larger the letters get. Larger letters
// come first, up to what's pleasant, and then more to see.

const between = (least, n, most) => Math.max(least, Math.min(n, most));
const sum = (list) => list.reduce((n, x) => n + x, 0);
/** From large to small. */
const sizesFrom = (most, least = 1) => { const out = []; for (let z = most; z > least; z -= 0.1) out.push(z); return [...out, least]; };

/**
 * How many times as large as usual letters are, on a frame where people choose that for each tile. This is the only place that decides it.
 * Smaller is always as small as they ask. Larger is as near to it as something fits: `fullest(n)` gives which one, 0 for the one that shows
 * the most, or -1 for nothing. One that shows more may be a little smaller. `least` is what they never get smaller than, by themselves.
 */
export function timesAsLarge(scale, fullest, least = 0) {
  if (scale <= 1) return Math.max(scale, Math.min(1, least));
  const seen = new Map(), at = (n) => (seen.has(n) || seen.set(n, fullest(n / 20)), seen.get(n) < 0 ? Infinity : seen.get(n));
  let n = Math.floor(scale * 20 + 0.01); // in steps of 0.05
  while (n > 20 && at(n) === Infinity) n--;
  const enough = Math.max(20, Math.ceil(n * 0.93));
  while (n > enough && at(n) > at(enough)) n--;
  return n / 20;
}
/** What someone wants of a tile's letters. `em` is how large they usually are, in pixels, and `finger` is whether this screen is touched. */
export const lettersFor = (scale = 1, em = 16, finger = false) => ({
  scale, em,
  /** The smallest they get to show more, before anyone asks for others: still easy to read from a few metres. */
  small: between(0.74, 17 / em, 1),
  /** The same, as if nobody asked for others. */
  get usual() { return scale === 1 ? this : lettersFor(1, em, finger); },
  /** For letters that are `z` times `em`. They don't get smaller than can be read. */
  times: (z, fullest) => timesAsLarge(scale, fullest, 13 / (z * em)),
  /** How high something to press is that's usually `h`, in letters of `z`: small letters don't make it harder to press. As high as it was, or as a finger needs. */
  press: (h, z) => (scale < 1 && finger ? Math.max(h, Math.min(34 / (z * em), h / scale)) : h),
  /** The same for what only comes when there's room for it. */
  roomy: (h, z) => (scale < 1 && finger ? Math.max(h, 34 / (z * em)) : h),
});
const USUAL = lettersFor();

/**
 * What fits in a day or a column. Each of `items` has the heights it can have, the best one first. When they don't all fit at their lowest, the
 * last ones are left out, and `more` is the height of "+2 more". What room is left makes the first ones better, after
 * every one is at least as good as `whole` says. `hidden` is what was left out before.
 */
export function stackIn(items, room, more, hidden = 0, whole) {
  const low = items.map((i) => i.at(-1)), all = sum(low) + (hidden ? more : 0) <= room + 0.001;
  let shown = items.length, left = room - (hidden || !all ? more : 0);
  if (!all) for (shown = 0; shown < items.length && sum(low.slice(0, shown + 1)) <= left + 0.001; shown++);
  left -= sum(low.slice(0, shown));
  let looks = low.slice(0, shown).map((_, i) => items[i].length - 1);
  // First whole names for all of them, where that's asked, and then the rest.
  for (const best of whole ? [whole, () => 0] : [() => 0]) looks = looks.map((now, i) => {
    const look = items[i].findIndex((x, n) => n >= Math.min(now, best(i)) && x - items[i][now] <= left + 0.001);
    left -= items[i][look] - items[i][now];
    return look;
  });
  return { looks, left: items.length - shown + hidden };
}

const LINE = { high: 1.55, head: 1.9, more: 1.35, gap: 1.2, least: 12.5 };
/**
 * How what's coming goes in some room: one line for each event, under each other and then in more columns. `days` is how many lines each day has, and
 * `heads` whether there's a line above each day. Letters are as large as they can be with everything there, or with the first `week` days, and
 * then the rest of the room is for what comes after. A tile as high as it's wide has two columns at most, so that it stays calm. `press` is how high a line has to be to press it, and `need` how wide the longest one is.
 */
export function fitAgenda(days, wide, tall, letters = USUAL, { press = 0, heads = true, week = Infinity, most = 1.5, least = LINE.least, need = 0 } = {}) {
  const all = sum(days), first = sum(days.slice(0, week));
  const exactly = (z, room = tall) => {
    const t = room / z, row = Math.max(LINE.high, press / z), head = heads ? Math.max(LINE.head, (press * 0.73) / z) : 0, list = days.map((n) => ({ head, items: Array(n).fill(row) }));
    const made = (columns, high = t, split = false) => { const it = pack(list, high, columns, LINE.more, split); return { ...it, parts: it.columns, shown: sum(it.columns.flat().map((p) => p.to - p.from)) }; };
    let best = null, columns = 1;
    for (; columns <= Math.max(1, Math.min(Math.max(Math.ceil((wide / room) * 1.2), Math.floor(wide / z / 20)), Math.floor((wide / z + LINE.gap) / (least + LINE.gap)))); columns++) {
      for (const split of columns > 1 ? [false, true] : [false]) { const it = made(columns, t, split); if (!best || it.shown > best.shown) best = { ...it, split, columns }; }
      if (best.whole) break;
    }
    // Columns that are about as long as each other.
    if (best.whole && best.columns > 1) for (let high = t - 0.5; high > 3; high -= 0.5) { const it = made(best.columns, high, best.split); if (!it.whole) break; best = { ...best, ...it, columns: best.columns }; }
    return { z, row, head, columns: best.columns, parts: best.parts, shown: best.shown, whole: best.whole, used: best.used };
  };
  const good = sizesFrom(Math.max(most, 1)).map((z) => exactly(z)).find((it) => it.whole), fullest = exactly(letters.small);
  // Where lines are as high as a finger needs, smaller letters don't always make room for more. And a tile always says more than one three quarters as high.
  const enough = good ? 0 : Math.min(fullest.shown, Math.max(first, exactly(letters.small, tall * 0.74).shown));
  const usual = good ?? sizesFrom(1, letters.small).map((z) => exactly(z)).find((it) => it.shown >= enough && (wide / it.z + LINE.gap) / it.columns - LINE.gap >= need) ?? fullest;
  if (letters.scale === 1) return usual;
  return exactly(usual.z * letters.times(usual.z, (n) => { const z = usual.z * n, it = exactly(z); return n > 1 && (wide / z < 8.5 || !it.shown) ? -1 : all - it.shown; }));
}

const NEXT = { hero: 4.5, wide: 10.5, line: 1.45, least: 11, gap: 0.9 };
/**
 * What's next in a tile that's too small for days: the first event large, and a line for each of those after it, `many` in all. They're under it, or
 * next to it when that shows more.
 */
export function fitNext(many, wide, tall, letters = USUAL) {
  const exactly = (z) => {
    const w = wide / z, t = tall / z, rest = many - 1;
    if (!rest) return { z, shown: 1, columns: 0, rows: 0, hero: [w, t] };
    const under = Math.max(0, Math.floor((t - NEXT.hero - 0.3) / NEXT.line)), across = between(NEXT.wide, w * 0.4, 16), side = w - across - NEXT.gap, high = Math.floor(t / NEXT.line + 0.01);
    const columns = side >= NEXT.least ? between(1, Math.floor((side + NEXT.gap) / (NEXT.least + NEXT.gap)), 4) : 0, beside = Math.min(rest, high * columns);
    if (beside > Math.min(rest, under)) { const used = Math.min(columns, Math.ceil(beside / high)), rows = Math.min(high, Math.ceil(beside / used)); return { z, shown: 1 + beside, beside: true, columns: used, rows, line: Math.min(t / rows, 2), hero: [across, t] }; }
    const rows = Math.min(rest, under), line = rows ? between(NEXT.line, (t - NEXT.hero - 0.3) / rows, 1.8) : 0;
    return { z, shown: 1 + rows, columns: 1, rows, line, hero: [w, rows ? t - 0.3 - rows * line : t] };
  };
  const large = between(1, Math.min(wide / 15, tall / 8.5), 1.6), usual = (many > 1 ? sizesFrom(large, letters.small).map(exactly).find((it) => it.shown === many) : exactly(large)) ?? exactly(letters.small);
  if (letters.scale === 1) return usual;
  return exactly(usual.z * letters.times(usual.z, (n) => { const z = usual.z * n; return wide / z < 8 || tall / z < 4.4 ? -1 : many - exactly(z).shown; }));
}

const DAYROW = { event: 1.5, around: 0.6, least: 2.75, flat: 1.6, close: 1.42 };
/** How many lines each of seven days gets under each other, in letters. Days that don't fit at all are left out at the end. With `today`, the first day is the first one to be shorter. */
function weekRows(counts, wide, tall, press, today) {
  const days = (flat) => {
    const event = flat ? DAYROW.close : DAYROW.event, around = flat ? 0.18 : DAYROW.around, low = Math.max(flat ? DAYROW.flat : DAYROW.least, press), rows = counts.map((n) => Math.max(1, n)), high = () => sum(rows.map((n) => Math.max(low, n * event + around)));
    while (high() > tall + 0.001) {
      const most = Math.max(...rows);
      if (today && rows[0] > 2) rows[0]--;
      else if (most > 1 && most * event + around > low) rows[rows.lastIndexOf(most)]--;
      else if (rows.length > 1) rows.pop();
      else break;
    }
    return { rows, ...(flat && { flat }), hidden: sum(counts) - sum(rows.map((n, i) => Math.min(n, counts[i]))) };
  };
  const it = days(false), flat = (it.hidden || it.rows.length < 7) && wide >= 10 ? days(true) : it;
  return flat.rows.length > it.rows.length || (flat.rows.length === it.rows.length && flat.hidden < it.hidden) ? flat : it;
}
/**
 * How seven days go in a tile, with `counts` events each: next to each other when it's wide enough, or else under each other. Then `rows` says how
 * many lines each day gets. In a low tile a day's name and number are on one line: `flat`. `press` is how high something to press has to be, and
 * `full(z)` says whether letters of that size leave nothing out, next to each other or in a list.
 */
export function fitWeek(counts, wide, tall, letters = USUAL, press = 0, full = () => true) {
  const columns = (z, least) => (wide / z / 7 >= least && tall / z >= 8 ? { look: "columns", z, rows: [], hidden: 0 } : null), list = (z) => ({ look: "list", z, ...weekRows(counts, wide / z, tall / z, press / z) });
  const all = (it) => it.rows.length === 7 && !it.hidden;
  const usual = (columns(1, 4.4) && (sizesFrom(1.5).map((z) => columns(z, z > 1 ? 5.6 : 4.4)).find((it) => it && full(it.z)) ?? sizesFrom(1, letters.small).map((z) => columns(z, 4.4)).find((it) => full(it.z)) ?? columns(letters.small, 4.4)))
    || (sizesFrom(1.4).map((z) => (z === 1 || full(z, true) ? list(z) : null)).find((it) => it && all(it)) ?? sizesFrom(1, letters.small).map(list).find(all) ?? list(letters.small));
  if (letters.scale === 1) return usual;
  const exactly = (z) => (usual.look === "columns" && columns(z, 4.2)) || list(z);
  const fullest = (n) => { const it = exactly(usual.z * n); return it.look === "list" && (wide / it.z < 8.2 || tall / it.z < DAYROW.flat) ? -1 : (it.look === usual.look ? 0 : 1) + (7 - (it.rows.length || 7)) * 50 + it.hidden; };
  return exactly(usual.z * letters.times(usual.z, fullest));
}

const SPLIT = { wide: 40, tall: 27, gap: 0.9, side: 2.9, each: 5.2 };
/**
 * A week on the left and one day by the hour on the right, in a tile with room for both, or else null. `people` is how many columns that day would
 * like: when those would be too narrow to read, everyone's events are next to each other in one, and `columns` is 0.
 */
export function fitSplit(counts, people, wide, tall, letters = USUAL, press = 0) {
  const exactly = (z, w, t) => {
    if (wide / z < w || tall / z < t) return null;
    const left = between(15.5, (wide / z) * 0.42, 21), right = wide / z - left - SPLIT.gap, each = (right - SPLIT.side) / Math.max(1, people);
    return { z, left, right, each, columns: each >= SPLIT.each ? people : 0, ...weekRows(counts, left, tall / z, press / z, true) };
  };
  const roomy = (it) => it && it.rows.length === 7 && !it.hidden && it.columns === people && it.each >= 5.6 && tall / it.z >= 32;
  const usual = sizesFrom(1.5, letters.small).map((z) => exactly(z, SPLIT.wide, SPLIT.tall)).find(roomy) ?? exactly(letters.small, SPLIT.wide, SPLIT.tall);
  if (!usual || letters.scale === 1) return usual;
  return exactly(usual.z * letters.times(usual.z, (n) => { const it = exactly(usual.z * n, 31, 19); return it?.rows.length === 7 ? it.hidden : -1; }), 0, 0);
}

/**
 * Events of one day over each other, like cards: one that starts a good while after another (`near` minutes, so that the name of the one behind can
 * be read) lies on top of it, a step to the right. Only what starts at about the same time is next to each other. Each gets `at` which of `of`
 * lanes it's in, how many it lies on (`depth`), and for how many minutes nothing is on it (`clear`).
 */
export function layersOf(plans, near = 45, shortest = 25, deepest = 2) {
  const out = [];
  let group = [], until = -Infinity;
  const place = (of) => {
    const lanes = Array.from({ length: of }, () => []);
    for (const p of group) {
      const tops = lanes.map((l) => l.filter((s) => s.to > p.from)), free = tops.findIndex((l) => !l.length);
      const on = free >= 0 ? free : tops.map((l, i) => i).filter((i) => tops[i].every((s) => s.depth < deepest && p.from - s.plan.from >= near)).sort((a, b) => tops[a].length - tops[b].length)[0];
      if (on === undefined) return null;
      for (const s of tops[on]) s.clear = Math.min(s.clear, p.from - s.plan.from);
      const to = Math.max(p.to, p.from + shortest);
      lanes[on].push({ plan: p, at: on, of, depth: tops[on].length ? Math.max(...tops[on].map((s) => s.depth)) + 1 : 0, to, clear: to - p.from });
    }
    return lanes.flat();
  };
  const close = () => { for (let of = 1, made = null; group.length && !made; of++) if ((made = place(of))) out.push(...made); group = []; };
  for (const p of [...plans].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (p.from >= until) { close(); until = -Infinity; }
    group.push(p);
    until = Math.max(until, p.to, p.from + shortest);
  }
  close();
  return out.sort((a, b) => a.plan.from - b.plan.from || a.at - b.at);
}

/**
 * How wide each of some days is next to each other in `wide`, when they need at least `needs`: as many of them as fit, and what's left is shared.
 * One that needs more is wider, so that its words stay whole.
 */
export function shareDays(needs, wide, least) {
  const real = needs.map((n) => Math.max(least, n));
  let count = real.length;
  while (count > 1 && sum(real.slice(0, count)) > wide) count--;
  const some = real.slice(0, count);
  // First everyone gets the same, as far as that's enough for those that need less.
  let each = wide / count, rest = some;
  for (let i = 0; i < count; i++) { const large = rest.filter((n) => n > each); if (!large.length) break; each = (wide - sum(some.filter((n) => n > each))) / Math.max(1, some.filter((n) => n <= each).length); }
  return some.map((n) => (count === 1 ? wide : Math.max(n, Math.max(0, each))));
}

/** Days next to each other, each with its own list of `counts` lines: as many as fit, and then as large as they go with everything there. */
export function fitLists(counts, wide, tall, letters = USUAL, press = 0, need = 0) {
  const exactly = (z, least = 10.4) => {
    const across = between(1, Math.floor((wide / z + 0.8) / least), counts.length), row = Math.max(LINE.high, press / z), head = Math.max(LINE.head, (press * 0.73) / z);
    const parts = counts.slice(0, across).map((n, day) => pack([{ head, items: Array(Math.max(1, n)).fill(row) }], tall / z, 1, LINE.more).columns[0].map((p) => ({ ...p, day })));
    return { z, across, row, head, parts, left: sum(parts.map((p) => p[0]?.left ?? 1)) };
  };
  const most = exactly(letters.small), usual = sizesFrom(1.3, letters.small).map((z) => exactly(z)).find((it) => it.across === most.across && !it.left && (wide / it.z + 0.8) / it.across - 0.8 >= need) ?? most;
  if (letters.scale === 1) return usual;
  return exactly(usual.z * letters.times(usual.z, (n) => { const it = exactly(usual.z * n, 9.4); return n > 1 && (wide / it.z < 9 || it.parts.some((p) => !p.length)) ? -1 : (usual.across - it.across) * 20 + it.left; }), 9.4);
}

/**
 * Where each name goes along a line of blocks: in its own block, or in the free space after or before it. Where none of those is long enough, the
 * longest of them has as much of it as fits, and a name that wouldn't be a word any more isn't there at all. Everything is in the same unit. `room` is
 * how long the name can be.
 */
export function placeNames(blocks, end) {
  let taken = 0;
  return blocks.map(({ from, to, need }, i) => {
    const next = blocks[i + 1]?.from ?? end, rooms = { in: to - from, after: next - to, before: from - taken };
    const at = Object.keys(rooms).find((k) => rooms[k] >= need) ?? Object.keys(rooms).sort((a, b) => rooms[b] - rooms[a])[0], room = Math.min(need, rooms[at]);
    taken = at === "after" ? to + room : to;
    return room >= need || room >= Math.max(3.4, need * 0.5) ? { at, room } : null;
  });
}

const pens = new Map();
let pen;
/** How wide some words are, in letters. */
function widthOf(text, font) {
  const key = `${font}\n${text}`;
  if (!pens.has(key)) {
    pen ??= document.createElement("canvas").getContext?.("2d") ?? null;
    if (pens.size > 2000) pens.clear();
    if (pen) pen.font = `600 100px ${font}`;
    pens.set(key, pen ? pen.measureText(text).width / 100 : text.length * 0.5);
  }
  return pens.get(key);
}
/** In how many lines they go, as the browser will break them. */
function linesIn(text, wide, font) {
  let lines = 1, at = 0;
  for (const word of text.split(/\s+/)) {
    const w = widthOf(word, font), space = at ? 0.25 : 0;
    if (at + space + w <= wide) { at += space + w; continue; }
    if (at) { lines++; at = 0; }
    lines += Math.max(0, Math.ceil(w / wide) - 1);
    at = w % wide || w;
  }
  return lines;
}
/** How much smaller a name has to be for its longest word to fit on a line, and not less than can be read. */
const squeeze = (text, wide, font, least = 0.74) => between(least, (wide * 0.96) / Math.max(...text.split(/\s+/).map((w) => widthOf(w, font))), 1);
/** In one line or two: a word that's longer than a line is cut there, because it would break anywhere. */
const foldsIn = (text, wide, font, least) => {
  const em = squeeze(text, wide, font, least), line = (wide / em) * 0.97; // a hair less than there is, as browsers round their letters
  return /\s/.test(text.trim()) && linesIn(text, line, font) > 1 && text.split(/\s+/).every((w) => widthOf(w, font) <= wide / em + 0.01) ? 2 : 1;
};
const fontOf = (root) => getComputedStyle(root).fontFamily ?? "sans-serif";
const titleFont = (root) => getComputedStyle(root).getPropertyValue?.("--font-display").trim() || fontOf(root);
// Letters that arrive late have another width.
globalThis.document?.fonts?.addEventListener?.("loadingdone", () => pens.clear());

const TWO = 2.35; // how tall a row is that has something under the name
/**
 * How the compact tile shows `n` groups: `bars` next to the names ("beside") or under them ("above"), or only `words` when a bar
 * would be too small to read. With one group, each row is a day, and else each day has its groups under it.
 */
export function fitCompact(wide, tall, n, letters = USUAL) {
  const hours = 1.2, one = n === 1, { press, roomy } = letters;
  const bars = (z, look, least, days) => {
    const w = wide / z, t = tall / z, per = one ? 1 : n, title = press(1.7, z), low = press(1.4, z);
    const row = look === "beside" ? Math.max(least, roomy(0, z) + 0.4) : Math.max(least, roomy(1.45, z) + roomy(least - 1.9, z) + 0.45);
    if (look === "beside" ? w < 18 : w < 11.5) return null;
    // Low tiles have the title and the hours on one line, and the lowest only the bars.
    const line = t < 7, head = line ? (t - low >= per * days * row ? low : 0) : hours + title * (one ? 1 : days);
    const each = (t - head) / (per * days);
    return each >= row ? { look, z, days, row: each, title: head > 0, line } : null;
  };
  const looks = (z) => (wide / z >= 28 || (z <= 1 && wide / z >= 18) ? [["beside", wide / z >= 32 ? 1.65 : TWO, TWO]] : []).concat(wide / z >= 14 || z === 1 ? [["above", 3.4, 3.6]] : []);
  // Only words: who, and until when. On two lines, or on one.
  const kinds = [{ two: true, w: 8.6, h: 2.5 }, { two: false, w: 12, h: 1.45 }, { two: false, brief: true, w: 8.6, h: 1.45 }], gap = 0.8;
  const words = (z, k) => { const columns = Math.max(1, Math.floor((wide / z + gap) / (k.w + gap))), rows = Math.floor(tall / z / roomy(k.h, z)); return { look: "words", z, two: k.two, brief: !!k.brief, columns, rows, room: wide / z >= k.w ? columns * rows : 0 }; };
  const everyone = (it) => ({ ...it, columns: Math.min(it.columns, Math.ceil(n / Math.min(n, it.rows))), shown: n });
  const usual = () => {
    // As many days as there's room for when letters are still easy to read, up to four of them, and then as large as those go.
    const most = one ? 7 : 4, several = (z, from) => { for (let days = most; days >= from; days--) for (const [look, least] of looks(z)) { const it = bars(z, look, look === "above" ? 3.4 : days === 2 && wide / z >= 32 ? 1.65 : 2, days); if (it) return it; } return null; }, goal = letters.small < 1 ? several(Math.max(0.78, letters.small), 2)?.days : 0;
    if (goal) for (const z of sizesFrom(1.7, letters.small)) { const it = several(z, goal); if (it) return it; }
    for (const z of sizesFrom(1.7)) for (const [look, least, good] of looks(z)) {
      for (let days = 7; days > 1; days--) { const it = bars(z, look, days > 2 ? good : least, days); if (it) return it; }
    }
    for (const z of sizesFrom(1.7)) for (const [look, , good] of looks(z)) { const it = bars(z, look, good, 1); if (it) return it; }
    const small = bars(1, "beside", 1.3, 1) ?? bars(1, "above", 3.2, 1);
    if (small) return small;
    for (const brief of [false, true]) for (const z of sizesFrom(2.2)) for (const k of kinds.filter((k) => !!k.brief === brief)) { const it = words(z, k); if (it.room >= n) return everyone(it); }
    const close = kinds.slice(1).map((k) => words(1, { ...k, h: 1.3 })), it = close.find((k) => k.room >= n) ?? close.sort((a, b) => b.room - a.room)[0];
    if (it.room >= n) return { ...it, shown: n };
    return { ...it, shown: Math.max(1, it.room - 1) }; // the last place is for "and 3 more"
  };
  /** Everything there is in letters of exactly `z`, from the most to the least. */
  const exactly = (z) => {
    for (let days = 7; days > 0; days--) for (const [look, least, good] of [["beside", wide / z >= 32 ? 1.65 : TWO, TWO], ["above", 3.4, 3.6]]) {
      const it = bars(z, look, days > 2 ? good : days > 1 ? least : look === "beside" ? 1.3 : 3.2, days);
      if (it) return it;
    }
    for (const k of kinds) { const it = words(z, k); if (it.room >= n) return everyone(it); }
    const it = kinds.map((k) => words(z, k)).sort((a, b) => b.room - a.room)[0];
    return it.room > Math.min(n - 1, 2) ? { ...it, shown: it.room - 1 } : null;
  };
  const less = (it) => (!it ? -1 : it.look === "words" ? 10 + n - it.shown : 7 - it.days);
  const asUsual = USUAL === letters || letters.scale === 1 ? null : fitCompact(wide, tall, n, letters.usual);
  if (!asUsual) return usual();
  const times = letters.times(asUsual.z, (m) => less(exactly(asUsual.z * m))), z = asUsual.z * times, it = times === 1 ? null : exactly(z);
  // Smaller letters never show less than usual.
  return it && (times > 1 || less(it) <= less(asUsual)) ? { ...it, usual: asUsual } : { ...asUsual, z, usual: asUsual, ...(asUsual.row ? { row: asUsual.row / times } : {}) };
}

/**
 * Divides days over columns, whole rows only. Each has the height of its `head` and of its `items`, and `more` is the height of "and
 * 3 more". With `split`, a day also goes on in the next column when it would fit there as a whole. Gives for each column its `parts`: which day, and which of its items. A day that's cut says how many are `left` out.
 */
export function pack(days, tall, columns, more, split = false) {
  const out = [[]];
  let left = tall, whole = true;
  const next = () => { out.push([]); left = tall; };
  days: for (const [day, { head, items }] of days.entries()) {
    const all = head + sum(items), last = () => out.length === columns;
    const starts = () => all <= left || head + items[0] + (last() ? more : 0) <= left;
    if (all > left && !last() && (split && items.length > 2 ? left < head + items[0] + items[1] : all <= tall || !starts())) next();
    if (!starts() && out.at(-1).length) { whole = false; break; }
    let part = { day, from: 0, to: 0, left: 0 };
    out.at(-1).push(part);
    left -= head;
    for (let i = 0; i < items.length; i++) {
      if (sum(items.slice(i)) > left && items[i] + (last() ? more : 0) > left) {
        if (last()) { part.left = items.length - i; whole = false; break days; }
        next();
        out.at(-1).push(part = { day, from: i, to: i, left: 0 });
        left -= head;
      }
      left -= items[i];
      part.to = i + 1;
    }
  }
  return { columns: out, whole, used: out.length > 1 ? tall : tall - left };
}

/** Which hours a tile shows in `tall`: everything that's planned when that fits, and more when there's room. Or else from about now on. */
export function hoursFor(spans, tall, now = null) {
  let from = Math.floor(Math.min(8 * 60, now ?? DAY, ...spans.map((s) => s[0])) / 60), to = Math.min(24, Math.ceil(Math.max(18 * 60, now ?? 0, ...spans.map((s) => s[1])) / 60));
  const most = Math.floor(tall / 1.4);
  if (to - from > most) { from = between(from, now === null ? from : Math.floor(now / 60) - 1, to - most); return [from, from + most]; }
  while (tall / (to - from) > 3 && to - from < 24) { if (to < 22 || from === 0) to++; else from--; }
  return [from, to];
}

/** What a tile says when there are no plans to draw: today's date like on a paper calendar, so that it's worth looking at anyway. */
const LEAF = `
  .bare { width: 100%; height: 100%; container-type: size; }
  .bare > * { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; text-align: center; border-radius: inherit; padding: 3cqmin 4cqw; gap: 3cqmin 4cqw; flex-direction: column; }
  .leaf { --h: min(56cqh, 84cqw, 26em); flex: none; width: calc(var(--h) * .95); height: var(--h); border-radius: calc(var(--h) * .1); overflow: hidden; background: var(--field); box-shadow: inset 0 0 0 1px var(--line); display: grid; grid-template-rows: 24% 1fr auto; text-align: center; }
  .leaf i { font: 600 calc(var(--h) * .13)/1 var(--font); display: grid; place-content: center; background: var(--accent); color: var(--on-accent); } .leaf b { font: 700 calc(var(--h) * .46)/1 var(--font-display); align-self: center; } .leaf small { font-size: calc(var(--h) * .12); line-height: 1; padding-bottom: calc(var(--h) * .09); color: var(--dim); }
  .say { display: grid; gap: .25em; font-size: clamp(1em, min(6cqh, 7.6cqw), 3.8em); line-height: 1.25; text-wrap: balance; min-width: 0; } .say b { font: 700 1.2em/1.15 var(--font-display); } .say span { color: var(--dim); }
  @container (min-aspect-ratio: 5/4) { .bare > * { flex-direction: row; } .leaf { --h: min(82cqh, 36cqw, 26em); } .say { text-align: start; font-size: clamp(.85em, min(21cqh, 4.8cqw), 3.8em); } }
  @container (max-width: 15.001em) and (min-aspect-ratio: 5/4) { .leaf { --h: min(78cqh, 34cqw); } }
  .alone .leaf { --h: min(94cqh, 94cqw, 26em); }
  @container (max-width: 10.5em) { .leaf { --h: min(42cqh, 84cqw); } }
  @container ((max-width: 10.5em) and (max-height: 10.5em)) or ((max-width: 15.001em) and (max-height: 8em)) { .bare:not(.alone) .leaf { display: none; } .say { font-size: 1.15em; } }
  @container (max-height: 8em) { .leaf { grid-template-rows: 30% 1fr; } .leaf small { display: none; } .leaf i { font-size: calc(var(--h) * .17); } .leaf b { font-size: calc(var(--h) * .52); } }
`;
const leafFor = (day) => h("div", { class: "leaf", "aria-hidden": "true" }, h("i", null, dated(day, { weekday: "long" })), h("b", null, dated(day, { day: "numeric" })), h("small", null, dated(day, { month: "long" })));
const bare = (day, say, act, larger = 1) => h("div", { class: `bare${say.length ? "" : " alone"}`, style: larger === 1 ? {} : { "font-size": `${1 / larger}em` } }, h("button", { onclick: act }, leafFor(day), say.length > 0 && h("div", { class: "say" }, h("b", null, say[0]), say[1] && h("span", null, say[1]))));
/** Makes what `bare` drew as large as someone wants it. Only words that get a good deal larger are worth the date. */
function fitBare(root, letters) {
  const box = root.querySelector(".bare > button"), leaf = box?.querySelector(".leaf"), say = box?.querySelector(".say");
  // In the smallest tiles on a phone there's only room for the first line.
  if (say?.children[1] && say.offsetHeight > box.clientHeight) say.children[1].remove();
  if (!box || letters.scale === 1) return;
  const size = say ? parseFloat(getComputedStyle(say).fontSize) : 0, high = leaf.offsetHeight, em = parseFloat(getComputedStyle(box).fontSize);
  const set = (n, date) => { say?.style.setProperty("font-size", `${size * n}px`); leaf.style.setProperty("--h", `${high * date}px`); leaf.style.display = date ? "" : "none"; };
  const fits = (n, date) => {
    set(n, date);
    const all = box.getBoundingClientRect(), inside = [say, high && date ? leaf : null].filter(Boolean).map((e) => e.getBoundingClientRect());
    return inside.every((r) => r.top >= all.top - 1 && r.bottom <= all.bottom + 1 && r.left >= all.left - 1 && r.right <= all.right + 1) && (!say || say.scrollWidth <= say.clientWidth + 1);
  };
  const z = (size || em) / em, most = letters.scale > 1 ? letters.times(z, (n) => (fits(n, n) ? 0 : -1)) : letters.scale;
  const both = letters.times(z, (n) => (fits(n, Math.min(n, most)) ? 0 : -1)), words = say && letters.scale > 1 ? letters.times(z, (n) => (fits(n, 0) ? 0 : -1)) : 0;
  if (words > both * 1.25) set(words, 0);
  else set(both, Math.min(both, most));
}
/** A message in two lines gets a box as wide as its words, so it's in the middle and not at the left with room next to it. */
function hug(root) {
  const say = root.querySelector(".say"), range = document.createRange();
  if (!say) return;
  range.selectNodeContents(say);
  const wide = Math.max(...[...say.children].map((e) => { range.selectNodeContents(e); return range.getBoundingClientRect().width; }));
  if (wide < say.clientWidth - 2) say.style.width = `${Math.ceil(wide) + 1}px`;
}
/** Today, before the server half has said it. */
const todayHere = () => dayOf(-new Date().getTimezoneOffset() + Date.now() / 60_000);
/** Letters `z` times as large as they usually are. In a tile, `1em` already has in it what someone wants. */
const setSize = (root, frame, z) => root.style.setProperty("--z", z / (frame.text ?? 1));
const lettersIn = (frame, room) => lettersFor(frame.text ?? 1, room.em, matchMedia("(pointer: coarse)").matches);
/** How large a tile's room is, in letters of the usual size. */
function roomIn(root, frame) {
  setSize(root, frame, 1);
  const s = getComputedStyle(root), em = parseFloat(s.fontSize) || 16;
  return { em, wide: (root.clientWidth - (parseFloat(s.paddingLeft) || 0) * 2) / em, tall: (root.clientHeight - (parseFloat(s.paddingTop) || 0) - (parseFloat(s.paddingBottom) || 0)) / em };
}
/** Whether the words in `e`, which are on one line, don't all fit. */
function isCut(e) {
  const range = document.createRange(), s = getComputedStyle(e);
  range.selectNodeContents(e);
  return range.getBoundingClientRect().width + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) > e.getBoundingClientRect().width + 0.1;
}
/** Letters that arrive late have another width, so what was measured is wrong. Gives what stops it. */
function onFonts(act) {
  document.fonts?.addEventListener("loadingdone", act);
  return () => document.fonts?.removeEventListener("loadingdone", act);
}

// ---- Compact: who's busy, and when -----------------------------------------------------------------------------------------

const COMPACT = `
  .compact { position: relative; height: 100%; font-size: calc(var(--z, 1) * 1em); padding: calc(.45em / var(--z, 1) / var(--text-scale, 1)) calc(.65em / var(--z, 1) / var(--text-scale, 1)); overflow: hidden; }
  .head1 { position: relative; height: 1.7em; }
  .title { display: flex; align-items: baseline; gap: .5em; height: 1.7em; padding: 0 .2em; margin-left: -.2em; border-radius: .3em; line-height: 1.6; max-width: 100%; white-space: nowrap; overflow: hidden; }
  .title b { font: 700 1.2em/1.3 var(--font-display); } .title span { color: var(--dim); font-size: .9em; overflow: hidden; text-overflow: ellipsis; }
  .now { position: absolute; z-index: 2; bottom: .08em; translate: -50% 0; padding: 0 .6em; border-radius: .7em; background: var(--accent); color: var(--on-accent); font-size: .78em; line-height: 1.4; font-weight: 700; pointer-events: none; }
  .row { height: var(--row); padding-bottom: .3em; display: grid; grid-template-columns: var(--who) minmax(0, 1fr); align-items: center; }
  .who { min-width: 0; height: 100%; display: flex; align-items: center; gap: .45em; padding-right: .5em; line-height: 1.15; border-radius: .3em; }
  .who .ff-face { flex: none; font-size: var(--f, .8em); } .who .spot { font-size: 1.3em; }
  .who div { flex: 1; min-width: 0; display: flex; gap: 0 .5em; align-items: baseline; justify-content: space-between; } .who b, .who small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .who b { font-weight: 700; font-size: var(--b, 1em); } .who small { flex: none; max-width: 100%; font-size: var(--s, .8em); color: var(--dim); } .who small.on { color: var(--ink); }
  .two .who div { flex-direction: column; justify-content: center; align-items: stretch; } .two .who b { font-size: var(--b, 1.05em); } .two .who small { font-size: var(--s, .85em); }
  .thin .who .ff-face, .thin .who .spot { display: none; } .thin .who { border-left: .22em solid var(--c); padding-left: .35em; margin-block: .1em; }
  .above .row { grid-template-columns: minmax(0, 1fr); grid-template-rows: var(--name, 1.45em) minmax(0, 1fr); padding-bottom: .45em; } .above .who { padding-right: .1em; }
  .bar { position: relative; min-width: 0; height: 100%; border-radius: .5em; background: var(--field); cursor: pointer; }
  .bar.today { background: linear-gradient(90deg, color-mix(in srgb, var(--field) 42%, transparent) var(--at), var(--field) 0); }
  .notch::before { content: ""; position: absolute; z-index: 2; left: var(--at); top: -.3em; translate: -50% 0; border: .34em solid transparent; border-top-color: var(--accent); border-bottom: 0; pointer-events: none; }
  .chunk { position: absolute; min-width: .35em; background: var(--c); color: #fff; border-radius: .5em; overflow: hidden; padding: 0 .45em; font-size: .9em; line-height: 1.2; font-weight: 600; text-align: left; box-shadow: 0 0 0 1px color-mix(in srgb, #fff 30%, transparent); display: flex; flex-direction: column; justify-content: center; }
  .chunk b, .chunk small { flex: none; font-weight: inherit; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .chunk small { font-size: .88em; font-weight: 400; }
  .chunk.tall b { white-space: normal; overflow-wrap: break-word; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); }
  .chunk.usual { background: color-mix(in srgb, var(--c) 24%, transparent); color: var(--ink); box-shadow: none; font-weight: 400; }
  .chunk.little { padding: 0; } .chunk.over { opacity: .5; }
  .chunk:focus-visible { outline-offset: -.16em; outline-color: currentColor; }
  .tag { position: absolute; z-index: 1; display: flex; align-items: center; font-size: .9em; font-weight: 600; line-height: 1.2; color: var(--ink); white-space: nowrap; pointer-events: none; } .tag span { overflow: hidden; text-overflow: ellipsis; } .tag.over { opacity: .65; }
  .scale { position: relative; height: 1.2em; margin-left: var(--who); color: var(--dim); }
  .scale > span { position: absolute; top: .15em; font-size: .8em; line-height: 1.2; transform: translateX(-50%); white-space: nowrap; } .scale > .now { top: 0; bottom: auto; transform: none; line-height: 1.4; }
  .line .title { height: 1.4em; line-height: 1.3; } .line .title span { display: none; } .line .scale { position: absolute; top: .55em; left: calc(.65em / var(--z, 1) / var(--text-scale, 1)); right: calc(.65em / var(--z, 1) / var(--text-scale, 1)); pointer-events: none; }
  .words { height: 100%; display: grid; grid-auto-flow: column; gap: 0 .8em; grid-template: repeat(var(--rows), minmax(0, 1fr)) / repeat(var(--columns), minmax(0, 1fr)); }
  .words .who { padding-right: 0; } .words .and { color: var(--dim); font-size: .9em; }
  .tell { position: absolute; z-index: 3; left: var(--who); right: 0; margin: 0 .7em; padding: .4em .7em; border-radius: .4em; background: var(--accent); color: var(--on-accent); line-height: 1.3; display: grid; gap: .1em; box-shadow: 0 .2em .7em rgb(0 0 0 / .3); pointer-events: none; }
  .tell p { display: flex; gap: .6em; justify-content: space-between; } .tell b { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tell span { flex: none; }
  .thin .tell, .above .tell { left: 0; }
  @media (prefers-reduced-motion: no-preference) { .tell { animation: in .15s ease-out; } @keyframes in { from { opacity: 0; translate: 0 -.2em; } } }
  @media (pointer: coarse) { .compact { font-size: max(calc(var(--z, 1) * 1em), 13px); } }
`;

/** In a tile this small, when everyone is busy can't be read from a few steps away. It has the next event then. */
const isSmall = ({ wide, tall }) => wide < 26 && tall < 13.6;

function mountCompact(el, frame) {
  const words = wordsFor(frame.settings), wanted = new Set((frame.settings.groups ?? []).map((g) => g.value));
  const root = h("div", { class: "compact" });
  el.replaceChildren(h("style", null, BASE + LEAF + COMPACT), root);
  let telling = null, hush = null;
  const measured = roomIn(root, frame), small = isSmall(measured.wide > 0 ? measured : { wide: (frame.cols ?? 12) * 3.3 - 1.8, tall: (frame.rows ?? 6) * 3.3 - 1.4 });

  /** "Free until 3 pm". For everyone together it's about plans: that nothing is shared doesn't make everyone free. */
  function status(g, plans, now, end) {
    const { busy, until } = untilWhen(plans, now), nobody = g.id === "everyone";
    if (busy) return busyFor(plans, now, end, words);
    if (until === null || until >= end) return plans.some((p) => p.to > end - DAY && p.from < end) ? (nobody ? "Nothing more" : "Free from now") : nobody ? "Nothing today" : "Free all day";
    return `${nobody ? "Nothing" : "Free"} until ${words.time(until)}`;
  }
  function tell(row, lines) {
    telling?.remove();
    clearTimeout(hush);
    telling = h("div", { class: "tell", role: "status" }, lines);
    root.append(telling);
    const a = row.getBoundingClientRect(), all = root.getBoundingClientRect(), most = all.height - 4;
    if (frame.text > 1 && telling.offsetHeight > most) telling.style.fontSize = `${most / telling.offsetHeight}em`;
    const tall = telling.offsetHeight, below = a.bottom - all.top + 2;
    telling.style.top = `${below + tall <= all.height ? below : Math.max(2, a.top - all.top - tall - 2)}px`;
    hush = setTimeout(() => { telling?.remove(); telling = null; feed.redraw(); }, 8_000);
  }

  function draw(data, problem) {
    if (telling) return; // it's for a few seconds, and then everything is drawn again
    const groups = data ? data.groups.filter((g) => (wanted.size ? wanted.has(g.id) : !g.past)) : [];
    const say = emptyWords(data, problem, groups.length, maySetUp(frame)), room = roomIn(root, frame), letters = lettersIn(frame, room);
    if (say) { root.className = "compact"; root.replaceChildren(bare(data?.today ?? todayHere(), say, () => (data && !data.any && maySetUp(frame) ? frame.openSetup() : frame.openFull()))); fitBare(root, letters); return void (!data && problem && hug(root)); }
    if (small) {
      const now = feed.now(), ids = new Set(groups.map((g) => g.id)), list = upcoming(choose(data.plans, (c) => ids.has(c.group)), now, 30);
      root.className = "compact";
      if (list.length) return drawSmall(frame, root, { words, list, now, today: data.today, room, letters, act: (p) => frame.openFull({ day: dayText(Math.max(data.today, dayOf(p.from))) }) });
      root.replaceChildren(bare(data.today, ["No events", "in the next two weeks"], () => frame.openFull()));
      return fitBare(root, letters);
    }
    const fit = fitCompact(room.wide, room.tall, groups.length, letters), press = (h) => letters.press(h, fit.z), roomy = (h) => letters.roomy(h, fit.z), wide = room.wide / fit.z, now = feed.now(), page = (day) => frame.openFull({ day: dayText(day) });
    const of = (g) => data.plans.filter((p) => p.busy && p.groups[0].id === g.id), nowSays = (g) => status(g, of(g), now, (data.today + 1) * DAY);
    const label = (g, name, text, brief = text) => [who(frame, g), h("div", null, h("b", null, name), h("small", { class: text.startsWith("Busy") ? "on" : "" }, brief))];
    setSize(root, frame, fit.z);
    // Another look has its names a little larger or smaller, but nobody asked for that.
    const under = fit.usual && (fit.usual.two ?? (fit.usual.look === "beside" && fit.usual.row >= TWO));
    for (const [name, size] of [["--b", under ? 1.05 : 1], ["--s", under ? 0.85 : 0.8]]) root.style.setProperty(name, fit.usual ? `${size}em` : "");

    if (fit.look === "words") {
      const missing = groups.length - fit.shown;
      root.className = `compact${fit.two ? " two" : ""}${wide / fit.columns < 10 ? " thin" : ""}`;
      return root.replaceChildren(h("div", { class: "words", style: { "--columns": fit.columns, "--rows": Math.ceil((fit.shown + !!missing) / fit.columns) } },
        groups.slice(0, fit.shown).map((g) => h("button", { class: "who", key: g.id, style: { "--c": g.color }, "aria-label": `${g.name}: ${nowSays(g)}`, onclick: () => page(data.today) }, label(g, g.name, nowSays(g), fit.brief ? nowSays(g).replace(/^Busy u/, "U").replace(/^(Free|Nothing) .*/, "$1") : undefined))),
        missing > 0 && h("button", { class: "who and", onclick: () => page(data.today) }, `and ${missing} more`)));
    }

    const only = groups.length === 1 ? groups[0] : null, font = fontOf(root), days = Array.from({ length: fit.days }, (_, i) => data.today + i);
    const above = fit.look === "above", thin = !above && wide < 24, asDay = only && (fit.title || days.length > 1), named = (g, day) => (!asDay ? g.name : day < data.today + 2 ? dayName(day, data.today) : dated(day, { weekday: "long" }));
    const face = between(0.6, (fit.row - 0.5) / 1.6, 1.05), longest = Math.max(...(asDay ? days.map((day) => widthOf(named(only, day), font)) : groups.map((g) => widthOf(g.name, font))));
    const side = above ? 0 : between(4.6, longest * 1.04 + 0.75 + (thin ? 0.6 : asDay ? 0 : face * 1.5 + 0.45), thin ? 7.6 : 11);
    root.className = `compact ${fit.look}${thin ? " thin" : ""}${fit.line ? " line" : ""}`;
    for (const [name, size] of [["--who", side], ["--row", fit.row], ["--name", roomy(1.45)], ["--f", above ? 0.85 : face]]) root.style.setProperty(name, `${size}em`);
    const high = (fit.row - (above ? roomy(1.45) + 0.45 : 0.3)) / 0.9; // of a bar, in its own letters

    const busy = (g, day) => of(g).filter((p) => onDay(p, day)).map((p) => ({ ...p, a: Math.max(0, p.from - day * DAY), b: Math.min(DAY, p.to - day * DAY) }));
    let from = 7 * 60, to = 22 * 60;
    for (const day of days) for (const g of groups) for (const p of busy(g, day)) { from = Math.min(from, p.a); to = Math.max(to, p.b); }
    from = Math.floor(Math.min(from, now % DAY) / 60) * 60;
    to = Math.ceil(Math.max(to, (now % DAY) + 1) / 60) * 60;
    const barWide = wide - side, em = (min) => ((min - from) / (to - from)) * barWide, x = (min) => (em(min) / barWide) * 100, nowAt = em(now % DAY);
    const step = [1, 2, 3, 4, 6].find((s) => (barWide / ((to - from) / 60)) * s > 3) ?? 6, hours = [];
    for (let m = Math.ceil(from / 60 / step) * step; m * 60 < to; m += step) if (x(m * 60) > (fit.line && above ? 40 : 3) && x(m * 60) < 96 && !(fit.line && Math.abs(em(m * 60) - nowAt) < 3)) hours.push(m);

    const drawBar = (g, day) => {
      const mine = busy(g, day), first = day * DAY, today = day === data.today;
      const bar = h("div", { class: `bar${today ? " today" : ""}${today && (above || (!fit.title && (asDay || g === groups[0]))) ? " notch" : ""}`, style: { "--c": g.color, "--at": `${x(now % DAY)}%` } });
      const about = (list) => list.slice(0, 4).map((p) => h("p", null, h("b", null, titleOf(p)), h("span", null, words.on(p, day)))).concat(list.length > 4 ? [h("p", null, `and ${list.length - 4} more`)] : [], [h("p", null, h("span", null, g.name))]);
      const join = (list) => stretches(list.map((p) => ({ ...p, from: p.a, to: p.b, real: p }))).map((s) => ({ a: s.from, b: s.to, plans: s.plans.map((p) => p.real) }));
      // Plans at the same time are under each other in a bar that's tall enough, and one piece in a lower one.
      const apart = (s) => {
        const spots = sideBySide(s.plans.map((p) => ({ ...p, from: p.a, to: p.b, real: p })), 0), lanes = Math.max(...spots.map((q) => q.of));
        return lanes > 1 && high / lanes >= Math.max(1.3, roomy(0) / 0.9) ? spots.map((q) => ({ a: q.plan.a, b: q.plan.b, plans: [q.plan.real], at: q.at, lanes: q.of })) : [s];
      };
      const titled = (s) => s.plans.map(titleOf).filter((t, i, all) => all.indexOf(t) === i).join(", ");
      const front = join(mine.filter((p) => !p.hours)).flatMap(apart).map((s) => {
        const title = titled(s), { at = 0, lanes = 1 } = s, across = em(s.b) - em(s.a), lines = Math.max(1, Math.floor((high / lanes - 0.3) / 1.2)), need = widthOf(title, font) * 0.92 + 0.95, word = Math.max(...title.split(/\s+/).map((w) => widthOf(w, font))) * 0.92 + 0.95;
        const folded = lines > 1 && across >= word ? linesIn(title, (across - 0.95) / 0.92, font) : 9;
        return { ...s, at, lanes, title, lines, across, from: em(s.a), to: em(s.b), need: folded <= lines ? Math.min(need, across) : need };
      }).sort((p, q) => p.from - q.from);
      // A name never goes over another block. Those that are on a line of their own only have to look out for that line.
      const where = new Map(), taken = [];
      for (const s of front) { const near = s.lanes === 1 ? front : front.filter((o) => o.lanes === 1 || o.at === s.at); where.set(s, placeNames(near, barWide)[near.indexOf(s)]); }
      const spot = (s) => ({ top: `${(s.at * 100) / s.lanes}%`, height: `calc(${100 / s.lanes}% - ${s.at < s.lanes - 1 ? 1 : 0}px)` });
      const open = (s, more = []) => (e) => { e.stopPropagation(); tell(bar, about([...s.plans, ...more])); };
      const chunks = front.map((s) => {
        const { at: place, room: long } = where.get(s) ?? {}, inside = place === "in", over = today && first + s.b <= now ? " over" : "", room = (s.across - 0.95) / 0.92, used = inside ? Math.min(s.lines, s.need <= s.across ? linesIn(s.title, room, font) : 1) : 1, timed = inside && s.lines > used && room >= 5.5;
        if (place === "after") taken.push([s.to, s.to + long]);
        if (place === "before") taken.push([s.from - long, s.from]);
        taken.push([s.from, s.to]);
        return [h("button", { class: `chunk${s.across < 2.2 ? " little" : ""}${used > 1 ? " tall" : ""}${over}`, key: `${day}${s.plans[0].key}`, style: { left: `${x(s.a)}%`, width: `calc(${x(s.b) - x(s.a)}% - 1px)`, ...spot(s), "--lines": used }, "aria-label": `${s.title}, ${words.range(first + s.a, first + s.b)}`, onclick: open(s, mine.filter((p) => p.hours && p.a < s.b && p.b > s.a)) }, inside && h("b", null, s.title), timed && h("small", null, words.range(first + s.a, first + s.b))),
          !inside && place && h("span", { class: `tag${over}`, "aria-hidden": "true", style: { ...spot(s), "max-width": `${(long - 0.5) / 0.9}em`, ...(place === "after" ? { left: `calc(${x(s.b)}% + .4em)` } : { right: `calc(${100 - x(s.a)}% + .4em)` }) } }, h("span", null, s.title))];
      });
      // The name of regular hours goes where nothing is in front of it.
      const behind = join(mine.filter((p) => p.hours)).map((s) => {
        const title = titled(s), a = em(s.a), b = em(s.b), need = widthOf(title, font) * 0.9 + 0.8, edges = taken.filter(([f, t]) => t > a && f < b).sort((p, q) => p[0] - q[0]);
        let at = a, gap = null;
        for (const [f, t] of [...edges, [b, b]]) { if (f - at >= need) { gap = [at, f]; break; } at = Math.max(at, t); }
        return h("button", { class: "chunk usual", key: `${day}${s.plans[0].key}`, style: { left: `${x(s.a)}%`, width: `calc(${x(s.b) - x(s.a)}% - 1px)`, top: "0", height: "100%", ...(gap ? { "padding-left": `${(gap[0] - a) / 0.9 + 0.45}em`, "padding-right": "0" } : {}) }, "aria-label": `${title}, ${words.range(first + s.a, first + s.b)}`, onclick: open(s) }, gap && h("b", null, title));
      });
      bar.append(...behind, ...chunks.flat().filter(Boolean));
      bar.addEventListener("click", (e) => {
        const box = bar.getBoundingClientRect(), at = from + ((e.clientX - box.left) / box.width) * (to - from);
        const before = Math.max(0, ...mine.filter((p) => p.b <= at).map((p) => p.b)), after = Math.min(DAY, ...mine.filter((p) => p.a > at).map((p) => p.a));
        const span = !before && after === DAY ? "all day" : after === DAY ? `from ${words.time(before)} on` : !before ? `until ${words.time(after)}` : `from ${words.range(before, after)}`;
        tell(bar, h("p", null, g.id === "everyone" ? `Nothing for everyone ${span}` : `${g.name} is free ${span}`));
      });
      return { bar, mine };
    };
    const row = (g, day) => {
      const { bar, mine } = drawBar(g, day), start = Math.min(...mine.map((p) => p.a));
      const text = day === data.today ? nowSays(g) : !mine.length ? (g.id === "everyone" ? "Nothing" : "Free") : start ? `Busy from ${words.time(start)}` : "Busy early", name = named(g, day);
      // Next to a bar, how long it's so is in the bar. Above it, there's room to say it.
      return h("div", { class: "row", style: { "--c": g.color } }, h("button", { class: "who", key: `${day}${g.id}`, "aria-label": `${name}: ${text}`, onclick: () => page(day) }, !asDay && who(frame, g), h("div", null, h("b", null, name), above && h("small", { class: text.startsWith("Busy") ? "on" : "" }, text))), bar);
    };
    /** The line above a day's bars, with the mark for now right above them. The date makes way for it. */
    const title = (day, name, more) => {
      if (!fit.title) return null;
      const end = widthOf(name, font) * 1.28 + 0.6, at = Math.max(end + 1.5, side + nowAt), dateWide = widthOf(more, font) * 0.88 + 0.4, mark = day === data.today && !fit.line && !above;
      const shift = mark && at - 1.9 < end + dateWide, fits = !shift || at + 2 + dateWide <= wide;
      return h("div", { class: "head1", style: letters.scale < 1 || fit.line ? { height: `${press(fit.line ? 1.4 : 1.7)}em` } : {} }, h("button", { class: "title", key: `title${day}`, style: letters.scale < 1 ? { height: `${press(fit.line ? 1.4 : 1.7)}em` } : {}, onclick: () => page(day) }, h("b", null, name), fits && h("span", { style: shift ? { "margin-left": `${(at + 1.75 - end) / 0.9}em` } : {} }, more)), mark && h("span", { class: "now", "aria-hidden": "true", style: { left: `calc(${at}em / .78)` } }, "Now"));
    };
    root.replaceChildren(...[only ? [title(data.today, only.name, longDay(data.today, data.today)), days.map((day) => row(only, day))] : days.map((day) => [title(day, dayName(day, data.today), day < data.today + 2 ? longDay(day, data.today) : ""), groups.map((g) => row(g, day))]),
      fit.title && h("div", { class: "scale", "aria-hidden": "true" }, hours.map((m) => h("span", { style: { left: `${x(m * 60)}%` } }, words.hour(m))), fit.line && h("span", { class: "now", style: { left: `${x(now % DAY)}%` } }, "Now"))].flat(9).filter(Boolean));
  }
  const feed = live(el, frame, { range: (today) => [today, today + (small ? 15 : 7)], busy: !small, draw }), fonts = onFonts(() => feed.redraw());
  void feed.load();
  return () => { clearTimeout(hush); fonts(); feed.done(); };
}

// ---- Standard: a month, a week, a few days, or a list -------------------------------------------------------------------------

const STANDARD = `
  .standard { position: relative; height: 100%; font-size: calc(var(--z, 1) * 1em); padding: calc(.5em / var(--z, 1) / var(--text-scale, 1)) calc(.6em / var(--z, 1) / var(--text-scale, 1)); overflow: hidden; }
  .tile { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: .25em; } .tile.bald { grid-template-rows: minmax(0, 1fr); }
  .big { display: block; justify-self: start; max-width: 100%; font: 700 1.25em/1.3 var(--font-display); padding: 0 .2em; border-radius: .3em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .close { flex: none; width: 2em; height: 2em; display: grid; place-content: center; border-radius: 50%; background: var(--field); }
  .aside { height: 100%; min-height: 0; overflow: auto; scrollbar-width: none; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5em; align-items: start; padding: .2em; }
  .split { min-height: 0; display: grid; gap: .5em 1em; } .split > * { min-height: 0; min-width: 0; } .split.beside, .split.above { height: 100%; align-content: center; } .split.stretch { height: 100%; } .split.beside { grid-template: minmax(0, 1fr) / 2fr 3fr; } .beside .list { align-content: center; } .beside .aside { align-content: center; }
  .head2 { display: flex; align-items: center; justify-content: space-between; gap: .6em; min-width: 0; } .head2 .big { flex: none; }
  .hint { min-width: 0; display: flex; align-items: center; gap: .5em; padding: .22em .8em .22em .35em; border-radius: 1.2em; background: var(--field); font-size: .9em; line-height: 1.3; white-space: nowrap; } .hint b { min-width: 0; overflow: hidden; text-overflow: ellipsis; } .hint > span:last-child { flex: none; color: var(--dim); }
  .some { min-height: 0; display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; }
  .heads, .whole, .later { display: grid; } .heads button { text-align: center; line-height: 1.2; padding: .1em 0 .25em; border-radius: .3em; min-width: 0; }
  .heads small { display: block; font-size: .75em; color: var(--dim); } .heads b { display: inline-block; min-width: 1.7em; line-height: 1.6; border-radius: 1em; font-weight: 600; } .heads .today b { background: var(--accent); color: var(--on-accent); }
  .whole { border-bottom: 1px solid var(--line); padding-bottom: .15em; row-gap: .1em; } .whole .chip { margin: 0 2px; }
  .later { color: var(--dim); font-size: .8em; line-height: 1.5; text-align: center; white-space: nowrap; }
  .layered { position: relative; overflow: hidden; } .layered .rule { position: absolute; right: 0; border-top: 1px solid var(--line); opacity: .7; } .layered .label { position: absolute; left: 0; text-align: right; line-height: 1; transform: translateY(-50%); color: var(--dim); white-space: nowrap; } .layered .label span { font-size: .78em; }
  .col1 { position: absolute; top: 0; bottom: 0; box-shadow: inset 1px 0 0 var(--line); } .layered > .label:first-of-type { translate: 0 .05em; }
  .band1 { position: absolute; inset-inline: 0; overflow: hidden; display: flex; align-items: flex-start; background: color-mix(in srgb, var(--one) 11%, transparent); border-left: .16em solid var(--one); line-height: 1.2; white-space: nowrap; } .band1 span { display: block; padding-left: .35em; font-size: .78em; overflow: hidden; text-overflow: ellipsis; }
  .card1 { position: absolute; overflow: hidden; border-radius: .42em; background: var(--c); color: var(--ink); padding: .12em .4em 0; font-size: 1em; line-height: 1.18; display: flex; flex-direction: column; } /* On top of another, with a see-through theme too. */ .card1.on { background: var(--c), linear-gradient(var(--card), var(--card)), var(--bg); box-shadow: 0 0 0 .1em var(--card); } .card1.thin { justify-content: center; padding-block: 0; }
  .card1 > b { flex: none; font-size: .84em; font-weight: 600; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); } .card1 > small { flex: none; font-size: .756em; line-height: 1.2; white-space: nowrap; }
  .card1.free { background: color-mix(in srgb, var(--one) 16%, var(--card)); box-shadow: inset 0 0 0 .1em var(--one); } .card1.free.on { --c: linear-gradient(color-mix(in srgb, var(--one) 16%, var(--card)), color-mix(in srgb, var(--one) 16%, var(--card))) !important; background: var(--c), linear-gradient(var(--card), var(--card)), var(--bg); } .layered .nowline.first::before { left: -.2em; } .nowline.under { z-index: 0; } .card1 { z-index: 1; } .card1 > b.one { display: block; white-space: nowrap; text-overflow: ellipsis; } .told1 > b { margin-right: 1.3em; } .card1 > .faces { position: absolute; right: .35em; top: .16em; font-size: .68em; } .nowline.over { opacity: .3; }

  .later .later { font-size: 1em; }
  .both { height: 100%; display: grid; gap: .9em; } .both > * { min-width: 0; min-height: 0; } .both .row7 { padding-inline: .4em; } .both .row7 .head7 { text-align: center; }
  .row7.chosen { background: var(--field); border-radius: .5em; } .row7.chosen, .row7.chosen + .row7 { border-top-color: transparent; }
  .right1 { height: 100%; display: flex; flex-direction: column; overflow: hidden; } .day1 { flex: none; height: 2.3em; display: flex; align-items: baseline; gap: .5em; padding: 0 .2em; white-space: nowrap; overflow: hidden; border-radius: .3em; } .day1 b { font: 700 1.5em/1.45 var(--font-display); } .day1 span { color: var(--dim); overflow: hidden; text-overflow: ellipsis; }
  .names1, .whole1 { flex: none; display: grid; } .names1 { height: 2.05em; align-items: center; } .names1 > span { min-width: 0; display: flex; align-items: center; justify-content: center; gap: .4em; } .names1 .ff-face { font-size: .84em; } .names1 b { min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .names1.all { display: flex; gap: .7em; padding-left: 2.9em; overflow: hidden; }
  .whole1 { row-gap: .14em; grid-auto-rows: 1.46em; } .whole1 .chip { margin: 0 1px 0 .1em; line-height: 1.7; } .whole1 .later { font-size: .84em; text-align: start; padding-left: .4em; } .right1 > .later { flex: none; height: 1.3em; font-size: 1em; } .right1 > .later, .whole1 .later { color: var(--dim); }
  @media (pointer: coarse) { .standard { font-size: max(calc(var(--z, 1) * 1em), 13px); } .close, .big, .heads button { min-height: max(32px, min(44px, 2.1em / var(--text-scale, 1))); } .close { min-width: max(32px, min(44px, 2.1em)); }
    /* As high as with letters of the usual size, or as a finger needs. */
    .whole .chip { min-height: min(32px, 1.45em / var(--text-scale, 1)); } button.later { min-height: min(32px, 1.5em / var(--text-scale, 1)); } }
`;

/** Which plans are in which line of a week, so that one over several days is one bar. */
export function lanesOf(plans, first) {
  const last = first + 7, out = [], used = [];
  const span = (p) => [Math.max(first, dayOf(p.from)), Math.min(last, p.allDay || (p.to % DAY === 0 && p.to > p.from) ? dayOf(p.to) : dayOf(p.to) + 1)];
  const sorted = plans.map((p) => ({ p, days: span(p) })).filter(({ days: [a, b] }) => a < last && b > first && a < b)
    .sort((x, y) => x.days[0] - y.days[0] || (y.days[1] - y.days[0]) - (x.days[1] - x.days[0]) || !!y.p.allDay - !!x.p.allDay || x.p.from - y.p.from);
  for (const { p, days: [a, b] } of sorted) {
    let lane = 0;
    while (used[lane]?.some(([c, d]) => a < d && b > c)) lane++;
    (used[lane] ??= []).push([a, b]);
    out.push({ plan: p, lane, from: a - first, to: b - first });
  }
  return out;
}
const startOfWeek = (day, first) => day - ((weekday(day) - first + 7) % 7);
const monthOf = (day) => { const d = new Date(day * 86_400_000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; };
const firstOf = ({ y, m }) => Date.UTC(y, m, 1) / 86_400_000;

/**
 * How a month of `weeks` weeks goes in a tile: with `titles` when its days are large enough for them, `lines` of them on the fullest day. Else the
 * days have marks, and what's next goes `beside` or `under` it, where there's room. In a tile that's too low for a month, only its first few weeks.
 */
export function fitMonth(wide, tall, weeks, letters = USUAL, lines = 3) {
  const large = (z, across, down) => {
    if (wide / z / 7 < across || (tall / z - 3.1) / weeks < down) return null;
    const under = weeks * Math.max(6.2, 1.85 + lines * 1.3) + 1.2;
    return { z, titles: true, weeks, header: true, ...(tall / z - 1.9 - under >= 10 ? { under } : {}) };
  };
  const three = 4.5 * letters.small; // the least that's worth it: three events
  /** With marks, and what's next only where there's `next` room for it. */
  const small = (z, next, { least = 1.3, header = tall / z >= 10, alone = false } = {}) => {
    const w = wide / z, t = tall / z, top = header ? 1.95 : 0, room = t - top - 1.2, shown = Math.min(weeks, Math.max(1, Math.floor(room / least + 0.001)));
    if (next > 8 && (shown < weeks || w < 14 || t < 15)) return null;
    let beside = Math.min(between(8.2, (room / shown) * 7 * 1.1, 17), w / 2);
    if (letters.scale > 1) beside = between(8.2, w - 1 - 8.5 * (letters.small / z), beside);
    if (w >= 17 && w - beside - 1 >= next && w > t * 1.15 && shown === weeks) return { z, weeks: shown, header, beside };
    const low = Math.max(1.36, least), under = between(shown * low, (t - top) * 0.55 - 1.2, shown * Math.max(low, Math.min(2.6, w / 7))) + 1.2, left = (t - top - under) * z;
    if (shown === weeks && left >= (next > 8 ? tall * 0.4 : three)) return { z, weeks: shown, header, under };
    return alone ? { z, weeks: shown, header } : null;
  };
  if (letters.scale === 1) {
    for (const z of sizesFrom(1.6)) if (large(z, z > 1 ? 5 : 4, z > 1 ? 5.8 : 4.4)) return sizesFrom(z, Math.max(0.85, letters.small)).map((s) => large(s, 4, 4.4)).find((it, i, all) => i === all.length - 1 || (tall / it.z - 3.1) / weeks >= 1.85 + lines * 1.3);
    // What's next comes before larger letters, and before no letters at all.
    return sizesFrom(1.6).map((z) => small(z, z > 1 ? 13 : 8)).find(Boolean) ?? sizesFrom(1, letters.small).map((z) => small(z, 8)).find(Boolean) ?? small(1, 8, { alone: true });
  }
  const usual = fitMonth(wide, tall, weeks, letters.usual, lines), list = usual.beside || usual.under;
  // Titles are smaller than what's next to a month, so they don't come in its place.
  const exactly = (z) => {
    const least = letters.press(1.3, z), it = ((usual.titles || !list) && large(z, 4, 4.4)) || small(z, 7.4, { least, alone: true });
    return letters.scale < 1 && it.weeks < usual.weeks ? small(z, 7.4, { least, alone: true, header: usual.header }) : it; // weeks before a title
  };
  const fullest = (n) => {
    const z = usual.z * n, it = exactly(z);
    if (it.titles) return 0;
    // What's next has fewer events in larger letters, but it stays.
    return wide / z / 7 < 1.2 || (list && !it.beside && !it.under) || (it.weeks < weeks && (it.weeks < 2 || tall / z < 1.2 + it.weeks * 1.3)) ? -1 : 1 + (weeks - it.weeks) * 2 + (it.beside || it.under ? 0 : 1);
  };
  const times = letters.times(usual.z, fullest);
  return times === 1 ? usual : exactly(usual.z * times);
}

// ---- A month and a week, for tiles and for the full page -----------------------------------------------------------------------

/** Over more than one day, so it's a bar. Something that ends in the same night is on the day it starts. */
const isLong = (p) => (p.allDay ? p.to - p.from > DAY : p.to - p.from >= DAY || (dayOf(p.to - 1) > dayOf(p.from) && p.to % DAY >= 720));
const LAB = { font: 0.8, line: 1.2, pad: 0.17, gap: 0.14, number: 1.72, more: 0.95 };
/** How high a label with so many lines is. */
const labHigh = (lines) => (lines * LAB.line + LAB.pad * 2) * LAB.font + LAB.gap;
const numberOf = (day) => String(new Date(day * 86_400_000).getUTCDate());

/** The bars of a week: which lines they get, and how many lines there are. `room` is the height for them, and for a day's own events under them. */
function barsOf(plans, first, room, high, busy) {
  const lanes = lanesOf(plans, first), on = (d) => lanes.filter((l) => l.from <= d && l.to > d), most = Math.max(0, Math.floor(room / high + 0.001)), deepest = Math.max(-1, ...lanes.map((l) => l.lane)) + 1;
  // A day with more than fits needs a line to say so.
  const tight = Array.from({ length: 7 }, (_, d) => Math.max(-1, ...on(d).map((l) => l.lane)) + 1 > most || (on(d).length && busy(d) && Math.max(...on(d).map((l) => l.lane)) + 1 >= most)).some(Boolean);
  const lines = Math.min(deepest, tight ? Math.max(0, Math.floor((room - LAB.more * 0.8) / high + 0.001)) : most), shown = lanes.filter((l) => l.lane < lines);
  return { shown, hidden: (d) => on(d).filter((l) => l.lane >= lines).length, used: (d) => Math.max(-1, ...on(d).filter((l) => l.lane < lines).map((l) => l.lane)) + 1 };
}
const barFor = ({ plan: p, lane, from, to }, first, top, high, font) => h("span", { class: `lab bar1${dayOf(p.from) < first + from ? " from" : ""}${(p.allDay ? dayOf(p.to) : dayOf(p.to - 1) + 1) > first + to ? " on" : ""}`, style: { background: soft(p), left: `${(from / 7) * 100}%`, width: `${((to - from) / 7) * 100}%`, top: `${(top + lane * high) / font}em` } }, titleOf(p));

/**
 * Some weeks with their events. With `titles` they have their names, over two lines where there's room, and otherwise a mark for everyone who has
 * something. `wide` is a day's width and `tall` a week's height, in the grid's own letters. A day is one large button; what's in it isn't
 * pressed by itself.
 */
function monthGrid({ plans, start, weeks, me, today, wide, tall, words, font, titles, tap, chosen, known = () => true, people = 4, least }) {
  const named = plans.filter((p) => !p.hours), long = named.filter(isLong), high = labHigh(1);
  const about = (day, n) => `${longDay(day, today)}, ${n ? `${n} event${n > 1 ? "s" : ""}` : known(day) ? "no events" : "not loaded"}`;
  const clock = wide >= 8.6; // then there's room for when it starts
  return Array.from({ length: weeks }, (_, n) => {
    const first = start + n * 7, room = tall - LAB.number - 0.1, own = (d) => named.filter((p) => !isLong(p) && onlyDay(p) === first + d).sort((a, b) => !!b.allDay - !!a.allDay || a.from - b.from || a.to - b.to);
    const bars = titles && barsOf(long, first, room, high, (d) => own(d).length > 0);
    return h("div", { class: "week" }, Array.from({ length: 7 }, (_, d) => {
      const day = first + d, here = inOrder(named, day), classes = ["cell", monthOf(day).m !== me.m && "other", day === today && "today", day === chosen && "chosen", !known(day) && "unknown"];
      let inside;
      if (titles) {
        const mine = own(d), space = (wide - 0.2) / LAB.font - 0.8, text = (p) => (clock && !p.allDay ? `${words.time(p.from)} ${titleOf(p)}` : titleOf(p));
        const { looks, left } = stackIn(mine.map((p) => (foldsIn(text(p), space, font, least) > 1 ? [labHigh(2), high] : [high])), room - bars.used(d) * high, LAB.more, bars.hidden(d));
        inside = [h("span", { class: "gap", style: { height: `${bars.used(d) * high}em` } }), looks.map((look, i) => { const p = mine[i], two = look === 0 && foldsIn(text(p), space, font, least) > 1; const em = squeeze(titleOf(p), space, font, least); return h("span", { class: `lab${two ? " two" : ""}`, style: { background: soft(p) } }, clock && !p.allDay && h("i", null, `${words.time(p.from)} `), em < 1 ? h("span", { style: { "font-size": `${em}em` } }, titleOf(p)) : titleOf(p)); }), left > 0 && h("span", { class: "plus" }, wide >= 4.6 && looks.length + bars.used(d) ? `+${left} more` : wide >= 4.6 ? `${left} event${left > 1 ? "s" : ""}` : `+${left}`)];
      } else {
        const groups = [...new Set(here.flatMap((p) => p.groups))];
        inside = marks(groups.slice(0, people));
      }
      return h("div", { class: classes.filter(Boolean).join(" ") }, h("button", { class: "day", key: `d${day}`, "aria-label": about(day, here.length), "aria-pressed": chosen === undefined ? null : String(day === chosen), "aria-current": day === today ? "date" : null, onclick: () => tap(day) }), h("span", { class: "n" }, numberOf(day)), inside);
    }), titles && bars.shown.map((l) => barFor(l, first, LAB.number, high, LAB.font)));
  });
}
/** The day something that isn't long is on. */
const onlyDay = (p) => dayOf(p.from);
const weekNames = (start, wide) => h("div", { class: "names", "aria-hidden": "true" }, Array.from({ length: 7 }, (_, i) => h("span", null, dated(start + i, { weekday: wide > 3.4 ? "short" : "narrow" }))));

const COL = { head: 3.5, low: 2.05, time: 1.02, line: 1.12, pad: 0.62, gap: 0.28, bar: 1.78, more: 1.3 };
/** Seven days next to each other. Each is one large button. In a tile, which says with `least` how small a name may get, a time goes before a name is cut. `wide` is a column's width and `tall` their height, in their own letters. */
function weekColumns({ plans, start, today, now, wide, tall, words, font, tap, chosen, known = () => true, low = false, least }) {
  const top = low ? COL.low : COL.head, named = plans.filter((p) => !p.hours), long = named.filter((p) => p.allDay || isLong(p)), room = tall - top - (low ? 0.2 : 0.5), own = (d) => named.filter((p) => !p.allDay && !isLong(p) && onlyDay(p) === start + d).sort((a, b) => a.from - b.from || a.to - b.to);
  const bars = barsOf(long, start, room, COL.bar, (d) => own(d).length > 0);
  return h("div", { class: `seven${low ? " low" : ""}` }, Array.from({ length: 7 }, (_, d) => {
    const day = start + d, mine = own(d), space = wide - 1.2, heights = (p) => (foldsIn(titleOf(p), space, font, least) > 1 ? [COL.time + 2 * COL.line, least ? 2 * COL.line : COL.time + COL.line, COL.line] : [COL.time + COL.line, COL.line]).map((n) => n + COL.pad + COL.gap);
    const { looks, left } = stackIn(mine.map(heights), room - bars.used(d) * COL.bar, COL.more, bars.hidden(d), least && ((i) => heights(mine[i]).length - 2)), here = mine.length + long.filter((p) => onDay(p, day)).length;
    return h("div", { class: ["col7", day === today && "today", day === chosen && "chosen", !known(day) && "unknown"].filter(Boolean).join(" ") },
      h("button", { class: "day", key: `d${day}`, "aria-label": `${longDay(day, today)}, ${here ? `${here} event${here > 1 ? "s" : ""}` : known(day) ? "no events" : "not loaded"}`, "aria-pressed": chosen === undefined ? null : String(day === chosen), onclick: () => tap(day) }),
      h("div", { class: "head7" }, h("span", null, day === today ? "Today" : dated(day, { weekday: "short" })), h("b", null, numberOf(day))),
      h("span", { class: "gap", style: { height: `${bars.used(d) * COL.bar}em` } }),
      looks.map((look, i) => {
        const p = mine[i], all = heights(p), timed = least ? look === 0 : look < all.length - 1, two = all.length === 3 && look < (least ? 2 : 1);
        return h("div", { class: `box7${two ? " two" : ""}${p.to <= now && p.from < now ? " over" : ""}`, style: { background: soft(p, 46) } }, timed && h("span", null, wide >= 7.4 ? words.range(p.from, p.to) : words.time(p.from)), h("b", { style: { "font-size": `${squeeze(titleOf(p), space, font, least)}em` } }, titleOf(p)));
      }), left > 0 && h("span", { class: "plus" }, looks.length + bars.used(d) ? `+${left} more` : `${left} events`));
  }), bars.shown.map((l) => barFor(l, start, top, COL.bar, 0.95)));
}
/** Whether all of it is there, with every name whole. */
function weekFits({ plans, start, wide, tall, font }) {
  const long = plans.filter((p) => p.allDay || isLong(p)), low = tall < 17, room = tall - (low ? COL.low + 0.2 : COL.head + 0.5), own = (d) => plans.filter((p) => !p.allDay && !isLong(p) && onlyDay(p) === start + d), bars = barsOf(long, start, room, COL.bar, (d) => own(d).length > 0);
  const high = (p) => COL.pad + COL.gap + COL.time + COL.line * foldsIn(titleOf(p), wide - 1.2, font), whole = (p) => widthOf(titleOf(p), font) * squeeze(titleOf(p), wide - 1.2, font) <= (wide - 1.2) * 1.9;
  return [0, 1, 2, 3, 4, 5, 6].every((d) => !bars.hidden(d) && bars.used(d) * COL.bar + sum(own(d).map(high)) <= room && own(d).every(whole));
}
/** The same days under each other, in a tile that isn't wide enough. Of today, only what's still to come. */
function weekList(frame, { plans, start = null, rows, flat, today, now, wide, words, font, tap, chosen, known = () => true }) {
  const whose = (p) => (wide < 13 ? dots(p.groups.slice(0, 2)) : faces(frame, p.groups, 2)), space = wide - (!flat ? 3.6 : wide < 13 ? 4 : 5);
  // In a tile, which says its `font`, the time makes way for a name that needs its room.
  const timed = (p, text, last) => wide >= 13 && (!font || (last ? 1.9 : 0) + widthOf(titleOf(p), font) + widthOf(text, font) * 0.9 + 1 + (wide < 13 ? 0.7 : 1.3) * Math.min(2, p.groups.length) <= space);
  return h("div", { class: `under7${flat ? " flat" : ""}${wide < 13 ? " slim7" : ""}` }, rows.map((lines, i) => {
    const day = (start ?? today) + i, mine = inOrder(plans.filter((p) => !p.hours), day).filter((p) => day !== today || p.allDay || p.to > now || p.from >= now), shown = Math.min(mine.length, lines), left = mine.length - shown, when = (p) => (p.allDay || p.from < day * DAY ? words.on(p, day) : words.time(p.from));
    return h("div", { class: `row7${day === today ? " today" : ""}${day === chosen ? " chosen" : ""}`, style: { "flex-grow": Math.max(flat ? DAYROW.flat : DAYROW.least, lines * DAYROW.event) } }, h("button", { class: "day", key: `d${day}`, "aria-label": `${longDay(day, today)}, ${mine.length ? `${mine.length} event${mine.length > 1 ? "s" : ""}` : known(day) ? "no events" : "not loaded"}`, "aria-pressed": chosen === undefined ? null : String(day === chosen), onclick: () => tap(day) }),
      h("div", { class: "head7" }, h("span", null, day === today ? "Today" : dated(day, { weekday: "short" })), h("b", null, numberOf(day))),
      h("div", { class: "lines7" }, mine.length ? mine.slice(0, shown).map((p, n) => h("div", null, whose(p), h("b", null, titleOf(p)), timed(p, when(p), left && n === shown - 1) && h("span", { class: "dim" }, when(p)), left > 0 && n === shown - 1 && h("span", { class: "plus1" }, `+${left}`))) : h("span", { class: "dim" }, known(day) ? "–" : "Not loaded"),
        ));
  }));
}

// ---- What's coming, in lines ---------------------------------------------------------------------------------------------------

/** When something is, in one word or two. `inline` says the day too, for a list without headings. */
function briefTime(words, p, day, today, inline) {
  const time = p.allDay || (p.from <= day * DAY && p.to >= (day + 1) * DAY) ? "" : p.from < day * DAY ? `to ${words.time(p.to)}` : words.time(p.from);
  if (!inline || day === today) return [time || "All day"];
  const name = dated(day, day - today < 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
  return [time ? `${name} ${time}` : name, name];
}
/**
 * Lines with who, what and when, `wide` across in their own letters. When something ends is there when that fits next to every name, and when a name
 * needs the room, the time makes way for it. `soonest` is the one that's next.
 */
function eventLines(frame, words, items, { wide, high, today, font, inline = false, long = false, soonest, act }) {
  // Names get a little smaller before times make way.
  const name1 = (p) => widthOf(titleOf(p), font) * 1.02 + 0.2, small = 0.84, face = (p) => 1.2 * Math.min(3, p.groups.length) - 0.3 * (Math.min(3, p.groups.length) - 1) + 0.5, room = wide - 0.5;
  const all1 = ({ p, day }) => face(p) + 0.6 + widthOf(briefTime(words, p, day, today, inline).at(-1), font) * small, em = [1, 0.95, 0.9].find((n) => items.every((it) => all1(it) + name1(it.p) * n <= room || all1(it) + name1(it.p) * 0.9 > room)), name = (p) => name1(p) * em;
  const fits = (p, text) => face(p) + name(p) + 0.6 + widthOf(text, font) * small <= room;
  return items.map(({ p, day }) => {
    const all = [...(long ? [words.on(p, day)] : []), ...briefTime(words, p, day, today, inline)], text = all.find((t) => fits(p, t)) ?? (name(p) + face(p) <= room * 1.15 || room - face(p) - widthOf(all.at(-1), font) * small < 7.5 ? null : all.at(-1));
    return h(act ? "button" : "span", { class: `line1${p === soonest ? " soonest" : ""}`, style: { height: `${high}em` }, ...(act && { key: `${day}${p.key}`, "aria-label": `${titleOf(p)}, ${words.on(p, day)}, ${names(p.groups)}`, onclick: () => act(p, day) }) },
      faces(frame, p.groups), h("b", em < 1 ? { style: { "font-size": `${em}em` } } : null, titleOf(p)), text && h("span", { class: "t1" }, text));
  });
}
/** How wide a line is with its name and when it starts, and no more than most names are. */
const lineWide = (words, p, day, today, font, text = briefTime(words, p, day, today)[0]) => Math.min(8.5, widthOf(titleOf(p), font) * 0.95) + 0.9 * Math.min(3, p.groups.length) + 2 + widthOf(text, font) * 0.84;
/**
 * Days with their events, the way `fitAgenda` or `fitLists` divided them. In a small tile, a day is pressed as a whole (`still`): its lines would be too
 * low for a finger.
 */
function agenda(frame, words, { fit, days, wide, today, font, still, act, tap, soonest, lists = false, nothing = (day) => (day === today && !lists && wide >= 12 ? "Nothing more today" : "Nothing") }) {
  const columns = fit.columns ?? fit.across, each = (wide + LINE.gap) / columns - LINE.gap;
  // When things end is there when it fits next to every name.
  const long = each >= 15 && fit.parts.flat().every(({ day: i, from, to }) => days[i].plans.slice(from, to).every((p) => lineWide(words, p, days[i].day, today, font, words.on(p, days[i].day)) <= each || widthOf(titleOf(p), font) > 8.5));
  const heading = (day) => (lists ? dated(day, { weekday: "short", day: "numeric" }) : each < 11 && day > today + 1 ? dated(day, { weekday: "short", month: "short", day: "numeric" }) : dayName(day, today));
  return h("div", { class: `agenda${lists ? " lists" : ""}`, style: { "--columns": columns } }, fit.parts.map((parts) => h("div", null, parts.map(({ day: i, from, to, left }) => {
    const { day, plans } = days[i], head = h(still ? "span" : "button", { class: `head3${day === today ? " today" : ""}`, style: { height: `${fit.head}em` }, ...(!still && { key: `h${day}${from}`, "aria-label": longDay(day, today), onclick: () => tap(day) }) }, h("b", null, heading(day)));
    const inside = [head, plans.length ? eventLines(frame, words, plans.slice(from, to).map((p) => ({ p, day })), { wide: each, high: fit.row, today, font, long, soonest, act: still ? null : act }) : h("span", { class: "line1 dim", style: { height: `${fit.row}em` } }, nothing(day)),
      left > 0 && h(still ? "span" : "button", { class: "and1", ...(!still && { key: `m${day}`, onclick: () => tap(day) }) }, to ? `and ${left} more` : `${left} events`)];
    return still ? h("button", { class: "part1", key: `p${day}${from}`, "aria-label": `${longDay(day, today)}: ${plans.map(titleOf).join(", ") || nothing(day)}`, onclick: () => tap(day) }, inside) : inside;
  }))));
}
/** What's next, in lines that say the day themselves. All of it is one button. */
function nextLines(frame, words, list, { wide, high, rows, columns = 1, today, font, tap }) {
  const each = (wide + NEXT.gap) / columns - NEXT.gap, items = list.slice(0, rows * columns).map((p) => ({ p, day: Math.max(today, dayOf(p.from)) })), more = list.slice(items.length).filter((p) => dayOf(p.from) <= today).length;
  const lines = eventLines(frame, words, items, { wide: each, high, today, font, inline: true });
  // That there's even more today is worth knowing, also where there's no line for it.
  if (more && lines.length) lines.at(-1).append(h("span", { class: "plus1" }, `+${more}`));
  return h("button", { class: "nextlines", key: "lines", "aria-label": `Next: ${items.map(({ p }) => titleOf(p)).join(", ")}`, style: { "--columns": columns, "--rows": Math.min(rows, Math.ceil(items.length / columns)) }, onclick: () => tap(items[0].day) }, lines);
}
/** The next event, as large as it goes in its part of a small tile, and as many after it as fit. */
function drawSmall(frame, root, { words, list, now, today, room, letters, act }) {
  const it = fitNext(list.length, room.wide, room.tall, letters), { z } = it, [w, t] = it.hero, p = list[0], display = titleFont(root), title = titleOf(p), long = widthOf(title.split(/\s+/).sort((a, b) => b.length - a.length)[0], display);
  const place = p.place && t >= 7.6, rest = 1.75 + (place ? 2.5 : 1.3), most = it.columns ? Math.min(2.6, t * 0.36) : 3.4;
  let n = most, lines = 1;
  for (; n > 1.2; n -= 0.1) { lines = linesIn(title, ((w - 0.2) / n) * 0.93, display); if (lines <= 3 && lines * n * 1.12 + rest <= t && long * n <= w * 0.93) break; }
  if (n <= 1.2) lines = Math.max(1, Math.floor((t - rest) / 1.35));
  setSize(root, frame, z);
  const hero = h("button", { class: "large hero1", key: "next", onclick: () => act(p) }, h("span", { class: "large-top" }, h("b", null, soonText(p, now)), faces(frame, p.groups)), h("b", { class: "large-title", style: { "font-size": `${n}em`, "--lines": lines } }, title), h("span", { class: "large-meta" }, h("span", null, timeText(words, p)), place && h("span", null, p.place)));
  if (!it.columns || !it.rows) return root.replaceChildren(hero);
  const side = it.beside ? room.wide / z - w - NEXT.gap : w;
  root.replaceChildren(h("div", { class: `small1${it.beside ? " beside" : ""}`, style: it.beside ? { "grid-template-columns": `${w}em minmax(0, 1fr)` } : { "grid-template-rows": `${t}em auto` } }, hero,
    nextLines(frame, words, list.slice(1), { wide: side - (it.beside ? 0.6 : 0), high: it.line, rows: it.rows, columns: it.columns, today, font: fontOf(root), tap: () => act(p) })));
}

// ---- Hours, for tiles --------------------------------------------------------------------------------------------------------

const BLOCK = { font: 0.84, line: 1.18, step: 1.1 };
/** How a name goes in `wide` and `high`, in its own letters: how many lines, how much smaller, and which of `times` is under it. Words stay whole. */
function nameIn(title, wide, high, times, font, least) {
  const line = widthOf(title, font);
  // On one line, it may be a bit smaller to be all there.
  if (high - 0.2 < 2 * BLOCK.line && line > wide && line * least <= wide) return { em: (wide / line) * 0.98, lines: 1 };
  const em = squeeze(title, wide, font, least), whole = title.split(/\s+/).every((w) => widthOf(w, font) * em <= wide), most = Math.max(1, Math.floor((high - 0.2) / BLOCK.line)), lines = whole ? Math.min(most, linesIn(title, (wide / em) * 0.97, font)) : 1;
  const time = most > lines ? times.find((t) => widthOf(t, font) * 0.9 <= wide) : null;
  return { em, lines, time };
}
/** The least width an event wants in a column of hours, so that its name is whole in the lines it has. No more than `most`: a very long one is shortened. */
function wantsWide(s, font, hourHeight, most) {
  const title = titleOf(s.plan), lines = Math.max(1, Math.floor(((s.clear / 60) * hourHeight) / BLOCK.font / BLOCK.line - 0.15));
  let wide = Math.min(most, Math.max(...title.split(/\s+/).map((w) => widthOf(w, font))) + 0.1);
  while (wide < most && linesIn(title, wide * 0.97, font) > lines) wide += 0.4;
  return s.of * (Math.min(wide, most) * 0.9 * BLOCK.font + s.depth * BLOCK.step + 0.95);
}
/**
 * Columns with the hours running down, from `from` to `to`, where events lie over each other like cards. Each of `columns` has its width in `wide`.
 * `over` are events that go over several columns, `px` is how large letters are on the screen, and with
 * `told` each event has the face of whoever it's for.
 */
function layered(frame, { columns, over = [], words, now, today, from, to, hourHeight, side, open, font, px, told = false }) {
  const at = (min) => (min / 60 - from) * hourHeight + 0.5, grid = h("div", { class: "layered", style: { height: `${(to - from) * hourHeight + 0.5}em` } }), shortest = ((1.35 * BLOCK.font) / hourHeight) * 60, near = ((1.5 * BLOCK.font) / hourHeight) * 60;
  for (let i = from; i < to; i++) grid.append(h("span", { class: "rule", style: { top: `${at(i * 60)}em`, left: `${side}em` } }), h("span", { class: "label", style: { top: `${at(i * 60)}em`, width: `${side - 0.35}em` } }, h("span", null, words.hour(i))));
  const block = (p, label, day, left, wide, clear, high, later) => {
    const whose = told && wide >= 5, tall = (clear / 60) * hourHeight, { em, lines, time } = nameIn(titleOf(p), wide / BLOCK.font - 0.95 - (whose ? 1.5 * Math.min(3, p.groups.length) : 0), Math.min(tall, high) / BLOCK.font, [words.range(p.real.from, p.real.to), words.time(p.real.from)], font, between(0.74, 15 / (px * BLOCK.font), 0.9));
    return h("button", { class: `card1${high < 1.9 * BLOCK.font ? " thin" : ""}${p.free ? " free" : ""}${later ? " on" : ""}${whose ? " told1" : ""}`, key: `${label}${p.key}`, "aria-label": `${titleOf(p)}, ${words.range(p.real.from, p.real.to)}, ${names(p.groups)}`, onclick: () => open(p.real), style: { "--c": later && p.groups.length < 2 ? `linear-gradient(${soft(p, 46)}, ${soft(p, 46)})` : soft(p, 46), "--one": p.groups[0].color, top: `${Math.min(at(p.from - day * DAY), at(to * 60) - high)}em`, left: `${left}em`, width: `${wide}em`, height: `${high - 0.07}em` } },
      h("b", { class: lines < 2 ? "one" : "", style: { "--lines": lines, ...(em < 1 && { "font-size": `${em * BLOCK.font}em` }) } }, titleOf(p)), time && h("small", null, time), whose && faces(frame, p.groups));
  };
  let x = side;
  for (const { day, label, plans, wide } of columns) {
    const col = h("div", { class: "col1", role: "group", "aria-label": label, style: { left: `${x}em`, width: `${wide}em` } }), front = stretches(plans.filter((p) => !p.hours)), little = 75 / hourHeight;
    const clear = (p) => { let on = p.from; for (const f of front) { if (f.from - on >= little) break; on = Math.max(on, f.to, f.from + little); } return on + little <= p.to ? on - p.from : null; };
    for (const p of plans.filter((q) => q.hours)) { const free = clear(p); col.append(h("button", { class: "band1", key: `${label}${p.key}`, "aria-label": `${titleOf(p)}, ${words.range(p.real.from, p.real.to)}`, onclick: () => open(p.real), style: { "--one": p.groups[0].color, top: `${at(p.from - day * DAY)}em`, height: `${((p.to - p.from) / 60) * hourHeight}em`, "padding-top": `${((free ?? 0) / 60) * hourHeight + 0.1}em` } }, free !== null && h("span", null, titleOf(p)))); }
    for (const s of layersOf(plans.filter((p) => !p.hours), near, shortest)) { const lane = (wide - 0.15) / s.of, left = s.at * lane + s.depth * BLOCK.step + 0.1; col.append(block(s.plan, label, day, left, lane * (s.at + 1) - left + 0.02, s.clear, ((s.to - s.plan.from) / 60) * hourHeight, s.depth > 0)); }
    if (day === today && now >= (day * 24 + from) * 60 && now <= (day * 24 + to) * 60) for (const kind of [" under", " over"]) col.append(h("span", { class: `nowline${kind}${x === side ? " first" : ""}`, style: { top: `${at(now - day * DAY)}em`, left: "0", right: "0" } }));
    grid.append(col);
    x += wide;
  }
  for (const { plan: p, day, first, count } of over) { const lefts = columns.slice(0, first).reduce((n, c) => n + c.wide, side), wide = sum(columns.slice(first, first + count).map((c) => c.wide)), long = Math.max(p.to - p.from, shortest); grid.append(block(p, "over", day, lefts + 0.1, wide - 0.15, long, (long / 60) * hourHeight, false)); }
  return grid;
}
/**
 * Which columns something for several people goes over: theirs when they're next to each other, or, for everyone, the longest row of columns where
 * nothing else is at that time. Null when it has to be in each of them by itself.
 */
export function spanOf(p, ids, plans) {
  const mine = p.groups.some((g) => g.id === "everyone") ? ids : ids.filter((id) => p.groups.some((g) => g.id === id)), busy = (id) => plans.some((q) => q !== p && !q.hours && q.groups.some((g) => g.id === id) && q.from < p.to && q.to > p.from);
  if (mine.length < 2 && mine.length === p.groups.length) return null;
  let best = null, start = null;
  ids.concat(null).forEach((id, i) => { const free = id !== null && mine.includes(id) && !busy(id); if (free) start ??= i; else { if (start !== null && (!best || i - start > best.count)) best = { first: start, count: i - start }; start = null; } });
  return best && (mine === ids || best.count === mine.length) ? best : null;
}

function mountStandard(el, frame) {
  const words = wordsFor(frame.settings), wanted = new Set((frame.settings.groups ?? []).map((g) => g.value)), look = frame.settings.look ?? "month";
  const root = h("div", { class: "standard", lang: LANG });
  el.replaceChildren(h("style", null, BASE + LEAF + STANDARD), root);
  let details = null, away = null, picked = null, back = null;

  const range = (today) => {
    if (look !== "month") return [today, today + (look === "days" || look === "week" ? 7 : 22)];
    // At the end of a month, what's next is mostly in the following one.
    const start = startOfWeek(firstOf(monthOf(today)), words.first);
    return [start, Math.max(start + 42, today + 15)];
  };
  const page = (day) => frame.openFull({ day: dayText(day) });
  /** A plan's details are in the tile, or on the full page when the tile is too small to read them. */
  const show = (p) => {
    clearTimeout(away);
    const room = roomIn(root, frame), larger = Math.max(1, frame.text ?? 1);
    if (p && (room.wide < 15 * larger || room.tall < 11 * larger)) { feed.redraw(); return page(Math.max(feed.data.today, dayOf(p.from))); }
    details = p;
    away = setTimeout(() => show(null), 45_000);
    feed.redraw();
    root.querySelector(p ? ".close" : ".big")?.focus({ preventScroll: true });
  };
  const month = (day) => h("button", { class: "big", onclick: () => frame.openFull() }, dated(day, { month: "long", year: "numeric" }));

  // ---- The plans in rows, which the list, the days and the month all have --------------------------------------------------

  /** What's still to come, day by day. `all` has the days without plans too. */
  function coming(data, plans, last, all = false) {
    const now = feed.now(), out = [];
    for (let day = data.today; day < last; day++) {
      const mine = inOrder(plans, day).filter((p) => (!p.hours || day === data.today) && (day > data.today || p.allDay || p.to > now || p.from >= now));
      if (mine.length || all || day === data.today) out.push({ day, plans: mine });
    }
    return out;
  }
  // ---- The looks -------------------------------------------------------------------------------------------------------

  const toDay = (p) => page(Math.max(feed.data.today, dayOf(p.from))), finger = (room) => (!isSmall(room) && matchMedia("(pointer: coarse)").matches ? between(32, 2.1 * room.em, 44) / room.em : 0);
  const soonestOf = (plans) => upcoming(plans, feed.now(), 1).find((p) => !p.allDay && dayOf(p.from) === feed.data.today);
  const widest = (days) => Math.max(0, ...days.flatMap((d) => d.plans.map((p) => lineWide(words, p, d.day, feed.data.today, fontOf(root)))));
  const nobody = (day, until) => { root.replaceChildren(bare(day, ["No events", until], () => frame.openFull())); return lettersIn(frame, roomIn(root, frame)); };
  /** What's next, in a part of a tile: `wide` by `tall` in letters of `z`. With headings when there's room for a few days. */
  function nextTo(plans, last, wide, tall, letters, z) {
    const room = { wide: wide * z, tall: tall * z, em: letters.em }, small = isSmall(room), days = coming(feed.data, plans, last).filter((d) => d.plans.length), today = feed.data.today, font = fontOf(root);
    if (room.tall / letters.small < 13 && room.wide < 26) {
      const list = upcoming(plans, feed.now(), 30), sizes = letters.scale === 1 ? sizesFrom(1.1 / letters.small).filter((n) => list.length * NEXT.line * n * letters.small <= room.tall && room.wide / n / letters.small >= 14) : sizesFrom(Math.max(letters.scale, letters.small), letters.scale > 1 ? 1 : letters.scale), is = letters.small * (sizes.find((n) => room.wide / n / letters.small >= 9 && room.tall / n / letters.small >= 3) ?? 1);
      const rows = Math.max(1, Math.floor(room.tall / is / NEXT.line + 0.02)), high = between(NEXT.line, room.tall / is / Math.min(rows, list.length), 1.9);
      const box = nextLines(frame, words, list, { wide: room.wide / is - 0.6, high, rows, today, font, tap: page });
      box.style.fontSize = `${is / z}em`;
      return box;
    }
    const press = small ? 0 : finger(room), fit = fitAgenda(days.map((d) => Math.max(1, d.plans.length)), room.wide, room.tall, letters, { press, week: 7, most: 1.2, need: widest(days) });
    const box = agenda(frame, words, { fit, days, wide: room.wide / fit.z, today, font, still: small, act: (p) => toDay(p), tap: page, soonest: soonestOf(plans) });
    box.style.fontSize = `${fit.z / z}em`;
    return box;
  }

  function months(data, plans, room, letters) {
    const now = feed.now(), me = monthOf(data.today), first = startOfWeek(firstOf(me), words.first), end = firstOf({ y: me.y, m: me.m + 1 }), all = Math.ceil((end - first) / 7), named = plans.filter((p) => !p.hours), next = upcoming(named, now, 40);
    const lines = Math.max(1, ...Array.from({ length: all * 7 }, (_, i) => named.filter((p) => onDay(p, first + i)).length)), usual = fitMonth(room.wide, room.tall, all, letters.usual, Math.min(lines, 6)), fit = letters.scale === 1 ? usual : fitMonth(room.wide, room.tall, all, letters, Math.min(lines, 6));
    if (usual.weeks < all || (next.length && isSmall(room) && !usual.beside && !usual.under)) {
      // Too small for a month with what's next. Then that says more than a few of its weeks.
      if (!next.length) return fitBare(root, nobody(data.today, "in the next two weeks"));
      return drawSmall(frame, root, { words, list: next, now, today: data.today, room, letters, act: toDay });
    }
    // With nothing to say next to it, a month has all of the tile.
    if (!next.length) delete fit.beside, delete fit.under;
    // And with little to say under it, it has what's left.
    if (fit.under && !fit.titles && next.length < 8) fit.under = Math.max(fit.under, Math.min(all * 2.6 + 1.2, room.tall / fit.z - (fit.header ? 1.95 : 0) - (next.length * 3.4 + 0.5) / fit.z));
    const { z, titles, weeks } = fit, w = room.wide / z, t = room.tall / z, font = fontOf(root);
    // Fewer weeks than a month has begin with this one.
    const start = weeks < all ? startOfWeek(data.today, words.first) : first, wide = (fit.beside ?? w) / 7, header = fit.header ? 1.95 : 0, tall = ((fit.under ?? t - header) - 1.2) / weeks;
    setSize(root, frame, z);
    const grid = h("div", { class: `weeks${titles ? " titles" : tall < 2.5 ? " tight" : ""}`, style: wide < 1.2 ? { "font-size": `${wide / 1.2}em` } : {} }, weekNames(start, wide),
      monthGrid({ plans: named, start, weeks, me, today: data.today, wide, tall, words, font, titles, tap: page, least: between(0.74, 15 / (z * room.em * LAB.font), 0.9), people: Math.max(2, Math.min(4, Math.floor(wide / 0.9))) }));
    const side = (fit.beside || fit.under) && nextTo(named, range(data.today)[1], fit.beside ? w - fit.beside - 1 : w, fit.beside ? t : t - header - fit.under - 0.3, letters, z), [soonest] = !side && titles && w >= 21 ? next : [];
    const title = h("button", { class: "big", onclick: () => frame.openFull() }, dated(data.today, { month: "long" }));
    const whole = (what) => h("div", { class: `tile${fit.header ? "" : " bald"}` }, fit.header && (soonest ? h("div", { class: "head2" }, title, h("button", { class: "hint", key: "next", onclick: () => toDay(soonest) }, faces(frame, soonest.groups), h("b", null, titleOf(soonest)), h("span", null, soonText(soonest, now)))) : title), what);
    root.replaceChildren(fit.beside ? h("div", { class: "split stretch", style: { "grid-template-columns": `${fit.beside}em minmax(0, 1fr)` } }, whole(grid), side)
      : whole(side ? h("div", { class: "split stretch", style: { "grid-template-rows": `${fit.under}em minmax(0, 1fr)`, gap: ".3em" } }, grid, side) : grid));
  }

  /** Seven days from today. With room for both, they're under each other next to one day by the hour. Else next to each other, or under each other. */
  function week(data, plans, room, letters) {
    const now = feed.now(), named = plans.filter((p) => !p.hours), today = data.today, font = fontOf(root), press = finger(room) || (matchMedia("(pointer: coarse)").matches ? 32 / room.em : 0);
    const counts = Array.from({ length: 7 }, (_, i) => inOrder(named, today + i).filter((p) => i || p.allDay || p.to > now || p.from >= now).length);
    const people = data.groups.filter((g) => g.id !== "everyone" && (wanted.size ? wanted.has(g.id) : !g.past)), both = fitSplit(counts, people.length, room.wide, room.tall, letters, press);
    if (both) return setSize(root, frame, both.z), root.replaceChildren(h("div", { class: "both", style: { "grid-template-columns": `${both.left}em minmax(0, 1fr)` } },
      weekList(frame, { plans: named, rows: both.rows, flat: both.flat, today, now, wide: both.left - 0.8, words, font, chosen: picked ?? today, tap: (day) => pick(day === today ? null : day) }),
      details ? h("div", { class: "aside" }, detailsOf(frame, words, data, details), h("button", { class: "close", "aria-label": "Close", onclick: () => show(null) }, icon("close"))) : hoursOf(data, plans, people, picked ?? today, { ...both, em: room.em }, room.tall / both.z)));
    const whole = (z, listed) => (listed ? named.every((p) => dayOf(p.from) >= today + 7 || widthOf(titleOf(p), font) + widthOf(p.allDay ? "All day" : words.time(p.from), font) * 0.9 + 7.2 <= room.wide / z) : weekFits({ plans: named, start: today, wide: room.wide / z / 7, tall: room.tall / z, font }));
    const fit = fitWeek(counts, room.wide, room.tall, letters, press, whole), { z } = fit;
    setSize(root, frame, z);
    root.replaceChildren(fit.look === "columns" ? weekColumns({ plans: named, start: today, today, now, wide: room.wide / z / 7, tall: room.tall / z, words, font, tap: page, least: between(0.74, 15 / (z * room.em), 0.9), low: room.tall / z < 17 })
      : weekList(frame, { plans: named, rows: fit.rows, flat: fit.flat, today, now, wide: room.wide / z, words, font, tap: page }));
  }
  /** Another day on the right, for a minute. */
  const pick = (day) => { clearTimeout(back); details = null; clearTimeout(away); picked = day; if (day !== null) back = setTimeout(() => pick(null), 60_000); feed.redraw(); };
  /** What's timed on a day, cut to the hours that are shown, and how many are outside of them. */
  function cutTo(plans, day, from, to, today) {
    const a = day * DAY, cut = (min) => between(a + from * 60, min, a + to * 60), timed = plans.filter((p) => !p.allDay && p.to - p.from < DAY && onDay(p, day));
    return { shown: timed.filter((p) => cut(p.to) > cut(p.from) || (p.to === p.from && cut(p.from) === p.from)).map((p) => ({ ...p, real: p, from: cut(p.from), to: cut(p.to) })), left: timed.filter((p) => !p.hours && (p.from >= a + to * 60 || (p.to <= a + from * 60 && day > today))).length };
  }
  const spansOf = (plans, day) => plans.filter((p) => !p.allDay && !p.hours && p.to - p.from < DAY && onDay(p, day)).map((p) => [Math.max(0, p.from - day * DAY), Math.min(DAY, p.to - day * DAY)]);
  /** Someone's own copy of an event for several people, for their column. */
  const mine = (p, g) => (p.groups.length > 1 || p.groups[0].id !== g.id ? { ...p, groups: [g], key: `${g.id}${p.key}` } : p);

  /** One day by the hour, with a column for each person. */
  function hoursOf(data, plans, people, day, fit, tall) {
    const today = data.today, font = fontOf(root), here = plans.filter((p) => onDay(p, day)), busy = people.filter((g) => here.some((p) => p.groups.some((q) => q.id === g.id))), space = fit.right - SPLIT.side - 0.1;
    // Everyone has a column when those can be read, or else those who have something. Or else it's all in one.
    const who1 = space / people.length >= SPLIT.each ? people : busy.length && space / busy.length >= SPLIT.each ? busy : [], ids = who1.map((g) => g.id), each = space / Math.max(1, who1.length);
    const isWhole = (p) => p.allDay || p.to - p.from >= DAY, whole = inOrder(here.filter(isWhole), day), timed = here.filter((p) => !isWhole(p));
    // Whole days, each over the columns of whoever they're for.
    const used = [], chips = whole.map((p) => {
      const mine = ids.map((id, i) => (p.groups.some((g) => g.id === id) ? i : -1)).filter((i) => i >= 0), a = mine.length ? mine[0] : 0, b = mine.length ? mine.at(-1) + 1 : Math.max(1, ids.length);
      let lane = 0;
      while (used[lane]?.some(([c, d]) => a < d && b > c)) lane++;
      (used[lane] ??= []).push([a, b]);
      return { p, a, b, lane };
    }), most = used.length > 3 ? 2 : 3, hidden = chips.filter((c) => c.lane >= most).length, lanes = Math.min(used.length, 3);
    const top = 2.3 + (who1.length ? 2.05 : busy.length ? 2.05 : 0) + lanes * 1.6 + 0.3;
    const free = tall - top - 0.5, [from, to] = hoursFor(spansOf(timed, day), free, day === today ? feed.now() % DAY : null), cut = cutTo(timed, day, from, to, today), hourHeight = (free - (cut.left ? 1.3 : 0)) / (to - from);
    const over = [], columns = (who1.length ? who1 : [null]).map((g) => ({ day, label: g?.name ?? longDay(day, today), wide: g ? each : space, plans: g ? [] : cut.shown }));
    if (who1.length) for (const p of cut.shown) {
      const span = p.hours ? null : spanOf(p, ids, cut.shown);
      if (span) over.push({ plan: p, day, ...span });
      else who1.forEach((g, i) => { if (p.groups.some((q) => q.id === g.id || q.id === "everyone")) columns[i].plans.push(p.hours ? p : mine(p, g)); });
    }
    const cols = { "grid-template-columns": `${SPLIT.side}em repeat(${Math.max(1, who1.length)}, minmax(0, 1fr))` };
    return h("div", { class: "right1" },
      h("button", { class: "day1", key: "day", onclick: () => page(day) }, h("b", null, dayName(day, today).split(",")[0]), h("span", null, dated(day, day < today + 2 ? { weekday: "long", month: "long", day: "numeric" } : { month: "long", day: "numeric" }))),
      who1.length > 0 && h("div", { class: "names1", style: cols }, h("span"), who1.map((g) => h("span", null, who(frame, g), h("b", null, g.name)))),
      !who1.length && busy.length > 0 && h("div", { class: "names1 all" }, busy.map((g) => h("span", { title: g.name }, who(frame, g), sum(busy.map((q) => widthOf(q.name, font) + 2.6)) <= space && h("b", null, g.name)))),
      lanes > 0 && h("div", { class: "whole1", style: cols }, chips.filter((c) => c.lane < most).map(({ p, a, b, lane }) => h("button", { class: "chip", key: `w${p.key}`, style: { "--c": soft(p, 46), "grid-area": `${lane + 1} / ${a + 2} / auto / ${b + 2}` }, onclick: () => show(p) }, titleOf(p))), hidden > 0 && h("button", { class: "later", style: { "grid-area": "3 / 2 / auto / -1" }, onclick: () => page(day) }, `+${hidden} more`)),
      layered(frame, { columns, over, words, now: feed.now(), today, from, to, hourHeight, side: SPLIT.side, open: show, font, px: fit.z * fit.em, told: !who1.length && people.length > 0 }),
      cut.left > 0 && h("button", { class: "later", key: "later", onclick: () => page(day) }, `and ${cut.left} more`));
  }

  /** A few days next to each other, with their hours. In a low tile each day is a list instead. */
  function several(data, plans, room, letters) {
    const now = feed.now(), side = 2.9, today = data.today, font = fontOf(root), named = plans.filter((p) => !p.hours), list7 = Array.from({ length: 7 }, (_, i) => today + i), long = (p) => p.allDay || p.to - p.from >= DAY;
    const lanes = lanesOf(named.filter(long), today), deep = (n) => Math.max(-1, ...lanes.filter((l) => l.from < n).map((l) => l.lane)) + 1;
    /** What fits in letters of `z`, or null when those hours couldn't be read. Names are shorter before there are fewer days than usual. */
    const base = between(1, Math.floor((room.wide - side) / 7), 7), at = (z) => { let it = null; for (const most of [8, 6, 4.6, 3.6]) { it = tryAt(z, most); if (!it || it.wide.length >= base) break; } return it; };
    const tryAt = (z, most) => {
      const w = room.wide / z, t = room.tall / z, lines = Math.min(deep(7), t < 30 ? 2 : 4), header = t >= 30 ? 1.9 : 0;
      if (t < 21 && room.tall / Math.max(1, z) < 17) return null;
      const free = t - header - 2.9 - lines * 1.45 - 0.9, [from, to] = hoursFor(list7.flatMap((d) => spansOf(named, d)), free, now % DAY), hh = free / (to - from), shortest = ((1.35 * BLOCK.font) / hh) * 60, near = ((1.5 * BLOCK.font) / hh) * 60;
      const needs = list7.map((day) => Math.max(0, ...layersOf(cutTo(named, day, from, to, today).shown, near, shortest).map((s) => wantsWide(s, font, hh, most)))), wide = shareDays(needs, w - side - 0.1, most > 6 ? 5.6 : 4.8);
      return wide.length === 1 && needs[0] > wide[0] ? null : { z, w, t, header, wide };
    };
    const usual = sizesFrom(1.4, letters.small).map(at).find((it) => it?.wide.length === 7) ?? at(letters.small);
    const fit = !usual || letters.scale === 1 ? usual : at(usual.z * letters.times(usual.z, (n) => { const it = at(usual.z * n); return it ? 7 - it.wide.length : -1; })) ?? usual;
    if (!fit) {
      const days = coming(data, plans, today + 7, true), press = finger(room), fits = (high) => fitLists(days.map((d) => d.plans.length), room.wide, room.tall, letters, high, widest(days)), roomy = fits(press), still = isSmall(room) || roomy.left > 0, one = still ? fits(0) : roomy; // days that are full are pressed as a whole
      if (one.across === 1) return list(data, plans, room, letters, days);
      setSize(root, frame, one.z);
      return root.replaceChildren(agenda(frame, words, { fit: one, days, wide: room.wide / one.z, today, font, still, act: (p) => show(p), tap: page, lists: true }));
    }
    const { z, t, header, wide } = fit, across = wide.length, days = list7.slice(0, across), cols = { "grid-template-columns": `${side}em ${wide.map((n) => `${n}em`).join(" ")}` };
    setSize(root, frame, z);
    const lines = Math.min(deep(across), t < 30 ? 2 : 4), mineL = lanes.filter((l) => l.from < across), shown = mineL.filter((l) => l.lane < (deep(across) > lines ? lines - 1 : lines)), hidden = days.map((_, i) => mineL.filter((l) => !shown.includes(l) && l.from <= i && l.to > i).length);
    const free = t - header - 2.9 - lines * 1.45 - 0.9, spans = days.flatMap((d) => spansOf(named, d)), [from, to] = hoursFor(spans, free, now % DAY), cut = days.map((day) => cutTo(plans, day, from, to, today)), foot = cut.some((c) => c.left), hourHeight = (free - (foot ? 1.3 : 0)) / (to - from);
    root.replaceChildren(h("div", { class: `tile${header ? "" : " bald"}` }, header > 0 && month(today), h("div", { class: "some" },
      h("div", { class: "heads", style: cols }, h("span"), days.map((day) => h("button", { class: day === today ? "today" : "", key: `h${day}`, "aria-label": longDay(day, today), onclick: () => page(day) }, h("small", null, dated(day, { weekday: "short" })), h("b", null, numberOf(day))))),
      lines > 0 && h("div", { class: "whole", style: cols }, shown.map(({ plan: p, lane, from: a, to: b }) => h("button", { class: "chip", key: `w${p.key}`, style: { "--c": soft(p, 46), "grid-area": `${lane + 1} / ${a + 2} / auto / ${Math.min(b, across) + 2}` }, onclick: () => show(p) }, titleOf(p))),
        hidden.map((n, i) => n > 0 && h("button", { class: "later", key: `o${i}`, style: { "grid-area": `${lines} / ${i + 2}` }, onclick: () => page(days[i]) }, `+${n}`))),
      layered(frame, { columns: days.map((day, i) => ({ day, label: longDay(day, today), wide: wide[i], plans: cut[i].shown })), words, now, today, from, to, hourHeight, side, open: show, font, px: z * room.em }),
      foot && h("div", { class: "later", style: cols }, h("span"), cut.map(({ left }, i) => (left ? h("button", { class: "later", key: `l${i}`, onclick: () => page(days[i]) }, wide[i] < 8 ? `+${left}` : `and ${left} more`) : h("span")))))));
  }

  /** What's coming, day by day. */
  function list(data, plans, room, letters, days = coming(data, plans, data.today + 22)) {
    if (!days.some((d) => d.plans.length)) return fitBare(root, nobody(data.today, "in the next three weeks"));
    const press = finger(room), still = isSmall(room), today = data.today, font = fontOf(root), counts = days.map((d) => Math.max(1, d.plans.length)), until = days.findIndex((d) => d.day >= today + 7), week = until < 0 ? days.length : until;
    const put = (wide, tall) => { const fit = fitAgenda(counts, wide, tall, letters, { press, week, need: widest(days.slice(0, 10)) }), box = agenda(frame, words, { fit, days, wide: wide / fit.z, today, font, still, act: (p) => show(p), tap: page, soonest: soonestOf(plans) }); return { fit, box }; };
    const { fit, box } = put(room.wide, room.tall), { z } = fit, tall = room.tall / z;
    setSize(root, frame, z);
    root.replaceChildren(box);
    // A few events don't fill a tile. Then today's date goes with them: next to them, or above.
    const beside = room.wide > room.tall && room.wide >= 15 * z, left = tall - fit.used;
    if (!fit.whole || fit.columns > 1 || still) return;
    if (beside && left > tall * 0.15) {
      const again = put((room.wide - z) * 0.58, room.tall);
      if (!again.fit.whole || again.fit.z < z * 0.85) return;
      setSize(root, frame, again.fit.z);
      root.replaceChildren(h("div", { class: "split beside" }, bare(today, [], () => frame.openFull(), 1), again.box));
      again.box.style.alignContent = "center";
    } else if (!beside && left >= 4.2) root.replaceChildren(h("div", { class: "split above", style: { "grid-template-rows": `minmax(0, 27em) ${fit.used + 0.2}em` } }, bare(today, [], () => frame.openFull(), 1), box));
    else return void (box.style.alignContent = "center");
    const leaf = root.querySelector(".leaf");
    if (letters.scale < 1 && leaf) leaf.style.setProperty("--h", `${leaf.offsetHeight * letters.scale}px`);
  }

  function draw(data, problem) {
    const groups = data ? data.groups.filter((g) => (wanted.size ? wanted.has(g.id) : !g.past)) : [], say = emptyWords(data, problem, groups.length, maySetUp(frame)), room = roomIn(root, frame), letters = lettersIn(frame, room);
    if (say) { root.replaceChildren(bare(data?.today ?? todayHere(), say, () => (data && !data.any && maySetUp(frame) ? frame.openSetup() : frame.openFull()))); fitBare(root, letters); return void (!data && problem && hug(root)); }
    const plans = choose(data.plans, (c) => !wanted.size || wanted.has(c.group)), put = { days: several, list, week }[look] ?? months;
    // The week keeps its left side, and opens an event on the right.
    if (details && !(put === week && fitSplit(Array(7).fill(1), 1, room.wide, room.tall, letters))) {
      // What doesn't fit scrolls, so this only has to be wide enough.
      const usual = between(1, Math.min(room.wide / 24, room.tall / 13), 1.7), larger = letters.times(usual, (n) => (room.wide / (usual * n) >= 13 ? 0 : -1)), z = usual * larger, day = Math.max(data.today, dayOf(details.from));
      setSize(root, frame, z);
      const aside = h("div", { class: "aside" }, detailsOf(frame, words, data, details), h("button", { class: "close", "aria-label": "Close", onclick: () => show(null) }, icon("close")));
      // The day it's on goes with it where there's room.
      const by = Math.max(z, usual), beside = room.wide / by >= 22, above = !beside && room.tall / by >= 24;
      root.replaceChildren(beside || above ? h("div", { class: `split ${beside ? "beside" : "above"}`, style: above ? { "grid-template-rows": `${12 / larger}em minmax(0, 1fr)` } : {} }, bare(day, [], () => page(day), larger), aside) : aside);
      return fitBare(root, letters);
    }
    put(data, plans, room, letters);
  }
  // Someone reading the details keeps them while the wall goes on.
  const feed = live(el, frame, { range, draw: (data, problem) => { if (details && root.querySelector(".aside")) { if (root.shown === details) return; } root.shown = details; draw(data, problem); } }), fonts = onFonts(() => feed.redraw());
  void feed.load();
  return () => { clearTimeout(away); clearTimeout(back); fonts(); feed.done(); };
}

// ---- The full page ----------------------------------------------------------------------------------------------------------

/** Buttons, for the full page and for setting up. */
const BUTTONS = `
  .btn { flex: none; min-height: 2.4em; min-width: 2.4em; padding: 0 .9em; border-radius: calc(var(--radius) / 2); background: var(--field); display: inline-flex; align-items: center; justify-content: center; gap: .4em; text-align: center; }
  .btn.round { padding: 0; } .btn.main { background: var(--accent); color: var(--on-accent); } .btn.quiet { background: none; } .btn.danger { color: var(--danger); } .btn:disabled { opacity: .5; cursor: default; }
  .pill { flex: none; max-width: 14em; min-height: 2.1em; padding: 0 .85em; border-radius: 1.2em; background: var(--field); display: inline-flex; align-items: center; gap: .45em; border: .12em solid transparent; }
  .pill span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pill[aria-pressed="true"] { border-color: var(--ink); font-weight: 600; } .pill.off { color: var(--dim); text-decoration: line-through; }
  .pill .spot { width: .8em; height: .8em; } .pill svg { width: 1em; height: 1em; } .pill[aria-expanded="true"] svg { rotate: 180deg; } .pill.off svg, .pill.off .spot { opacity: .55; }
  @media (pointer: coarse) { .btn, .pill { min-height: 44px; } .btn { min-width: 44px; } }
`;

/** Fields, for the page's form and for setting up. */
const FIELDS = `
  .field { display: grid; grid-template-columns: minmax(0, 1fr); gap: .35em; min-width: 0; border: 0; padding: 0; margin: 0; } .field > label, .field > legend { font-weight: 600; padding: 0; margin-bottom: .1em; } .field > legend { margin-bottom: .45em; } .field small { font-size: .88em; line-height: 1.4; color: var(--dim); }
  .field input:not([type=checkbox]), .field select, .field textarea { width: 100%; min-width: 0; height: 2.5em; padding: 0 .7em; border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); background: var(--field); }
  .field ::placeholder { color: var(--dim); opacity: 1; } .times { display: flex; gap: .6em; align-items: center; } .times input:not([type=checkbox]) { width: 9em; }
  .pick { display: flex; flex-wrap: wrap; gap: .4em; } .pick .pill { text-decoration: none; }
  .check { display: flex; gap: .6em; align-items: flex-start; line-height: 1.4; cursor: pointer; } .check input { flex: none; width: 1.3em; height: 1.3em; margin: .05em 0 0; accent-color: var(--accent); } .check span { display: grid; } .check b { font-weight: 600; }
  .field textarea { height: auto; min-height: 5em; padding: .5em .7em; line-height: 1.4; resize: vertical; }
  .stack { display: grid; gap: .5em; } .acts { display: flex; flex-wrap: wrap; gap: .5em; align-items: center; } .acts .far { margin-left: auto; } .bad { color: var(--danger); }
  @media (pointer: coarse) { .field input:not([type=checkbox]), .field select, .check { min-height: 44px; } }
`;

const PAGE = `
  .room { height: 100%; container-type: size; font-size: .84em; }
  .page { height: 100%; padding: .6em .8em .8em; display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); gap: .7em; }
  .page button { touch-action: manipulation; }
  .top { display: flex; align-items: center; gap: .55em; min-height: 2.8em; min-width: 0; } .top .btn { min-height: 2.8em; min-width: 2.8em; }
  .top h1 { flex: none; font: 700 1.65em/1.2 var(--font-display); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 0 .35em 0 .15em; } .top .add { padding: 0 1.1em 0 .8em; font-weight: 700; }
  .btn.turn svg { animation: turn 1s linear infinite; } @keyframes turn { to { rotate: 1turn; } }
  @media (prefers-reduced-motion: reduce) { .btn.turn svg { animation: none; opacity: .5; } }
  .filters { flex: 1 1 0; min-width: 0; display: flex; gap: .4em; overflow: auto hidden; scrollbar-width: none; padding: .15em; margin: -.15em; } .filters:empty { flex: 1; }
  .pill { min-height: 2.6em; border-radius: 1.4em; font-weight: 600; } .pill.face { padding-left: .4em; gap: .5em; } .pill .ff-face { font-size: 1.18em; } .few .pill.face { padding: .4em; } .few .pill.face[aria-pressed="true"] { padding-right: .85em; } .few .pill.face[aria-pressed="false"] > span:last-child { display: none; }
  .turns { flex: none; display: flex; padding: .2em; border-radius: 1.5em; background: var(--field); } .turns button { min-height: 2.4em; padding: 0 1em; border-radius: 1.3em; font-weight: 600; } .turns [aria-pressed="true"] { background: var(--card); box-shadow: 0 0 0 1px var(--line); }
  .said { grid-area: said; display: grid; gap: .3em; } .said:empty { display: none; } .calm { margin-top: -.7em; }
  .each { display: flex; flex-wrap: wrap; gap: .4em; padding: .5em; border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); max-height: 9em; overflow: auto; }
  .late { display: flex; gap: .45em; align-items: center; color: var(--dim); font-size: .95em; line-height: 1.3; }

  .body { min-height: 0; min-width: 0; display: grid; gap: .7em 1em; grid-template: repeat(4, auto) minmax(0, 1fr) / minmax(0, 1fr); grid-template-areas: "said" "next" "strip" "grid" "day"; }
  .strip { grid-area: strip; min-width: 0; display: flex; align-items: center; gap: .35em; } .strip h2 { flex: 1; font: 700 1.3em/1.2 var(--font-display); text-align: center; }
  .round1 { flex: none; width: 2.6em; height: 2.6em; display: grid; place-items: center; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--line); } .today1 { flex: none; min-height: 2.6em; padding: 0 1.05em; border-radius: 1.4em; box-shadow: inset 0 0 0 1.5px var(--line); font-weight: 600; }
  .months { flex: 1; min-width: 0; display: flex; align-items: center; gap: .35em; overflow: auto hidden; scrollbar-width: none; } .months b { flex: none; padding: 0 .2em; font: 700 1.18em/1 var(--font-display); }
  .months button { flex: 1 0 auto; min-width: 3.1em; min-height: 2.6em; padding: 0 .35em; border-radius: 1.4em; background: var(--field); text-align: center; } .months [aria-pressed="true"] { background: var(--accent); color: var(--on-accent); font-weight: 700; }
  .grid { grid-area: grid; min-height: 0; min-width: 0; } .grid .weeks { font-size: calc(1em * var(--g, 1)); } .waits { opacity: .55; }

  .next { grid-area: next; min-width: 0; display: flex; gap: .6em; overflow: auto hidden; scrollbar-width: none; scroll-snap-type: x proximity; } .next h2 { display: none; } .next .soon { width: 16.5em; scroll-snap-align: start; --lines: 1; }
  .plans { grid-area: day; min-height: 0; min-width: 0; display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); padding: .7em 1em 0; border-radius: calc(var(--radius) * 1.3) calc(var(--radius) * 1.3) 0 0; background: var(--card); }
  .plans > header { display: flex; align-items: center; gap: .5em; padding-bottom: .4em; } .plans h2 { flex: 1; min-width: 0; font: 700 1.3em/1.2 var(--font-display); } .plans h2 small { font: 400 .78em/1.2 var(--font); color: var(--dim); margin-left: .5em; }
  .plans .shut { display: none; } .rows { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; padding-bottom: .6em; } .rows > p { padding: .5em 0; color: var(--dim); } .rows .here { display: none; }
  .plan { border-top: 1px solid var(--line); } .plan > button { width: 100%; min-height: 3em; display: flex; align-items: center; gap: .75em; padding: .45em 0; line-height: 1.3; border-radius: .3em; } .plan > button .faces { font-size: 1.35em; }
  .plan .what1 { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 .8em; } .plan b { flex: 1 1 6em; font-weight: 700; font-size: 1.08em; overflow-wrap: anywhere; } .plan .t { color: var(--dim); font-size: .95em; white-space: nowrap; }
  .plan.over b { font-weight: 400; color: var(--dim); } .plan.over .faces { opacity: .6; } .plan .details { padding-bottom: .7em; }
  .part { display: flex; align-items: center; gap: .5em; min-height: 2.6em; } .part .whose { flex: 1; } .tool { flex: none; width: 2.8em; height: 2.8em; min-width: 44px; min-height: 44px; display: grid; place-items: center; border-radius: 50%; background: var(--field); } .tool svg { width: 1.35em; height: 1.35em; }
  .change { display: grid; gap: .5em; } .change .btn { min-height: 44px; }

  .hours { grid-area: hours; min-height: 0; display: grid; grid-template-rows: auto auto auto minmax(0, 1fr) auto; }
  .colhead { display: flex; align-items: center; gap: .4em; padding-bottom: .5em; } .colhead h2 { flex: 1; min-width: 0; font: 700 1.3em/1.2 var(--font-display); text-align: center; }
  .hours { --least: 5.2em; } .hours .sides { overflow: hidden; } .sides > div { display: grid; min-width: 100%; }
  .gname { min-width: 0; display: flex; gap: .4em; align-items: center; justify-content: center; font-weight: 600; padding: .25em; border-left: 1px solid var(--line); line-height: 1.15; } .gname > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gname .ff-face { flex: none; }
  .gday { min-width: 0; display: grid; align-content: start; gap: .15em; padding: 0 2px .25em; border-left: 1px solid var(--line); } .gday .chip { min-height: 2.2em; } .sides .corner { font-size: .75em; color: var(--dim); text-align: right; padding-right: .5em; }
  .sides + .hoursbox { border-top: 1px solid var(--line); }
  .foot { position: relative; margin-top: .4em; padding: .6em 3.4em .6em .9em; border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); max-height: 17em; overflow: auto; } .foot > .btn { position: absolute; top: .3em; right: .3em; }
  .body.columns { grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); grid-template-areas: "said" "hours"; }
  .byweek .next { display: none; } .body.byweek { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); grid-template-areas: "said" "strip" "grid"; } .body.byweek .plans { display: none; } .body.byweek { border-top: 0; } .body.byweek .grid { overflow: auto; }

  /* Side by side where it's wide. What's next makes way for the day someone taps. */
  @container (min-aspect-ratio: 11/10) and (min-width: 55em) {
    .body:not(.columns, .form), .body.byweek { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr) minmax(0, 20em); grid-template-areas: "said said" "strip strip" "grid side"; } .body.byweek .grid { overflow: hidden; }
    .next, .plans, .body.byweek .next, .body.byweek .plans { grid-area: side; display: flex; flex-direction: column; gap: .6em; padding: .85em; border-radius: calc(var(--radius) * 1.15); background: var(--card); overflow: hidden auto; } .next h2 { display: block; font: 700 1.3em/1.2 var(--font-display); } .next .soon { width: 100%; --lines: 2; }
    .body:not(.picked) .plans, .body.picked .next { display: none !important; }
    .plans { gap: 0; overflow: hidden; } .plans h2 small { display: block; margin: 0; } .plans .shut { display: grid; } .rows { flex: 1; } .rows .here { display: flex; width: 100%; margin-top: .6em; font-weight: 600; min-height: 2.8em; } .plan .what1 { display: grid; }
  }
  /* A tall screen: the month in the middle, and a day's events under it. */
  @container (max-aspect-ratio: 11/10) and (min-width: 40em) { .page { grid-template-rows: auto minmax(0, 1fr); } .body.bymonth { grid-template-rows: repeat(3, auto) minmax(0, 1.9fr) minmax(0, 1fr); } .next .soon { width: auto; flex: 1 0 14em; } .top { flex-wrap: wrap; } .top h1 { flex: 1; } .filters { order: 9; flex: 1 0 100%; } }
  @container (max-width: 40em) {
    .page { padding: .5em .6em 0; gap: .5em; } .body { gap: .55em; } .calm { margin-top: -.5em; } .top { flex-wrap: wrap; gap: .4em; } .top h1 { flex: 1 0 auto; font-size: 1.5em; margin: 0 .1em; } .top .add { padding: 0; } .top .add span { display: none; } .filters { order: 8; flex: 1 1 8em; } .turns { order: 9; } .turns button { padding: 0 .8em; }
    .filters:empty { flex: 1; } .plans { margin: 0 -.6em; } .body.bymonth .grid { height: calc(var(--weeks) * 2.82em + 1.25em); } .months button { flex: none; min-width: 3.5em; } .hours { --least: 4.7em; } .gname .ff-face { display: none; } .colhead h2 { font-size: 1.1em; }
    .reading .next { display: none; } .byweek .grid { overflow: hidden auto; } .byweek .under7 { height: auto; min-height: 100%; } .byweek .row7 { min-height: 2.8em; }
  }
  /* On a small phone hardly an event fits under the month, so they scroll together. */
  @container (max-width: 40em) and (max-height: 45em) { .body.bymonth:not(.reading) { grid-template-rows: repeat(5, max-content); overflow: hidden auto; overscroll-behavior: contain; } .body.bymonth:not(.reading) .rows { overflow: visible; } }
  /* A wall that lies down, on a phone: what someone opened has all of it. */
  @container (max-width: 40em) and (max-height: 26em) { .body.bymonth.reading { display: flex; flex-direction: column; } .reading .strip, .reading .grid { display: none; } .reading .plans { flex: 1; min-height: 0; } }
  @container (min-width: 40em) and (max-height: 32em) { .body.bymonth, .body.byweek { grid-template-rows: auto auto minmax(15em, 1fr) !important; overflow: hidden auto; } }
  @media (pointer: coarse) { .room { font-size: max(.84em, 16px); } .round1, .pill, .today1, .months button, .plan > button { min-height: 44px; } .round1, .pill { min-width: 44px; } .turns button { min-height: 44px; } }

  /* On a phone: one row at the top, a small month, and the list. */
  .name1, .more1, .dropped, .shade { display: none; } .pocket .shade:not([hidden]) { display: block; position: absolute; z-index: 4; inset: calc(44px + .4em) 0 0; }
  .pocket .page { position: relative; grid-template-rows: auto minmax(0, 1fr); padding: .3em .7em 0; gap: .15em; } .pocket .top { flex-wrap: nowrap; gap: .4em; min-height: 44px; font-size: min(1em, 4.45cqw); } .pocket .top h1, .pocket .top > .filters, .pocket .top > .btn[title] { display: none; }
  .pocket .top > .btn { min-width: 44px; min-height: 44px; } .pocket .top > .btn[aria-label="Back"] { min-width: 2em; width: 2em; margin-left: -.4em; background: none; } .pocket .name1 { flex: 1; min-width: 0; min-height: 44px; display: grid; align-content: center; border-radius: .4em; line-height: 1.1; } .name1 b { font: 700 1.35em/1.1 var(--font-display); white-space: nowrap; } .name1 small { display: flex; align-items: center; gap: .15em; font-size: .85em; color: var(--dim); } .name1 svg { width: 1.1em; height: 1.1em; }
  .pocket .turns { order: 0; padding: 0; } .pocket .turns button { padding: 0 .75em; font-size: .95em; min-height: 44px; border-radius: 1.5em; } .pocket .more1 { display: inline-flex; position: relative; } .more1 svg { stroke-width: 3.4; } .more1.some1::after { content: ""; position: absolute; top: .3em; right: .3em; width: .6em; height: .6em; border-radius: 50%; background: var(--accent); }
  .pocket .dropped:not([hidden]) { position: absolute; z-index: 5; top: calc(44px + .5em); left: .7em; right: .7em; max-height: calc(100% - 44px - 1em); overflow: auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: .6em; padding: .8em; border-radius: calc(var(--radius) * 1.2); background: linear-gradient(var(--card), var(--card)), var(--bg); border: 1px solid var(--line); box-shadow: 0 .6em 2em rgb(0 0 0 / .35); }
  .years, .pocket .twelve { font-size: min(1em, 4.9cqw); } .years { display: flex; align-items: center; gap: .5em; } .years b { flex: 1; text-align: center; font: 700 1.3em/1.2 var(--font-display); } .pocket .twelve button { min-height: 44px; } .who1 { display: flex; flex-wrap: wrap; gap: .4em; padding-bottom: .5em; border-bottom: 1px solid var(--line); } .line2 { display: flex; align-items: center; gap: .7em; min-height: 44px; font-weight: 600; } .line2 svg { color: var(--dim); }
  .body.pocket1 { display: flex; flex-direction: column; gap: 0; } .pocket1 .said:not(:empty) { padding-bottom: .4em; } .month1 { flex: none; } .month1 .names { line-height: 1.55; } .win { overflow: hidden; } .win .weeks { height: auto; grid-template-rows: none; } .month1 .tight .cell .n { font-size: 1em; min-width: 1.65em; height: 1.4em; line-height: 1.4em; } .month1 .tight .marks { font-size: .72em; }
  .run { flex: 1; min-height: 0; margin: .35em -.7em 0; padding: 0 .9em; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: none; border-radius: calc(var(--radius) * 1.3) calc(var(--radius) * 1.3) 0 0; background: var(--card); scroll-snap-type: y proximity; scroll-padding-top: .3em; } .run::after { content: ""; display: block; height: 30%; }
  .pull { height: calc(12px + .3em); scroll-snap-align: start; } .day2 > header, .day2 .plan > button { scroll-snap-align: start; } .day2 > header { display: flex; align-items: center; gap: .5em; min-height: 2em; padding-top: .35em; } .day2:first-of-type > header { padding-top: 0; } .day2 h2 { flex: 1; min-width: 0; font: 700 1.1em/1.3 var(--font-display); } .day2 h2 small { font: 400 .84em/1.2 var(--font); color: var(--dim); margin-left: .5em; } .day2 > p, .last1 { padding: .6em 0; color: var(--dim); border-top: 1px solid var(--line); } .last1 { border: 0; } .last1:empty { display: none; }
  .day2 .round1 { box-shadow: none; margin: -.4em -.5em -.4em 0; } .day2 .plan > button { min-height: 44px; padding: .2em 0; gap: .6em; } .day2 .plan > button .faces { font-size: 1.1em; } .day2 .plan b { flex: 1; min-width: 0; font-weight: 600; font-size: 1em; line-height: 1.25; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; } .day2 .plan b.one1 { display: block; white-space: nowrap; text-overflow: ellipsis; } .day2 .plan .t { flex: none; }
  @media (prefers-reduced-motion: no-preference) { .win, .win .weeks { transition: height .22s ease-out, transform .22s ease-out; } }

  .body.form { position: relative; height: 100%; display: grid; grid-template: minmax(0, 1fr) auto / minmax(0, 1fr); grid-template-areas: "fields" "end"; gap: .8em; }
  .fields { grid-area: fields; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.1em 2.2em; align-content: start; grid-template-areas: "what" "when" "more"; padding: .2em .4em; }
  .fields > div { display: grid; grid-template-columns: minmax(0, 1fr); gap: .85em; align-content: start; min-width: 0; } .fields .what { grid-area: what; } .fields .when { grid-area: when; } .fields .rest { grid-area: more; gap: .8em; } .fields > .left1 { display: contents; } .left1 > div { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.1em; align-content: start; min-width: 0; }
  .ask { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: .6em; border: 0; padding: 0; margin: 0; } .ask > label, .ask > legend, .askline > span:first-child { padding: 0; font-weight: 600; color: var(--dim); } .ask > legend { margin-bottom: .6em; } .askline { display: flex; align-items: center; gap: .4em; } .askline > span:first-child { flex: 1; }
  #title { width: 100%; min-width: 0; padding: 0 0 .1em; border: 0; border-bottom: .045em solid var(--line); border-radius: 0; background: none; color: var(--ink); font: 700 2.9em/1.2 var(--font-display); outline-offset: .05em; } #title::placeholder { color: var(--dim); opacity: .55; }
  .chips { display: flex; flex-wrap: wrap; gap: .45em; } .chips button { min-height: 2.7em; min-width: 2.7em; padding: 0 1.05em; border-radius: 1.4em; background: var(--field); font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: .45em; text-align: center; max-width: 100%; } .chips button[aria-pressed="true"] { background: var(--accent); color: var(--on-accent); } .chips .mark1 { padding: 0 .75em; } .on7 button { padding: 0 .3em; } .on7 button:last-child { padding: 0 1.05em; margin-left: auto; } .chips button span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .people { display: flex; flex-wrap: wrap; gap: .9em .6em; } .people button { display: grid; justify-items: center; align-content: start; gap: .55em; width: calc(var(--f) * 1.5 + 1em); } .people .ff-face, .people .spot { font-size: var(--f); width: 1.5em; height: 1.5em; } .people button > span:last-child { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .people [aria-pressed="true"] { font-weight: 700; } .people [aria-pressed="true"] > :first-child { box-shadow: 0 0 0 .07em var(--bg), 0 0 0 .15em var(--accent); } .people { padding: .4em 0 0; }
  .seven1 { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: .4em; } .seven1 button { min-width: 0; min-height: 3.7em; display: grid; align-content: center; justify-items: center; gap: .1em; border-radius: .9em; background: var(--field); } .seven1 span { font-size: .88em; white-space: nowrap; } .seven1 b { font-size: 1.4em; line-height: 1.1; } .seven1 [aria-pressed="true"] { background: var(--accent); color: var(--on-accent); }
  .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .7em; } .pair > div { min-width: 0; display: grid; gap: .2em; padding: .8em .9em .8em 1.1em; border-radius: calc(var(--radius) * 1.2); background: var(--field); } .pair > div > span { color: var(--dim); font-weight: 600; } .pair .big1 { min-height: 1.3em; font: 700 clamp(1.4em, 18cqw, 3em)/1.1 var(--font-display); white-space: nowrap; border-radius: .2em; } .pair .big1[aria-expanded="true"] { color: var(--accent); } .pair .sub { color: var(--dim); font-weight: 400; min-height: 1.3em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .pair > div { container-type: inline-size; }
  .under1 { display: flex; flex-wrap: wrap; align-items: center; gap: .3em .5em; } .under1 .sub { flex: 1 1 4.6em; } .steps { flex: none; display: flex; gap: .6em; } .steps button { width: 3.3em; height: 3.3em; display: grid; place-items: center; border-radius: 50%; background: var(--card); } .steps svg { width: 1.5em; height: 1.5em; }
  .sheet { display: grid; grid-template-columns: minmax(0, 1fr); gap: .6em; padding: .8em; border-radius: calc(var(--radius) * 1.2); border: 1px solid var(--line); } .sheet[hidden] { display: none; } .twelve { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: .35em; } .twelve button { min-height: 2.7em; border-radius: .7em; background: var(--field); text-align: center; white-space: nowrap; } .twelve [aria-pressed="true"] { background: var(--accent); color: var(--on-accent); font-weight: 700; }
  .sheet .exact { display: flex; align-items: center; gap: .6em; color: var(--dim); } .sheet input, .rest input, .rest textarea { min-width: 0; width: 100%; min-height: 2.7em; padding: 0 .7em; border: 1px solid var(--line); border-radius: .7em; background: var(--field); font: inherit; color: var(--ink); } .sheet .exact input { width: auto; flex: 1; } .rest textarea { padding: .55em .7em; line-height: 1.4; resize: vertical; }
  .daysof { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: .15em; text-align: center; } .daysof > span { color: var(--dim); font-size: .85em; } .daysof button { min-height: 2.6em; border-radius: .7em; text-align: center; } .daysof button.other { opacity: .5; } .daysof button.today { box-shadow: inset 0 0 0 1.5px var(--line); } .daysof [aria-pressed="true"] { background: var(--accent); color: var(--on-accent); font-weight: 700; } .daysof button:disabled { opacity: .25; cursor: default; } .sheet h3 { flex: 1; text-align: center; font: 700 1.15em/1.2 var(--font-display); }
  .switch { display: flex; align-items: center; justify-content: space-between; min-height: 2.8em; width: 100%; font-weight: 600; font-size: 1.1em; } .switch i { width: 3.6em; height: 2.1em; padding: .22em; border-radius: 1.1em; background: var(--field); box-shadow: inset 0 0 0 1.5px var(--line); display: flex; } .switch i::before { content: ""; width: 1.66em; height: 1.66em; border-radius: 50%; background: var(--ink); } .switch[aria-checked="true"] i { background: var(--accent); justify-content: flex-end; } .switch[aria-checked="true"] i::before { background: var(--on-accent); }
  .adds { display: flex; gap: .6em; } .adds button { flex: 1; min-height: 3.3em; border-radius: .9em; background: var(--field); font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: .5em; }
  .fixed { display: flex; align-items: center; gap: .6em; } .fixed .ff-face { font-size: 1.5em; } .small { color: var(--dim); font-size: .95em; line-height: 1.35; }
  .end { grid-area: end; display: flex; flex-wrap: wrap; align-items: center; gap: .5em .7em; padding: .7em .7em .7em 1.2em; margin-bottom: .1em; border-radius: calc(var(--radius) * 1.2); background: var(--card); } .end .bad { flex: 1 0 100%; line-height: 1.35; } .end .bad:empty { display: none; }
  .back1 { flex: 1 1 14em; min-width: 0; line-height: 1.35; font-size: 1.12em; overflow-wrap: anywhere; } .back1 span { color: var(--dim); } .back1 .home { margin-left: .35em; } .end .btn { min-height: 3em; } .end .main { min-width: 9em; min-height: 3.3em; font-size: 1.12em; font-weight: 700; }
  @container (min-aspect-ratio: 11/10) and (min-width: 55em) { .fields { overflow: visible; grid-template: minmax(0, 1fr) / repeat(2, minmax(0, 1fr)); grid-template-areas: "left when"; padding: 0; } .fields > .left1 { grid-area: left; display: flex; flex-direction: column; } .fields > .left1, .fields .when { overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; padding: .1em .4em; } }
  @container (max-width: 40em) { .body.form { margin-bottom: .5em; } #title { font-size: 2.1em; } .end { padding: .6em .8em; } .end .main { flex: 1; } .back1 { flex: 1 0 100%; font-size: 1em; } .people { gap: .8em .3em; --f: min(var(--large), 2.45em) !important; } .steps button { width: 3em; height: 3em; } .pair > div { padding: .7em .8em; } .seven1 { gap: .18em; } .on7 { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: .5em .2em; } .on7 button { min-width: 0; padding: 0; } .on7 button:last-child { grid-column: 1 / -1; justify-self: start; margin: 0; } .twelve { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
  @container (max-height: 29em) { .body.form { display: block; overflow: auto; } .fields { overflow: visible; } .end { margin-top: .8em; } }
  @media (pointer: coarse) { .chips button, .twelve button, .daysof button, .sheet input, .pair .big1 { min-height: 44px; } }
`;

/** Filters are for a quick look, and belong to this screen. They go back to everything after two minutes without a touch. */
const quiet = { groups: new Set(), off: new Set(), at: 0 };
const QUIET = 120_000;
const showAll = () => { quiet.groups.clear(); quiet.off.clear(); };
/** Where someone was, for when the page is made anew under their hands, like when a phone's keyboard opens. */
let place = null;

const DRAFT = 600_000; // how long half-written things are kept: after that, it's someone else at the wall
/** How a new plan looks, and what it's called when it's sent. */
const REPEATS = [["never", "Once"], ["daily", "Every day"], ["weekly", "Every week"], ["every 2 weeks", "Every 2 weeks"], ["monthly", "Every month"], ["yearly", "Every year"]];
/** The plan someone is writing. It outlives the page, which is made anew when a phone's keyboard opens, and so does saving it. */
let writing = null;
let saving = false;
let pageNow = null; // the page that's there now

/** Titles to start with, for a family that hasn't used any yet: without a keyboard nobody could add anything. */
const SOME = ["Dentist", "Birthday", "Dinner", "Visit", "School", "Appointment"];
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
/** What someone is about to save, in two parts: what and for whom, and when. */
export function readBack(w, group, today, words) {
  const dayIn = (text) => (/^\d{4}-\d\d-\d\d$/.test(text) ? Date.parse(text) / 86_400_000 : null), from = dayIn(w.fromDay), to = dayIn(w.toDay), timed = (t) => /^\d\d:\d\d$/.test(t);
  const what = `${w.title.trim() || "New event"}${group ? ` for ${group.id === "everyone" ? "everyone" : group.name}` : ""}`;
  if (from === null || to === null || (!w.whole && !(timed(w.from) && timed(w.to)))) return [what, ""];
  const date = (d) => dated(d, { weekday: "long", month: "long", day: "numeric", ...(Math.abs(d - today) > 300 ? { year: "numeric" } : {}) }), a = from * DAY + toMin(`1970-01-01T${w.from}`), b = to * DAY + toMin(`1970-01-01T${w.to}`);
  // Something into the night is still said by its two times.
  const hours = w.whole ? (to > from ? `, ${to - from + 1} days` : ", all day") : b > a && (to === from || (b - a < DAY && b % DAY <= 720)) ? `, ${words.range(a, b)}` : null, until = w.until && dayIn(w.until) !== null ? `, until ${dated(dayIn(w.until), { month: "long", day: "numeric", ...(Math.abs(dayIn(w.until) - today) > 300 ? { year: "numeric" } : {}) })}` : "";
  if (w.repeat === "never") return [what, w.whole && to > from ? `${date(from)} to ${date(to)}` : hours ? `${dayName(from, today)}${hours}` : `${date(from)}, ${words.time(a)} to ${date(to)}, ${words.time(b)}`];
  const days = [...w.weekdays].map((d) => (d + 6) % 7).sort().map((d) => dated(4 + d, { weekday: w.weekdays.length > 1 ? "short" : "long" })), list = days.length > 1 ? `${days.slice(0, -1).join(", ")} and ${days.at(-1)}` : days[0];
  const often = { daily: "Every day", weekly: days.length === 7 ? "Every day" : `Every ${list}`, "every 2 weeks": `Every 2 weeks on ${list}`, monthly: `Every month on the ${nth(new Date(from * 86_400_000).getUTCDate())}`, yearly: `Every ${dated(from, { month: "long", day: "numeric" })}` }[w.repeat];
  return [what, `${often}${hours ?? `, from ${words.time(a)}`}${until}`];
}

/** Sideways with a finger. Up and down stays scrolling. */
function swipes(el, act) {
  let from = null;
  el.style.touchAction = "pan-y";
  el.addEventListener("pointerdown", (e) => { from = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
  el.addEventListener("pointercancel", () => { from = null; });
  el.addEventListener("pointerup", (e) => {
    if (!from) return;
    const x = e.clientX - from.x, y = e.clientY - from.y;
    from = null;
    if (Math.abs(x) < 45 || Math.abs(x) < Math.abs(y) * 1.5) return;
    // A mouse still clicks what it ends on, and a finger doesn't.
    const not = (c) => { c.stopPropagation(); c.preventDefault(); };
    el.addEventListener("click", not, { capture: true });
    setTimeout(() => { el.removeEventListener("click", not, { capture: true }); act(x < 0 ? 1 : -1); });
  });
}

function mountPage(el, frame) {
  const words = wordsFor(frame.settings), opened = frame.opened ?? {}, fromTile = opened.day ? Date.parse(opened.day) / 86_400_000 : null;
  // A page that was gone for a moment was only made anew. Otherwise someone has just opened it.
  if (!place || Date.now() - (place.left ?? 0) > 1500 || place.opened !== JSON.stringify(opened)) place = { opened: JSON.stringify(opened), mode: "month", day: fromTile, month: null, week: null, from: null, plan: null, scroll: null };
  place.left = Infinity;
  const at = place;
  if (Date.now() - quiet.at > QUIET) showAll();
  let each = false, foot = null, turning = false, gone = false, calmer = null, groups = null, asking = null, ideas = null;

  const body = h("div", { class: "body" });
  const again = h("button", { class: "btn round", "aria-label": "Read the calendars again", title: "Read the calendars again", onclick: refresh }, icon("refresh"));
  const gear = h("button", { class: "btn round", "aria-label": "Set up calendars", title: "Set up calendars", onclick: () => frame.openSetup() }, icon("setup"));
  const plus = h("button", { class: "btn main add", "aria-label": "Add an event", onclick: () => write() }, icon("add"), h("span", null, "Add an event")), title = h("h1", null, "Calendar");
  const leaving = h("button", { class: "btn round", "aria-label": "Back", onclick: back }, icon("back")), whoBox = h("div", { class: "filters", role: "group", "aria-label": "Show" });
  const byMonth = h("button", { key: "bymonth", onclick: () => { at.fold = false; go({ mode: "month", week: null, plan: null }); } }, "Month"), byWeek = h("button", { key: "byweek", onclick: () => go({ mode: "week", week: at.day !== null && (at.day < feed.data.today || at.day >= feed.data.today + 7) ? at.day : null, plan: null }) }, "Week"), toWeek = h("div", { class: "turns", role: "group", "aria-label": "Month or week" }, byMonth, byWeek);
  // On a phone: the month's name instead of a title, and one button for what isn't needed often.
  const name1 = h("button", { class: "name1", key: "name1", onclick: () => { if (at.fold && at.mode === "month" && !at.drop) fold(false); else drop("months"); } }), more1 = h("button", { class: "btn round more1", key: "more1", "aria-label": "More", "aria-expanded": "false", onclick: () => drop("more") }, icon("more")), dropped = h("div", { class: "dropped" }), shade = h("div", { class: "shade", onclick: () => drop(null) });
  const page = h("div", { class: "page" }, h("div", { class: "top" }, leaving, name1, title, whoBox, toWeek, more1, plus, again, gear), body, shade, dropped), room = h("div", { class: "room" }, page);
  el.replaceChildren(h("style", null, BASE + BUTTONS + FIELDS + PAGE), room);
  /** A phone, or a window as narrow as one. The same as in the styles. */
  const narrow = () => room.clientWidth / (parseFloat(getComputedStyle(room).fontSize) || 16) <= 40;
  /** And upright, like a phone is mostly held: the month is small there, and the list of events has the rest. */
  const pocket = () => narrow() && room.clientHeight > room.clientWidth * 1.15;

  function back() {
    if (at.writing) return leave();
    if (at.mode === "columns") return go({ mode: "month" });
    if (at.drop) return drop(null);
    if (narrow() && at.plan !== null) return go({ plan: null });
    place = null;
    frame.close();
  }
  function go(where) {
    Object.assign(at, { drop: null }, where);
    if (where.mode) { foot = null; at.scroll = null; }
    at.sure = at.which = at.trouble = null;
    feed.move();
  }
  async function refresh() {
    if (turning || frame.example) return;
    turning = true;
    again.classList.add("turn");
    await frame.call("refresh", {}).catch(() => {});
    turning = false;
    again.classList.remove("turn");
    void feed.load();
  }

  // ---- Adding and changing a plan ------------------------------------------------------------------------------------------

  /** Who a plan can be for, and in which calendars in Google it can be saved then. Asked each time the form opens. */
  function askGroups() {
    return (asking ??= frame.call("for").then((all) => {
      const first = !groups, w = writing;
      groups = all;
      if (gone || !w || !at.writing) return;
      if (all.length === 1) w.group ??= all[0].id;
      if (first || !w.id) drawForm();
    }).finally(() => { asking = null; }));
  }
  /** Titles this family used before, to press instead of typing. */
  const askIdeas = () => { if (!ideas) frame.call("ideas").then((said) => { ideas = Array.isArray(said?.ideas) ? said.ideas : []; if (!gone && at.writing && writing && !writing.id) drawForm(); }, () => {}); };
  /** Where a new plan can be saved besides this frame, and where it goes: the first of those, unless someone chose. */
  const places = (w) => groups?.find((g) => g.id === w.group)?.saves ?? [];
  const goesTo = (w) => (w.id ? w.google : w.where === "frame" ? null : (places(w).find((s) => s.cal === w.where) ?? places(w)[0] ?? null));
  /** The fields of the form for a plan that's there. */
  function fieldsFor(plan) {
    const [fromDay, from] = plan.start.split("T"), [toDay, to] = plan.end.split("T");
    return { title: plan.title, whole: !from, fromDay, from: from ?? "09:00", toDay, to: to ?? "10:00", repeat: plan.repeat ?? "never", weekdays: plan.weekdays ?? [], until: plan.until ?? "", place: plan.place ?? "", notes: plan.notes ?? "" };
  }

  /**
   * Opens the form: for a new plan on the day that's chosen, or for one that's there, maybe for `only` one of its days. `google` is the
   * calendar it's in there. What was half written comes back.
   */
  function write(plan = null, cal = null, { only = false, google = null } = {}) {
    if (frame.example) return;
    if (!writing || writing.id !== plan?.id || writing.only !== only || Date.now() - writing.at > DRAFT || !writing.touched) {
      const day = plan ? null : dayText(dayNow(feed.data?.today ?? 0)), chosen = quiet.groups.size === 1 ? [...quiet.groups][0] : null;
      const [fromDay, from] = (plan?.start ?? day).split("T"), [toDay, to] = (plan?.end ?? day).split("T");
      // A new one is at the next whole hour, today, or else in the morning.
      const next = Math.floor((feed.now() % DAY) / 60) + 1, hour = !plan && dayNow(feed.data.today) === feed.data.today && next < 23 ? next : 9, clock = (n) => `${String(n).padStart(2, "0")}:00`;
      writing = {
        at: Date.now(), touched: false, id: plan?.id, cal, near: plan?.day ?? null, title: plan?.title ?? "", group: plan?.group ?? chosen, whole: !!plan && !from,
        fromDay, from: from ?? clock(hour), toDay, to: to ?? clock(hour + 1), repeat: plan?.repeat ?? "never", weekdays: plan?.weekdays ?? [], until: plan?.until ?? "", place: plan?.place ?? "", notes: plan?.notes ?? "",
        only, google, rev: plan?.rev, own: !!plan?.own, notesStay: !!plan?.notesStay, guests: !!plan?.guests, where: null, once: plan ? null : `${Date.now()}${Math.random()}`,
      };
      writing.was = asked(writing);
    }
    at.writing = true;
    body.replaceChildren();
    feed.redraw();
    askGroups().catch(() => {});
    if (!plan) askIdeas();
    if (!plan && matchMedia("(pointer: fine)").matches) body.querySelector("#title")?.focus();
  }
  /** Back to the plans. What's written is kept for a while, except after Cancel. */
  function leave(drop) {
    if (drop) writing = null;
    at.writing = false;
    body.replaceChildren();
    feed.redraw();
  }
  /** The form as the server half wants it. */
  const asked = (w) => ({
    title: w.title.trim(), group: w.group, place: w.place.trim(), notes: w.notes.trim(), start: w.whole ? w.fromDay : `${w.fromDay}T${w.from}`, end: w.whole ? w.toDay : `${w.toDay}T${w.to}`,
    repeat: w.repeat, weekdays: /week/.test(w.repeat) ? [...w.weekdays].sort() : [], until: w.repeat === "never" ? "" : w.until,
  });
  const WHEN = ["start", "end", "repeat", "weekdays", "until"];
  async function save() {
    if (!writing.id && !groups) await askGroups().catch(() => {}); // or it could go somewhere else than it says
    if (!writing) return;
    const w = writing, now = asked(w), bad = (text) => complain(w, text);
    if (saving) return;
    if (!now.title) return bad("Give it a title.");
    if (!now.group) return bad("Choose who or what it's for.");
    if (!w.fromDay || !w.toDay || (!w.whole && (!w.from || !w.to))) return bad("Fill in when it starts and ends.");
    if (!w.id && !groups) return bad("Your frame can't be reached. Try again in a bit.");
    let ask = now;
    if (!w.id && goesTo(w)) Object.assign(ask, { once: w.once, cal: goesTo(w).cal });
    if (w.id) {
      // Only what's different, so that two people who change other things about it don't undo each other. When it is goes together.
      const other = (f) => String(now[f]) !== String(w.was[f]), when = WHEN.some(other);
      const not = w.only ? ["repeat", "weekdays", "until"] : w.own ? WHEN : [];
      ask = Object.fromEntries(Object.entries(now).filter(([f]) => (WHEN.includes(f) ? when && !not.includes(f) : other(f))));
      if (!Object.keys(ask).length) return leave(true);
      Object.assign(ask, { id: w.id, near: w.near, ...(w.only ? { only: true } : {}), ...(w.rev ? { rev: w.rev } : {}) });
    }
    saving = true;
    drawForm();
    let said, trouble = null;
    try { said = await frame.call(w.id ? "change-plan" : "add-plan", { cal: w.cal ?? undefined, ...ask }); } catch (e) { trouble = e.message || "It couldn't be saved. Try again."; }
    saving = false;
    // Whoever pressed Cancel meanwhile has moved on. And this page may be gone: then another one may be here.
    const mine = writing === w;
    if (mine && said?.conflict) trouble = meanwhile(w, said.conflict);
    if (mine && trouble === null) writing = null;
    if (mine && trouble !== null) complain(w, trouble);
    if (mine && trouble === null) (gone ? pageNow : { saved })?.saved(said.plan); else (gone ? pageNow : { redraw: () => { if (at.writing) drawForm(); } })?.redraw();
  }
  /**
   * Someone else changed the same thing in Google. What they did goes in the form, except where someone typed here, and it's said what's
   * there now: saving again is then a choice.
   */
  function meanwhile(w, plan) {
    const now = asked(w), theirs = fieldsFor(plan), other = (f) => String(now[f]) !== String(w.was[f]), when = WHEN.some(other);
    const { title: title0, place: place0, notes: notes0, ...times } = theirs, end = toMin(plan.end) + (theirs.whole ? DAY : 0);
    Object.assign(w, other("title") ? {} : { title: title0 }, other("place") ? {} : { place: place0 }, other("notes") ? {} : { notes: notes0 }, when ? {} : times, { rev: plan.rev, own: !!plan.own, notesStay: !!plan.notesStay, patience: 120_000 });
    w.was = asked({ ...w, ...theirs });
    return `Someone changed this event in Google while you had it open. There it's now “${plan.title}”, ${words.full({ from: toMin(plan.start), to: end, allDay: theirs.whole }, feed.data?.today ?? 0)}. Save again to use yours, or Cancel to keep theirs.`;
  }
  /** Shows the day of a plan that was just saved, with the plan open, also when a filter would have hidden it. */
  function saved(plan) {
    if (!at.writing) return void feed.load();
    const day = Date.parse(plan.start.slice(0, 10)) / 86_400_000;
    if ((quiet.groups.size && !quiet.groups.has(plan.group)) || quiet.off.size) showAll();
    at.writing = false;
    body.replaceChildren();
    go({ day: feed.data && day === feed.data.today ? null : day, month: null, plan: plan.id, reveal: plan.id });
    void feed.load();
  }
  /** Says what's wrong, for a while: nobody stands at a wall to close a message. */
  function complain(w, text) {
    const line = gone ? null : body.querySelector("#bad");
    Object.assign(w, { bad: text, badAt: line ? Date.now() : null }); // the time runs from when it's seen
    if (!line) return;
    line.replaceChildren(text);
    clearTimeout(calmer);
    calmer = setTimeout(() => { if (w.bad === text) complain(w, ""); }, w.patience ?? 12_000);
  }

  function drawForm() {
    const w = writing, active = body.getRootNode().activeElement, before = active?.id || w.focus, key = active?.dataset?.key, scroll = [".form", ".fields", ".when", ".left1"].map((c) => body.querySelector(c)?.scrollTop ?? 0);
    if (w.bad && w.badAt && Date.now() - w.badAt > (w.patience ?? 12_000)) w.bad = "";
    const keep = (more) => { Object.assign(w, more, { at: Date.now(), touched: true }); if (w.bad) complain(w, ""); paint(); };
    const change = (more) => { keep(more); drawForm(); };
    const today = feed.data?.today ?? todayHere(), all = groups ?? feed.data?.groups ?? [], google = goesTo(w), places0 = w.id ? [] : places(w), group = all.find((g) => g.id === w.group), series = !!w.id && w.was.repeat !== "never" && !w.only;
    const dayOfText = (text) => { const t = Date.parse(text); return Number.isNaN(t) ? null : t / 86_400_000; };
    const minOf = (day, time) => (day && /^\d\d:\d\d$/.test(time) ? toMin(`${day}T${time}`) : null), put = (min) => { const text = new Date(min * 60_000).toISOString(); return [text.slice(0, 10), text.slice(11, 16)]; };
    const painted = []; // what shows a day or a time, so that holding a button doesn't draw the button itself anew
    const paint = () => { for (const act of painted) act(); };
    const shows = (e, act) => { const go = () => act(e); go(); painted.push(go); return e; };

    /** The end moves along with the start, so that it stays as long as it was. */
    const starts = (more) => {
      const from = minOf(w.fromDay, w.from) ?? w.last, to = minOf(w.toDay, w.to), weekday0 = dayOfText(w.fromDay);
      keep(more);
      const now = minOf(w.fromDay, w.from);
      if (now === null) { w.last = from; return; }
      if (from !== null && from !== undefined && to !== null && now > 0) [w.toDay, w.to] = put(to + now - from);
      // What's on one day of the week is on the day it starts.
      if (w.weekdays.length < 2 && more.fromDay !== undefined && weekday0 !== null) w.weekdays = [weekday(dayOfText(w.fromDay))];
      paint();
    };
    /** A bit earlier or later: to the next quarter of an hour, or a whole day. */
    const step = (end, by) => {
      const day = end ? w.toDay : w.fromDay, at = minOf(day, w.whole ? "00:00" : end ? w.to : w.from), start = minOf(w.fromDay, w.whole ? "00:00" : w.from);
      if (at === null) return;
      const to = w.whole ? at + by * DAY : by > 0 ? (Math.floor(at / 15) + 1) * 15 : (Math.ceil(at / 15) - 1) * 15;
      if (end ? start !== null && (w.whole ? to < start : to <= start) : to < 0) return;
      const [toDay, time] = put(to);
      if (end) keep({ toDay, ...(w.whole ? {} : { to: time }) }); else starts({ fromDay: toDay, ...(w.whole ? {} : { from: time }) });
    };
    /** Minus or plus. Held down it goes on, and faster. */
    const stepper = (end, by, label) => {
      let timer = null, held = false;
      const stop = () => { if (!timer) return; clearTimeout(timer); timer = null; if (held) drawForm(); };
      const more = (wait) => { timer = setTimeout(() => { held = true; step(end, by); more(Math.max(45, wait * 0.85)); }, wait); };
      return h("button", { type: "button", "aria-label": label, key: `${end ? "to" : "from"}${by}`, onpointerdown: (e) => { if (e.button) return; held = false; more(420); addEventListener("pointerup", stop, { once: true }); addEventListener("pointercancel", stop, { once: true }); }, oncontextmenu: (e) => e.preventDefault(), onclick: () => { if (held) { held = false; return; } step(end, by); drawForm(); } }, icon(by < 0 ? "less" : "add"));
    };
    const open = (name) => { w.open = w.open === name ? null : name; drawForm(); };
    /** A month to press a day in, for days that are further away. */
    const pickDay = (value, act, least) => {
      const me = w.look ?? monthOf(value ?? today), start = startOfWeek(firstOf(me), words.first), turn = (by) => { w.look = monthOf(firstOf({ y: me.y, m: me.m + by })); drawForm(); };
      return [h("div", { class: "askline" }, h("button", { type: "button", class: "round1", key: "mbefore", "aria-label": "Month before", onclick: () => turn(-1) }, icon("back")), h("h3", { "aria-live": "polite" }, dated(firstOf(me), { month: "long", year: "numeric" })), h("button", { type: "button", class: "round1", key: "mafter", "aria-label": "Next month", onclick: () => turn(1) }, icon("next"))),
        h("div", { class: "daysof" }, Array.from({ length: 7 }, (_, i) => h("span", { "aria-hidden": "true" }, dated(start + i, { weekday: "short" }))), Array.from({ length: 42 }, (_, i) => { const d = start + i; return h("button", { type: "button", key: `pick${d}`, class: [monthOf(d).m !== me.m && "other", d === today && "today"].filter(Boolean).join(" "), disabled: least !== undefined && d < least, "aria-label": longDay(d, today), "aria-pressed": String(d === value), onclick: () => { w.look = null; w.open = null; act(d); drawForm(); } }, numberOf(d)); }))];
    };
    const exact = (id, type, label, value, act, more) => { const e = h("input", { id, type, value, oninput: (x) => act(x.target.value), ...(type === "date" ? { min: "2000-01-01", max: "2100-12-31" } : {}), ...more }); painted.push(() => { const now = { "from-day": w.fromDay, "from-time": w.from, "to-day": w.toDay, "to-time": w.to, until: w.until }[id]; if (e.value !== now) e.value = now; }); return h("label", { class: "exact" }, label, e); };
    const panel = (name, ...inside) => h("div", { class: "sheet", hidden: w.open !== name }, inside);
    const pad = (n) => String(n).padStart(2, "0");
    /** Every hour, and every five minutes, to press. */
    const pickTime = (value, act) => {
      const [hour, minute] = (value || "09:00").split(":").map(Number);
      return [h("div", { class: "twelve", role: "group", "aria-label": "Hour" }, Array.from({ length: 24 }, (_, i) => h("button", { type: "button", key: `h${i}`, "aria-pressed": String(i === hour), onclick: () => { act(`${pad(i)}:${pad(minute)}`); drawForm(); } }, words.time(i * 60)))),
        h("div", { class: "twelve", role: "group", "aria-label": "Minutes" }, Array.from({ length: 12 }, (_, i) => h("button", { type: "button", key: `m${i}`, "aria-pressed": String(i * 5 === minute), "aria-label": `${i * 5} minutes`, onclick: () => { act(`${pad(hour)}:${pad(i * 5)}`); drawForm(); } }, `:${pad(i * 5)}`)))];
    };

    // ---- What, and for whom
    const ideasBox = h("div", { class: "chips" });
    const suggest = () => {
      const typed = w.title.trim().toLowerCase(), list = w.id ? [] : [...new Set([...(ideas ?? []), ...(ideas && ideas.length < 6 ? SOME : [])])], fits = !typed || list.some((t) => t.toLowerCase() === typed) ? list : list.filter((t) => t.toLowerCase().includes(typed));
      ideasBox.hidden = !fits.length;
      ideasBox.replaceChildren(...fits.slice(0, matchMedia("(max-width: 600px)").matches ? 4 : 7).map((t) => h("button", { type: "button", key: `idea${t}`, "aria-pressed": String(t === w.title), onclick: () => change({ title: t }) }, h("span", null, t))));
    };
    suggest();
    const title = h("input", { id: "title", type: "text", maxlength: 120, autocomplete: "off", enterkeyhint: "done", placeholder: "New event", value: w.title, oninput: (e) => { keep({ title: e.target.value }); suggest(); } });
    const large = all.length > 12 ? 2 : all.length > 8 ? 2.3 : all.length > 5 ? 2.8 : 3.5;
    // Where it's kept only matters when there's a choice, and then the marks say it. A calendar has its name when there's more than one.
    const homes = places0.length > 0 && h("div", { class: "chips", role: "group", "aria-label": "Where it's kept" },
      places0.map((s) => h("button", { type: "button", key: `in${s.cal}`, class: places0.length > 1 ? "" : "mark1", "aria-label": `Google: ${s.name}`, "aria-pressed": String(google?.cal === s.cal), onclick: () => change({ where: s.cal }) }, icon("google"), places0.length > 1 && h("span", null, s.name))),
      h("button", { type: "button", key: "inframe", class: "mark1", "aria-label": "Only on this frame", "aria-pressed": String(!google), onclick: () => change({ where: "frame" }) }, icon("frame")));
    const whom = w.google ? h("div", { class: "fixed" }, group && who(frame, group), h("b", null, group?.name ?? "Everyone"), homeMark("google", w.google.name))
      : h("fieldset", { class: "ask" }, h("legend", null, "Who is it for?"), h("div", { class: "people", style: { "--f": `${large}em`, "--large": `${large}em` } }, all.map((g) => h("button", { type: "button", key: g.id, "aria-label": g.name, "aria-pressed": String(w.group === g.id), onclick: () => change({ group: g.id }) }, who(frame, g), h("span", null, g.name)))), homes);

    // ---- When
    const fromDay = dayOfText(w.fromDay) ?? today, toDay = dayOfText(w.toDay) ?? fromDay;
    if (w.strip === undefined || (w.stripFor !== w.fromDay && (fromDay < w.strip || fromDay >= w.strip + 7))) w.strip = fromDay >= today && fromDay < today + 7 ? today : fromDay;
    w.stripFor = w.fromDay;
    const turn = (by) => { w.strip += by * 7; drawForm(); };
    const strip = h("div", { class: "ask" }, h("div", { class: "askline" }, h("span", null, "Which day?"), h("button", { type: "button", class: "round1", key: "before", "aria-label": "Seven days earlier", onclick: () => turn(-1) }, icon("back")), h("button", { type: "button", class: "today1", key: "other", "aria-label": "Choose another day", "aria-expanded": String(w.open === "day"), onclick: () => open("day") }, dated(w.strip, { month: "long", ...(monthOf(w.strip).y !== monthOf(today).y ? { year: "numeric" } : {}) })), h("button", { type: "button", class: "round1", key: "after", "aria-label": "Seven days later", onclick: () => turn(1) }, icon("next"))),
      panel("day", w.open === "day" && pickDay(fromDay, (d) => starts({ fromDay: dayText(d) })), exact("from-day", "date", "Day", w.fromDay, (fromDay) => starts({ fromDay }))),
      w.open !== "day" && h("div", { class: "seven1" }, Array.from({ length: 7 }, (_, i) => { const d = w.strip + i; return shows(h("button", { type: "button", key: `strip${d}`, "aria-label": longDay(d, today), onclick: () => { starts({ fromDay: dayText(d) }); drawForm(); } }, h("span", null, d === today ? "Today" : dated(d, { weekday: "short" })), h("b", null, numberOf(d))), (e) => e.setAttribute("aria-pressed", String(dayText(d) === w.fromDay))); })));
    const lasts = () => { const n = (minOf(w.toDay, w.to) ?? 0) - (minOf(w.fromDay, w.from) ?? 0); return n <= 0 ? "" : n < 60 ? `${n} min` : n % 60 ? `${Math.floor(n / 60)} h ${n % 60} min` : `${n / 60} hour${n === 60 ? "" : "s"}`; };
    const short = (text) => { const d = dayOfText(text); return d === null ? "" : dated(d, { month: "short", day: "numeric" }); }, full = (text) => { const d = dayOfText(text); return d === null ? "" : dated(d, { weekday: w.whole ? "long" : "short", month: "short", day: "numeric" }); };
    const big = (id, text, name) => shows(h("button", { type: "button", class: "big1", key: `big${id}`, "aria-expanded": String(w.open === id), onclick: () => open(id) }), (e) => { e.replaceChildren(text()); e.setAttribute("aria-label", `${name} ${text()}. Choose another`); });
    const sub = (text) => shows(h("span", { class: "sub" }), (e) => e.replaceChildren(text()));
    const times = w.whole ? h("div", { class: "pair" }, h("div", null, h("span", null, "First day"), big("day", () => short(w.fromDay), "First day"), h("div", { class: "under1" }, sub(() => full(w.fromDay).split(",")[0]), h("div", { class: "steps" }, stepper(0, -1, "First day one day earlier"), stepper(0, 1, "First day one day later")))),
        h("div", null, h("span", null, "Last day"), big("last", () => short(w.toDay), "Last day"), h("div", { class: "under1" }, sub(() => { const n = (dayOfText(w.toDay) ?? 0) - (dayOfText(w.fromDay) ?? 0) + 1; return n > 1 ? `${n} days` : full(w.toDay).split(",")[0]; }), h("div", { class: "steps" }, stepper(1, -1, "Last day one day earlier"), stepper(1, 1, "Last day one day later")))))
      : h("div", { class: "pair" }, h("div", null, h("span", null, "Starts"), big("from", () => (minOf("2000-01-01", w.from) === null ? "–" : words.time(minOf("2000-01-01", w.from))), "Starts at"), h("div", { class: "under1" }, sub(() => full(w.fromDay)), h("div", { class: "steps" }, stepper(0, -1, "Starts 15 minutes earlier"), stepper(0, 1, "Starts 15 minutes later")))),
        h("div", null, h("span", null, "Ends"), big("to", () => (minOf("2000-01-01", w.to) === null ? "–" : words.time(minOf("2000-01-01", w.to))), "Ends at"), h("div", { class: "under1" }, sub(() => (w.toDay !== w.fromDay ? full(w.toDay) : lasts())), h("div", { class: "steps" }, stepper(1, -1, "Ends 15 minutes earlier"), stepper(1, 1, "Ends 15 minutes later")))));
    const choosers = [
      !w.whole && panel("from", w.open === "from" && pickTime(w.from, (from) => starts({ from })), exact("from-time", "time", "Starts at", w.from, (from) => starts({ from }))),
      !w.whole && panel("to", w.open === "to" && [pickTime(w.to, (to) => keep({ to })), h("button", { type: "button", class: "today1", key: "onday", onclick: () => open("last") }, `On another day`)], exact("to-time", "time", "Ends at", w.to, (to) => keep({ to }))),
      panel("last", w.open === "last" && pickDay(toDay, (d) => keep({ toDay: dayText(d) }), fromDay), exact("to-day", "date", w.whole ? "Last day" : "Ends on", w.toDay, (toDay) => keep({ toDay }))),
    ];
    const whole = h("button", { type: "button", id: "whole", class: "switch", key: "whole", role: "switch", "aria-checked": String(w.whole), onclick: () => change({ whole: !w.whole, open: null, ...(!w.whole || minOf(w.toDay, w.to) > minOf(w.fromDay, w.from) ? {} : { toDay: w.fromDay, ...(w.to > w.from ? {} : { to: "23:59" }) }) }) }, "All day", h("i", { "aria-hidden": "true" }));
    const weekly = /week/.test(w.repeat);
    if (weekly && !w.weekdays.length) w.weekdays = [weekday(fromDay)];
    const date = new Date(fromDay * 86_400_000).getUTCDate(), flip = (n) => { const days = w.weekdays.includes(n) ? w.weekdays.filter((d) => d !== n) : [...w.weekdays, n]; if (days.length) change({ weekdays: days }); };
    const untilChip = h("button", { type: "button", key: "until", "aria-pressed": String(!!w.until), "aria-expanded": String(w.open === "until"), onclick: () => open("until") }, w.until ? `Until ${dated(dayOfText(w.until) ?? today, { month: "short", day: "numeric", ...(monthOf(dayOfText(w.until) ?? today).y !== monthOf(today).y ? { year: "numeric" } : {}) })}` : "Until…");
    const often = !w.only && h("fieldset", { class: "ask", id: "repeat" }, h("legend", null, "How often?"),
      h("div", { class: "chips" }, REPEATS.filter(([value]) => !(w.google && series && value === "never")).map(([value, label]) => h("button", { type: "button", key: `r${value}`, "aria-pressed": String(w.repeat === value), onclick: () => { w.more1 = true; change({ repeat: value }); } }, label))),
      weekly && h("div", { class: "chips on7", role: "group", "aria-label": "On" }, Array.from({ length: 7 }, (_, i) => (words.first + i) % 7).map((n) => h("button", { type: "button", key: `day${n}`, "aria-label": dated(4 + ((n + 6) % 7), { weekday: "long" }), "aria-pressed": String(w.weekdays.includes(n)), onclick: () => flip(n) }, dated(4 + ((n + 6) % 7), { weekday: "narrow" }))), untilChip),
      w.repeat === "monthly" && date > 28 && h("p", { class: "small" }, google ? `Google leaves out months without a day ${date}.` : "In a shorter month, it's on the last day."),
      w.repeat === "yearly" && w.fromDay.slice(5) === "02-29" && h("p", { class: "small" }, google ? "Google has it only in years with a February 29." : "In other years, it's on February 28."),
      w.repeat !== "never" && [!weekly && h("div", { class: "chips" }, untilChip),
        panel("until", w.open === "until" && w.until && h("button", { type: "button", class: "today1", key: "ever", onclick: () => change({ until: "", open: null }) }, "No last day"), w.open === "until" && pickDay(dayOfText(w.until), (d) => keep({ until: dayText(d) }), fromDay), exact("until", "date", "Last day", w.until, (until) => keep({ until })))]);

    // ---- Where and notes
    w.shown ??= { place: !!w.place, notes: !!w.notes };
    if (w.place) w.shown.place = true;
    if (w.notes) w.shown.notes = true;
    const show = (id) => { w.shown[id] = true; w.focus = id; drawForm(); };
    const extra = (id, label, field) => h("div", { class: "ask", hidden: !w.shown[id] }, h("label", { for: id }, label), field);
    const rest = h("div", { class: "rest" }, (!w.shown.place || (!w.shown.notes && !w.notesStay)) && h("div", { class: "adds" }, !w.shown.place && h("button", { type: "button", key: "addplace", onclick: () => show("place") }, icon("pin"), "Add a place"), !w.shown.notes && !w.notesStay && h("button", { type: "button", key: "addnote", onclick: () => show("notes") }, icon("note"), "Add a note")),
      extra("place", "Place", h("input", { id: "place", type: "text", maxlength: 200, autocomplete: "off", value: w.place, oninput: (e) => keep({ place: e.target.value }) })), w.notesStay ? h("p", { class: "small" }, "Its notes have links or formatting in them. They stay as they are, and can be changed in Google.") : extra("notes", "Notes", h("textarea", { id: "notes", rows: "3", maxlength: "1000", oninput: (e) => keep({ notes: e.target.value }) }, w.notes)));

    const back1 = shows(h("p", { class: "back1" }), (e) => { const [what, when] = readBack(w, group, today, words); e.replaceChildren(h("b", null, what), " ", h("span", null, w.own ? "" : when), (groups && group) || w.id ? homeMark(google ? "google" : "frame", google?.name) : ""); });
    const form = h("form", { class: "body form", onsubmit: (e) => e.preventDefault() }, h("div", { class: "fields" },
      h("div", { class: "left1" }, h("div", { class: "what" }, h("div", { class: "ask" }, h("label", { for: "title" }, "What is it?"), title, ideasBox), whom), rest),
      w.own ? h("div", { class: "when" }, h("p", { class: "small" }, "It repeats in a way that this frame doesn't know. So when it is can only be changed in Google.")) : h("div", { class: "when" }, strip, times, choosers, whole, often)),
    h("div", { class: "end" }, h("p", { class: "bad", id: "bad", role: "alert" }, w.bad ?? ""), back1, w.guests && w.google && h("p", { class: "small" }, "Its guests aren't told about changes."), h("button", { class: "btn quiet", type: "button", key: "cancel", onclick: () => leave(true) }, "Cancel"), h("button", { class: "btn main", type: "button", key: "save", disabled: saving, onclick: save }, saving ? "One moment…" : "Save")));
    form.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("#title, #place")) { e.preventDefault(); e.target.blur(); w.focus = null; void save(); } });
    // A phone's keyboard makes the page anew. Then whoever was typing goes on where they were.
    form.addEventListener("focusin", (e) => { w.focus = e.target.matches("input[type=text], textarea") ? e.target.id : null; });
    form.addEventListener("focusout", () => setTimeout(() => { if (!gone && form.isConnected && !form.contains(form.getRootNode().activeElement)) w.focus = null; }));
    body.className = "";
    body.replaceChildren(form);
    form.scrollTop = scroll[0]; // on a low screen all of it scrolls, or else only the fields
    [".fields", ".when", ".left1"].forEach((c, i) => { const e = form.querySelector(c); if (e) e.scrollTop = scroll[i + 1]; });
    const field0 = before ? form.querySelector(`#${CSS.escape(before)}`) : key && [...form.querySelectorAll("[data-key]")].find((e) => e.dataset.key === key);
    field0?.focus({ preventScroll: !w.focus });
    if (w.opened !== w.open && w.open) form.querySelector(".sheet:not([hidden])")?.scrollIntoView({ block: "nearest" });
    w.opened = w.open;
    // What else there is to choose about it may be below the edge.
    if (w.more1) { w.more1 = false; form.querySelector("#repeat")?.scrollIntoView({ block: "nearest" }); }
    if (w.bad) complain(w, w.bad);
  }

  /** An event's details, under its row: only what the row doesn't say. The same event of two people is one row, with a pencil and a bin for each. */
  function told(data, p, heading) {
    // Someone who opens an event should see all of it: its title, and what can be done with it.
    const reveal = () => { if (at.reveal === p.key) showAllOf(box.closest?.(".plan") ?? box); };
    const box = detailsOf(frame, words, data, p, { heading, page: true, loaded: () => { reveal(); at.reveal = null; } }), mine = p.parts.filter((x) => x.change);
    setTimeout(reveal);
    const sure = mine.find((x) => x.id === at.sure), which = mine.find((x) => x.id === at.which);
    const remove = async (part, all) => {
      try { await frame.call("remove-plan", { cal: part.cal, id: part.id, all }); at.sure = at.which = at.trouble = null; if (all || !part.repeats) at.plan = null; } catch (e) {
        const text = at.trouble = e.message || "It couldn't be removed. Try again.";
        setTimeout(() => { if (at.trouble === text) { at.trouble = null; feed.redraw(); } }, 12_000);
      }
      void feed.load();
      feed.redraw();
    };
    const change = async (part, only = false) => {
      at.which = null;
      try {
        const { plan } = await frame.call(`plan?cal=${encodeURIComponent(part.cal)}&id=${encodeURIComponent(part.id)}${only ? "&edit=day" : part.google ? "&edit=all" : ""}`);
        if (gone) return;
        if (plan) return write(plan, part.cal, { only, google: part.google ? { cal: part.cal, name: p.cals.find((c) => c.id === part.cal).name } : null });
        at.trouble = "Someone has removed this event.";
      } catch (e) { at.trouble = e.message; }
      void feed.load();
      feed.redraw();
    };
    const asks = (more) => { Object.assign(at, more, { reveal: p.key }); feed.redraw(); };
    box.append(...[at.trouble && mine.length ? h("p", { class: "bad", role: "alert" }, at.trouble) : "",
      sure || which ? h("div", { class: "change" }, sure ? [h("p", null, sure.repeats ? "Remove only this day, or all of them?" : `Remove it${mine.length > 1 ? ` for ${sure.group.name}` : ""}?`), h("div", { class: "acts" }, sure.repeats && h("button", { class: "btn danger", key: "day", onclick: () => remove(sure, false) }, "Only this day"), h("button", { class: "btn danger", key: "all", onclick: () => remove(sure, true) }, sure.repeats ? "All of them" : "Remove"), h("button", { class: "btn", key: "keep", onclick: () => asks({ sure: null }) }, "Keep it"))]
        : [h("p", null, "Change only this day, or all of them?"), h("div", { class: "acts" }, h("button", { class: "btn", key: "one", onclick: () => change(which, true) }, "Only this day"), h("button", { class: "btn", key: "every", onclick: () => change(which) }, "All of them"), h("button", { class: "btn", key: "none", onclick: () => asks({ which: null }) }, "Cancel"))])
        : p.parts.map((part, i) => h("div", { class: "part" }, p.parts.length > 1 && faces(frame, [part.group]), whoseLine(data, p, i), part.change && !frame.example && [h("button", { class: "tool", key: `change${part.id}`, "aria-label": p.parts.length > 1 ? `Change for ${part.group.name}` : "Change", title: "Change", onclick: () => { if (!part.repeats) return void change(part); asks({ which: part.id }); } }, icon("pencil")), h("button", { class: "tool", key: `remove${part.id}`, "aria-label": p.parts.length > 1 ? `Remove for ${part.group.name}` : "Remove", title: "Remove", onclick: () => asks({ sure: part.id }) }, icon("bin"))]))].flat(9).filter(Boolean));
    return box;
  }
  /** Scrolls so that all of something shows, or else its top. */
  function showAllOf(e) {
    const rows = [body.querySelector(".run"), body.querySelector(".rows"), body, body.querySelector(".foot")].find((x) => x?.contains?.(e) && x.scrollHeight > x.clientHeight + 1);
    if (!rows) return;
    const a = e.getBoundingClientRect(), b = rows.getBoundingClientRect();
    if (a.bottom > b.bottom) rows.scrollTop += Math.min(a.top - b.top, a.bottom - b.bottom);
    else if (a.top < b.top) rows.scrollTop += a.top - b.top;
  }

  // ---- What the page shows -------------------------------------------------------------------------------------------------

  const count = ({ y, m }) => y * 12 + m, fromCount = (n) => ({ y: Math.floor(n / 12), m: ((n % 12) + 12) % 12 }), MONTHS = 13;
  const nowMonth = (today) => monthOf(today), monthNow = (today) => at.month ?? monthOf(at.day ?? today);
  /** The day whose events show, when nobody chose one: today, or the first of a month that someone looks at. */
  const dayNow = (today) => at.day ?? (at.mode !== "month" || count(monthNow(today)) === count(nowMonth(today)) ? today : firstOf(monthNow(today)));
  const weekNow = (today) => at.week ?? today;
  const range = (today) => {
    if (pocket() && at.mode !== "columns") {
      // The list goes on after the month, and further as someone reads on.
      const first = dayNow(today), shown = monthNow(today), start = startOfWeek(Math.min(firstOf(monthOf(first)), firstOf(shown)), words.first);
      return [start, Math.max(start + 42, first + 42 + (at.more ?? 0), firstOf({ y: shown.y, m: shown.m + 1 }) + 7)];
    }
    if (at.mode === "week") return [weekNow(today), Math.max(weekNow(today) + 7, weekNow(today) === today ? today + 21 : 0)];
    const start = startOfWeek(firstOf(at.mode === "columns" ? monthOf(dayNow(today)) : monthNow(today)), words.first);
    // What's next comes along with this month, so that it isn't asked by itself.
    return [start, start <= today && start + 42 > today ? Math.max(start + 42, Math.min(today + 21, start + 70)) : start + 42];
  };

  const touched = () => { quiet.at = Date.now(); };
  page.addEventListener("pointerdown", touched);
  page.addEventListener("keydown", touched);
  const bored = setInterval(() => { if ((quiet.groups.size || quiet.off.size) && Date.now() - quiet.at > QUIET) { showAll(); feed.redraw(); } }, 5_000);

  /** Whether the answer we have goes as far as a day. Another month's is on its way, or couldn't be had. */
  const has = (data, day) => !data.has || (day >= data.has[0] && day < data.has[1]);
  /** And whether Google and links are read for it: only from two months back to 13 months ahead. */
  const reach = (data) => (data.reach ?? []).map((t) => Date.parse(t) / 86_400_000);
  const reaches = (data, day) => { const [a, b] = reach(data); return a === undefined || (day >= a && day < b); };
  const known = (data) => (day) => has(data, day) && reaches(data, day);

  function filters(data) {
    const flip = (set, id) => { if (!set.delete(id)) set.add(id); feed.redraw(); }, groups = data.groups.filter((g) => !g.past), own = (g) => data.calendars.filter((c) => (c.groups ?? [c.group]).includes(g.id)).length;
    const some = groups.some((g) => own(g) > 1);
    if (groups.length < 2 && !some) return [];
    return [groups.length > 1 && [h("button", { class: "pill", key: "all", "aria-pressed": String(!quiet.groups.size && !quiet.off.size), onclick: () => { showAll(); feed.redraw(); } }, "All"),
      groups.map((g) => h("button", { class: "pill face", key: `g${g.id}`, "aria-label": g.name, "aria-pressed": String(quiet.groups.has(g.id)), onclick: () => flip(quiet.groups, g.id) }, who(frame, g), h("span", null, g.name)))],
      some && h("button", { class: "pill", key: "each", "aria-expanded": String(each), onclick: () => { each = !each; feed.redraw(); } }, h("span", null, "Calendars"), icon("down"))].flat(3).filter(Boolean);
  }
  const sinceText = (text, today) => { const min = toMin(text), day = dayOf(min); return `${day === today ? "" : `${day === today - 1 ? "yesterday" : longDay(day, today)}, `}${words.time(min)}`; };
  const switches = (data) => h("div", { class: "each", role: "group", "aria-label": "Calendars" }, data.calendars.map((c) => h("button", { class: `pill${quiet.off.has(c.id) ? " off" : ""}`, key: `c${c.id}`, role: "switch", "aria-checked": String(!quiet.off.has(c.id)), onclick: () => { if (!quiet.off.delete(c.id)) quiet.off.add(c.id); feed.redraw(); } }, icon(quiet.off.has(c.id) ? "close" : "on"), !c.groups && h("i", { class: "spot", style: { "--c": data.groups.find((g) => g.id === c.group).color } }), h("span", null, c.name), homeMark(homeOf(c)))));
  /** Single calendars to switch off, and what's wrong or missing. */
  function said(data, problem, from, to) {
    const late = data.calendars.filter((c) => c.behind), [a, b] = reach(data), day = (d) => dated(d, { month: "long", day: "numeric", year: "numeric" }), line = (...text) => h("p", { class: "late", role: "status" }, icon("late"), h("span", null, ...text));
    return h("div", { class: "said" },
      each && !pocket() && switches(data),
      problem ? line("Can't load your calendars right now. Trying again soon…") : !has(data, from) && line("Loading…"),
      late.length > 0 && line(late.map((c) => (c.behind === true ? `${c.name} can't be read yet.` : `${c.name} hasn't been updated since ${sinceText(c.behind, data.today)}.`)).join(" ")),
      a !== undefined && (from < a ? line(`Not loaded before ${day(a)}. Only events that are kept on this frame show there.`) : to > b && line(`Not loaded after ${day(b - 1)}. Only events that are kept on this frame show there.`)));
  }
  const seen = (c) => (!quiet.groups.size || quiet.groups.has(c.group)) && !quiet.off.has(c.id);

  /** The days from today on, for what's next. They're mostly in the answer we have, or else asked once. */
  let near = null, asksNear = false;
  function nearest(data) {
    if (!data.has || (data.has[0] <= data.today && data.has[1] >= data.today + 14)) { near = data; near.old = false; } else if ((!near || near.old || near.today !== data.today) && !asksNear && !frame.example) {
      asksNear = true;
      frame.call(`plans?from=${dayText(data.today)}&to=${dayText(data.today + 21)}`).then((said) => { if (gone) return; near = { ...understand(said), old: false }; asksNear = false; feed.redraw(); }, () => { setTimeout(() => { asksNear = false; }, 20_000); });
    }
    return near;
  }
  const choosing = (d) => go({ day: d === at.day && !narrow() ? null : d, month: count(monthOf(d)) === count(monthNow(feed.data.today)) ? at.month : null, plan: null });
  function drawNext(data) {
    const from = nearest(data), now = feed.now(), list = from ? upcoming(choose(from.plans, seen), now, 8) : [];
    return h("aside", { class: "next", "aria-label": "Next" }, h("h2", null, "Next"), list.map((p) => soonCard(frame, words, p, now, { key: `s${p.key}`, act: () => { const day = Math.max(data.today, dayOf(p.from)); go({ day, month: at.mode === "week" ? at.month : null, plan: p.key, reveal: p.key }); at.reveal = p.key; } })), from && !list.length && h("p", { class: "dim" }, "Nothing coming up"));
  }

  const turn = (by) => go({ month: fromCount(count(monthNow(feed.data.today)) + by), day: null, plan: null });
  /** A row of months: from this one to twelve months ahead, or a year before that. */
  function drawMonths(data) {
    const now = count(nowMonth(data.today)), me = count(monthNow(data.today));
    at.from ??= me >= now && me < now + MONTHS ? now : me;
    // Another month may be outside of the row, and the row goes along. Someone who turns the row itself keeps the month they had.
    if (me !== at.rowFor) at.from = Math.min(me, Math.max(at.from, me - MONTHS + 1));
    at.rowFor = me;
    const jump = (by) => { at.from += by; feed.redraw(); };
    const row = h("div", { class: "months", role: "group", "aria-label": "Months" }, Array.from({ length: MONTHS }, (_, i) => {
      const n = at.from + i, m = fromCount(n);
      return [(!i || !m.m) && h("b", null, String(m.y)), h("button", { key: `mo${n}`, "aria-label": dated(firstOf(m), { month: "long", year: "numeric" }), "aria-pressed": String(n === me), onclick: () => go({ month: n === now ? null : m, day: null, plan: null }) }, dated(firstOf(m), { month: "short" }))];
    }));
    return h("div", { class: "strip" }, h("button", { class: "round1", key: "earlier", "aria-label": "A year back", onclick: () => jump(-12) }, icon("back")), row,
      (at.from < now || me === at.from + MONTHS - 1) && h("button", { class: "round1", key: "later", "aria-label": "A year ahead", onclick: () => jump(12) }, icon("next")), h("button", { class: "today1", key: "today", onclick: () => { at.from = null; go({ day: narrow() ? null : data.today, month: null, plan: null }); } }, "Today"));
  }
  function drawWeekNav(data) {
    const start = weekNow(data.today), one = monthOf(start), two = monthOf(start + 6), move = (by) => go({ week: start + by === data.today ? null : start + by, day: null, plan: null }), year = one.y !== monthOf(data.today).y ? { year: "numeric" } : {};
    return h("div", { class: "strip" }, h("button", { class: "round1", key: "earlier", "aria-label": "Seven days earlier", onclick: () => move(-7) }, icon("back")), h("h2", { "aria-live": "polite" }, `${dated(start, { month: "long", day: "numeric", ...(one.y !== two.y ? year : {}) })} to ${dated(start + 6, { ...(one.m !== two.m ? { month: "long" } : {}), day: "numeric", ...year })}`),
      h("button", { class: "round1", key: "later", "aria-label": "Seven days later", onclick: () => move(7) }, icon("next")), h("button", { class: "today1", key: "today", onclick: () => go({ week: null, day: null, plan: null }) }, "Today"));
  }

  /** Fills the large part of the page, once it's known how large that is. */
  function fillGrid(box, data, plans) {
    const em = parseFloat(getComputedStyle(box).fontSize) || 16, wide = box.clientWidth / em, tall = box.clientHeight / em, font = fontOf(body), named = plans.filter((p) => !p.hours), today = data.today, now = feed.now(), chosen = at.day, is = known(data);
    box.className = `grid${has(data, at.mode === "week" ? weekNow(today) : firstOf(monthNow(today))) ? "" : " waits"}`;
    if (at.mode === "week") {
      const start = weekNow(today), days = Array.from({ length: 7 }, (_, i) => inOrder(named, start + i));
      if (wide / 7 < 4.4) return box.replaceChildren(weekList(frame, { plans: named, start, rows: days.map((d) => d.length || 1), today, now: -Infinity, wide, words, known: is, tap: (day) => go({ mode: "month", day, month: null, plan: null }) }));
      const z = between(1, Math.min(wide / 7 / 7.4, tall / 24), 1.35), e = h("div", { style: { "font-size": `${z}em`, height: "100%" } }, weekColumns({ plans: named, start, today, now, wide: wide / 7 / z, tall: tall / z, words, font, tap: choosing, chosen, known: is }));
      return box.replaceChildren(e);
    }
    const me = monthNow(today), day = dayNow(today), all = Math.ceil((firstOf({ y: me.y, m: me.m + 1 }) - startOfWeek(firstOf(me), words.first)) / 7);
    // With an event open on a phone, its week is enough: the rest of the height is for the event.
    const reading = narrow() && at.plan !== null, start = startOfWeek(reading ? day : firstOf(me), words.first), weeks = reading ? 1 : all;
    const each = narrow() ? 2.82 : (tall - 1.3) / weeks, titles = !narrow() && wide / 7 >= 4.6 && each >= 4.3, z = titles ? between(1, Math.min(wide / 7 / 6.8, each / 6.4), 1.35) : 1;
    body.style.setProperty("--weeks", weeks);
    const grid = h("div", { class: `weeks${titles ? " titles" : each < 2.5 ? " tight" : ""}`, style: { "--g": z } }, weekNames(start, wide / 7), monthGrid({ plans: named, start, weeks, me, today, wide: wide / 7 / z, tall: (titles ? (tall - 1.3 * z) / weeks : each) / z, words, font, titles, tap: choosing, chosen: narrow() ? day : chosen ?? undefined ?? null, known: is, people: 4 }));
    grid.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], from = Number(e.target.dataset?.key?.slice(1)), find = () => [...body.querySelectorAll(".day")].find((c) => c.dataset.key === `d${from + by}`);
      if (!by || !from) return;
      e.preventDefault();
      if (!find()) turn(Math.sign(by));
      find()?.focus();
    });
    swipes(grid, turn);
    box.replaceChildren(grid);
  }

  // ---- On a phone -----------------------------------------------------------------------------------------------------------
  //
  // A small month, and under it the events from the chosen day on. Reading on in them folds the month to the week of the day that's read.

  const TOP1 = 12; // pixels to scroll above the first day, so that there's something to pull down to open the month again
  let run = null, win = null, drawn = null; // the list, the window on the weeks, and what was drawn
  let scrolled = -1000, later = null;
  /** While a list still rolls it's left alone: a new one would stop it. What's new comes right after. */
  const rolls = (today) => {
    if (!run || performance.now() - scrolled > 150 || run.parentNode !== body || drawn.what !== what(today)) return false;
    clearTimeout(later);
    later = setTimeout(() => { if (!gone) feed.redraw(); }, 200);
    return true;
  };
  const what = (today) => JSON.stringify([dayNow(today), at.mode, at.plan, at.planDay, at.drop, at.year, at.sure, at.which, at.trouble, [...quiet.groups], [...quiet.off]]);
  const drop = (what) => { at.drop = at.drop === what ? null : what; at.year = null; feed.redraw(); };
  /** Another day at the top of the list. The month stays as it is, open or folded. */
  const start1 = (day) => { at.top = null; at.reading = day; go({ day, month: null, plan: null }); };

  function drawDrop(data) {
    const today = data.today;
    more1.setAttribute("aria-expanded", String(at.drop === "more"));
    name1.setAttribute("aria-expanded", String(at.drop === "months"));
    dropped.hidden = shade.hidden = !at.drop;
    if (!at.drop) return dropped.replaceChildren();
    if (at.drop === "months") {
      const me = monthNow(today), now = nowMonth(today), y = at.year ?? me.y, to = (by) => { at.year = y + by; feed.redraw(); };
      return dropped.replaceChildren(h("div", { class: "years" }, h("button", { class: "round1", key: "yearback", "aria-label": "A year back", onclick: () => to(-1) }, icon("back")), h("b", { "aria-live": "polite" }, String(y)), h("button", { class: "round1", key: "yearon", "aria-label": "A year ahead", onclick: () => to(1) }, icon("next")),
          h("button", { class: "today1", key: "today", onclick: () => { at.drop = null; start1(today); } }, "Today")),
        h("div", { class: "twelve", role: "group", "aria-label": "Months" }, Array.from({ length: 12 }, (_, m) => h("button", { key: `mo${m}`, "aria-label": dated(firstOf({ y, m }), { month: "long", year: "numeric" }), "aria-pressed": String(y === me.y && m === me.m), onclick: () => { at.drop = null; at.fold = false; start1(y === now.y && m === now.m ? today : firstOf({ y, m })); } }, dated(firstOf({ y, m }), { month: "short" })))));
    }
    const line = (name, text, act) => h("button", { class: "line2", key: `more-${name}`, onclick: () => { at.drop = null; act(); } }, icon(name), text), people = filters(data);
    dropped.replaceChildren(people.length > 0 && h("div", { class: "who1", role: "group", "aria-label": "Show" }, people, each && switches(data)),
      line("side", "Day by the hour", () => go({ mode: "columns", day: at.reading ?? dayNow(today), month: null, plan: null })), line("refresh", "Read the calendars again", () => { feed.redraw(); void refresh(); }), maySetUp(frame) && line("setup", "Set up calendars", () => frame.openSetup()));
  }

  /** The weeks, and the name of their month. All of them are there, also when only one can be seen. */
  function drawWeeks() {
    const { data, plans, grid, high } = drawn, today = data.today, me = monthNow(today), day = at.reading ?? dayNow(today), first = startOfWeek(firstOf(me), words.first), weeks = Math.ceil((firstOf({ y: me.y, m: me.m + 1 }) - first) / 7), wide = grid.clientWidth / drawn.em / 7;
    name1.replaceChildren(h("b", null, dated(firstOf(me), { month: "short" })), h("small", null, String(me.y), icon("down")));
    name1.setAttribute("aria-label", `${dated(firstOf(me), { month: "long", year: "numeric" })}, choose a month`);
    const box = h("div", { class: `weeks${high < 2.5 ? " tight" : ""}`, style: { "grid-auto-rows": `${high}em` } }, monthGrid({ plans: drawn.named, start: first, weeks, me, today, wide, tall: high, words, font: drawn.font, titles: false, tap: start1, chosen: day, known: known(data), people: 4 }));
    Object.assign(drawn, { weeks, row: between(0, Math.floor((day - first) / 7), weeks - 1), month: count(me) });
    win = h("div", { class: "win" }, box);
    grid.replaceChildren(weekNames(first, wide), win);
    place1();
  }
  /** How much of the month can be seen. */
  function place1() {
    const one = at.fold || at.mode === "week";
    win.style.setProperty("height", `${(one ? 1 : drawn.weeks) * drawn.high}em`);
    win.children[0]?.style.setProperty("transform", `translateY(${one ? -drawn.row * drawn.high : 0}em)`);
    win.className = `win${one ? " one" : ""}`;
  }
  function fold(on) { at.fold = on; if (win) place1(); }
  /** Another day came to the top of the list: the week goes along, and the month too. */
  function follow(day) {
    const today = drawn.data.today, row = (d) => Math.floor((d - startOfWeek(firstOf(monthNow(today)), words.first)) / 7);
    at.day ??= dayNow(today);
    at.reading = day;
    at.month = monthOf(day);
    drawWeeks();
  }

  function drawPocket(data, plans, problem) {
    const em = parseFloat(getComputedStyle(room).fontSize) || 16, today = data.today, now = feed.now(), start = dayNow(today), end = range(today)[1], is = known(data), me = monthNow(today), named = plans.filter((p) => !p.hours);
    const all = Math.ceil((firstOf({ y: me.y, m: me.m + 1 }) - startOfWeek(firstOf(me), words.first)) / 7), grid = h("div", { class: "month1" }), at0 = at.from1 === start ? at.top : null;
    at.from1 = start;
    if (at0 === null) at.reading = start;
    const days = [];
    for (let day = start; day < end; day++) { const mine = inOrder(named, day); if (day === start || mine.length) days.push({ day, mine }); }
    // A word that's longer than the line is shortened, and never goes on in the next one.
    const font = fontOf(body), space = body.clientWidth / em - 8, oneWord = (text) => text.split(/[\s-]+/).some((w) => widthOf(w, font) > space);
    const open = (p, day) => at.plan === p.key && (at.planDay ?? start) === day;
    const list = h("div", { class: "run", "aria-label": "Events", role: "group" }, h("div", { class: "pull" }), days.map(({ day, mine }) => h("section", { class: "day2", "data-day": String(day) },
      h("header", null, h("h2", null, day === today ? "Today" : dated(day, { weekday: "long" }), h("small", null, dated(day, { month: "long", day: "numeric", ...(monthOf(day).y !== monthOf(today).y ? { year: "numeric" } : {}) }))), day === start && h("button", { class: "round1", key: "columns", "aria-label": "Show in calendar", title: "Everyone next to each other", onclick: () => go({ mode: "columns", day, month: null }) }, icon("side"))),
      mine.length ? mine.map((p) => h("div", { class: `plan${day === today && !p.allDay && p.to <= now && p.from < now ? " over" : ""}` },
        h("button", { key: `p${day}${p.key}`, "aria-expanded": String(open(p, day)), "aria-label": `${titleOf(p)}, ${words.on(p, day)}, ${names(p.groups)}`, onclick: () => { const was = open(p, day); at.day ??= start; at.plan = at.reveal = was ? null : p.key; at.planDay = day; at.sure = at.which = at.trouble = null; if (!was && folds()) at.fold = true; feed.redraw(); } }, faces(frame, p.groups), h("b", { class: oneWord(titleOf(p)) ? "one1" : null }, titleOf(p)), h("span", { class: "t" }, briefTime(words, p, day, day)[0])),
        open(p, day) && told(data, p, false)))
        : h("p", null, !has(data, day) ? (problem ? "Can't load this day's events." : "Loading…") : is(day) ? "No events" : "Not loaded")))), foot1 = h("p", { class: "last1" });
    list.append(foot1);
    body.replaceChildren(said(data, problem, start, start + 1), grid, list);
    // Weeks as low as a finger can still press, and lower on a small phone: half of the page is for the list.
    drawn = { data, plans, named, grid, em, what: what(today), font: fontOf(body), high: between(Math.max(1.85, 34 / em), (room.clientHeight / em / 2 - 5.2) / all, 2.4) };
    run = list;
    drawWeeks();
    // What someone reads stays where it is, also when there's more or less above it now.
    const spot = at0 !== null && at.spot && [...list.querySelectorAll(".day2")].find((e) => Number(e.dataset.day) >= at.spot.day);
    run.scrollTop = Math.max(spot && Number(spot.dataset.day) > start ? spot.getBoundingClientRect().top - list.getBoundingClientRect().top + (Number(spot.dataset.day) === at.spot.day ? at.spot.off : 0) : at0 ?? 0, at.fold ? TOP1 : 0);
    at.top = run.scrollTop;
    let asked = false;
    const further = () => {
      if (asked) return;
      const loaded = has(data, end - 1);
      if (!loaded || !reaches(data, end + 1) || frame.example) return foot1.replaceChildren(loaded && days.length < 2 ? "" : loaded ? "" : "Loading…");
      if (run.scrollHeight - run.scrollTop - run.clientHeight > 600) return;
      // With little in them, a few months at once.
      asked = true;
      at.more = (at.more ?? 0) + (days.length < 6 ? 119 : 35);
      if ((at.more ?? 0) > 420) return;
      foot1.replaceChildren("Loading…");
      feed.move();
    };
    // With so little in it that there'd be nothing to scroll then, the month stays open.
    const folds = () => list.scrollHeight - list.clientHeight - (drawn.weeks - 1) * drawn.high * em > TOP1 + 4;
    run.addEventListener("scroll", () => {
      if (run !== list) return;
      scrolled = performance.now();
      const y = list.scrollTop, before = at.top ?? 0;
      at.top = y;
      if (at.mode === "month") { if (!at.fold && y > TOP1 + 4 && y > before && folds()) fold(true); else if (at.fold && y <= 1 && y < before) fold(false); }
      const edge = list.getBoundingClientRect().top, box = edge + 24, on = [...list.querySelectorAll(".day2")].filter((e) => e.getBoundingClientRect().top <= box).at(-1), day = on ? Number(on.dataset.day) : start;
      at.spot = on && { day, off: edge - on.getBoundingClientRect().top };
      if (day !== at.reading) follow(day);
      further();
    }, { passive: true });
    swipes(grid, (by) => { if (at.fold || at.mode === "week") start1((at.reading ?? start) + by * 7); else { const m = fromCount(count(monthNow(today)) + by); start1(count(m) === count(nowMonth(today)) ? today : firstOf(m)); } });
    setTimeout(() => { if (!gone && run === list) further(); });
  }

  /** The events of a day. */
  function drawDay(data, plans, problem) {
    const day = dayNow(data.today), mine = inOrder(plans, day), now = feed.now();
    return h("section", { class: "plans", "aria-label": "Day" },
      h("header", null, h("h2", null, day === data.today ? "Today" : dated(day, { weekday: "long" }), h("small", null, dated(day, { month: "long", day: "numeric", ...(monthOf(day).y !== monthOf(data.today).y ? { year: "numeric" } : {}) }))), h("button", { class: "round1", key: "columns", "aria-label": "Show in calendar", title: "Everyone next to each other", onclick: () => go({ mode: "columns", day }) }, icon("side")), h("button", { class: "round1 shut", key: "shut", "aria-label": "Close this day", onclick: () => go({ day: null, month: monthOf(day), plan: null }) }, icon("close"))),
      h("div", { class: "rows" }, mine.length ? mine.map((p) => {
        const open = at.plan === p.key;
        return h("div", { class: `plan${day === data.today && !p.allDay && p.to <= now && p.from < now ? " over" : ""}` },
          h("button", { key: `p${p.key}`, "aria-expanded": String(open), onclick: () => { at.plan = at.reveal = open ? null : p.key; at.sure = at.which = at.trouble = null; feed.redraw(); } }, faces(frame, p.groups), h("span", { class: "what1" }, h("b", null, titleOf(p)), h("span", { class: "t" }, words.on(p, day)))),
          open && told(data, p, false));
      }) : h("p", null, !has(data, day) ? (problem ? "Can't load this day's events." : "Loading…") : reaches(data, day) ? "No events" : "Not loaded"), h("button", { class: "btn here", key: "here", onclick: () => write() }, icon("add"), "Add an event this day")));
  }

  function drawColumns(data, plans) {
    const day = dayNow(data.today), side = 2.9, groups = data.groups.filter((g) => (!quiet.groups.size || quiet.groups.has(g.id)) && data.calendars.some((c) => (c.groups ?? [c.group]).includes(g.id) && !quiet.off.has(c.id)));
    const columns = groups.map((g) => ({ day, label: g.name, plans: plans.filter((p) => p.groups.includes(g)).map((p) => (p.groups.length > 1 ? { ...p, groups: [g] } : p)) }));
    const cols = { "grid-template-columns": `${side}em repeat(${groups.length}, minmax(var(--least), 1fr))` };
    const whole = (p) => p.allDay || (p.from <= day * DAY && p.to >= (day + 1) * DAY);
    const show = (p) => { foot = p; at.sure = at.which = at.trouble = null; feed.redraw(); }, move = (by) => { foot = null; go({ day: day + by, month: null }); };
    const real = (p) => plans.find((x) => x.key === p.key) ?? p;
    const hours = h("div", { class: "hoursbox" }, hoursGrid({ columns, words, now: feed.now(), today: data.today, hourHeight: 3, side, open: (p) => show(real(p)), chosen: foot?.key }));
    const heads = h("div", { class: "sides" }, h("div", { style: cols }, h("span"), groups.map((g) => h("div", { class: "gname" }, who(frame, g), h("span", null, g.name)))));
    const strip = h("div", { class: "sides" }, columns.some((c) => c.plans.some((p) => whole(p) && onDay(p, day))) && h("div", { style: cols }, h("span", { class: "corner" }, "All day"), columns.map((c) => h("div", { class: "gday" }, inOrder(c.plans, day).filter(whole).map((p) => h("button", { class: "chip", key: `w${c.label}${p.key}`, style: { "--c": soft(p, 46) }, onclick: () => show(real(p)) }, titleOf(p)))))));
    hours.addEventListener("scroll", () => { heads.scrollLeft = strip.scrollLeft = hours.scrollLeft; at.scroll = hours.scrollTop / hours.scrollHeight; });
    swipes(hours, move);
    const box = h("section", { class: "hours" },
      h("div", { class: "colhead" }, h("button", { class: "round1", key: "before", "aria-label": "Day before", onclick: () => move(-1) }, icon("back")), h("h2", { "aria-live": "polite" }, longDay(day, data.today)), h("button", { class: "round1", key: "after", "aria-label": "Next day", onclick: () => move(1) }, icon("next")),
        day !== data.today && h("button", { class: "today1", key: "today", onclick: () => go({ day: null, month: null }) }, "Today"), h("button", { class: "round1", key: "month", "aria-label": "Back to month", onclick: () => go({ mode: "month", day, month: null }) }, icon("close"))),
      heads, strip, groups.length ? hours : h("span"),
      foot && h("div", { class: "foot" }, told(data, foot, true), h("button", { class: "btn round quiet", "aria-label": "Close", onclick: () => show(null) }, icon("close"))));
    queueMicrotask(() => {
      if (hours.scrollWidth > hours.clientWidth + 2) hours.style.touchAction = ""; // then sideways is for the columns that don't fit
      hours.scrollTop = hours.scrollHeight * (at.scroll ?? firstHour(columns, feed.now(), data.today) / 24);
    });
    return box;
  }

  function draw(data, problem) {
    const form = !!(at.writing && writing);
    title.replaceChildren(!form ? "Calendar" : !writing.id ? "Add an event" : writing.only ? "Change only this day" : writing.was.repeat !== "never" || writing.own ? "Change all of them" : "Change this event");
    plus.hidden = again.hidden = form;
    gear.hidden = form || !maySetUp(frame);
    toWeek.hidden = form || !data?.any;
    leaving.replaceChildren(icon(form ? "close" : "back"));
    for (const [b, mode] of [[byMonth, "month"], [byWeek, "week"]]) b.setAttribute("aria-pressed", String(at.mode === mode || (mode === "month" && at.mode === "columns")));
    const small = pocket() && !form && !!data?.any;
    room.className = `room${small ? " pocket" : ""}`;
    if (!small) dropped.hidden = shade.hidden = true;
    // What someone is typing in stays as it is, whatever happens to the wall.
    if (form) { whoBox.replaceChildren(); return void (body.querySelector("form") || drawForm()); }
    const say = emptyWords(data, problem, data?.groups.length, maySetUp(frame));
    if (say) {
      body.className = "";
      whoBox.replaceChildren();
      const none = data && !data.any, may = maySetUp(frame);
      return body.replaceChildren(h("div", { class: "empty" }, say[0] && h("b", null, say[0]), none ? [h("span", null, `${may ? "Add your Google calendars, or the private link of another one, like from Apple or Outlook." : "Someone who signs in can add your calendars."} Or start with an event of your own: press Add an event.`), may && h("button", { class: "btn", onclick: () => frame.openSetup() }, icon("add"), "Add a calendar")] : say[1] && h("span", null, say[1])));
    }
    if (small && at.mode !== "columns" && rolls(data.today)) return;
    // A day in another month than the answer we have: its plans are on their way.
    const plans = choose(data.plans, seen), scrolls = [".rows", ".foot", ".months", ".next", ".grid"].map((c) => [c, body.querySelector(c)?.scrollTop ?? 0, body.querySelector(c)?.scrollLeft ?? 0]), people = filters(data), sideways = whoBox.scrollLeft;
    whoBox.replaceChildren(...people);
    whoBox.className = `filters${people.length > 6 || narrow() ? " few" : ""}`;
    whoBox.scrollLeft = sideways;
    body.className = `body by${at.mode}${at.mode === "columns" ? " columns" : ""}${at.day !== null ? " picked" : ""}${at.plan !== null && at.mode === "month" ? " reading" : ""}`;
    if (foot) foot = plans.find((p) => p.key === foot.key) ?? null; // someone else may have changed it, or removed it
    if (small) {
      const me = monthNow(data.today);
      more1.className = `btn round more1${quiet.groups.size || quiet.off.size ? " some1" : ""}`;
      drawDrop(data);
      if (at.mode !== "columns") { body.className = "body pocket1"; return drawPocket(data, plans, problem); }
      name1.replaceChildren(h("b", null, dated(firstOf(me), { month: "short" })), h("small", null, String(me.y), icon("down")));
    }
    if (at.mode === "columns") body.replaceChildren(said(data, problem, dayNow(data.today), dayNow(data.today) + 1), drawColumns(data, plans));
    else {
      const first = at.mode === "week" ? weekNow(data.today) : firstOf(monthNow(data.today)), end = at.mode === "week" ? first + 7 : firstOf({ y: monthNow(data.today).y, m: monthNow(data.today).m + 1 }), grid = h("div", { class: "grid" });
      body.style.setProperty("--weeks", 6);
      body.replaceChildren(said(data, problem, first, end), drawNext(data), at.mode === "week" ? drawWeekNav(data) : drawMonths(data), grid, drawDay(data, plans, problem));
      fillGrid(grid, data, plans);
    }
    if (!body.querySelector(".said")?.childElementCount) body.className += " calm";
    const key = `${at.mode} ${at.day} ${at.month && count(at.month)} ${at.from}`, same = at.shown === key;
    at.shown = key;
    for (const [c, top, left] of scrolls) { const e = body.querySelector(c); if (e && (same || c === ".next")) { e.scrollTop = top; e.scrollLeft = left; } }
    if (!same) {
      // The chosen month, and a bit of the ones before it.
      const row = body.querySelector(".months"), on = row?.querySelector('[aria-pressed="true"]');
      if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2;
    }
  }
  const feed = live(el, frame, { range, draw, heard: () => { if (near) near.old = true; } });
  if (writing && Date.now() - writing.at > DRAFT) writing = null;
  if (!writing) at.writing = false;
  if (at.writing) { draw(null, null); askGroups().catch(() => {}); if (!writing.id) askIdeas(); }
  const me = pageNow = { saved, redraw: () => { if (at.writing) drawForm(); else feed.redraw(); } };
  void feed.load();
  return () => { gone = true; if (pageNow === me) pageNow = null; clearTimeout(calmer); clearInterval(bored); if (place === at) at.left = Date.now(); feed.done(); };
}

// ---- The two guides ---------------------------------------------------------------------------------------------------------
// Each step has words, a link to the right page at Google, and a drawing of the part of that page where something has to be pressed.
// The drawings are ours, with made-up names. Each is a function by itself, so that one can be redrawn when Google moves things.

const GUIDE = `
  .guide { display: grid; gap: 1.5em; container-type: inline-size; } .guide .lead { max-width: 42em; display: grid; gap: .5em; }
  .guide ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 1.6em; }
  .step { display: grid; grid-template-columns: minmax(0, 1fr); gap: .9em; align-items: start; border-top: 1px solid var(--line); padding-top: 1.4em; }
  .step > div:first-child { display: grid; gap: .7em; justify-items: start; } .step h3 { font: 700 1.1em/1.3 var(--font-display); display: flex; gap: .55em; align-items: baseline; } .step h3 i { flex: none; font-style: normal; color: var(--accent); }
  .step b { font-weight: 700; } .step .note { font-size: .9em; color: var(--dim); } .step .drop, .step .address { width: 100%; }
  @container (min-width: 46em) { .step { grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); gap: 2em; } .step.alone { grid-template-columns: minmax(0, 42em); } }
  a.btn { color: inherit; text-decoration: none; } .btn svg { width: 1.1em; height: 1.1em; }

  .pic { --paper: #fff; --tint: #e9edf2; --type: #2b313a; --soft: #5d6876; --edge: #c9d0d9; --do: #2363c4; --hit: #d1400c; --yes: #2c7a3f; --care: #fdf3d6; padding: 1em; border-radius: calc(var(--radius) / 2); background: var(--tint); color: var(--type); font: 400 .86em/1.35 system-ui, sans-serif; letter-spacing: normal; text-transform: none; text-shadow: none; overflow: hidden; }
  .pic.night { --paper: #262b32; --tint: #171a1f; --type: #e6e9ed; --soft: #a4adb9; --edge: #444c57; --do: #86b4ff; --hit: #ff9a5c; --yes: #7fd493; --care: #40391f; }
  .sheet { background: var(--paper); border: 1px solid var(--edge); border-radius: .5em; padding: .9em 1em; display: grid; gap: .75em; } .pic .over { margin: -.5em 0 0 2.4em; position: relative; box-shadow: 0 .25em 1em rgb(0 0 0 / .18); } .pic .after { margin-top: .9em; }
  .pic .row { display: flex; align-items: center; gap: .7em; min-width: 0; } .pic .ends { display: flex; justify-content: flex-end; align-items: center; gap: 1.3em; } .pic .far { margin-left: auto; } .pic .menu { display: grid; gap: .85em; justify-items: start; }
  .pic .head { font-weight: 600; font-size: 1.08em; } .pic .soft { color: var(--soft); } .pic .small { font-size: .88em; } .pic .go { color: var(--do); font-weight: 600; } .pic .yes { color: var(--yes); font-weight: 600; } .pic .care { background: var(--care); border-radius: .35em; padding: .45em .7em; font-size: .88em; }
  .pic .full { background: var(--do); color: var(--paper); border-radius: 1.2em; padding: .35em 1em; font-weight: 600; } .pic .line { border: 1px solid var(--edge); border-radius: .35em; padding: .4em .7em; min-width: 0; overflow-wrap: anywhere; } .pic .round { border: 1px solid var(--edge); background: var(--paper); border-radius: 1.2em; padding: .25em .9em; font-weight: 400; }
  .pic .topbar { padding: 0 .2em .9em; font-weight: 600; } .pic .of { display: grid; gap: .45em; } .pic .of > small { font-size: .85em; color: var(--soft); } .pic .of .line { display: flex; gap: .5em; }
  .pic .tabs { display: flex; flex-wrap: wrap; gap: .5em 1.3em; border-bottom: 1px solid var(--edge); padding-bottom: .6em; } .pic .tabs .hit { margin-right: .5em; } .pic .dot { flex: none; width: .9em; height: .9em; border-radius: .2em; background: var(--c); } .pic .radio { flex: none; width: 1em; height: 1em; border-radius: 50%; border: .14em solid var(--soft); } .pic .radio.on { border: .32em solid var(--do); }
  .hit { position: relative; display: inline-block; outline: .2em solid var(--hit); outline-offset: .22em; border-radius: .3em; } .hit.wide { display: block; } .hit.wide > .line { display: block; } .hit.oval { border-radius: 1.4em; } .pic .row:has(> .hit) { padding-block: .35em; }
  .hit::after { content: attr(data-n); position: absolute; top: -1.15em; right: -1.15em; min-width: 1.55em; height: 1.55em; border-radius: 1em; background: var(--hit); color: var(--paper); font: 700 .85em/1.55 system-ui, sans-serif; text-align: center; } .pic .row > .hit { margin-left: .2em; } .pic .row > .hit:not(:last-child) { margin-right: .5em; } .pic .topbar > .hit { margin-left: .6em; } .pic .topbar.row:has(> .hit) { padding-bottom: 1.1em; } .pic .ends > .hit:last-child, .pic .row > .hit:last-child { margin-right: .7em; }
`;
/** A drawing. `say` is what it shows, for who can't see it. */
const pic = (say, ...inside) => h("div", { class: "pic", role: "img", "aria-label": say }, h("div", { "aria-hidden": "true" }, inside));
const sheet = (...inside) => h("div", { class: "sheet" }, inside), over = (...inside) => h("div", { class: "sheet over" }, inside);
/** What to press, and as which one. `wide` is for a field, and `oval` for a round button. */
const hit = (n, what, shape = "") => h("span", { class: `hit ${shape}`, "data-n": String(n) }, what);
const bit = (c, ...text) => h("span", { class: c }, text);
const row = (...inside) => h("div", { class: "row" }, inside), ends = (...inside) => h("div", { class: "ends" }, inside), menu = (...inside) => h("div", { class: "menu" }, inside);
/** A field with its name over it. */
const boxOf = (name, what) => h("div", { class: "of" }, h("small", null, name), what);
/** What's on top of every page of Google Cloud. The button in it has the name of the project that's chosen. */
const topbar = (project) => h("div", { class: "topbar row" }, bit("soft", "☰"), bit("", "Google Cloud"), project);

const ROBOT = "family-frame@your-project.iam.gserviceaccount.com"; // in drawings, while there's no real one
const drawProject = () => pic("The page New Project: type a name in Project name, leave the rest, and press Create", topbar(), sheet(
  bit("head", "New Project"), boxOf("Project name *", hit(1, bit("line", "Family Frame"), "wide")), bit("soft small", "Project ID: family-frame-12345. It cannot be changed later. Edit"), boxOf("Parent resource *", bit("line soft", "No organisation", bit("far", "Browse"))), row(hit(2, bit("full", "Create"), "oval"), bit("go", "Cancel"))));
const drawEnable = () => pic("The page Google Calendar API: your project's name at the top, and the button Enable. When it's on, it says API Enabled", topbar(hit(1, bit("round", "Family Frame"), "oval")),
  sheet(bit("head", "Google Calendar API"), bit("soft", "Product details"), row(hit(2, bit("full", "Enable"), "oval"))), h("div", { class: "sheet after" }, bit("soft small", "When it's on:"), row(bit("full", "Manage"), bit("yes", "✓ API Enabled"))));
const drawAccount = () => pic("The form Create service account: type a name, leave the rest, and press Create and close at the bottom", topbar(bit("round", "Family Frame")), sheet(
  bit("head", "1  Create service account"), boxOf("Service account name", hit(1, bit("line", "Family Frame"), "wide")), boxOf("Service account ID *", bit("line soft", "family-frame")), boxOf("Service account description", bit("line", "\u00a0")), row(bit("line go", "Create and continue")), bit("soft", "2  Permissions (optional)"), bit("soft", "3  Principals with access (optional)"), row(hit(2, bit("full", "Create and close"), "oval"), bit("go", "Cancel"))));
const drawKey = () => pic("The page of the service account: the tab Keys, then Add key, Create new key, JSON and Create", topbar(bit("round", "Family Frame")),
  sheet(bit("head", "Family Frame"), h("div", { class: "tabs" }, bit("soft", "Details"), bit("soft", "Permissions"), hit(1, bit("go", "Keys")), bit("soft", "Metrics"), bit("soft", "Logs")), bit("care", "Service account keys could pose a security risk…"), row(hit(2, bit("line go", "Add key ▾"))), menu(hit(3, "Create new key"), bit("soft", "Upload existing key"))),
  over(bit("head", "Create private key for “Family Frame”"), bit("soft small", "Key type"), row(bit("radio on"), "JSON", bit("soft small", "Recommended")), row(bit("radio"), "P12"), ends(bit("go", "Cancel"), hit(4, bit("go", "Create")))));
const drawMenu = () => pic("The list My calendars: the three dots next to a calendar, then Settings and sharing", sheet(bit("head", "My calendars"), row(h("i", { class: "dot", style: { "--c": "#3f7a2c" } }), "Maya", bit("far"), hit(1, "\u00a0⋮\u00a0")), row(h("i", { class: "dot", style: { "--c": "#b45309" } }), "Family")),
  over(menu(bit("soft", "Display this only"), bit("soft", "Hide from list"), hit(2, "Settings and sharing"))));
const drawShare = (email) => pic("The part Shared with: press Add people and groups, then paste the frame's address", sheet(bit("head", "Shared with"), bit("soft", "Maya (you)"), row(hit(1, bit("line go", "+ Add people and groups")))), over(bit("head", "Share with specific people"), hit(2, bit("line", email), "wide")));
const drawPermission = () => pic("The list Permissions: choose Make changes and see event details, then press Send", sheet(bit("soft small", "Permissions"), menu(bit("soft", "See only free/busy (hide details)"), bit("soft", "See event details"), bit("soft", "Make changes (see private events as free/busy)"), hit(1, "Make changes and see event details"), bit("soft", "Make changes and manage sharing")), ends(bit("go", "Cancel"), hit(2, bit("full", "Send"), "oval"))));
const drawAddress = () => pic("The part Integrate calendar, with the Calendar ID", sheet(bit("head", "Integrate calendar"), boxOf("Calendar ID", hit(1, bit("line", "f4m1ly0123@group.calendar.google.com"), "wide")), bit("soft", "Public URL to this calendar")));

const bold = (text) => h("b", null, text);
const LEVEL = "Make changes and see event details";
/** Guide 1. `drop` is the real place for the file, in the last step. */
const makeAccount = (drop) => ({
  title: "Make the frame's Google account", lead: ["Your frame gets an account of its own at Google, a kind of robot. You only do this once. It's free, takes about 10 minutes, and works best on a computer.", "Use a personal Google account. Companies often block step 4."],
  steps: [
    { title: "Make a project", open: ["Open New Project", "https://console.cloud.google.com/projectcreate"], text: [["Type a ", bold("Project name"), " over the one that's there, like Family Frame. Leave the rest as it is, and press ", bold("Create"), "."]], note: "The first time, Google may ask you to accept its terms. A notice about how many projects you have left doesn't matter.", draw: drawProject },
    { title: "Switch on Google Calendar", open: ["Open Google Calendar API", "https://console.cloud.google.com/apis/library/calendar-json.googleapis.com"], text: [["The button at the top should have the name of your new project. If not, press it and choose that one. Then press ", bold("Enable"), "."], ["Does it say ", bold("API Enabled"), ", ", bold("Manage"), " or ", bold("Disable API"), "? Then it's on. Don't press anything more."]], note: "It may say that you need credentials. The next steps do that.", draw: drawEnable },
    { title: "Make the robot account", open: ["Open Create service account", "https://console.cloud.google.com/iam-admin/serviceaccounts/create"], text: [["Type a ", bold("Service account name"), ", like Family Frame. Leave the rest, and press ", bold("Create and close"), " at the bottom."]], note: "On some screens that button is called Done.", draw: drawAccount },
    { title: "Get its key", open: ["Open Service accounts", "https://console.cloud.google.com/iam-admin/serviceaccounts"], text: [["In the list, press its email address, then the tab ", bold("Keys"), ". Press ", bold("Add key"), " and ", bold("Create new key"), ". Leave it on ", bold("JSON"), ", and press ", bold("Create"), ". A file is downloaded."], ["The warning about keys on that page is normal. Your frame needs this file. Keep it private, like a password."]], note: "Does Google say that making keys isn't allowed? Then this account belongs to an organisation that blocks it. Start again with a personal Google account.", draw: drawKey },
    { title: "Give the file to your frame", text: [["Your frame tries the key and keeps it encrypted. After that, you can delete the file."]], more: drop, note: "Did you lose the file, or did someone else get it? On that tab Keys, press the bin next to the key: then it's no use to anyone. Make a new one, and give that to your frame." },
  ],
});
/** Guide 2, for each person in their own account. `email` is what they share with. */
const shareCalendar = (email, address, next) => ({
  title: "Share a calendar with the frame", lead: ["Everyone does this on a computer, in their own Google account, and only for the calendars that matter.", "For events that are for everyone, make one shared calendar in Google, like “Family”, and share that one too."],
  steps: [
    { title: "Open the calendar's settings", open: ["Open Google Calendar", "https://calendar.google.com"], text: [["On the left, under ", bold("My calendars"), ", point at the calendar. Press its three dots, then ", bold("Settings and sharing"), "."]], draw: drawMenu },
    { title: "Add the frame", text: [["Under ", bold("Shared with"), ", press ", bold("Add people and groups"), ". Paste the frame's address:"]], more: address, draw: () => drawShare(email) },
    { title: "Choose what it may do", text: [["Choose ", bold(LEVEL), ", and press ", bold("Send"), "."]], note: "Is that choice missing? Work and school calendars often can't be shared with someone outside.", draw: drawPermission },
    { title: "Add it on the frame", text: [["The frame asks for the calendar's address. For someone's main calendar that's their Gmail address. For any other, it's the ", bold("Calendar ID"), " on the same settings page, under ", bold("Integrate calendar"), "."]], more: next, draw: drawAddress },
  ],
});
/** The second guide to send to someone else, who doesn't have to come to the frame for it. */
export const stepsToSend = (email) => `Share your Google calendar with our family frame

On a computer, in your own Google account:

1. Open https://calendar.google.com
2. On the left, under My calendars, point at your calendar. Press the three dots, then Settings and sharing.
3. Under Shared with, press Add people and groups, and paste this address:
   ${email}
4. Choose "${LEVEL}", and press Send.
5. Tell me the calendar's address. For your main calendar it's your Gmail address. For any other, it's the Calendar ID on the same page, under Integrate calendar.

Work and school calendars may not allow this.`;

/** Puts text on the clipboard. On a plain http address browsers only let an old way do that. */
async function copyText(el, text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* Then the old way. */ }
  const area = h("textarea", { readonly: true, style: { position: "fixed", opacity: "0" } });
  area.value = text;
  el.append(area);
  area.select();
  let done = false;
  try { done = document.execCommand("copy"); } catch { /* Then not. */ }
  area.remove();
  return done;
}

// ---- Setting up -----------------------------------------------------------------------------------------------------------

const SETUP = `
  .setup { max-width: 42em; display: grid; gap: 1.6em; } .start { scroll-margin-top: 6em; }
  .setup h2 { font: 700 1.15em/1.3 var(--font-display); } .setup p { line-height: 1.4; } .setup .good { font-weight: 600; }
  .entry { width: 100%; display: flex; align-items: center; gap: .7em; padding: .5em .3em; border-bottom: 1px solid var(--line); min-height: 2.8em; } .entry > span:nth-child(2) { flex: 1; min-width: 0; display: grid; line-height: 1.3; overflow-wrap: anywhere; }
  .entry .spot { width: .9em; height: .9em; } .entry b { font-weight: 600; } .entry small { font-size: .88em; color: var(--dim); } .entry small.bad { color: var(--danger); }
  .color { width: 2.4em; height: 2.4em; border-radius: 50%; background: var(--c); border: .2em solid var(--card); outline: .12em solid transparent; } .color[aria-pressed="true"] { outline-color: var(--ink); }
  details.help { border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); padding: .5em .8em; } .help summary { cursor: pointer; font-weight: 600; line-height: 1.8; } .help p { margin: .5em 0; } .help b { font-weight: 600; }
  .setup.broad { max-width: 62em; }
  .address { display: flex; flex-wrap: wrap; gap: .5em .8em; align-items: center; border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); padding: .6em .8em; } .address > span { flex: 1 1 14em; min-width: 0; display: grid; line-height: 1.35; } .address code { font: inherit; font-weight: 600; overflow-wrap: anywhere; user-select: all; } .address small { font-size: .88em; color: var(--dim); }
  .drop { border: .14em dashed color-mix(in srgb, var(--ink) 35%, transparent); border-radius: calc(var(--radius) / 2); padding: 1em; display: grid; gap: .7em; justify-items: start; } .drop.over { border-color: var(--accent); background: var(--field); } .drop > p:first-child { font-weight: 600; }
  .drop textarea { width: 100%; min-height: 7em; padding: .5em .7em; border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); background: var(--field); color: inherit; font: inherit; } .drop ::placeholder { color: var(--dim); opacity: 1; }
  .may { display: grid; gap: .5em; justify-items: start; border-left: .25em solid var(--accent); padding: .1em 0 .1em .8em; } .may .address { width: 100%; } .plainlink { justify-self: start; text-decoration: underline; text-underline-offset: .2em; min-height: 2em; }
  @media (pointer: coarse) { .plainlink { min-height: 44px; } .color { min-height: 44px; } .color { min-width: 44px; } .help summary { padding: .55em 0; } }
`;

/** What someone typed in a form. Never the link: only that there was one, to say that it has to be pasted again. */
let draft = null;
const GUIDED = 3 * 3_600_000; // a guide stays open for longer: most of it happens on Google's pages
/** Saving goes on when someone leaves, and reading a calendar can take a while. So both of these outlive a screen. */
let sending = false;
let screen = null; // the setup screen that's there now

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const helpWithLinks = () => h("details", { class: "help" }, h("summary", null, "Where do I find the link?"),
  h("p", null, h("b", null, "Google Calendar. "), "On a computer, open Google Calendar, then Settings. On the left, under Settings for my calendars, choose the calendar, then Integrate calendar. Copy the Secret address in iCal format."),
  h("p", null, h("b", null, "Apple. "), "In Calendar on an iPhone or Mac, or on icloud.com/calendar, open the calendar's info button (an i) or its sharing button. Turn on Public Calendar and copy the link. Anyone who gets that link can see the calendar."),
  h("p", null, h("b", null, "Outlook. "), "In Outlook on the web, open Settings, Calendar, then Shared calendars. Under Publish a calendar, choose the calendar and how much to show, press Publish, and copy the ICS link."),
  h("p", null, "Another calendar works too, if it has an iCal or ICS link that starts with https:// or webcal://."),
  h("p", { class: "dim" }, "Some work and school accounts don't allow this. Whoever looks after them can tell you. The links can also be a while behind: a change may take some hours to get here, however often your frame asks."));

/** The list of calendars and groups, and the forms for one of them. The frame draws the title and the way back. */
function mountSetup(el, frame) {
  const words = wordsFor(frame.settings);
  let known = null, problem = null, news = null, gone = false, hush = null, again = null;
  let typed = ""; // the link, only as long as its form is on the screen
  /** The key file is also only here as long as this screen is: its text when it has to be tried again, and what was wrong with it. */
  const key = { text: "", bad: "", trying: false, paste: false, words: "" };
  let offers = []; // calendars that are shared with the frame already, and not added here
  const start = h("div", { class: "start" }), box = h("div", { class: "setup" });
  el.replaceChildren(h("style", null, BASE + BUTTONS + FIELDS + SETUP + GUIDE), start, box);
  if (draft && Date.now() - draft.at > (draft.kind === "guide" ? GUIDED : DRAFT)) draft = null;
  // A file that lands next to its place would be opened by the browser, and a key shouldn't be on the screen.
  for (const event of ["dragover", "drop"]) el.addEventListener(event, (e) => e.preventDefault());

  async function load() {
    clearTimeout(again);
    try { known = await frame.call("setup"); problem = null; } catch (e) { problem = e.message; }
    if (gone) return;
    if (problem) again = setTimeout(load, 20_000);
    // What someone is typing in stays as it is.
    if (!draft || !box.querySelector("form, .guide")) calm.draw();
  }
  const say = (text, good = true) => { if (gone) return void screen?.say(text, good); news = text ? { text, good } : null; clearTimeout(hush); if (text) hush = setTimeout(() => { news = null; if (!draft) calm.draw(); }, 12_000); };
  const open = (kind, what) => { draft = { at: Date.now(), kind, ...what }; say(null); draw(); toStart(); };
  const shut = () => { draft = draft?.under ?? null; settle(); };
  const settle = () => { if (gone) return void screen?.settle(); if (!draft) typed = ""; draw(); toStart(); void load(); };
  /** Asks again for the groups and calendars, also while a form is there. */
  const renew = () => { if (gone) return void screen?.renew(); void frame.call("setup").then((k) => { known = k; }).finally(draw); };
  // The page around it scrolls. A form or list that takes the other's place begins at its top.
  const toStart = () => start.scrollIntoView({ block: "nearest" });
  async function send(path, body, done) {
    if (sending) return;
    const sent = draft;
    sending = true;
    draw();
    let said, trouble = null;
    try { said = await frame.call(path, body); } catch (e) { trouble = e.message; }
    sending = false;
    // Someone who pressed Cancel meanwhile has moved on, and only the list has to be right.
    if (draft !== sent) { if (trouble) say(trouble, false); draw(); return void (gone ? screen?.load() : load()); }
    if (trouble === null) return done(said);
    if (draft) draft.bad = trouble; else say(trouble, false);
    draw();
  }
  const found = ({ found: n, skipped }) => `${n ? `${n} event${n > 1 ? "s" : ""} found.` : "The link works, but there are no events in the coming year."}${skipped ? ` ${skipped} couldn't be read completely.` : ""}`;

  function drawList() {
    const group = (id) => known.groups.find((g) => g.id === id), own = known.groups.filter((g) => g.id.startsWith("own:"));
    const forWhom = (g) => (g.person ? `For ${g.name}` : g.id === "everyone" ? "For everyone" : `In ${g.name}`);
    const lastRead = (min) => { const today = toMin(known.today) / DAY, day = dayOf(min); return `${day >= today - 1 ? dayName(day, today).toLowerCase() : longDay(day, today)}, ${words.time(min)}`; };
    const about = (c) => {
      const g = group(c.group);
      if (c.left) return ["It was for someone who isn't in the family any more. Choose who it's for.", true];
      if (c.kind === "hours") return [`${forWhom(g)}. ${daysText(c.days)}, ${words.range(hm(c.from), hm(c.to) + (hm(c.to) <= hm(c.from) ? DAY : 0))}`];
      const may = { change: "Can add and change events", look: "Can only look", busy: "Can only see when it's busy" }[c.role];
      if (c.problem) return [`${c.problem}${c.since ? ` Last read ${lastRead(toMin(c.since))}.` : ""}`, true];
      return [`${forWhom(g)}. ${c.found === null ? "Reading it now…" : `${c.found} event${c.found === 1 ? "" : "s"}`}${c.titles ? "" : ", shown as Busy"}${c.counts ? "" : ", not in the compact view"}${c.skipped ? `. ${c.skipped} couldn't be read completely` : ""}${may ? `. ${may}` : ""}`];
    };
    const entry = (color, name, [text, bad] = [], act) => h("button", { class: "entry", onclick: act }, h("i", { class: "spot", style: { "--c": color } }), h("span", null, h("b", null, name), text && h("small", { class: bad ? "bad" : "" }, text)), icon("next"));
    const inGoogle = known.calendars.filter((c) => c.kind === "google"), links = known.calendars.filter((c) => c.kind === "link"), hours = known.calendars.filter((c) => c.kind === "hours");
    box.replaceChildren(
      news ? h("p", { class: news.good ? "good" : "bad", role: "status" }, news.text) : "",
      h("section", { class: "stack" }, h("h2", null, "Google"),
        inGoogle.length > 0 && h("div", null, inGoogle.map((c) => entry(group(c.group).color, c.name, about(c), () => open("google", { ...c, ready: true })))),
        known.google ? [!inGoogle.length && h("p", { class: "dim" }, "Share a calendar with the frame's address in Google, then add it here."),
          h("div", { class: "acts" }, h("button", { class: "btn main", onclick: addGoogle }, icon("add"), "Add a Google calendar"), h("button", { class: "btn", onclick: () => open("guide", { which: 2 }) }, "How to share a calendar"), inGoogle.some((c) => c.problem) && h("button", { class: "btn", disabled: sending, onclick: () => send("refresh", {}, load) }, icon("refresh"), "Try again")),
          addressBox(known.google.email, h("button", { class: "btn quiet", onclick: () => open("key", {}) }, "Change the key"))]
        : [h("p", { class: "dim" }, inGoogle.length ? "Add a key again to keep these up to date." : "See your Google calendars here, and save events from the frame in them. For that, the frame gets its own account at Google. You make it once."),
          h("div", { class: "acts" }, h("button", { class: "btn main", onclick: () => open("guide", { which: 1 }) }, "Show me how")), keyPlace("Have the key file already? Drop it here.")]),
      h("section", { class: "stack" }, h("h2", null, "Other calendars"), links.length ? h("div", null, links.map((c) => entry(group(c.group).color, c.name, about(c), () => open("calendar", { ...c })))) : h("p", { class: "dim" }, "From Apple, Outlook and others, with a private link. Your frame only reads them, and never shows the link again. Events can also be kept on the frame itself: on the full page, press Add an event."),
        h("div", { class: "acts" }, h("button", { class: "btn", onclick: () => open("calendar", { name: "", group: null, titles: true, counts: true }) }, icon("add"), "Add a calendar"), links.length + inGoogle.length > 0 && h("button", { class: "btn far", onclick: () => frame.close() }, "Done"))),
      h("section", { class: "stack" }, h("h2", null, "Regular hours"), hours.length ? h("div", null, hours.map((c) => entry(group(c.group).color, c.name, about(c), () => open("hours", { ...c })))) : h("p", { class: "dim" }, "For what's the same every week, like work from Monday to Friday. No link needed."),
        h("div", { class: "acts" }, h("button", { class: "btn", onclick: () => open("hours", { name: "", group: null, counts: true, days: [1, 2, 3, 4, 5], from: "09:00", to: "17:00" }) }, icon("add"), "Add regular hours"))),
      h("section", { class: "stack" }, h("h2", null, "Groups"), h("p", { class: "dim" }, "Each calendar is for someone in the family, for everyone, or for a group you make, like Work, Personal or School."), own.length > 0 && h("div", null, own.map((g) => entry(g.color, g.name, [], () => open("group", { ...g })))),
        h("div", { class: "acts" }, h("button", { class: "btn", onclick: () => open("group", { name: "", color: known.colors[0] }) }, icon("add"), "Add a group"))));
  }

  // ---- Google ----------------------------------------------------------------------------------------------------------

  const copies = (label, text) => {
    const button = h("button", { class: "btn", type: "button", onclick: async () => { button.replaceChildren((await copyText(el, text)) ? "Copied" : "Select it and copy"); setTimeout(() => button.replaceChildren(label), 2_500); } }, label);
    return button;
  };
  const addressBox = (email, ...more) => h("div", { class: "address" }, h("span", null, h("small", null, "The frame's address at Google"), h("code", null, email)), copies("Copy", email), more);

  /** Tries a key file. Its text stays on this screen when it didn't work, to try again when Google is ready. */
  async function tryKey(text) {
    if (key.trying) return;
    Object.assign(key, { text, bad: "", trying: true });
    redrawKey();
    let trouble = null;
    try { await frame.call("google-key", { file: text }); } catch (e) { trouble = e.message || "It couldn't be saved. Try again."; }
    key.trying = false;
    if (trouble !== null) { key.bad = trouble; if (!gone) redrawKey(); return; }
    Object.assign(key, { text: "", bad: "", paste: false });
    if (draft && ["guide", "key"].includes(draft.kind)) draft = null;
    say("The key works. Now share your calendars with the frame, and add them here.");
    settle();
  }
  async function takeFile(file) {
    if (!file) return;
    if (file.size > 20_000) { key.bad = "That isn't a key file. It's a small file, and its name ends in .json."; return redrawKey(); }
    void tryKey(await file.text());
  }
  /** Where the key file goes: dropped, chosen, or as text. */
  function keyPlace(words) {
    key.words = words;
    const file = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: (e) => void takeFile(e.target.files[0]) });
    const area = key.paste && h("textarea", { id: "key", "aria-label": "The text of the key file", placeholder: "Paste all of the text in the file", spellcheck: "false", autocomplete: "off", oninput: (e) => { key.text = e.target.value; } });
    if (area) area.value = key.text;
    const place = h("div", { class: "drop" }, h("p", null, key.trying ? "Trying the key at Google…" : words), area, key.bad && h("p", { class: "bad", role: "alert" }, key.bad), file,
      h("div", { class: "acts" }, h("button", { class: "btn", type: "button", disabled: key.trying, onclick: () => file.click() }, icon("file"), "Choose the file"),
        key.paste ? h("button", { class: "btn", type: "button", disabled: key.trying, onclick: () => void tryKey(key.text) }, "Use this text") : h("button", { class: "btn quiet", type: "button", disabled: key.trying, onclick: () => { Object.assign(key, { paste: true, text: "", bad: "" }); redrawKey(); box.querySelector("#key")?.focus(); } }, "Paste its text"),
        key.bad && key.text && !key.paste && h("button", { class: "btn", type: "button", onclick: () => void tryKey(key.text) }, icon("refresh"), "Try again")));
    const hover = (on) => (e) => { e.preventDefault(); place.classList[on ? "add" : "remove"]("over"); };
    for (const event of ["dragenter", "dragover"]) place.addEventListener(event, hover(true));
    place.addEventListener("dragleave", hover(false));
    place.addEventListener("drop", (e) => { hover(false)(e); void takeFile(e.dataTransfer?.files[0]); });
    return place;
  }
  /** Only that part, so that a guide stays where someone was reading. */
  function redrawKey() { const old = box.querySelector(".drop"); if (old?.replaceWith) old.replaceWith(keyPlace(key.words)); else draw(); }

  /** Opens the form, and asks which calendars are shared already. */
  function addGoogle() {
    open("google", { name: "", address: "", group: null, titles: true, counts: true });
    frame.call("google-found").then(({ found = [] }) => { offers = found; if (!gone && draft?.kind === "google" && !draft.ready) draw(); }, () => {});
  }
  /** Looks an address up at Google: whether it's shared, what it's called, and what the frame may do. */
  function findGoogle(address) {
    if (!address.trim()) { keep({ bad: "Type the calendar's address." }); return draw(); }
    keep({ address, bad: null, unshared: false });
    void send("google-find", { address }, (found) => {
      const same = known.groups.find((g) => g.name.toLowerCase() === (found.name ?? "").toLowerCase());
      if (found.unshared) keep({ unshared: true }); else keep({ ready: true, address: found.address, name: found.name, role: found.role, group: draft.group ?? same?.id ?? null });
      draw();
      toStart();
    });
  }
  const MAY = { change: "The frame can add and change events here.", look: "The frame can only look here.", busy: "The frame can only see when it's busy here, and not with what." };
  const howToShare = (label) => h("button", { class: "plainlink", type: "button", onclick: () => open("guide", { which: 2, under: draft }) }, label);
  const mayDo = (role) => role && h("div", { class: "may" }, h("p", null, MAY[role]), role !== "change" && [h("p", { class: "dim" }, `To save events in it too, choose “${LEVEL}” for the frame's address in Google.`), howToShare("How to do that")]);
  function googleForm(d, sayBad) {
    if (!d.ready) return [h("h2", null, "Add a Google calendar"),
      offers.length > 0 && h("fieldset", { class: "field" }, h("legend", null, "Shared with the frame already"), h("div", { class: "pick" }, offers.map((o) => h("button", { class: "pill", type: "button", key: o.address, disabled: sending, onclick: () => findGoogle(o.address) }, h("span", null, o.name || o.address))))),
      h("div", { class: "field" }, h("label", { for: "address" }, offers.length ? "Another one, by its address" : "The calendar's address"), h("input", { id: "address", type: "text", inputmode: "email", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", maxlength: "400", placeholder: "name@gmail.com", value: d.address, oninput: (e) => keep({ address: e.target.value, unshared: false }) }),
        h("small", null, "For someone's main calendar, that's their Gmail address. For any other, it's the Calendar ID: in Google Calendar, open the calendar's settings and look under Integrate calendar.")),
      d.unshared ? h("div", { class: "may", role: "alert" }, h("p", { class: "bad" }, "This calendar isn't shared with the frame yet."), h("p", null, "Share it with the address below, in Google. Then press Try again. Check the address above too."), addressBox(known.google?.email ?? ""), howToShare("How to share a calendar")) : howToShare("How to share a calendar"),
      bad(), h("div", { class: "acts" }, h("button", { class: "btn main", type: "button", disabled: sending, onclick: () => findGoogle(d.address) }, sending ? "One moment…" : d.unshared ? "Try again" : "Next"), h("button", { class: "btn", type: "button", onclick: shut }, "Cancel"))];
    const save = () => {
      if (!d.name.trim()) return sayBad("Give it a name.");
      if (!d.group || d.left) return sayBad("Choose who or what it's for.");
      void send("calendar", { id: d.id, kind: "google", address: d.address, name: d.name, group: d.group, titles: d.titles, counts: d.counts }, (saved) => { say(`${d.name}: ${saved.found ? `${saved.found} event${saved.found > 1 ? "s" : ""} found.` : "saved."}`); shut(); });
    };
    return [h("h2", null, d.id ? "Change this calendar" : "Add a Google calendar"), nameField("Name", "Sam", 60), h("p", { class: "dim", style: { "overflow-wrap": "anywhere" } }, `In Google: ${d.address}`), d.problem ? h("p", { class: "bad" }, d.problem) : mayDo(d.role), groupField(),
      check("titles", "Show what the events are", "Turn it off to show only “Busy”. Then nothing can be added to it or changed from here."), check("counts", "Counts as busy in the compact view", "Turn it off for holidays, birthdays and the like."),
      bad(), actions(save, remove("Its events go from every screen. Nothing changes in Google, and it stays shared with the frame there."))];
  }
  function keyForm(d) {
    const forget = () => send("google-forget", {}, () => { say("The key is gone from your frame."); shut(); });
    return [h("h2", null, "The frame's Google key"), addressBox(known.google?.email ?? ""),
      h("p", null, "Put another key in its place here. If it's for another address, every calendar has to be shared with that one again."), keyPlace("Drop the new key file here."),
      d.sure ? h("div", { class: "stack" }, h("p", null, "Then your Google calendars aren't updated any more, and events can't be saved in them. What's on the frame now goes when it starts again. Nothing is deleted in Google."), bad(), h("div", { class: "acts" }, h("button", { class: "btn main", type: "button", disabled: sending, onclick: forget }, "Remove the key"), h("button", { class: "btn", type: "button", onclick: () => { keep({ sure: false }); draw(); } }, "Keep it")))
        : h("div", { class: "acts" }, h("button", { class: "btn", type: "button", onclick: shut }, "Cancel"), h("button", { class: "btn quiet danger far", type: "button", onclick: () => { keep({ sure: true }); draw(); } }, "Remove the key"))];
  }
  /** A guide, all of it on one page. */
  function drawGuide() {
    const email = known.google?.email ?? ROBOT, under = draft.under, back = () => h("button", { class: "btn", type: "button", onclick: shut }, icon("back"), "Back");
    const next = () => h("button", { class: "btn main", type: "button", onclick: () => (under ? shut() : addGoogle()) }, under ? "Back to the calendar" : "Add a Google calendar");
    const guide = draft.which === 1 ? makeAccount(() => keyPlace("Drop the key file here.")) : shareCalendar(email, () => addressBox(email), next);
    box.replaceChildren(h("div", { class: "guide" }, h("div", { class: "lead" }, h("h2", null, guide.title), guide.lead.map((text) => h("p", null, text)),
      h("div", { class: "acts" }, back(), draft.which === 2 && [copies("Copy these steps", stepsToSend(email)), h("span", { class: "dim" }, "To send to someone else in the family.")])),
    h("ol", null, guide.steps.map(({ title, text, open: link, note, more, draw: picture }, i) => h("li", { class: `step${picture ? "" : " alone"}` },
      h("div", null, h("h3", null, h("i", null, `${i + 1}.`), h("span", null, title)), link && h("a", { class: "btn", href: link[1], target: "_blank", rel: "noopener noreferrer" }, link[0], icon("out")), text.map((line) => h("p", null, line)), more?.(), note && h("p", { class: "note" }, note)),
      picture?.()))), h("div", { class: "acts" }, back())));
    nights();
  }
  /** The drawings have their own calm colours, for light and for dark themes. */
  const nights = () => { for (const p of box.querySelectorAll(".pic")) p.classList[frame.isDark?.() ? "add" : "remove"]("night"); };
  const hm = (text) => text.slice(0, 2) * 60 + +text.slice(3);
  const short = (d) => dated(4 + ((d + 6) % 7), { weekday: "short" }); // day 4 was a Monday
  function daysText(days) {
    const list = DAYS.filter((d) => days.includes(d)), i = DAYS.indexOf(list[0]);
    if (list.length === 7) return "Every day";
    return list.length > 2 && list.every((d, n) => DAYS[i + n] === d) ? `${short(list[0])} to ${short(list.at(-1))}` : list.map(short).join(", ");
  }

  const keep = (more) => { Object.assign(draft, more, { at: Date.now() }); };
  const nameField = (label, hint, longest) => h("div", { class: "field" }, h("label", { for: "name" }, label), h("input", { id: "name", type: "text", maxlength: longest, autocomplete: "off", placeholder: hint, value: draft.name, oninput: (e) => keep({ name: e.target.value }) }));
  const groupField = () => h("fieldset", { class: "field" }, h("legend", null, "Who or what is it for?"), h("div", { class: "pick" },
    known.groups.map((g) => h("button", { class: "pill", type: "button", key: g.id, "aria-pressed": String(draft.group === g.id && !draft.left), onclick: () => { keep({ group: g.id, left: false }); draw(); } }, h("i", { class: "spot", style: { "--c": g.color } }), h("span", null, g.name))),
    h("button", { class: "pill", type: "button", onclick: () => { const under = draft; open("group", { name: "", color: known.colors[0], under }); } }, icon("add"), "New group")));
  const check = (what, label, hint) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: draft[what], onchange: (e) => keep({ [what]: e.target.checked }) }), h("span", null, h("b", null, label), h("small", { class: "dim" }, hint)));
  const bad = () => draft.bad && h("p", { class: "bad", role: "alert" }, draft.bad);
  function actions(save, removing) {
    if (draft.sure) return h("div", { class: "stack" }, h("p", null, removing.ask), h("div", { class: "acts" }, h("button", { class: "btn main", disabled: sending, onclick: removing.act }, "Remove"), h("button", { class: "btn", onclick: () => { keep({ sure: false }); draw(); } }, "Keep it")));
    return h("div", { class: "acts" }, h("button", { class: "btn main", disabled: sending, onclick: save }, sending ? "One moment…" : "Save"), h("button", { class: "btn", onclick: shut }, "Cancel"), draft.id && h("button", { class: "btn quiet danger far", onclick: () => { keep({ sure: true }); draw(); } }, "Remove"));
  }
  const remove = (ask) => ({ ask, act: () => send("remove", { id: draft.id }, () => { say(`${draft.name} is gone.`); shut(); }) });

  function drawForm() {
    const d = draft, sayBad = (text) => { keep({ bad: text }); draw(); };
    let inside;
    if (d.kind === "google") inside = googleForm(d, sayBad);
    else if (d.kind === "key") inside = keyForm(d);
    else if (d.kind === "group") {
      inside = [h("h2", null, d.id ? "Change this group" : "A new group"), nameField("Name", "School", 30),
        h("fieldset", { class: "field" }, h("legend", null, "Colour"), h("div", { class: "pick" }, known.colors.map((c, i) => h("button", { class: "color", type: "button", key: c, style: { "--c": c }, "aria-label": `Colour ${i + 1}`, "aria-pressed": String(d.color === c), onclick: () => { keep({ color: c }); draw(); } })))),
        bad(), actions(() => send("group", { id: d.id, name: d.name, color: d.color }, ({ id }) => { if (d.under) d.under.group = id; else say("Saved."); const next = d.under; draft = null; if (next) { draft = next; draft.left = false; } renew(); }), { ask: "Its calendars and events stay, and move to Everyone.", act: () => send("remove-group", { id: d.id }, () => { say(`${d.name} is gone.`); shut(); }) })];
    } else if (d.kind === "hours") {
      const save = () => (!d.group || d.left ? sayBad("Choose who or what it's for.") : send("calendar", { id: d.id, kind: "hours", name: d.name, group: d.group, counts: d.counts, days: d.days, from: d.from, to: d.to }, () => { say("Saved."); shut(); }));
      inside = [h("h2", null, d.id ? "Change these hours" : "Regular hours"), nameField("Title", "Work", 60),
        h("fieldset", { class: "field" }, h("legend", null, "Days"), h("div", { class: "pick" }, DAYS.map((n) => h("button", { class: "pill", type: "button", key: `day${n}`, "aria-pressed": String(d.days.includes(n)), onclick: () => { keep({ days: d.days.includes(n) ? d.days.filter((x) => x !== n) : [...d.days, n] }); draw(); } }, short(n))))),
        h("div", { class: "field" }, h("label", { for: "from" }, "From and to"), h("div", { class: "times" }, h("input", { id: "from", type: "time", value: d.from, oninput: (e) => keep({ from: e.target.value }) }), "to", h("input", { id: "to", type: "time", "aria-label": "To", value: d.to, oninput: (e) => keep({ to: e.target.value }) })), h("small", null, "When it ends before it starts, it goes on into the next day.")),
        groupField(), check("counts", "Counts as busy in the compact view", "Turn it off for hours that are only good to know."), bad(), actions(save, remove("It goes from every screen."))];
    } else {
      const save = () => {
        if (!d.name.trim()) return sayBad("Give it a name.");
        if ((!d.id || d.replacing) && !typed.trim()) return sayBad("Paste the calendar's link.");
        if (!d.group || d.left) return sayBad("Choose who or what it's for.");
        void send("calendar", { id: d.id, name: d.name, link: typed || undefined, group: d.group, titles: d.titles, counts: d.counts }, (said) => { typed = ""; say(`${d.name}: ${said.found === null ? "saved." : found(said)}`); shut(); });
      };
      const link = d.id && !d.replacing ? h("div", { class: "field" }, h("label", null, "Link"), h("div", { class: "acts" }, h("span", null, "Link saved"), h("button", { class: "btn", type: "button", onclick: () => { keep({ replacing: true }); draw(); box.querySelector("#link")?.focus(); } }, "Replace it")))
        : h("div", { class: "field" }, h("label", { for: "link" }, "Private link"), h("input", { id: "link", type: "text", inputmode: "url", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", maxlength: "4000", placeholder: "https:// or webcal://", value: typed, oninput: (e) => { typed = e.target.value; keep({ pasted: !!typed }); } }),
          h("small", null, d.pasted && !typed && !sending ? "Paste the link again. It isn't kept while you're away from this page." : "Anyone with this link can read the calendar, so it's stored encrypted and never shown again."));
      inside = [h("h2", null, d.id ? "Change this calendar" : "Add a calendar"), nameField("Name", "Work", 60), link, helpWithLinks(), groupField(),
        check("titles", "Show what the events are", "Turn it off to show only “Busy”. Then titles, places and notes are never sent to a screen."), check("counts", "Counts as busy in the compact view", "Turn it off for holidays, birthdays and the like."),
        bad(), actions(save, remove("Its events go from every screen, and your frame forgets the link. The calendar itself stays as it is."))];
      if (sending) inside.splice(-1, 0, h("p", { class: "dim", role: "status" }, "Reading the calendar. This can take half a minute."));
    }
    const help = box.querySelector("details")?.open;
    const form = h("form", { class: "stack", style: { gap: "1.1em" }, onsubmit: (e) => e.preventDefault() }, inside);
    box.replaceChildren(form);
    if (help) form.querySelector("details")?.setAttribute("open", "");
    form.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input:not([type=checkbox])")) { e.preventDefault(); form.querySelector(".btn.main").click(); } });
  }
  function draw() {
    if (gone) return void screen?.draw();
    if (!known) return box.replaceChildren(h("p", { class: problem ? "bad" : "dim" }, problem ?? ""));
    const active = box.getRootNode().activeElement, id = active?.id, focused = active?.dataset?.key;
    box.className = `setup${draft?.kind === "guide" ? " broad" : ""}`;
    if (draft?.kind === "guide") drawGuide(); else if (draft) drawForm(); else drawList();
    const again = id ? box.querySelector(`#${CSS.escape(id)}`) : focused && [...box.querySelectorAll("[data-key]")].find((e) => e.dataset.key === focused);
    again?.focus({ preventScroll: true });
  }
  const calm = steady(el, draw);
  const me = screen = { say, settle, renew, draw, load };
  frame.onRefresh(() => { if (!gone) void load(); });
  frame.onTheme?.(() => { if (!gone) nights(); });
  void load();
  return () => {
    gone = true;
    key.text = "";
    if (screen === me) screen = null;
    clearTimeout(hush);
    clearTimeout(again);
    calm.done();
    if (place) place.left = Date.now(); // back to the full page: it was only gone for this, and opens where it was
  };
}

export function mount(el, frame) {
  return ({ compact: mountCompact, page: mountPage, setup: mountSetup }[frame.view] ?? mountStandard)(el, frame);
}
