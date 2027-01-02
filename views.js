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
  back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", on: "M5 12.5l4.5 4.5L19 7.5", close: "M6 6l12 12M18 6L6 18", add: "M12 5v14M5 12h14", down: "M6 9.5l6 6 6-6",
  out: "M14 5h5v5M19 5l-8 8M17 14v5H5V7h5", file: "M12 15.5V4.5M7.5 9L12 4.5 16.5 9M5 15v4.5h14V15",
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
  const plans = [];
  const add = (cal, title, day, from, to) => {
    const at = (d, t) => (t ? `${dayText(today + d)}T${t}` : dayText(today + d));
    plans.push({ id: `${cal}${plans.length}`, cal, title, ...(typeof from === "string" ? { start: at(day, from), end: at(day, to) } : { start: at(day), end: at(day + (from ?? 1)), allDay: true }) });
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
function live(el, frame, { range, busy = false, draw }) {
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
  frame.onRefresh(() => { if (!gone) void load(); });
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
const dots = (groups) => h("span", { class: "dots", "aria-hidden": "true" }, groups.map((g) => h("i", { style: { "--c": g.color } })));
const who = (frame, g) => frame.face({ name: g.name, color: g.color }) ?? h("i", { class: "spot", style: { "--c": g.color } });

/** Whether calendars can be set up from this screen. A phone or screen with a link can't, unless the family lets it. */
const maySetUp = (frame) => frame.maySetUp !== false; // an older frame doesn't say

/** Where a plan lives. On the full page also where it can be changed. */
function sourceOf(p, page, may) {
  const named = (fits) => [...new Set(p.cals.filter((c, i) => fits(c, p.parts[i].change)).map((c) => c.name))], list = named((c, may) => !may && !(c.change && !c.google)), google = named((c, may) => may && c.google), hours = p.cals.every((c) => c.hours);
  const linked = !list.length ? "" : hours && page ? `From your regular hours.${may ? " Change them in the setup." : ""}` : `From ${list.length > 1 ? "the calendars" : "the calendar"} ${list.join(", ")}.${page ? " It can only be changed there." : ""}`;
  return [names(p.groups) + ".", p.cals.some((c) => c.change && !c.google) && "Kept on this frame.", google.length > 0 && `Saved in Google, in the calendar${google.length > 1 ? "s" : ""} ${google.join(", ")}.`, linked].filter(Boolean).join(" ");
}
/** "Every week on Tue and Thu, until June 30". */
export function repeatText({ repeat, weekdays, until, start }, today) {
  if (!repeat) return "";
  if (repeat === "other") return "It repeats.";
  const day = Date.parse(start.slice(0, 10)) / 86_400_000, days = (weekdays ?? []).map((d) => (d + 6) % 7).sort().map((d) => dated(4 + d, { weekday: weekdays.length > 1 ? "short" : "long" })); // day 4 was a Monday
  const on = days.length === 7 ? "" : days.length ? ` on ${days.slice(0, -1).join(", ")}${days.length > 1 ? " and " : ""}${days.at(-1)}` : repeat === "monthly" ? ` on day ${dated(day, { day: "numeric" })}` : repeat === "yearly" ? ` on ${dated(day, { month: "long", day: "numeric" })}` : "";
  return `${{ daily: "Every day", weekly: days.length === 7 ? "Every day" : "Every week", "every 2 weeks": "Every 2 weeks", monthly: "Every month", yearly: "Every year" }[repeat]}${on}${until ? `, until ${dated(Date.parse(until) / 86_400_000, { month: "long", day: "numeric", ...(Math.abs(Date.parse(until) / 86_400_000 - today) > 300 ? { year: "numeric" } : {}) })}` : ""}`;
}

/** Title, time, place, notes and where it's from. Place and notes are asked for when someone wants them. */
function detailsOf(frame, words, data, p, { heading = true, page = false, loaded } = {}) {
  const more = h("div", { class: "more" });
  const box = h("div", { class: "details" }, heading && h("h3", null, titleOf(p)), h("p", { class: "when" }, words.full(p, data.today)), more,
    h("p", { class: "whose" }, dots(p.groups), h("span", null, sourceOf(p, page, maySetUp(frame)))));
  if (p.more) {
    more.append(h("p", { class: "dim" }, "…"));
    frame.call(`plan?cal=${encodeURIComponent(p.cal)}&id=${encodeURIComponent(p.id)}`).then(
      ({ place, notes, plan }) => (more.replaceChildren(...[plan?.repeat && h("p", null, repeatText(plan, data.today)), place && h("p", null, place), notes && h("p", { class: "notes" }, notes)].filter(Boolean)), loaded?.()),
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
  .whose { display: flex; gap: .45em; align-items: baseline; color: var(--dim); font-size: .9em; }

  .hoursbox { position: relative; min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .daygrid { position: relative; display: grid; min-width: 100%; }
  .daygrid .label { position: absolute; left: 0; width: 3.3em; padding-right: .5em; text-align: right; font-size: .8em; line-height: 1; transform: translateY(-50%); color: var(--dim); white-space: nowrap; }
  .daygrid .rule { position: absolute; right: 0; left: var(--side); border-top: 1px solid var(--line); opacity: .7; }
  .col { position: relative; border-left: 1px solid var(--line); min-width: 0; }
  .block { position: absolute; overflow: hidden; border-radius: .3em; background: var(--c); color: #fff; padding: .15em .35em; font-size: .85em; line-height: 1.18; display: flex; flex-direction: column; justify-content: flex-start; box-shadow: 0 0 0 1px color-mix(in srgb, #fff 45%, transparent); }
  .block b { flex: none; font-weight: 600; overflow-wrap: break-word; } .block small { font-size: .9em; }
  .block.thin { padding-block: 0; justify-content: center; } .block.thin b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .block.free { background: color-mix(in srgb, var(--one) 16%, transparent); color: var(--ink); box-shadow: inset 0 0 0 .1em var(--one); }
  .band { position: absolute; inset-inline: 0; overflow: hidden; padding: .15em .35em; font-size: .8em; line-height: 1.2; color: var(--ink); background: color-mix(in srgb, var(--one) 20%, transparent); border-left: .2em solid var(--one); display: flex; align-items: flex-start; }
  .nowline { position: absolute; z-index: 2; height: 0; border-top: .14em solid var(--danger); pointer-events: none; }
  .nowline.first::before { content: ""; position: absolute; left: -.25em; top: -.32em; width: .5em; height: .5em; border-radius: 50%; background: var(--danger); }
  .chip { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: .3em; background: var(--c); color: #fff; padding: 0 .4em; line-height: 1.45; font-size: .85em; }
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
      col.append(button(p, { class: `block${tall < 2 ? " thin" : ""}${p.free ? " free" : ""}`, style: { "--c": tint(p), "--one": p.groups[0].color, top: at(Math.min(p.from - a, DAY - long)), height: `calc(${at(long)} - 1px)`, left: `calc(${(nth * 100) / of}% + 1px)`, width: `calc(${100 / of}% - 3px)` } },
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
  /** For letters that are `z` times `em`. On a phone they don't get smaller than can be read. */
  times: (z, fullest) => timesAsLarge(scale, fullest, finger ? 13 / (z * em) : 0),
  /** How high something to press is that's usually `h`, in letters of `z`: small letters don't make it harder to press. As high as it was, or as a finger needs. */
  press: (h, z) => (scale < 1 && finger ? Math.max(h, Math.min(34 / (z * em), h / scale)) : h),
  /** The same for what only comes when there's room for it. */
  roomy: (h, z) => (scale < 1 && finger ? Math.max(h, 34 / (z * em)) : h),
});
const USUAL = lettersFor();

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
  const looks = (z) => (wide / z >= 28 || (z === 1 && wide >= 18) ? [["beside", wide / z >= 32 ? 1.65 : TWO, TWO]] : []).concat(wide / z >= 14 || z === 1 ? [["above", 3.4, 3.6]] : []);
  // Only words: who, and until when. On two lines, or on one.
  const kinds = [{ two: true, w: 8.6, h: 2.5 }, { two: false, w: 12, h: 1.45 }, { two: false, brief: true, w: 8.6, h: 1.45 }], gap = 0.8;
  const words = (z, k) => { const columns = Math.max(1, Math.floor((wide / z + gap) / (k.w + gap))), rows = Math.floor(tall / z / roomy(k.h, z)); return { look: "words", z, two: k.two, brief: !!k.brief, columns, rows, room: wide / z >= k.w ? columns * rows : 0 }; };
  const everyone = (it) => ({ ...it, columns: Math.min(it.columns, Math.ceil(n / Math.min(n, it.rows))), shown: n });
  const usual = () => {
    // Tomorrow too when there's room, and more days when they can be larger. Else today, as large as it goes.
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
  const asUsual = USUAL === letters || letters.scale === 1 ? null : fitCompact(wide, tall, n);
  if (!asUsual) return usual();
  const times = letters.times(asUsual.z, (m) => less(exactly(asUsual.z * m))), z = asUsual.z * times, it = times === 1 ? null : exactly(z);
  // Smaller letters never show less than usual.
  return it && (times > 1 || less(it) <= less(asUsual)) ? { ...it, usual: asUsual } : { ...asUsual, z, usual: asUsual, ...(asUsual.row ? { row: asUsual.row / times } : {}) };
}

/**
 * Divides days over columns, whole rows only. Each has the height of its `head` and of its `items`, and `more` is the height of "and
 * 3 more". Gives for each column its `parts`: which day, and which of its items. A day that's cut says how many are `left` out.
 */
export function pack(days, tall, columns, more) {
  const out = [[]];
  let left = tall, whole = true;
  const next = () => { out.push([]); left = tall; };
  days: for (const [day, { head, items }] of days.entries()) {
    const all = head + sum(items), last = () => out.length === columns;
    const starts = () => all <= left || head + items[0] + (last() ? more : 0) <= left;
    if (all > left && !last() && (all <= tall || !starts())) next();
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
  .title { display: flex; align-items: baseline; gap: .5em; height: 1.7em; padding: 0 .2em; margin-left: -.2em; border-radius: .3em; line-height: 1.6; max-width: 100%; white-space: nowrap; overflow: hidden; }
  .title b { font: 700 1.1em/1.4 var(--font-display); } .title span { color: var(--dim); font-size: .85em; overflow: hidden; text-overflow: ellipsis; }
  .row { height: var(--row); padding-bottom: .2em; display: grid; grid-template-columns: var(--who) minmax(0, 1fr); }
  .who { min-width: 0; display: flex; align-items: center; gap: .4em; padding-right: .5em; line-height: 1.15; border-radius: .3em; }
  .who .ff-face { flex: none; font-size: .8em; }
  .who div { flex: 1; min-width: 0; display: flex; gap: 0 .5em; align-items: baseline; justify-content: space-between; } .who b, .who small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .who b { font-weight: 600; font-size: var(--b, 1em); } .who small { flex: none; max-width: 100%; font-size: var(--s, .8em); color: var(--dim); } .who small.on { color: var(--ink); }
  .two .who div { flex-direction: column; justify-content: center; align-items: stretch; } .two .who b { font-size: var(--b, 1.05em); } .two .who small { font-size: var(--s, .85em); }
  .thin .who .ff-face, .only .who .ff-face { display: none; } .thin .who { border-left: .22em solid var(--c); padding-left: .35em; margin-block: .1em; }
  .above .row { grid-template-columns: minmax(0, 1fr); grid-template-rows: var(--name, 1.45em) minmax(0, 1fr); padding-bottom: .45em; } .above .who { padding-right: .1em; }
  .bar { position: relative; min-width: 0; border-radius: .35em; background: color-mix(in srgb, var(--line) 42%, transparent); overflow: hidden; cursor: pointer; }
  .bar .line { position: absolute; top: 0; bottom: 0; border-left: 1px solid var(--line); pointer-events: none; }
  .chunk { position: absolute; min-width: .3em; background: var(--c); color: #fff; border-radius: .3em; overflow: hidden; padding: 0 .4em; font-size: .85em; line-height: 1.2; text-align: left; box-shadow: 0 0 0 1px color-mix(in srgb, #fff 40%, transparent); display: flex; flex-direction: column; justify-content: center; }
  .chunk b, .chunk small { flex: none; font-weight: inherit; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .chunk small { font-size: .88em; opacity: .9; }
  .chunk.tall b { white-space: normal; overflow-wrap: break-word; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); }
  .chunk.usual { background: color-mix(in srgb, var(--c) 26%, transparent); color: var(--ink); box-shadow: none; }
  .chunk.little { padding: 0; }
  .chunk:focus-visible { outline-offset: -.16em; outline-color: currentColor; }
  .bar .nowline { border-top: 0; height: auto; top: 0; bottom: 0; border-left: .14em solid var(--danger); }
  .scale { position: relative; height: 1.2em; margin-left: var(--who); color: var(--dim); }
  .scale span { position: absolute; top: .15em; font-size: .75em; line-height: 1.2; transform: translateX(-50%); white-space: nowrap; }
  .line .title { height: 1.4em; line-height: 1.3; } .line .title span { display: none; } .line .scale { position: absolute; top: .55em; left: calc(.65em / var(--z, 1) / var(--text-scale, 1)); right: calc(.65em / var(--z, 1) / var(--text-scale, 1)); pointer-events: none; }
  .words { height: 100%; display: grid; grid-auto-flow: column; gap: 0 .8em; grid-template: repeat(var(--rows), minmax(0, 1fr)) / repeat(var(--columns), minmax(0, 1fr)); }
  .words .who { padding-right: 0; } .words .and { color: var(--dim); font-size: .9em; }
  .tell { position: absolute; z-index: 3; left: var(--who); right: 0; margin: 0 .7em; padding: .4em .7em; border-radius: .4em; background: var(--accent); color: var(--on-accent); line-height: 1.3; display: grid; gap: .1em; box-shadow: 0 .2em .7em rgb(0 0 0 / .3); pointer-events: none; }
  .tell p { display: flex; gap: .6em; justify-content: space-between; } .tell b { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tell span { flex: none; }
  .thin .tell, .above .tell { left: 0; }
  @media (prefers-reduced-motion: no-preference) { .tell { animation: in .15s ease-out; } @keyframes in { from { opacity: 0; translate: 0 -.2em; } } }
  @media (pointer: coarse) { .compact { font-size: max(calc(var(--z, 1) * 1em), 13px); } }
`;

function mountCompact(el, frame) {
  const words = wordsFor(frame.settings), wanted = new Set((frame.settings.groups ?? []).map((g) => g.value));
  const root = h("div", { class: "compact" });
  el.replaceChildren(h("style", null, BASE + LEAF + COMPACT), root);
  let telling = null, hush = null;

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

    const only = groups.length === 1 ? groups[0] : null;
    const above = fit.look === "above", thin = !above && wide < 28, two = !above && fit.row >= TWO, side = above ? 0 : thin ? (two ? 8.6 : 7.2) : two ? 10 : 14.2;
    root.className = `compact ${fit.look}${thin ? " thin" : ""}${two ? " two" : ""}${fit.line ? " line" : ""}${only && fit.title ? " only" : ""}`;
    root.style.setProperty("--who", `${side}em`);
    root.style.setProperty("--row", `${fit.row}em`);
    root.style.setProperty("--name", `${roomy(1.45)}em`);
    const days = Array.from({ length: fit.days }, (_, i) => data.today + i), high = (fit.row - (above ? roomy(1.45) + 0.45 : 0.2)) / 0.85; // of a bar, in its own letters

    const busy = (g, day) => of(g).filter((p) => onDay(p, day)).map((p) => ({ ...p, a: Math.max(0, p.from - day * DAY), b: Math.min(DAY, p.to - day * DAY) }));
    let from = 7 * 60, to = 22 * 60;
    for (const day of days) for (const g of groups) for (const p of busy(g, day)) { from = Math.min(from, p.a); to = Math.max(to, p.b); }
    from = Math.floor(Math.min(from, now % DAY) / 60) * 60;
    to = Math.ceil(Math.max(to, (now % DAY) + 1) / 60) * 60;
    const x = (min) => ((min - from) / (to - from)) * 100, barWide = wide - side;
    const step = [1, 2, 3, 4, 6].find((s) => (barWide / ((to - from) / 60)) * s > 3) ?? 6, marks = [];
    for (let m = Math.ceil(from / 60 / step) * step; m * 60 < to; m += step) if (x(m * 60) > (fit.line && above ? 40 : 3) && x(m * 60) < 96) marks.push(m);

    const drawBar = (g, day) => {
      const mine = busy(g, day), first = day * DAY;
      const bar = h("div", { class: "bar", style: { "--c": g.color } }, marks.map((m) => h("span", { class: "line", style: { left: `${x(m * 60)}%` } })));
      const about = (list) => list.slice(0, 4).map((p) => h("p", null, h("b", null, titleOf(p)), h("span", null, words.on(p, day)))).concat(list.length > 4 ? [h("p", null, `and ${list.length - 4} more`)] : [], [h("p", null, h("span", null, g.name))]);
      const join = (list) => stretches(list.map((p) => ({ ...p, from: p.a, to: p.b, real: p }))).map((s) => ({ a: s.from, b: s.to, plans: s.plans.map((p) => p.real) }));
      // Plans at the same time are under each other in a bar that's tall enough, and one piece in a lower one.
      const apart = (s) => {
        const spots = sideBySide(s.plans.map((p) => ({ ...p, from: p.a, to: p.b, real: p })), 0), lanes = Math.max(...spots.map((q) => q.of));
        return lanes > 1 && high / lanes >= Math.max(1.3, roomy(0) / 0.85) ? spots.map((q) => ({ a: q.plan.a, b: q.plan.b, plans: [q.plan.real], at: q.at, lanes: q.of })) : [s];
      };
      const chunk = (s, usual) => {
        const across = ((s.b - s.a) / (to - from)) * barWide, title = s.plans.map(titleOf).filter((t, i, all) => all.indexOf(t) === i).join(", "), { at = 0, lanes = 1 } = s, lines = Math.max(1, Math.floor((high / lanes - 0.4) / 1.2));
        // The title of regular hours goes where no plan is in front of it.
        let clear = 0, room = across;
        if (usual) {
          const front = join(mine.filter((p) => !p.hours && p.a < s.b && p.b > s.a)), em1 = barWide / (to - from);
          const gaps = [...front, { a: s.b }].map((f, i) => ({ from: i ? front[i - 1].b : s.a, to: f.a })).map((g) => ({ at: (g.from - s.a) * em1, room: (g.to - g.from) * em1 }));
          ({ at: clear, room } = gaps.find((g) => g.room > 3.2) ?? { at: 0, room: 0 });
        }
        const over = usual ? s.plans : [...s.plans, ...mine.filter((p) => p.hours && p.a < s.b && p.b > s.a)], when = lines >= 2 && room >= 5.5;
        const inside = room >= 2.2 && [h("b", null, title), when && h("small", null, words.range(first + s.a, first + s.b))];
        return h("button", { class: `chunk${usual ? " usual" : ""}${across < 2.2 ? " little" : ""}${lines - when > 1 && room >= 4.5 ? " tall" : ""}`, key: `${day}${s.plans[0].key}`, style: { left: `${x(s.a)}%`, width: `calc(${((s.b - s.a) / (to - from)) * 100}% - 1px)`, top: `${(at * 100) / lanes}%`, height: `calc(${100 / lanes}% - ${at < lanes - 1 ? 1 : 0}px)`, "--lines": lines - when, ...(usual && inside ? { "padding-left": `${clear / 0.85 + 0.4}em`, "padding-right": `${Math.max(0.2, (across - clear - room) / 0.85 + 0.3)}em` } : {}) }, "aria-label": `${title}, ${words.range(first + s.a, first + s.b)}`, onclick: (e) => { e.stopPropagation(); tell(bar, about(over)); } }, inside);
      };
      bar.append(...join(mine.filter((p) => p.hours)).map((s) => chunk(s, true)), ...join(mine.filter((p) => !p.hours)).flatMap(apart).map((s) => chunk(s, false)));
      if (day === data.today) bar.append(h("span", { class: "nowline", style: { left: `${x(now % DAY)}%` } }));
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
      const text = day === data.today ? nowSays(g) : !mine.length ? (g.id === "everyone" ? "Nothing" : "Free") : start ? `Busy from ${words.time(start)}` : "Busy early";
      return h("div", { class: "row", style: { "--c": g.color } }, h("button", { class: "who", key: `${day}${g.id}`, onclick: () => page(day) }, label(g, !only || (!fit.title && days.length === 1) ? g.name : day < data.today + 2 ? dayName(day, data.today) : dated(day, { weekday: "long" }), text, thin && !two ? /^(Free|Busy)?/.exec(text)[0] : undefined)), bar);
    };
    const title = (day, name, more) => fit.title && h("button", { class: "title", key: `title${day}`, style: letters.scale < 1 ? { height: `${press(fit.line ? 1.4 : 1.7)}em` } : {}, onclick: () => page(day) }, h("b", null, name), h("span", null, more));
    root.replaceChildren(...[only ? [title(data.today, only.name, longDay(data.today, data.today)), days.map((day) => row(only, day))] : days.map((day) => [title(day, dayName(day, data.today), day < data.today + 2 ? longDay(day, data.today) : ""), groups.map((g) => row(g, day))]),
      fit.title && h("div", { class: "scale", "aria-hidden": "true" }, marks.map((m) => h("span", { style: { left: `${x(m * 60)}%` } }, words.hour(m))))].flat(9).filter(Boolean));
  }
  const feed = live(el, frame, { range: (today) => [today, today + 7], busy: true, draw }), fonts = onFonts(() => feed.redraw());
  void feed.load();
  return () => { clearTimeout(hush); fonts(); feed.done(); };
}

// ---- Standard: a month, a few days, or a list -------------------------------------------------------------------------------

const STANDARD = `
  .standard { position: relative; height: 100%; font-size: calc(var(--z, 1) * 1em); padding: calc(.5em / var(--z, 1) / var(--text-scale, 1)) calc(.6em / var(--z, 1) / var(--text-scale, 1)); overflow: hidden; }
  .tile { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: .25em; } .tile.bald { grid-template-rows: minmax(0, 1fr); }
  .big { display: block; justify-self: start; max-width: 100%; font: 700 1.25em/1.3 var(--font-display); padding: 0 .2em; border-radius: .3em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .close { flex: none; width: 2em; height: 2em; display: grid; place-content: center; border-radius: 50%; background: var(--field); }
  .aside { height: 100%; min-height: 0; overflow: auto; scrollbar-width: none; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5em; align-items: start; padding: .2em; }
  .split { min-height: 0; display: grid; gap: .5em 1em; } .split > * { min-height: 0; min-width: 0; } .split.beside, .split.above { height: 100%; align-content: center; } .split.beside { grid-template: minmax(0, 1fr) / 2fr 3fr; } .beside .list { align-content: center; } .beside .aside { align-content: center; }
  .weeks { min-height: 0; display: grid; grid-template-rows: auto; grid-auto-rows: minmax(0, 1fr); }
  .names { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); color: var(--dim); font-size: .8em; line-height: 1.5; text-align: center; }
  .week { position: relative; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); border-top: 1px solid var(--line); }
  .cell { min-width: 0; min-height: 0; display: flex; flex-direction: column; align-items: center; gap: .1em; padding-top: .12em; border-radius: .3em; }
  .cell + .cell { border-left: 1px solid color-mix(in srgb, var(--line) 60%, transparent); border-radius: 0; }
  .cell .n { min-width: 1.65em; height: 1.65em; line-height: 1.65em; border-radius: 1em; text-align: center; font-size: var(--n, .85em); }
  .cell.other { color: var(--dim); } .cell.other .n, .cell.other .dots { opacity: .7; }
  .cell.today .n { background: var(--accent); color: var(--on-accent); font-weight: 700; opacity: 1; }
  .cell .plus { margin-top: auto; font-size: .7em; line-height: 1.35; color: var(--dim); }
  .cell .dots { justify-content: center; max-width: 100%; }
  .tight .cell { padding: 0; gap: 0; justify-content: center; } .tight .cell .n { font-size: var(--n, .8em); min-width: 1.5em; height: 1.18em; line-height: 1.18em; } .tight .cell .dots { font-size: .55em; }
  .lanes { position: absolute; inset: 1.6em 0 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-auto-rows: var(--lane, 1.32em); row-gap: .08em; pointer-events: none; align-content: start; }
  .lanes button { pointer-events: auto; margin: 0 2px; align-self: stretch; }
  .lanes .timed { background: none; color: var(--ink); padding: 0 .15em; display: flex; gap: .3em; align-items: center; } .lanes .timed span:last-child { overflow: hidden; text-overflow: ellipsis; }
  .lanes .timed .t { color: var(--dim); flex: none; }
  .some { min-height: 0; display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; }
  .heads, .whole, .later { display: grid; } .heads button { text-align: center; line-height: 1.2; padding: .1em 0 .25em; border-radius: .3em; min-width: 0; }
  .heads small { display: block; font-size: .75em; color: var(--dim); } .heads b { display: inline-block; min-width: 1.7em; line-height: 1.6; border-radius: 1em; font-weight: 600; } .heads .today b { background: var(--accent); color: var(--on-accent); }
  .whole { border-bottom: 1px solid var(--line); padding-bottom: .15em; row-gap: .1em; } .whole .chip { margin: 0 2px; }
  .some .hoursbox { overflow: hidden; } .later { color: var(--dim); font-size: .8em; line-height: 1.5; text-align: center; white-space: nowrap; }
  .some .band { background: color-mix(in srgb, var(--one) 11%, transparent); } .some .block { font-size: .78em; } .some .block b { overflow: hidden; hyphens: auto; } .some .block:not(.thin) b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); }
  .list { height: 100%; display: grid; grid-template-columns: repeat(var(--columns, 1), minmax(0, 1fr)); gap: 0 1.2em; overflow: hidden; } .list.sizing { visibility: hidden; align-content: start; }
  .list h2 { padding-top: .35em; } .list div > h2:first-child { padding-top: 0; } .list h2 button { max-width: 100%; font: 700 1.05em/1.4 var(--font-display); padding: 0 .2em; border-radius: .3em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .list h2 .today { color: var(--accent); }
  .item { width: 100%; display: grid; grid-template-columns: minmax(0, 7.4em) auto minmax(0, 1fr); gap: 0 .5em; align-items: baseline; padding: .17em .2em; border-radius: .3em; line-height: 1.25; }
  .item .t { color: var(--dim); font-size: var(--t, .9em); } .item b { font-weight: 600; } .item .w { color: var(--dim); font-size: .85em; }
  .item .name { overflow-wrap: anywhere; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
  .slim .item { grid-template-columns: auto minmax(0, 1fr); } .slim .item .t { grid-column: 2; font-size: var(--t, .85em); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mid .item { grid-template-columns: auto minmax(0, 1fr) auto; } .mid .item .t { font-size: var(--t, .85em); }
  .short .item { grid-template-columns: calc(3.7em * var(--wide, 1)) auto minmax(0, 1fr); gap: 0 .4em; } .short .item .t { font-size: var(--t, .85em); white-space: nowrap; } .short .item .name { display: block; white-space: nowrap; text-overflow: ellipsis; } .short.lean .dots { display: none; } .short.lean .item { grid-template-columns: calc(3.3em * var(--wide, 1)) minmax(0, 1fr); padding-left: .3em; border-left: .2em solid var(--one); border-radius: 0; } .short.lean .item .t { font-size: var(--t, .76em); }
  .list .item.none { display: block; color: var(--dim); } .list .item.and { display: block; color: var(--dim); font-size: .9em; white-space: nowrap; }
  .days { gap: 0 .8em; } .days > div + div { box-shadow: -.4em 0 0 -.4em, -.42em 0 0 -.38em var(--line); }
  @media (pointer: coarse) { .standard { font-size: max(calc(var(--z, 1) * 1em), 13px); } .item, .close, .big, .heads button { min-height: 32px; } .close { min-width: 32px; }
    /* As high as with letters of the usual size, or as a finger needs. */
    .list h2 button { min-height: min(32px, 1.4em / var(--text-scale, 1)); } .whole .chip { min-height: min(32px, 1.45em / var(--text-scale, 1)); } button.later { min-height: min(32px, 1.5em / var(--text-scale, 1)); } }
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
 * How a month of `weeks` weeks goes in a tile: with `titles` when its days are large enough for them. Else the days have dots, and
 * what's next goes `beside` or `under` it, where there's room. In a tile that's too low for a month, only the first few weeks.
 * `rows` is how large the letters of what's next are, next to those of the month.
 */
export function fitMonth(wide, tall, weeks, letters = USUAL, rows = 1) {
  const large = (z, across, down) => {
    if (wide / z / 7 < across || (tall / z - 3.1) / weeks < down) return null;
    const under = weeks * 6.2 + 1.2;
    return { z, titles: true, weeks, header: true, ...(tall / z - 1.9 - under >= 10 ? { under } : {}) };
  };
  const small = (z, least, next, header = tall / z >= 10) => {
    const w = wide / z, t = tall / z, room = t - (header ? 3.1 : 1.2), shown = Math.min(weeks, Math.max(1, Math.floor(room / least)));
    if (next > 9 && (shown < weeks || w < 15 || t < 15)) return null;
    let beside = Math.min(between(9, (room / shown) * 7 * 1.1, 17), w / 2);
    if (letters.scale > 1) beside = between(9, w - 1 - 9.6 * rows, beside);
    if (w >= 18 && w - beside >= next && w > t * 1.15) return { z, weeks: shown, header, beside };
    const under = shown * Math.min(2.6, Math.max(letters.press(1.9, z), w / 7)) + 1.2;
    if (t - 1.9 - under >= 7) return { z, weeks: shown, header, under };
    return next > 9 ? null : { z, weeks: shown, header };
  };
  if (letters.scale === 1) {
    for (const z of sizesFrom(1.6)) { const it = large(z, z > 1 ? 5 : 4, z > 1 ? 5.8 : 4.4); if (it) return it; }
    for (const z of sizesFrom(1.6)) { const it = small(z, 1.3, z > 1 ? 13.5 : 9); if (it) return it; }
  }
  const usual = fitMonth(wide, tall, weeks), list = usual.beside || usual.under;
  // Titles are smaller than what's next to a month, so they don't come in its place.
  const exactly = (z) => {
    const it = ((usual.titles || !list) && large(z, 4, 4.4)) || small(z, letters.press(1.3, z), 9);
    return letters.scale < 1 && it.weeks < usual.weeks ? small(z, letters.press(1.3, z), 9, usual.header) : it; // weeks before a title
  };
  const fullest = (n) => {
    const z = usual.z * n, it = exactly(z);
    if (it.titles) return 0;
    // What's next has fewer plans in larger letters, but it stays.
    return wide / z / 7 < 1.2 || (list && !it.beside && !it.under) || (it.weeks < weeks && (it.weeks < 2 || tall / z < 1.2 + it.weeks * 1.3)) ? -1 : 1 + (weeks - it.weeks) * 2 + (it.beside || it.under ? 0 : 1);
  };
  const times = letters.times(usual.z, fullest);
  return times === 1 ? usual : exactly(usual.z * times);
}

function mountStandard(el, frame) {
  const words = wordsFor(frame.settings), wanted = new Set((frame.settings.groups ?? []).map((g) => g.value)), look = frame.settings.look ?? "month";
  const root = h("div", { class: "standard", lang: LANG });
  el.replaceChildren(h("style", null, BASE + LEAF + STANDARD), root);
  let details = null, away = null;

  const range = (today) => {
    if (look !== "month") return [today, today + (look === "days" ? 7 : 22)];
    const start = startOfWeek(firstOf(monthOf(today)), words.first);
    return [start, start + 42];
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
  /** A plan as a row, by how wide it is: "full", "mid" with the time at the end, "slim" with it under the title, or "short" with only when it starts. */
  function item(p, day, kind) {
    const title = h("span", { class: "name" }, h("b", null, titleOf(p)), kind === "full" && h("span", { class: "w" }, ` ${names(p.groups)}`));
    const time = h("span", { class: "t" }, kind !== "short" || p.allDay || p.to - p.from >= DAY ? words.on(p, day) : p.from < day * DAY ? `to ${words.time(p.to)}` : words.time(p.from));
    return h("button", { class: "item", style: { "--one": p.groups[0].color }, key: `${day}${p.key}`, "aria-label": `${titleOf(p)}, ${words.on(p, day)}, ${names(p.groups)}`, onclick: () => show(p) }, kind === "full" || kind === "short" ? [time, dots(p.groups), title] : [dots(p.groups), title, time]);
  }
  const heading = (day, today, short, lean) => h("h2", null, h("button", { class: day === today ? "today" : "", key: `h${day}`, "aria-label": longDay(day, today), onclick: () => page(day) }, short ? dated(day, { weekday: "short", day: "numeric" }) : lean && day > today + 1 ? dated(day, { weekday: "short", month: "short", day: "numeric" }) : dayName(day, today)));

  /**
   * Fills `box` with days, as whole rows. The rows are measured first, because long titles take two lines. When everything fits, the
   * letters get larger, up to `most`. With `apart`, each day has a column of its own.
   * `brief` leaves out when plans end before it leaves out plans. When someone wants other letters, `usual` is how large they'd be without
   * that, in this box, and `time` how large times are next to titles. Then there may be fewer plans in larger ones, or nothing
   * at all when they can't be `atLeast` so many times as large.
   */
  function fill(box, data, days, { most = 1, least = 1, apart = false, brief = false, usual, time, atLeast = 1, letters = USUAL } = {}) {
    const em = parseFloat(getComputedStyle(box).fontSize) || 16, wide = box.clientWidth / em, tall = box.clientHeight / em;
    const nothing = (day) => (day === data.today ? "Nothing more today" : "Nothing");
    const attempt = (z, columns, short) => {
      const each = wide / z / columns, kind = each >= 23 ? "full" : each >= 15.5 ? "mid" : short ? "short" : "slim", look = `${kind}${each < 10 ? " lean" : ""}`, own = kind === "full" ? 0.9 : look === "short lean" ? 0.76 : 0.85;
      const style = { "--columns": columns, "font-size": `${z}em`, ...(time ? { "--t": `${time}em`, "--wide": Math.max(1, time / own) } : {}) }, sizing = h("div", { class: `list sizing ${look}`, style });
      const rows = days.map(({ day, plans }) => ({ head: heading(day, data.today, apart, each < 10), items: plans.length ? plans.map((p) => item(p, day, kind)) : [h("p", { class: "item none" }, nothing(day))] }));
      const more = h("button", { class: "item and" }, "and 3 more");
      sizing.append(h("div", null, h("p"), rows.map((r) => [r.head, r.items]), more));
      box.replaceChildren(sizing);
      const high = (e) => e.getBoundingClientRect().height, heights = rows.map((r) => ({ head: high(r.head), items: r.items.map(high) }));
      const room = box.clientHeight || Infinity, packed = apart ? heights.map((d) => pack([d], room, 1, high(more))) : [pack(heights, room, columns, high(more))];
      return { z, columns, look, style, time: time ?? own, rows, whole: packed.every((p) => p.whole), used: Math.max(...packed.map((p) => p.used)) / em, parts: apart ? packed.map((p, day) => p.columns[0].map((part) => ({ ...part, day }))) : packed[0].columns };
    };
    const fits = (z) => (apart ? days.length : Math.max(1, Math.floor((wide / z + 1.2) / 15.7)));
    // A column that's narrower than this would cut short what's in it.
    most = Math.max(least, Math.min(most, wide / (apart ? days.length : 1) / 9.5));
    let made = null;
    const count = sum(days.map((d) => d.plans.length + 0.6));
    // In a low tile, a day's column or next to a month, more plans matter more than when they end.
    const search = (sizes) => { for (const short of tall < 14 || apart || brief ? [false, true] : [false]) for (const z of sizes) {
      if (z > least && !apart && count * 1.6 * z > tall * fits(z)) continue; // so many that there's no need to try
      for (let columns = apart ? days.length : 1; columns <= fits(z); columns++) if ((made = attempt(z, columns, short)).whole) return;
    } };
    if (usual) {
      most = Infinity;
      const put = (n) => search([(least = usual * n)]);
      // Titles may go on a second line, but a time or a day must be there in full, unless it never was.
      const shown = (day) => made.rows[day];
      const cut = () => made.parts.flat().some(({ day, from, to }) => [shown(day).head, ...shown(day).items.slice(from, to)].some((e) => [...e.querySelectorAll(".t, button")].some(isCut)));
      const before = letters.scale > 1 && (put(1), cut());
      const fullest = (n) => {
        const each = wide / (usual * n) / (apart ? days.length : 1);
        if (n > 1 && each < 6.5) return -1;
        put(n);
        if (n > 1 && ((made.look.startsWith("short") && each < 9.5) || (!before && cut()))) return -1;
        const parts = made.parts.flat(), first = parts.every((p) => p.to > p.from || !days[p.day].plans.length);
        return !first || made.used > tall + 0.05 ? -1 : made.whole ? 0 : 1 + count - sum(parts.map((p) => p.to - p.from));
      };
      if (atLeast > 1 && fullest(atLeast) < 0) return null;
      put(Math.max(letters.times((usual * em) / letters.em, fullest), atLeast > 1 ? atLeast : 0));
    } else search(sizesFrom(most, least));
    const { rows, look, style, parts } = made;
    box.replaceChildren(h("div", { class: `list ${look}${apart ? " days" : ""}`, style }, parts.map((column) => h("div", null, column.map(({ day: i, from, to, left }) => {
      const { day } = days[i];
      return [from ? heading(day, data.today, apart, look.endsWith("lean")) : rows[i].head, rows[i].items.slice(from, to), left > 0 && h("button", { class: "item and", key: `m${day}`, onclick: () => page(day) }, to ? `and ${left} more` : `${left} events`)];
    })))));
    return { ...made, wide, tall };
  }

  // ---- The three looks -------------------------------------------------------------------------------------------------------

  function months(data, plans, room, letters, usual, most = letters) {
    const me = monthOf(data.today), first = startOfWeek(firstOf(me), words.first), end = firstOf({ y: me.y, m: me.m + 1 }), all = Math.ceil((end - first) / 7);
    const fit = fitMonth(room.wide, room.tall, all, most, usual && usual.rows / usual.z), { titles, weeks } = fit, w = room.wide / fit.z, t = room.tall / fit.z;
    // Fewer weeks than a month has begin with this one.
    const start = weeks < all ? startOfWeek(data.today, words.first) : first, wide = (fit.beside ?? w) / 7, tall = ((fit.under ?? t - (fit.header ? 1.9 : 0)) - 1.2) / weeks, lane = letters.press(1.32, fit.z), lines = Math.floor((tall - 1.6) / (lane + 0.08));
    const named = plans.filter((p) => !p.hours);
    setSize(root, frame, fit.z);
    root.style.setProperty("--lane", `${lane}em`);
    root.style.setProperty("--n", usual ? usual.n : "");
    const grid = h("div", { class: `weeks${tall < 2.45 ? " tight" : ""}`, style: wide < 1.2 ? { "font-size": `${wide / 1.2}em` } : {} }, h("div", { class: "names", "aria-hidden": "true" }, Array.from({ length: 7 }, (_, i) => h("span", null, dated(start + i, { weekday: wide > 3.4 ? "short" : "narrow" })))),
      Array.from({ length: weeks }, (_, n) => {
        const monday = start + n * 7, lanes = titles ? lanesOf(named, monday) : [];
        // The last line is for "+2", but only where there's more than fits.
        const deepest = (d) => Math.max(-1, ...lanes.filter((l) => l.from <= d && l.to > d).map((l) => l.lane));
        const full = Array.from({ length: 7 }, (_, d) => deepest(d) >= lines);
        const fits = (l) => l.lane < lines - 1 || (l.lane === lines - 1 && !full.slice(l.from, l.to).some(Boolean));
        return h("div", { class: "week" }, Array.from({ length: 7 }, (_, d) => {
          const day = monday + d, here = inOrder(named, day), missing = titles ? lanes.filter((l) => l.from <= d && l.to > d && !fits(l)).length : 0;
          const groups = [...new Set(here.flatMap((p) => p.groups))];
          return h("button", { class: `cell${monthOf(day).m !== me.m ? " other" : ""}${day === data.today ? " today" : ""}`, key: `d${day}`, "aria-label": `${longDay(day, data.today)}, ${here.length ? `${here.length} event${here.length > 1 ? "s" : ""}` : "no events"}`, onclick: () => page(day) },
            h("span", { class: "n" }, String(new Date(day * 86_400_000).getUTCDate())), !titles && groups.length > 0 && dots(groups.slice(0, Math.max(2, Math.min(4, Math.floor(wide / 0.95))))), missing > 0 && h("span", { class: "plus" }, `+${missing}`));
        }), titles && h("div", { class: "lanes" }, lanes.filter(fits).map(({ plan: p, lane, from, to }) => {
          const bar = p.allDay || to - from > 1;
          return h("button", { class: `chip${bar ? "" : " timed"}`, key: `${n}${p.key}`, style: { "--c": tint(p), "grid-area": `${lane + 1} / ${from + 1} / auto / ${to + 1}` }, "aria-label": `${titleOf(p)}, ${words.full(p, data.today)}`, onclick: () => show(p) },
            bar ? titleOf(p) : [dots(p.groups), wide > 7.5 && h("span", { class: "t" }, words.time(p.from)), h("span", null, titleOf(p))]);
        })));
      }));
    const next = fit.beside || fit.under ? h("div") : null;
    root.replaceChildren(h("div", { class: `tile${fit.header ? "" : " bald"}` }, fit.header && month(data.today),
      next ? h("div", { class: "split", style: fit.beside ? { "grid-template-columns": `${fit.beside}em minmax(0, 1fr)` } : { "grid-template-rows": `${fit.under}em minmax(0, 1fr)` } }, grid, next) : grid));
    // A larger month mustn't leave so little room that what's next to it can't be as much larger.
    const larger = usual ? Math.max(1, fit.z / usual.z) : 1, days = next && coming(data, named, range(data.today)[1]);
    const made = next && fill(next, data, days, { most: 1.4, brief: true, letters, atLeast: larger, usual: usual && usual.rows / fit.z, time: usual && (usual.time ?? 0.85) });
    if (next && !made) return months(data, plans, room, letters, usual, lettersFor(larger - 0.05, room.em));
    return { z: fit.z, rows: made ? made.z * fit.z : fit.z, n: tall < 2.45 ? ".8em" : ".85em", time: made?.time };
  }

  function several(data, plans, room, letters, usual, most = letters) {
    const now = feed.now(), side = 2.9;
    const timed = plans.filter((p) => !p.allDay && p.to - p.from < DAY);
    // So many at the same time that nobody could read them next to each other: then it's a list too.
    const crowd = (count) => Math.max(1, ...Array.from({ length: count }, (_, i) => sideBySide(timed.filter((p) => !p.hours && onDay(p, data.today + i))).map((s) => s.of)).flat());
    /** As many days as fit next to each other in letters of `z`. In a low tile each day is a list instead. */
    const days = (z) => {
      const w = room.wide / z, t = room.tall / z, wide = w - side, count = between(1, Math.floor(wide / 7), 7), hourly = t >= 17 && wide / count / crowd(count) >= 2.2;
      return { w, t, z, hourly, across: hourly ? count : between(1, Math.floor(w / 8.6), 7) };
    };
    // As large as it can be with a day's hours.
    let fit = days(sizesFrom(1.5).find((n) => room.tall / n >= 36 && room.wide / n >= (room.wide > 33 ? 33 : 18)) ?? 1);
    if (usual) {
      const before = fit;
      const other = (n) => {
        const it = days(before.z * n), row = n > 1 ? (9.6 * usual.rows) / before.z : 8.6, columns = between(1, Math.floor(it.w / row), 7);
        if (n < 1) return { ...it, hourly: before.hourly, across: before.hourly ? before.across : columns, ...(it.hourly && before.hourly ? it : {}) };
        return it.hourly ? it : { ...it, across: columns };
      };
      fit = other(most.times(before.z, (n) => { const it = other(n); return it.hourly ? (before.hourly ? 7 - it.across : -1) : it.w < 9.6 || it.t < 4 ? -1 : 17 - it.across; }));
    }
    const { z, w, t, hourly, across } = fit, header = t >= 20;
    setSize(root, frame, z);
    if (!hourly) {
      const box = h("div");
      root.replaceChildren(h("div", { class: `tile${header ? "" : " bald"}` }, header && month(data.today), box));
      // One day next to nothing is a narrow list, with the days after it underneath.
      const larger = usual ? Math.max(1, z / usual.z) : 1, days = coming(data, plans, data.today + (across > 1 ? across : 7), true);
      const made = fill(box, data, days, { most: 1.3, apart: across > 1, letters, atLeast: larger, usual: usual && usual.rows / z, time: usual && (usual.time ?? 0.85) });
      if (!made) return several(data, plans, room, letters, usual, lettersFor(larger - 0.05, room.em));
      return { z, rows: z * made.z, time: made.time };
    }
    const list = Array.from({ length: across }, (_, i) => data.today + i), cols = { "grid-template-columns": `${side}em repeat(${across}, minmax(0, 1fr))` };
    const lanes = lanesOf(plans.filter((p) => !p.hours && (p.allDay || p.to - p.from >= DAY)), data.today).filter((l) => l.from < across);
    const deepest = Math.max(-1, ...lanes.map((l) => l.lane)), lines = Math.min(deepest + 1, t < 26 ? 2 : 4), shown = lanes.filter((l) => l.lane < (deepest >= lines ? lines - 1 : lines));
    const over = list.map((_, i) => lanes.filter((l) => !shown.includes(l) && l.from <= i && l.to > i).length);
    const strip = lines > 0 && h("div", { class: "whole", style: cols }, shown.map(({ plan: p, lane, from, to }) => h("button", { class: "chip", key: `w${p.key}`, style: { "--c": tint(p), "grid-area": `${lane + 1} / ${from + 2} / auto / ${Math.min(to, across) + 2}` }, onclick: () => show(p) }, titleOf(p))),
      over.map((n, i) => n > 0 && h("button", { class: "later", key: `o${i}`, style: { "grid-area": `${lines} / ${i + 2}` }, onclick: () => page(list[i]) }, `+${n}`)));

    const box = h("div", { class: "hoursbox" }), some = h("div", { class: "some" }, h("div", { class: "heads", style: cols }, h("span"), list.map((day) => h("button", { class: day === data.today ? "today" : "", key: `h${day}`, "aria-label": longDay(day, data.today), onclick: () => page(day) }, h("small", null, dated(day, { weekday: "short" })), h("b", null, String(new Date(day * 86_400_000).getUTCDate()))))), strip || h("span"), box);
    root.replaceChildren(h("div", { class: `tile${header ? "" : " bald"}` }, header && month(data.today), some));

    // The hours get what's left.
    const spans = list.flatMap((day) => timed.filter((p) => !p.hours && onDay(p, day)).map((p) => [Math.max(0, p.from - day * DAY), Math.min(DAY, p.to - day * DAY)]));
    const free = box.clientHeight / (parseFloat(getComputedStyle(box).fontSize) || 16) - 0.9, [from, to] = hoursFor(spans, free, now % DAY), cut = (min, day) => between(day * DAY + from * 60, min, day * DAY + to * 60);
    // What's at other hours is counted, except for what's over.
    const out = list.map((day) => timed.filter((p) => !p.hours && onDay(p, day) && (p.from >= day * DAY + to * 60 || (p.to <= day * DAY + from * 60 && day > data.today))).length), foot = out.some(Boolean);
    const hourHeight = (free - (foot ? 1.2 : 0)) / (to - from);
    const columns = list.map((day) => ({ day, label: longDay(day, data.today), plans: timed.filter((p) => onDay(p, day) && cut(p.to, day) > cut(p.from, day)).map((p) => ({ ...p, real: p, from: cut(p.from, day), to: cut(p.to, day) })) }));
    const hours = hoursGrid({ columns, words, now, today: data.today, hourHeight, side, open: show, lowest: letters.press(1.3, z) });
    hours.style.setProperty("margin-top", `${0.45 - from * hourHeight}em`);
    box.append(hours);
    if (foot) some.append(h("div", { class: "later", style: cols }, h("span"), out.map((n, i) => (n ? h("button", { class: "later", key: `l${i}`, onclick: () => page(list[i]) }, `and ${n} more`) : h("span")))));
    // Whole lines only: first without the time, and then as much of the title as there's room for.
    for (const block of hours.querySelectorAll(".block")) {
      const title = block.querySelector("b"), line = parseFloat(getComputedStyle(title).lineHeight) || 16, high = block.clientHeight - line * 0.4;
      if (block.scrollHeight > block.clientHeight + 1) block.querySelector("small")?.remove();
      title.style.setProperty("--lines", Math.max(1, Math.floor(high / line)));
    }
    return { z, rows: z };
  }

  function list(data, plans, room, letters, usual, most = letters) {
    const days = coming(data, plans, data.today + 22), any = days.some((d) => d.plans.length);
    if (!any) { root.replaceChildren(bare(data.today, ["No events", "in the next three weeks"], () => frame.openFull())); return void (usual && fitBare(root, letters)); }
    const own = usual ? most.times(1, () => 0) : 1, header = room.tall / own >= 13, box = h("div"), least = between(1, Math.min(room.wide / 15, room.tall / 22), 1.4);
    const how = { most: 2.2, least, letters, atLeast: Math.max(1, own), usual: usual && usual.rows / own, time: usual?.time };
    setSize(root, frame, own);
    const alone = () => { root.replaceChildren(h("div", { class: `tile${header ? "" : " bald"}` }, header && h("button", { class: "big", onclick: () => frame.openFull() }, "Coming up"), box)); return fill(box, data, days, how); };
    const made = alone();
    if (!made) return list(data, plans, room, letters, usual, lettersFor(own - 0.05, room.em)); // a larger title mustn't leave too little room
    const rows = { rows: made.z, time: made.time };
    // A few plans don't fill a tile. Then today's date goes with them.
    const beside = room.wide > room.tall && room.wide >= 15 * own; // or else above
    if (!made.whole || made.columns > 1) return rows;
    if (!beside && made.tall - made.used < 4.2) { box.firstChild.style.setProperty("align-content", "center"); return rows; }
    if (usual && !usual.leaf) return rows;
    const next = h("div");
    root.replaceChildren(h("div", { class: `split ${beside ? "beside" : "above"}`, style: beside ? {} : { "grid-template-rows": `minmax(0, ${27 / own}em) ${made.used + 0.2}em` } }, bare(data.today, [], () => frame.openFull(), own), next));
    const again = fill(next, data, days, how), leaf = root.querySelector(".leaf"), high = leaf.offsetHeight;
    if (!usual) return { rows: again.z, time: again.time, leaf: high };
    // As much larger or smaller as the letters are, or else not at all.
    const wanted = again && (usual.leaf * again.z * own) / usual.rows;
    if (!again?.whole || again.z < made.z || wanted > high + 1) { alone(); return rows; }
    leaf.style.setProperty("--h", `${wanted}px`);
  }

  function draw(data, problem) {
    const groups = data ? data.groups.filter((g) => (wanted.size ? wanted.has(g.id) : !g.past)) : [], say = emptyWords(data, problem, groups.length, maySetUp(frame)), room = roomIn(root, frame), letters = lettersIn(frame, room);
    if (say) { root.replaceChildren(bare(data?.today ?? todayHere(), say, () => (data && !data.any && maySetUp(frame) ? frame.openSetup() : frame.openFull()))); fitBare(root, letters); return void (!data && problem && hug(root)); }
    if (details) {
      // What doesn't fit scrolls, so this only has to be wide enough.
      const usual = between(1, Math.min(room.wide / 24, room.tall / 13), 1.7), larger = letters.times(usual, (n) => (room.wide / (usual * n) >= 13 ? 0 : -1)), z = usual * larger, day = Math.max(data.today, dayOf(details.from));
      setSize(root, frame, z);
      const aside = h("div", { class: "aside" }, detailsOf(frame, words, data, details), h("button", { class: "close", "aria-label": "Close", onclick: () => show(null) }, icon("close")));
      // The day it's on goes with it where there's room.
      const by = Math.max(z, usual), beside = room.wide / by >= 22, above = !beside && room.tall / by >= 24;
      root.replaceChildren(beside || above ? h("div", { class: `split ${beside ? "beside" : "above"}`, style: above ? { "grid-template-rows": `${12 / larger}em minmax(0, 1fr)` } : {} }, bare(day, [], () => page(day), larger), aside) : aside);
      return fitBare(root, letters);
    }
    const views = { days: several, list }, plans = choose(data.plans, (c) => !wanted.size || wanted.has(c.group)), put = views[look] ?? months;
    // First as it usually is, because other letters are so many times as large as those.
    const usual = put(data, plans, room, USUAL);
    if (letters.scale !== 1) put(data, plans, room, letters, usual ?? {});
  }
  // Someone reading the details keeps them while the wall goes on.
  const feed = live(el, frame, { range, draw: (data, problem) => { if (details && root.querySelector(".aside")) { if (root.shown === details) return; } root.shown = details; draw(data, problem); } }), fonts = onFonts(() => feed.redraw());
  void feed.load();
  return () => { clearTimeout(away); fonts(); feed.done(); };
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
  .page { height: 100%; padding: .4em .5em .5em; display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); gap: .5em; container-type: size; }
  .page button { touch-action: manipulation; }
  .top { display: flex; align-items: center; gap: .5em; min-height: 2.4em; }
  .top h1 { flex: 1; min-width: 0; font: 700 1.5em/1.2 var(--font-display); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 0 .2em; }
  .btn.turn svg { animation: turn 1s linear infinite; } @keyframes turn { to { rotate: 1turn; } }
  @media (prefers-reduced-motion: reduce) { .btn.turn svg { animation: none; opacity: .5; } }
  .body { min-height: 0; display: grid; gap: .5em .9em; grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); grid-template-areas: "filters" "month" "day"; }
  .body.columns { grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); grid-template-areas: "filters" "hours"; }
  .left { display: contents; }
  .filters { grid-area: filters; display: grid; gap: .35em; min-width: 0; }
  .pills { display: flex; gap: .4em; flex-wrap: wrap; }
  .each { padding: .4em; border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); max-height: 9em; overflow: auto; }
  .late { display: flex; gap: .4em; align-items: center; color: var(--dim); font-size: .9em; line-height: 1.3; }

  .month { grid-area: month; min-height: 0; display: grid; grid-template-rows: auto auto minmax(0, 1fr); gap: .15em; }
  .nav { display: flex; align-items: center; gap: .3em; }
  .nav h2 { flex: 1; min-width: 0; text-align: center; font: 700 1.3em/1.2 var(--font-display); overflow-wrap: break-word; } .nav .brief { display: none; }
  .days7 { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .days7 > span { text-align: center; color: var(--dim); font-size: .85em; line-height: 1.8; }
  .cells { min-height: 0; grid-auto-rows: minmax(2.75em, 3.5em); }
  .cells button { display: grid; grid-template-rows: auto .75em; align-content: center; justify-items: center; gap: .12em; min-width: 0; border-radius: calc(var(--radius) / 2); border: .13em solid transparent; }
  .cells .n { min-width: 1.75em; height: 1.75em; line-height: 1.75em; border-radius: 1em; text-align: center; padding: 0 .2em; }
  .cells .other { color: var(--dim); } .cells .other .n, .cells .other .dots { opacity: .6; }
  .cells .today .n { background: var(--accent); color: var(--on-accent); font-weight: 700; opacity: 1; }
  .cells .chosen { border-color: var(--accent); }
  .cells .dots { font-size: .85em; }

  .plans { grid-area: day; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: .3em; }
  .plans > header { display: flex; align-items: center; gap: .6em; padding-top: .4em; border-top: 1px solid var(--line); }
  .plans h2, .colhead h2 { flex: 1; min-width: 0; font: 700 1.3em/1.2 var(--font-display); } .plans h2 small { font: 400 .68em/1.2 var(--font); color: var(--dim); margin-left: .4em; }
  .rows { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; align-content: start; }
  .plan { border-bottom: 1px solid var(--line); }
  .plan > button { width: 100%; min-height: 2.6em; display: grid; grid-template-columns: 8.2em 2.2em minmax(0, 1fr) auto auto; gap: .5em; align-items: center; padding: .35em .3em; line-height: 1.3; border-radius: .3em; }
  .plan .t { color: var(--dim); } .plan b { font-weight: 600; overflow-wrap: anywhere; } .plan .w { color: var(--dim); font-size: .9em; text-align: right; max-width: 11em; }
  .plan .dots { flex-wrap: wrap; font-size: 1.1em; } .plan svg { width: 1.1em; height: 1.1em; color: var(--dim); } .plan button[aria-expanded="true"] svg { rotate: 180deg; }
  .plan.over b { font-weight: 400; color: var(--dim); }
  .plan .details { padding: 0 .3em .8em 12em; }
  .rows > p { padding: .6em .3em; color: var(--dim); }

  .hours { grid-area: hours; min-height: 0; display: grid; grid-template-rows: auto auto auto minmax(0, 1fr) auto; }
  .colhead { display: flex; align-items: center; gap: .3em; padding-bottom: .4em; flex-wrap: wrap; } .colhead h2 { text-align: center; }
  .hours { --least: 5.2em; } .hours .sides { overflow: hidden; } .sides > div { display: grid; min-width: 100%; }
  .gname { min-width: 0; display: flex; gap: .4em; align-items: center; justify-content: center; font-weight: 600; padding: .25em; border-left: 1px solid var(--line); line-height: 1.15; } .gname > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gname .ff-face { flex: none; font-size: .85em; }
  .gday { min-width: 0; display: grid; align-content: start; gap: .15em; padding: 0 2px .25em; border-left: 1px solid var(--line); } .sides .corner { font-size: .75em; color: var(--dim); text-align: right; padding-right: .5em; }
  .sides + .hoursbox { border-top: 1px solid var(--line); }
  .foot { position: relative; margin-top: .4em; padding: .6em 3em .6em .7em; border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); max-height: 17em; overflow: auto; } .foot > .btn { position: absolute; top: .3em; right: .3em; }

  .body.form { height: 100%; display: grid; grid-template: minmax(0, 1fr) auto / minmax(0, 1fr); grid-template-areas: "fields" "end"; gap: .5em; max-width: 46em; }
  .fields { grid-area: fields; min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; display: grid; gap: .8em 1.6em; align-content: start; grid-template-areas: "what" "when" "more"; padding: .2em; }
  .fields > div { display: grid; gap: .8em; align-content: start; min-width: 0; } .fields .what { grid-area: what; } .fields .when { grid-area: when; } .fields .rest { grid-area: more; }
  .form .pill { min-width: 3.2em; justify-content: center; } .form .check { min-height: 2.4em; } .form .check { align-items: center; } .form .check input { margin: 0; }
  .form .times input[type=date] { flex: 1.3; width: auto; } .form .times input[type=time] { flex: 1; width: auto; }
  .choose { position: relative; } .choose select { appearance: none; padding-right: 2.4em; } .choose svg { position: absolute; right: .7em; top: 50%; translate: 0 -50%; pointer-events: none; }
  .end { grid-area: end; display: grid; gap: .5em; border-top: 1px solid var(--line); padding-top: .5em; } .end p { line-height: 1.3; } .end .dim { flex: 1 1 14em; font-size: .9em; } .end p:empty { display: none; } .end .btn { min-width: 6em; }
  .change { display: grid; gap: .5em; margin-top: .3em; } .change .acts > span { display: inline-flex; gap: .4em; align-items: center; min-width: 6em; }

  @container (min-aspect-ratio: 11/10) and (min-width: 44em) {
    .body.form { max-width: 64em; } .fields { grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) minmax(0, 1fr); grid-template-areas: "what when" "more when"; }
  }
  @container (min-aspect-ratio: 11/10) and (min-width: 34em) {
    .body:not(.columns, .form) { grid-template: minmax(0, 1fr) / minmax(0, 1.12fr) minmax(0, 1fr); grid-template-areas: "left day"; gap: 1.1em; }
    .body:not(.columns, .form) .left { grid-area: left; min-height: 0; display: grid; grid-template-rows: auto minmax(min-content, 1fr); gap: .5em; overflow: hidden auto; scrollbar-width: none; }
    .left .filters, .left .month { grid-area: auto; }
    .month { grid-template-rows: auto auto minmax(min-content, 1fr); } .cells { grid-template-rows: repeat(6, minmax(2.7em, 1fr)); max-height: 31em; }
    .body:not(.columns, .form) .plans > header { border-top: 0; padding-top: 0; }
  }
  @container (min-aspect-ratio: 11/10) and (min-width: 34em) and (max-width: 58em) {
    .plan > button { grid-template-columns: 1.9em minmax(0, 1fr) auto; row-gap: 0; } .plan .t { grid-column: 2; grid-row: 2; font-size: .9em; } .plan .dots { grid-column: 1; grid-row: 1; } .plan b { grid-column: 2; grid-row: 1; } .plan .w { display: none; } .plan svg { grid-column: 3; grid-row: 1; } .plan .details { padding-left: 2.6em; }
  }
  @container (min-aspect-ratio: 11/10) and (max-height: 26em) { .cells { grid-template-rows: repeat(6, 2.7em); } .pills { flex-wrap: nowrap; overflow: auto; scrollbar-width: none; } .each .pills { flex-wrap: wrap; } }
  @container (max-height: 24em) { .body.form { display: block; overflow: auto; } .fields { overflow: visible; } .end { margin-top: .8em; } }
  @container (max-width: 30em) {
    .top { gap: .3em; } .top h1 { font-size: 1.4em; margin: 0 .1em; } .top .add { padding: 0; } .top .add span { display: none; } .nav .whole { display: none; } .nav .brief { display: inline; }
    .cells { grid-auto-rows: 2.75em; } .plan > button { grid-template-columns: 1.7em minmax(0, 1fr) auto; gap: 0 .4em; } .plan .t { grid-column: 2; grid-row: 2; font-size: .9em; } .plan .dots { grid-column: 1; grid-row: 1; } .plan b { grid-column: 2; grid-row: 1; } .plan .w { display: none; } .plan svg { grid-column: 3; grid-row: 1; } .plan .details { padding-left: 2.3em; }
    .hours { --least: 4.7em; } .plans h2 small { display: none; } .gname .ff-face { display: none; } .pills { flex-wrap: nowrap; overflow: auto; scrollbar-width: none; margin-right: -.5em; } .each .pills { flex-wrap: wrap; }
    .colhead h2 { order: -1; flex-basis: 100%; }  .colhead .wide { margin-left: auto; }
    .plans h2 { text-wrap: balance; } .form .times input[type=date] { flex: 1.1; }
  }
  /* On a small phone hardly a plan fits under the month, so they scroll together. */
  @container (max-width: 30em) and (max-height: 36em) {
    .body:not(.columns, .form) { grid-template-rows: repeat(3, max-content); overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }
    .body:not(.columns, .form) .month { grid-template-rows: repeat(3, max-content); } .body:not(.columns, .form) .rows { overflow: visible; }
  }
  @media (pointer: coarse) { .page { font-size: max(1em, 16px); } .plan > button, .form .check { min-height: 44px; } }
`;

/** Filters are for a quick look, and belong to this screen. They go back to everything after two minutes without a touch. */
const quiet = { groups: new Set(), off: new Set(), at: 0 };
const QUIET = 120_000;
const showAll = () => { quiet.groups.clear(); quiet.off.clear(); };
/** Where someone was, for when the page is made anew under their hands, like when a phone's keyboard opens. */
let place = null;

const DRAFT = 600_000; // how long half-written things are kept: after that, it's someone else at the wall
/** How a new plan looks, and what it's called when it's sent. */
const REPEATS = [["never", "Doesn't repeat"], ["daily", "Every day"], ["weekly", "Every week"], ["every 2 weeks", "Every 2 weeks"], ["monthly", "Every month"], ["yearly", "Every year"]];
/** The plan someone is writing. It outlives the page, which is made anew when a phone's keyboard opens, and so does saving it. */
let writing = null;
let saving = false;
let pageNow = null; // the page that's there now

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
  if (!place || Date.now() - (place.left ?? 0) > 1500 || place.opened !== JSON.stringify(opened)) place = { opened: JSON.stringify(opened), mode: "month", day: fromTile, month: null, plan: null, scroll: null };
  place.left = Infinity;
  const at = place;
  if (Date.now() - quiet.at > QUIET) showAll();
  let each = false, foot = null, turning = false, gone = false, calmer = null, groups = null, asking = null;

  const body = h("div", { class: "body" });
  const again = h("button", { class: "btn round", "aria-label": "Read the calendars again", title: "Read the calendars again", onclick: refresh }, icon("refresh"));
  const gear = h("button", { class: "btn round", "aria-label": "Set up calendars", title: "Set up calendars", onclick: () => frame.openSetup() }, icon("setup"));
  const plus = h("button", { class: "btn add", "aria-label": "Add an event", onclick: () => write() }, icon("add"), h("span", null, "Add an event")), title = h("h1", null, "Calendar");
  const page = h("div", { class: "page" }, h("div", { class: "top" }, h("button", { class: "btn round", "aria-label": "Back", onclick: back }, icon("back")), title, plus, again, gear), body);
  el.replaceChildren(h("style", null, BASE + BUTTONS + FIELDS + PAGE), page);

  function back() {
    if (at.writing) return leave();
    if (at.mode === "columns") return go({ mode: "month" });
    place = null;
    frame.close();
  }
  function go(where) {
    Object.assign(at, where);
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
    const w = writing, active = body.getRootNode().activeElement, before = active?.id || w.focus, key = active?.dataset?.key, scroll = [".form", ".fields"].map((c) => body.querySelector(c)?.scrollTop ?? 0);
    if (w.bad && w.badAt && Date.now() - w.badAt > (w.patience ?? 12_000)) w.bad = "";
    const keep = (more) => { Object.assign(w, more, { at: Date.now(), touched: true }); if (w.bad) complain(w, ""); };
    const change = (more) => { keep(more); drawForm(); };
    const dayOfText = (text) => { const t = Date.parse(text); return Number.isNaN(t) ? null : t / 86_400_000; };
    const minOf = (day, time) => (day && /^\d\d:\d\d$/.test(time) ? toMin(`${day}T${time}`) : null);
    /** The end moves along with the start, so that the plan stays as long as it was. Changed in place: a picker may be open. */
    const starts = (more) => {
      const from = minOf(w.fromDay, w.from) ?? w.last, to = minOf(w.toDay, w.to), weekday0 = dayOfText(w.fromDay);
      keep(more);
      const now = minOf(w.fromDay, w.from);
      if (now === null) { w.last = from; return; }
      if (from !== null && from !== undefined && to !== null && now > 0) {
        const end = new Date((to + now - from) * 60_000).toISOString();
        Object.assign(w, { toDay: end.slice(0, 10), to: end.slice(11, 16) });
        for (const [id, value] of [["to-day", w.toDay], ["to-time", w.to]]) { const field = body.querySelector(`#${id}`); if (field) field.value = value; }
      }
      // A plan on one day of the week is on the day it starts.
      if (w.weekdays.length < 2 && more.fromDay !== undefined && weekday0 !== null) w.weekdays = [weekday(dayOfText(w.fromDay))];
      again();
    };
    const picker = (e) => { try { e.currentTarget.showPicker(); } catch { /* Then the browser's own way has to do. */ } };
    const input = (id, type, label, value, act) => h("input", { id, type, "aria-label": label, value, onclick: picker, oninput: (e) => act(e.target.value), ...(type === "date" ? { min: "2000-01-01", max: "2100-12-31" } : {}) });
    const field = (id, label, what) => h("div", { class: "field" }, h("label", { for: id }, label), what);
    const line = (id, label, longest, more) => field(id, label, h("input", { id, type: "text", maxlength: longest, autocomplete: "off", value: w[id], oninput: (e) => keep({ [id]: e.target.value }), ...more }));
    const pills = (list) => h("div", { class: "pick" }, list);
    const google = goesTo(w), all = groups ?? feed.data?.groups ?? [], places0 = w.id ? [] : places(w), series = !!w.id && w.was.repeat !== "never" && !w.only;
    /** Where it's saved: a choice for a new one, when there's anything to choose. */
    const where = places0.length > 0 && h("fieldset", { class: "field" }, h("legend", null, "Where should it be saved?"), pills([
      ...places0.map((s) => h("button", { class: "pill", type: "button", key: `in${s.cal}`, "aria-pressed": String(google?.cal === s.cal), onclick: () => change({ where: s.cal }) }, h("span", null, `Google: ${s.name}`))),
      h("button", { class: "pill", type: "button", key: "inframe", "aria-pressed": String(!google), onclick: () => change({ where: "frame" }) }, h("span", null, "Only on this frame"))]));
    const ends = google ? `It's saved in Google, in the calendar ${google.name}.${w.guests ? " Google doesn't tell its guests about a change from here." : ""}` : w.id ? "It's kept on this frame." : "It's kept on this frame, and doesn't go to anyone's Google or Apple calendar.";

    const often = h("div", { class: "stack", style: { gap: ".8em" } });
    /** What depends on how often it repeats, and on the day it starts. */
    function again() {
      const day = dayOfText(w.fromDay), weekly = /week/.test(w.repeat);
      const date = day === null ? 0 : new Date(day * 86_400_000).getUTCDate(), leap = w.fromDay.slice(5) === "02-29";
      const flip = (n) => { const days = w.weekdays.includes(n) ? w.weekdays.filter((d) => d !== n) : [...w.weekdays, n]; if (days.length) { keep({ weekdays: days }); again(); } };
      const focused = often.getRootNode().activeElement?.dataset?.key;
      if (weekly && !w.weekdays.length && day !== null) w.weekdays = [weekday(day)];
      often.replaceChildren(...(w.repeat === "never" ? [] : [
        weekly && h("fieldset", { class: "field" }, h("legend", null, "On"), pills(DAYS.map((n) => h("button", { class: "pill", type: "button", key: `day${n}`, "aria-label": dated(4 + ((n + 6) % 7), { weekday: "long" }), "aria-pressed": String(w.weekdays.includes(n)), onclick: () => flip(n) }, dated(4 + ((n + 6) % 7), { weekday: "short" }))))),
        w.repeat === "monthly" && date > 28 && h("p", { class: "dim" }, google ? `Google leaves out months without a day ${date}.` : "In a shorter month, it's on the last day."), w.repeat === "yearly" && leap && h("p", { class: "dim" }, google ? "Google has it only in years with a February 29." : "In other years, it's on February 28."),
        field("until", "Until (optional)", input("until", "date", null, w.until, (until) => keep({ until }))),
      ].filter(Boolean)));
      if (focused) [...often.querySelectorAll("[data-key]")].find((e) => e.dataset.key === focused)?.focus({ preventScroll: true });
    }
    again();

    const form = h("form", { class: "body form", onsubmit: (e) => e.preventDefault() }, h("div", { class: "fields" },
      h("div", { class: "what" }, w.only ? h("p", null, "Only this day changes.") : (series || w.own) && h("p", null, "This event repeats, so all of its days change."), line("title", "What is it?", 120, { enterkeyhint: "done" }),
        w.google ? h("p", { class: "dim" }, `For ${all.find((g) => g.id === w.group)?.name ?? "Everyone"}, in the Google calendar ${w.google.name}.`) : h("fieldset", { class: "field" }, h("legend", null, "Who or what is it for?"), pills(all.map((g) => h("button", { class: "pill", type: "button", key: g.id, "aria-pressed": String(w.group === g.id), onclick: () => change({ group: g.id }) }, h("i", { class: "spot", style: { "--c": g.color } }), h("span", null, g.name))))), where),
      w.own ? h("div", { class: "when" }, h("p", null, "It repeats in a way that this frame doesn't know. So when it is stays as it is, and can only be changed in Google.")) : h("div", { class: "when" }, h("label", { class: "check" }, h("input", { id: "whole", type: "checkbox", checked: w.whole, onchange: (e) => change({ whole: e.target.checked, ...(e.target.checked || minOf(w.toDay, w.to) >= minOf(w.fromDay, w.from) ? {} : { toDay: w.fromDay }) }) }), h("b", null, "All day")),
        field("from-day", w.whole ? "First day" : "Starts", h("div", { class: "times" }, input("from-day", "date", null, w.fromDay, (fromDay) => starts({ fromDay })), !w.whole && input("from-time", "time", "Starts at", w.from, (from) => starts({ from })))),
        field("to-day", w.whole ? "Last day" : "Ends", h("div", { class: "times" }, input("to-day", "date", null, w.toDay, (toDay) => keep({ toDay })), !w.whole && input("to-time", "time", "Ends at", w.to, (to) => keep({ to })))),
        !w.only && field("repeat", "Repeats", h("div", { class: "choose" }, h("select", { id: "repeat", onchange: (e) => change({ repeat: e.target.value }) }, REPEATS.filter(([value]) => !(w.google && series && value === "never")).map(([value, label]) => h("option", { value, selected: w.repeat === value }, label))), icon("down"))), !w.only && often),
      h("div", { class: "rest" }, line("place", "Place (optional)", 200), w.notesStay ? h("p", { class: "dim" }, "Its notes are long, or have links or formatting in them. They stay as they are, and can be changed in Google.") : field("notes", "Notes (optional)", h("textarea", { id: "notes", rows: "3", maxlength: "1000", oninput: (e) => keep({ notes: e.target.value }) }, w.notes)))),
    h("div", { class: "end" }, h("p", { class: "bad", id: "bad", role: "alert" }, w.bad ?? ""), h("div", { class: "acts" }, h("button", { class: "btn main", type: "button", disabled: saving, onclick: save }, saving ? "One moment…" : "Save"), h("button", { class: "btn", type: "button", onclick: () => leave(true) }, "Cancel"), (groups || w.id) && h("p", { class: "dim" }, ends))));
    form.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("#title, #place")) { e.preventDefault(); e.target.blur(); w.focus = null; void save(); } });
    // A phone's keyboard makes the page anew. Then whoever was typing goes on where they were.
    form.addEventListener("focusin", (e) => { w.focus = e.target.matches("input[type=text], textarea") ? e.target.id : null; });
    form.addEventListener("focusout", () => setTimeout(() => { if (!gone && form.isConnected && !form.contains(form.getRootNode().activeElement)) w.focus = null; }));
    body.className = "";
    body.replaceChildren(form);
    form.scrollTop = scroll[0]; // on a low screen all of it scrolls, or else only the fields
    form.querySelector(".fields").scrollTop = scroll[1];
    const field0 = before ? form.querySelector(`#${CSS.escape(before)}`) : key && [...form.querySelectorAll("[data-key]")].find((e) => e.dataset.key === key);
    field0?.focus({ preventScroll: !w.focus });
    if (w.bad) complain(w, w.bad);
  }

  /** A plan's details, with Change and Remove for what's kept here. The same plan of two people is one line, and two plans. */
  function told(data, p, heading) {
    // Someone who opens the last plan on the screen should see all of it, buttons too.
    const reveal = () => {
      if (at.reveal !== p.key) return;
      (box.closest?.(".plan") ?? box).scrollIntoView({ block: "nearest" });
      if (at.sure || at.which) box.querySelector(".change")?.scrollIntoView({ block: "nearest" }); // on a phone, all of it may not fit
    };
    const box = detailsOf(frame, words, data, p, { heading, page: true, loaded: () => { reveal(); at.reveal = null; } }), mine = p.parts.filter((x) => x.change);
    setTimeout(reveal);
    if (!mine.length || frame.example) return box;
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
    box.append(h("div", { class: "change" }, at.trouble && h("p", { class: "bad", role: "alert" }, at.trouble),
      sure ? [h("p", null, sure.repeats ? "Remove only this day, or all of them?" : `Remove it${mine.length > 1 ? ` for ${sure.group.name}` : ""}?`), h("div", { class: "acts" }, sure.repeats && h("button", { class: "btn danger", key: "day", onclick: () => remove(sure, false) }, "Only this day"), h("button", { class: "btn danger", key: "all", onclick: () => remove(sure, true) }, sure.repeats ? "All of them" : "Remove"), h("button", { class: "btn", key: "keep", onclick: () => { at.sure = null; feed.redraw(); } }, "Keep it"))]
        : which ? [h("p", null, "Change only this day, or all of them?"), h("div", { class: "acts" }, h("button", { class: "btn", key: "one", onclick: () => change(which, true) }, "Only this day"), h("button", { class: "btn", key: "every", onclick: () => change(which) }, "All of them"), h("button", { class: "btn", key: "none", onclick: () => { at.which = null; feed.redraw(); } }, "Cancel"))]
        : mine.map((part) => h("div", { class: "acts" }, mine.length > 1 && h("span", null, dots([part.group]), part.group.name), h("button", { class: "btn", key: `change${part.id}`, onclick: () => { if (!part.repeats) return void change(part); at.which = part.id; at.reveal = p.key; feed.redraw(); } }, "Change"), h("button", { class: "btn", key: `remove${part.id}`, onclick: () => { at.sure = part.id; at.reveal = p.key; feed.redraw(); } }, "Remove")))));
    return box;
  }

  // The month on show follows the day, until someone looks at another month.
  const dayNow = (today) => at.day ?? today;
  const monthNow = (today) => at.month ?? monthOf(dayNow(today));
  const range = (today) => {
    const start = startOfWeek(firstOf(at.mode === "columns" ? monthOf(dayNow(today)) : monthNow(today)), words.first);
    return [start, start + 42];
  };

  const touched = () => { quiet.at = Date.now(); };
  page.addEventListener("pointerdown", touched);
  page.addEventListener("keydown", touched);
  const bored = setInterval(() => { if ((quiet.groups.size || quiet.off.size) && Date.now() - quiet.at > QUIET) { showAll(); feed.redraw(); } }, 5_000);

  /** Whether the answer we have goes as far as a day. Another month's is on its way, or couldn't be had. */
  const has = (data, day) => !data.has || (day >= data.has[0] && day < data.has[1]);
  function filters(data, problem) {
    const flip = (set, id) => { if (!set.delete(id)) set.add(id); feed.redraw(); };
    const late = data.calendars.filter((c) => c.behind);
    return h("div", { class: "filters" },
      h("div", { class: "pills", role: "group", "aria-label": "Show" },
        h("button", { class: "pill", key: "all", "aria-pressed": String(!quiet.groups.size && !quiet.off.size), onclick: () => { showAll(); feed.redraw(); } }, "All"),
        data.groups.filter((g) => !g.past).map((g) => h("button", { class: "pill", key: `g${g.id}`, "aria-pressed": String(quiet.groups.has(g.id)), onclick: () => flip(quiet.groups, g.id) }, h("i", { class: "spot", style: { "--c": g.color } }), h("span", null, g.name))),
        data.calendars.length > 1 && h("button", { class: "pill", key: "each", "aria-expanded": String(each), onclick: () => { each = !each; feed.redraw(); } }, h("span", null, "Calendars"), icon("down"))),
      each && h("div", { class: "each" }, h("div", { class: "pills", role: "group", "aria-label": "Calendars" }, data.calendars.map((c) => h("button", { class: `pill${quiet.off.has(c.id) ? " off" : ""}`, key: `c${c.id}`, role: "switch", "aria-checked": String(!quiet.off.has(c.id)), onclick: () => flip(quiet.off, c.id) }, icon(quiet.off.has(c.id) ? "close" : "on"), !c.groups && h("i", { class: "spot", style: { "--c": data.groups.find((g) => g.id === c.group).color } }), h("span", null, c.name))))),
      problem && h("p", { class: "late", role: "status" }, icon("late"), h("span", null, "Can't load your calendars right now, so events may be missing. Trying again soon…")),
      late.length > 0 && h("p", { class: "late" }, icon("late"), h("span", null, late.map((c) => (c.behind === true ? `${c.name} can't be read yet.` : `${c.name} hasn't been updated since ${sinceText(c.behind, data.today)}.`)).join(" "))));
  }
  const sinceText = (text, today) => { const min = toMin(text), day = dayOf(min); return `${day === today ? "" : `${day === today - 1 ? "yesterday" : longDay(day, today)}, `}${words.time(min)}`; };
  const seen = (c) => (!quiet.groups.size || quiet.groups.has(c.group)) && !quiet.off.has(c.id);

  function drawMonth(data, plans) {
    const day = dayNow(data.today), me = monthNow(data.today), start = startOfWeek(firstOf(me), words.first);
    const marked = plans.filter((p) => !p.hours);
    const turn = (by) => { const to = firstOf({ y: me.y, m: me.m + by }); go({ month: monthOf(to) }); };
    const choosing = (d) => go({ day: d, month: monthOf(d).m === me.m ? at.month : null, plan: null });
    const cells = h("div", { class: "days7 cells" }, Array.from({ length: 42 }, (_, i) => {
      const d = start + i, here = marked.filter((p) => onDay(p, d)), groups = data.groups.filter((g) => here.some((p) => p.groups.includes(g)));
      return h("button", { class: [monthOf(d).m !== me.m && "other", d === data.today && "today", d === day && "chosen"].filter(Boolean).join(" "), key: `d${d}`, "aria-current": d === data.today ? "date" : null, "aria-pressed": String(d === day), "aria-label": `${longDay(d, data.today)}, ${here.length ? `${here.length} event${here.length > 1 ? "s" : ""}` : has(data, d) ? "no events" : "not loaded yet"}`, onclick: () => choosing(d) },
        h("span", { class: "n" }, String(new Date(d * 86_400_000).getUTCDate())), dots(groups.slice(0, 5)));
    }));
    cells.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], from = Number(e.target.dataset?.key?.slice(1));
      if (!by || !from) return;
      e.preventDefault();
      const to = [...cells.children].find((c) => c.dataset.key === `d${from + by}`);
      if (to) to.focus();
      else { turn(Math.sign(by)); [...body.querySelectorAll(".cells button")].find((c) => c.dataset.key === `d${from + by}`)?.focus(); }
    });
    const month = h("div", { class: "month" },
      h("div", { class: "nav" }, h("button", { class: "btn round", key: "before", "aria-label": "Month before", onclick: () => turn(-1) }, icon("back")), h("h2", { "aria-live": "polite" }, ["long", "short"].map((month) => h("span", { class: month === "long" ? "whole" : "brief" }, dated(firstOf(me), { month, year: "numeric" })))),
        h("button", { class: "btn round", key: "after", "aria-label": "Next month", onclick: () => turn(1) }, icon("next")), h("button", { class: "btn", key: "today", onclick: () => go({ day: null, month: null, plan: null }) }, "Today")),
      h("div", { class: "days7", "aria-hidden": "true" }, Array.from({ length: 7 }, (_, i) => h("span", null, dated(start + i, { weekday: "short" })))), cells);
    swipes(cells, turn);
    return month;
  }

  function drawDay(data, plans, problem) {
    const day = dayNow(data.today), mine = inOrder(plans, day), now = feed.now(), near = Math.abs(day - data.today) <= 1;
    // Its month isn't here yet when someone has moved on to another one.
    const [from, to] = range(data.today), away = day < from || day >= to;
    return h("section", { class: "plans" },
      h("header", null, h("h2", null, dayName(day, data.today), near && h("small", null, longDay(day, data.today))), h("button", { class: "btn", key: "columns", onclick: () => go({ mode: "columns", day }) }, "Show in calendar")),
      h("div", { class: "rows" }, away ? h("p", null, "Tap a day to see its events.") : mine.length ? mine.map((p) => {
        const open = at.plan === p.key;
        return h("div", { class: `plan${day === data.today && !p.allDay && p.to <= now && p.from < now ? " over" : ""}` },
          h("button", { key: `p${p.key}`, "aria-expanded": String(open), onclick: () => { at.plan = at.reveal = open ? null : p.key; at.sure = at.which = at.trouble = null; feed.redraw(); } }, h("span", { class: "t" }, words.on(p, day)), dots(p.groups), h("b", null, titleOf(p)), h("span", { class: "w" }, names(p.groups)), icon("down")),
          open && told(data, p, false));
      }) : h("p", null, has(data, day) ? "No events." : problem ? "Can't load this day's events." : "")));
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
    const strip = h("div", { class: "sides" }, columns.some((c) => c.plans.some((p) => whole(p) && onDay(p, day))) && h("div", { style: cols }, h("span", { class: "corner" }, "All day"), columns.map((c) => h("div", { class: "gday" }, inOrder(c.plans, day).filter(whole).map((p) => h("button", { class: "chip", key: `w${c.label}${p.key}`, style: { "--c": tint(p) }, onclick: () => show(real(p)) }, titleOf(p)))))));
    hours.addEventListener("scroll", () => { heads.scrollLeft = strip.scrollLeft = hours.scrollLeft; at.scroll = hours.scrollTop / hours.scrollHeight; });
    swipes(hours, move);
    const box = h("section", { class: "hours" },
      h("div", { class: "colhead" }, h("button", { class: "btn round", key: "before", "aria-label": "Day before", onclick: () => move(-1) }, icon("back")), h("h2", { "aria-live": "polite" }, longDay(day, data.today)), h("button", { class: "btn round", key: "after", "aria-label": "Next day", onclick: () => move(1) }, icon("next")),
        day !== data.today && h("button", { class: "btn wide", key: "today", onclick: () => go({ day: null, month: null }) }, "Today"), h("button", { class: "btn wide", key: "month", onclick: () => go({ mode: "month", day, month: null }) }, "Back to month")),
      heads, strip, groups.length ? hours : h("p", { class: "dim" }, "Nothing chosen above."),
      foot && h("div", { class: "foot" }, told(data, foot, true), h("button", { class: "btn round quiet", "aria-label": "Close", onclick: () => show(null) }, icon("close"))));
    queueMicrotask(() => {
      if (hours.scrollWidth > hours.clientWidth + 2) hours.style.touchAction = ""; // then sideways is for the columns that don't fit
      hours.scrollTop = hours.scrollHeight * (at.scroll ?? firstHour(columns, feed.now(), data.today) / 24);
    });
    return box;
  }

  function draw(data, problem) {
    const form = !!(at.writing && writing);
    title.replaceChildren(!form ? "Calendar" : writing.id ? "Change this event" : "Add an event");
    plus.hidden = again.hidden = form;
    gear.hidden = form || !maySetUp(frame);
    // What someone is typing in stays as it is, whatever happens to the wall.
    if (form) return void (body.querySelector("form") || drawForm());
    const say = emptyWords(data, problem, data?.groups.length, maySetUp(frame));
    if (say) {
      body.className = "";
      const none = data && !data.any, may = maySetUp(frame);
      return body.replaceChildren(h("div", { class: "empty" }, say[0] && h("b", null, say[0]), none ? [h("span", null, `${may ? "Add your Google calendars, or the private link of another one, like from Apple or Outlook." : "Someone who signs in can add your calendars."} Or start with an event of your own: press Add an event.`), may && h("button", { class: "btn", onclick: () => frame.openSetup() }, icon("add"), "Add a calendar")] : say[1] && h("span", null, say[1])));
    }
    // A day in another month than the answer we have: its plans are on their way.
    const plans = choose(data.plans, seen), scroll = body.querySelector(".rows")?.scrollTop ?? 0, low = body.querySelector(".foot")?.scrollTop ?? 0;
    body.className = `body${at.mode === "columns" ? " columns" : ""}`;
    if (foot) foot = plans.find((p) => p.key === foot.key) ?? null; // someone else may have changed it, or removed it
    if (at.mode === "columns") {
      body.replaceChildren(filters(data, problem), drawColumns(data, plans));
      if (foot) body.querySelector(".foot").scrollTop = low;
      return;
    }
    body.replaceChildren(h("div", { class: "left" }, filters(data, problem), drawMonth(data, plans)), drawDay(data, plans, problem));
    if (at.shown === at.day) body.querySelector(".rows").scrollTop = scroll;
    at.shown = at.day;
  }
  const feed = live(el, frame, { range, draw });
  if (writing && Date.now() - writing.at > DRAFT) writing = null;
  if (!writing) at.writing = false;
  if (at.writing) { draw(null, null); askGroups().catch(() => {}); }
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
