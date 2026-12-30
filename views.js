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
  const plans = said.plans.map((p) => { const cal = calendars.get(p.cal), c = p.group ? { ...cal, group: p.group } : cal; return { ...p, from: toMin(p.start), to: toMin(p.end), cals: [c], groups: [groups.get(c.group)], parts: [{ id: p.id, cal: p.cal, group: groups.get(c.group), change: !!c.change, repeats: !!p.repeats }], hours: !!c.hours, busy: !p.allDay && !p.free && !!c.counts && p.end > p.start, key: `${p.id}` }; });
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

/** Where a plan lives. On the full page also where it can be changed. */
function sourceOf(p, page) {
  const list = [...new Set(p.cals.filter((c) => !c.change).map((c) => c.name))], hours = p.cals.every((c) => c.hours);
  const linked = !list.length ? "" : hours && page ? "From your regular hours. Change them in the setup." : `From ${list.length > 1 ? "the calendars" : "the calendar"} ${list.join(", ")}.${page ? " It can only be changed there." : ""}`;
  return [names(p.groups) + ".", p.cals.some((c) => c.change) && "Kept on this frame.", linked].filter(Boolean).join(" ");
}
/** "Every week on Tue and Thu, until June 30". */
export function repeatText({ repeat, weekdays, until, start }, today) {
  if (!repeat) return "";
  const day = Date.parse(start.slice(0, 10)) / 86_400_000, days = (weekdays ?? []).map((d) => (d + 6) % 7).sort().map((d) => dated(4 + d, { weekday: weekdays.length > 1 ? "short" : "long" })); // day 4 was a Monday
  const on = days.length === 7 ? "" : days.length ? ` on ${days.slice(0, -1).join(", ")}${days.length > 1 ? " and " : ""}${days.at(-1)}` : repeat === "monthly" ? ` on day ${dated(day, { day: "numeric" })}` : repeat === "yearly" ? ` on ${dated(day, { month: "long", day: "numeric" })}` : "";
  return `${{ daily: "Every day", weekly: days.length === 7 ? "Every day" : "Every week", "every 2 weeks": "Every 2 weeks", monthly: "Every month", yearly: "Every year" }[repeat]}${on}${until ? `, until ${dated(Date.parse(until) / 86_400_000, { month: "long", day: "numeric", ...(Math.abs(Date.parse(until) / 86_400_000 - today) > 300 ? { year: "numeric" } : {}) })}` : ""}`;
}

/** Title, time, place, notes and where it's from. Place and notes are asked for when someone wants them. */
function detailsOf(frame, words, data, p, { heading = true, page = false, loaded } = {}) {
  const more = h("div", { class: "more" });
  const box = h("div", { class: "details" }, heading && h("h3", null, titleOf(p)), h("p", { class: "when" }, words.full(p, data.today)), more,
    h("p", { class: "whose" }, dots(p.groups), h("span", null, sourceOf(p, page))));
  if (p.more) {
    more.append(h("p", { class: "dim" }, "…"));
    frame.call(`plan?cal=${encodeURIComponent(p.cal)}&id=${encodeURIComponent(p.id)}`).then(
      ({ place, notes, plan }) => (more.replaceChildren(...[plan?.repeat && h("p", null, repeatText(plan, data.today)), place && h("p", null, place), notes && h("p", { class: "notes" }, notes)].filter(Boolean)), loaded?.()),
      () => more.replaceChildren(h("p", { class: "dim" }, "The rest can't be loaded right now.")));
  }
  return box;
}

/** What to say when there's nothing to draw, or null. */
function emptyWords(data, problem, shown) {
  if (!data) return problem ? ["Can't load your calendars", "Trying again soon…"] : [];
  if (!data.any) return ["No calendars yet", "Tap to add one"];
  if (data.loading && !data.plans.length) return ["Reading your calendars…"];
  if (!shown) return ["No calendars here", "Choose others in this tile's settings"];
  return null;
}
const emptyBox = (say, act) => h(act ? "button" : "div", { class: "empty", onclick: act }, say[0] && h("b", null, say[0]), say[1] && h("span", null, say[1]));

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
function hoursGrid({ columns, words, now, today, hourHeight, side, open, chosen }) {
  const grid = h("div", { class: "daygrid", style: { "--side": `${side}em`, height: `${24 * hourHeight}em`, "grid-template-columns": `${side}em repeat(${columns.length}, minmax(var(--least, 0), 1fr))` } });
  const at = (min) => `${(min / DAY) * 100}%`;
  for (let i = 1; i < 24; i++) grid.append(h("span", { class: "rule", style: { top: at(i * 60) } }), h("span", { class: "label", style: { top: at(i * 60) } }, words.hour(i)));
  grid.append(h("span"));
  for (const { day, plans, label } of columns) {
    const col = h("div", { class: "col", role: "group", "aria-label": label }), a = day * DAY, b = a + DAY;
    const timed = plans.filter((p) => !p.allDay && onDay(p, day) && !(p.from <= a && p.to >= b)).map((p) => ({ ...p, from: Math.max(a, p.from), to: Math.min(b, p.to), real: p }));
    const button = (p, props, ...inside) => h("button", { ...props, key: `${label}${p.key}`, "aria-pressed": chosen ? String(chosen === p.key) : null, "aria-label": `${titleOf(p)}, ${words.range(p.real.from, p.real.to)}`, onclick: () => open(p.real) }, inside);
    // Regular hours are behind the plans, so that a day at work still shows its meetings. Their title goes where there's none.
    const front = stretches(timed.filter((x) => !x.hours)), little = 75 / hourHeight;
    const clear = (p) => { let at = p.from; for (const f of front) { if (f.from - at >= little) break; at = Math.max(at, f.to, f.from + little); } return at + little <= p.to ? at - p.from : 0; };
    for (const p of timed.filter((x) => x.hours)) col.append(button(p, { class: "band", style: { "--one": p.groups[0].color, top: at(p.from - a), height: at(p.to - p.from), "padding-top": `${(clear(p) / 60) * hourHeight / 0.8 + 0.15}em` } }, titleOf(p)));
    for (const { plan: p, at: nth, of, to } of sideBySide(timed.filter((x) => !x.hours), (1.3 / hourHeight) * 60)) {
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

// ---- Compact: who's busy, and when -----------------------------------------------------------------------------------------

const COMPACT = `
  .compact { position: relative; height: 100%; padding: .5em .7em .4em; display: grid; grid-template-rows: minmax(0, 1fr) auto; overflow: hidden; }
  .days { min-height: 0; display: grid; grid-auto-rows: minmax(0, 1fr); gap: .3em; overflow: hidden auto; scrollbar-width: none; }
  .day { min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); }
  .title { justify-self: start; display: flex; align-items: baseline; gap: .5em; padding: .1em .2em; margin-left: -.2em; border-radius: .3em; line-height: 1.3; max-width: 100%; white-space: nowrap; overflow: hidden; }
  .title b { font: 700 1.1em/1.3 var(--font-display); } .title span { color: var(--dim); font-size: .85em; overflow: hidden; text-overflow: ellipsis; }
  .bars { min-height: 0; display: grid; grid-auto-rows: minmax(var(--row), 3.2em); align-content: start; gap: .2em; overflow: hidden auto; scrollbar-width: none; }
  .row { min-height: 0; display: grid; grid-template-columns: var(--who) minmax(0, 1fr); align-items: stretch; }
  .who { min-width: 0; display: flex; align-items: center; gap: .4em; padding-right: .5em; line-height: 1.12; }
  .who .ff-face { flex: none; font-size: .8em; }
  .who div { min-width: 0; display: flex; } .who b, .who small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .who b { font-weight: 600; } .who small { font-size: .8em; color: var(--dim); } .who small.on { color: var(--ink); }
  .wide .who div { gap: .5em; align-items: baseline; flex: 1; justify-content: space-between; } .narrow:not(.tight) .who div { flex-direction: column; }
  .narrow .who .ff-face { display: none; } .tight .who div { flex: 1; flex-direction: row; gap: .3em; align-items: baseline; justify-content: space-between; } .tight .who small { flex: none; }
  .low { grid-template-rows: minmax(0, 1fr); } .low .scale { position: absolute; top: .85em; left: .7em; right: .7em; } .low .title span { display: none; }
  .narrow .who { border-left: .22em solid var(--c); padding-left: .35em; margin-block: .15em; }
  .bar { position: relative; min-width: 0; border-radius: .35em; background: color-mix(in srgb, var(--line) 42%, transparent); overflow: hidden; cursor: pointer; }
  .bar .line { position: absolute; top: 0; bottom: 0; border-left: 1px solid var(--line); pointer-events: none; }
  .chunk { position: absolute; top: 0; bottom: 0; min-width: .3em; background: var(--c); color: #fff; border-radius: .3em; overflow: hidden; padding: 0 .4em; font-size: .85em; line-height: 1.15; text-align: left; white-space: nowrap; text-overflow: ellipsis; box-shadow: 0 0 0 1px color-mix(in srgb, #fff 40%, transparent); }
  .chunk.usual { background: color-mix(in srgb, var(--c) 26%, transparent); color: var(--ink); box-shadow: none; }
  .chunk.little { padding: 0; }
  .chunk:focus-visible { outline-offset: -.16em; outline-color: currentColor; }
  .bar .nowline { border-top: 0; height: auto; top: 0; bottom: 0; border-left: .14em solid var(--danger); } 
  .past { position: absolute; inset: 0 auto 0 0; background: color-mix(in srgb, var(--card) 45%, transparent); pointer-events: none; }
  .scale { position: relative; height: 1.15em; margin-left: var(--who); color: var(--dim); font-size: 1em; }
  .scale span { position: absolute; top: .1em; font-size: .75em; transform: translateX(-50%); white-space: nowrap; }
  .tell { position: absolute; z-index: 3; left: var(--who); right: 0; margin: 0 .7em; padding: .4em .7em; border-radius: .4em; background: var(--accent); color: var(--on-accent); line-height: 1.3; display: grid; gap: .1em; box-shadow: 0 .2em .7em rgb(0 0 0 / .3); pointer-events: none; }
  .tell p { display: flex; gap: .6em; justify-content: space-between; } .tell b { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tell span { flex: none; }
  .narrow .tell { left: 0; }
  @media (prefers-reduced-motion: no-preference) { .tell { animation: in .15s ease-out; } @keyframes in { from { opacity: 0; translate: 0 -.2em; } } }
  @media (pointer: coarse) { .compact { font-size: max(1em, 13px); } .title { min-height: 32px; align-items: center; } .bars { grid-auto-rows: minmax(max(var(--row), 32px), 3.2em); } }
`;

function mountCompact(el, frame) {
  const words = wordsFor(frame.settings), wanted = new Set((frame.settings.groups ?? []).map((g) => g.value));
  const root = h("div", { class: "compact" });
  el.replaceChildren(h("style", null, BASE + COMPACT), root);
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
    const a = row.getBoundingClientRect(), all = root.getBoundingClientRect(), tall = telling.offsetHeight, below = a.bottom - all.top + 2;
    telling.style.top = `${below + tall <= all.height ? below : Math.max(2, a.top - all.top - tall - 2)}px`;
    hush = setTimeout(() => { telling?.remove(); telling = null; feed.redraw(); }, 8_000);
  }

  function draw(data, problem) {
    if (telling) return; // it's for a few seconds, and then everything is drawn again
    const groups = data ? data.groups.filter((g) => (wanted.size ? wanted.has(g.id) : !g.past)) : [];
    const say = emptyWords(data, problem, groups.length);
    if (say) return root.replaceChildren(emptyBox(say, () => (data && !data.any ? frame.openSetup() : frame.openFull())));
    const em = parseFloat(getComputedStyle(root).fontSize) || 16, wide = root.clientWidth / em, tall = root.clientHeight / em - 0.9;
    const narrow = wide < 28, side = narrow ? 7.4 : wide < 34 ? 11.5 : 13.5, low = tall < 7;
    // Two lines next to a bar when they fit, or else a name and one word.
    const roomy = tall - 1.5 - (low ? 0 : 1.2) >= groups.length * 2.3, row = narrow && roomy ? 2.1 : 1.3;
    root.className = `compact ${narrow ? "narrow" : "wide"}${narrow && !roomy ? " tight" : ""}${low ? " low" : ""}`;
    root.style.setProperty("--who", `${side}em`);
    root.style.setProperty("--row", `${row}em`);
    const now = feed.now(), two = 2 * (1.6 + groups.length * (row + (narrow ? 0.2 : 0.35))) + 1.5 <= tall;
    const days = two ? [data.today, data.today + 1] : [data.today];

    const busy = (g, day) => data.plans.filter((p) => p.busy && p.groups[0].id === g.id && onDay(p, day)).map((p) => ({ ...p, a: Math.max(0, p.from - day * DAY), b: Math.min(DAY, p.to - day * DAY) }));
    let from = 7 * 60, to = 22 * 60;
    for (const day of days) for (const g of groups) for (const p of busy(g, day)) { from = Math.min(from, p.a); to = Math.max(to, p.b); }
    from = Math.floor(Math.min(from, now % DAY) / 60) * 60;
    to = Math.ceil(Math.max(to, (now % DAY) + 1) / 60) * 60;
    const x = (min) => ((min - from) / (to - from)) * 100, barWide = wide - 1.4 - side;
    const step = [1, 2, 3, 4, 6].find((s) => (barWide / ((to - from) / 60)) * s > 3) ?? 6, marks = [];
    for (let m = Math.ceil(from / 60 / step) * step; m * 60 < to; m += step) if (x(m * 60) > 2 && x(m * 60) < 97) marks.push(m);

    const drawBar = (g, day) => {
      const mine = busy(g, day), first = day * DAY;
      const bar = h("div", { class: "bar", style: { "--c": g.color } }, marks.map((m) => h("span", { class: "line", style: { left: `${x(m * 60)}%` } })));
      const about = (list) => list.slice(0, 4).map((p) => h("p", null, h("b", null, titleOf(p)), h("span", null, words.on(p, day)))).concat(list.length > 4 ? [h("p", null, `and ${list.length - 4} more`)] : [], [h("p", null, h("span", null, g.name))]);
      const join = (list) => stretches(list.map((p) => ({ ...p, from: p.a, to: p.b, real: p }))).map((s) => ({ a: s.from, b: s.to, plans: s.plans.map((p) => p.real) }));
      const chunk = (s, usual) => {
        const across = ((s.b - s.a) / (to - from)) * barWide, title = s.plans.map(titleOf).filter((t, i, all) => all.indexOf(t) === i).join(", ");
        // The title of regular hours goes where no plan is in front of it.
        let clear = 0, room = across;
        if (usual) {
          const front = join(mine.filter((p) => !p.hours && p.a < s.b && p.b > s.a)), em1 = barWide / (to - from);
          const gaps = [...front, { a: s.b }].map((f, i) => ({ from: i ? front[i - 1].b : s.a, to: f.a })).map((g) => ({ at: (g.from - s.a) * em1, room: (g.to - g.from) * em1 }));
          ({ at: clear, room } = gaps.find((g) => g.room > 3.2) ?? { at: 0, room: 0 });
        }
        const over = usual ? s.plans : [...s.plans, ...mine.filter((p) => p.hours && p.a < s.b && p.b > s.a)];
        return h("button", { class: `chunk${usual ? " usual" : ""}${across < 2.2 ? " little" : ""}`, key: `${day}${s.plans[0].key}`, style: { left: `${x(s.a)}%`, width: `calc(${((s.b - s.a) / (to - from)) * 100}% - 1px)` }, "aria-label": `${title}, ${words.range(first + s.a, first + s.b)}`, onclick: (e) => { e.stopPropagation(); tell(bar, about(over)); } }, room >= 2.2 && (usual ? h("span", { style: { display: "block", "margin-left": `${clear / 0.85}em`, "max-width": `${room / 0.85 - 0.9}em`, overflow: "hidden", "text-overflow": "ellipsis" } }, title) : title));
      };
      bar.append(...join(mine.filter((p) => p.hours)).map((s) => chunk(s, true)), ...join(mine.filter((p) => !p.hours)).map((s) => chunk(s, false)));
      if (day === data.today) bar.append(h("span", { class: "nowline", style: { left: `${x(now % DAY)}%` } }));
      bar.addEventListener("click", (e) => {
        const box = bar.getBoundingClientRect(), at = from + ((e.clientX - box.left) / box.width) * (to - from);
        const before = Math.max(0, ...mine.filter((p) => p.b <= at).map((p) => p.b)), after = Math.min(DAY, ...mine.filter((p) => p.a > at).map((p) => p.a));
        const span = !before && after === DAY ? "all day" : after === DAY ? `from ${words.time(before)} on` : !before ? `until ${words.time(after)}` : `from ${words.range(before, after)}`;
        tell(bar, h("p", null, g.id === "everyone" ? `Nothing for everyone ${span}` : `${g.name} is free ${span}`));
      });
      return { bar, mine };
    };
    const place = root.querySelector(".bars")?.scrollTop ?? 0;
    const scale = h("div", { class: "scale", "aria-hidden": "true" }, marks.map((m) => h("span", { style: { left: `${x(m * 60)}%` } }, words.hour(m))));
    root.replaceChildren(h("div", { class: "days" }, days.map((day) => h("section", { class: "day" },
      h("button", { class: "title", key: `title${day}`, onclick: () => frame.openFull({ day: dayText(day) }) }, h("b", null, dayName(day, data.today)), h("span", null, longDay(day, data.today))),
      h("div", { class: "bars" }, groups.map((g) => {
        const { bar, mine } = drawBar(g, day);
        const start = Math.min(...mine.map((p) => p.a)), text = day === data.today ? status(g, data.plans.filter((p) => p.busy && p.groups[0].id === g.id), now, (day + 1) * DAY) : !mine.length ? (g.id === "everyone" ? "Nothing" : "Free") : start ? `Busy from ${words.time(start)}` : "Busy early";
        return h("div", { class: "row" }, h("div", { class: "who", style: { "--c": g.color } }, who(frame, g), h("div", null, h("b", null, g.name), h("small", { class: text.startsWith("Busy") ? "on" : "" }, narrow && !roomy ? /^(Free|Busy)?/.exec(text)[0] : text))), bar);
      }))))), scale);
    const bars = root.querySelector(".bars");
    if (bars) bars.scrollTop = place;
  }
  const feed = live(el, frame, { range: (today) => [today, today + 2], busy: true, draw });
  void feed.load();
  return () => { clearTimeout(hush); feed.done(); };
}

// ---- Standard: a month, a few days, or a list -------------------------------------------------------------------------------

const STANDARD = `
  .standard { position: relative; height: 100%; padding: .55em .6em .5em; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: .3em; }
  .standard > header { display: flex; align-items: baseline; gap: .5em; min-width: 0; }
  .big { font: 700 1.25em/1.3 var(--font-display); padding: 0 .2em; border-radius: .3em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .close { flex: none; width: 2em; height: 2em; display: grid; place-content: center; border-radius: 50%; background: var(--field); }
  .aside { min-height: 0; overflow: auto; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5em; align-items: start; padding: .2em; }
  .weeks { min-height: 0; display: grid; grid-template-rows: auto; grid-auto-rows: minmax(0, 1fr); }
  .names { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); color: var(--dim); font-size: .8em; line-height: 1.5; text-align: center; }
  .week { position: relative; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); border-top: 1px solid var(--line); }
  .cell { min-width: 0; min-height: 0; display: flex; flex-direction: column; align-items: center; gap: .1em; padding-top: .12em; border-radius: .3em; }
  .cell + .cell { border-left: 1px solid color-mix(in srgb, var(--line) 60%, transparent); border-radius: 0; }
  .cell .n { min-width: 1.65em; height: 1.65em; line-height: 1.65em; border-radius: 1em; text-align: center; font-size: .85em; }
  .cell.other { color: var(--dim); } .cell.other .n, .cell.other .dots { opacity: .7; }
  .cell.today .n { background: var(--accent); color: var(--on-accent); font-weight: 700; opacity: 1; }
  .cell .plus { margin-top: auto; font-size: .7em; line-height: 1.35; color: var(--dim); }
  .cell .dots { justify-content: center; max-width: 100%; }
  .tight .cell { padding: 0; gap: 0; justify-content: center; } .tight .cell .n { font-size: .78em; min-width: 1.5em; height: 1.18em; line-height: 1.18em; } .tight .cell .dots { font-size: .55em; }
  .lanes { position: absolute; inset: 1.6em 0 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-auto-rows: 1.32em; row-gap: .08em; pointer-events: none; align-content: start; }
  .lanes button { pointer-events: auto; margin: 0 2px; align-self: stretch; }
  .lanes .timed { background: none; color: var(--ink); padding: 0 .15em; display: flex; gap: .3em; align-items: center; } .lanes .timed span:last-child { overflow: hidden; text-overflow: ellipsis; }
  .lanes .timed .t { color: var(--dim); flex: none; }
  .some { min-height: 0; display: grid; grid-template-rows: auto auto minmax(0, 1fr); }
  .heads, .whole { display: grid; } .heads button { text-align: center; line-height: 1.2; padding: .1em 0 .25em; border-radius: .3em; min-width: 0; }
  .heads small { display: block; font-size: .75em; color: var(--dim); } .heads b { display: inline-block; min-width: 1.7em; line-height: 1.6; border-radius: 1em; font-weight: 600; } .heads .today b { background: var(--accent); color: var(--on-accent); }
  .whole { border-bottom: 1px solid var(--line); padding-bottom: .15em; row-gap: .1em; max-height: 6em; overflow: hidden auto; scrollbar-width: none; } .whole .chip { margin: 0 2px; }
  .list { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; display: block; }
  .list h2 { margin-top: .5em; } .list section:first-child h2 { margin-top: 0; } .list h2 button { font: 700 1.02em/1.4 var(--font-display); padding: 0 .2em; border-radius: .3em; }
  .item { width: 100%; display: grid; grid-template-columns: minmax(0, 7.4em) auto minmax(0, 1fr); gap: .5em; align-items: baseline; padding: .2em; border-radius: .3em; line-height: 1.3; }
  .item .t { color: var(--dim); font-size: .9em; } .item b { font-weight: 600; overflow-wrap: anywhere; } .item .w { color: var(--dim); font-size: .85em; }
  .slim .item { grid-template-columns: auto minmax(0, 1fr); } .slim .item { row-gap: 0; align-content: center; } .slim .item .t { grid-column: 2; grid-row: 2; } .slim .item .w { display: none; }
  .some .band { background: color-mix(in srgb, var(--one) 11%, transparent); } .some .block { font-size: .78em; }
  @media (pointer: coarse) { .standard { font-size: max(1em, 13px); } .item, .close, .big, .heads button { min-height: 32px; } .close { min-width: 32px; } }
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

function mountStandard(el, frame) {
  const words = wordsFor(frame.settings), wanted = new Set((frame.settings.groups ?? []).map((g) => g.value)), look = frame.settings.look ?? "month";
  const root = h("div", { class: "standard" });
  el.replaceChildren(h("style", null, BASE + STANDARD), root);
  const across = Math.max(1, Math.min(7, Math.floor((frame.cols * 3.33 - 3.5) / 6.6)));
  let details = null, away = null, scrolled = false;

  const range = (today) => {
    if (look === "days") return [today, today + across];
    if (look === "list") return [today, today + 22];
    const start = startOfWeek(firstOf(monthOf(today)), words.first);
    return [start, start + 42];
  };
  const page = (day) => frame.openFull({ day: dayText(day) });
  const show = (p) => {
    clearTimeout(away);
    details = p;
    away = setTimeout(() => show(null), 45_000);
    feed.redraw();
    root.querySelector(p ? ".close" : ".big")?.focus({ preventScroll: true });
  };

  function month(data, plans) {
    const em = parseFloat(getComputedStyle(root).fontSize) || 16, wide = root.clientWidth / em / 7;
    const me = monthOf(data.today), start = startOfWeek(firstOf(me), words.first), end = firstOf({ y: me.y, m: me.m + 1 }), weeks = Math.ceil((end - start) / 7);
    const tall = (root.clientHeight / em - 4) / weeks, room = Math.floor((tall - 1.6) / 1.4), titles = wide > 4 && room > 1;
    const named = plans.filter((p) => !p.hours);
    return [h("header", null, h("button", { class: "big", onclick: () => frame.openFull() }, dated(data.today, { month: "long", year: "numeric" }))),
      h("div", { class: `weeks${tall < 2.5 ? " tight" : ""}`, style: tall < 1.7 ? { "font-size": `${Math.max(0.6, tall / 1.7)}em` } : {} }, h("div", { class: "names", "aria-hidden": "true" }, Array.from({ length: 7 }, (_, i) => h("span", null, dated(start + i, { weekday: wide > 3.4 ? "short" : "narrow" })))),
        Array.from({ length: weeks }, (_, w) => {
          const first = start + w * 7, lanes = titles ? lanesOf(named, first) : [];
          // The last line is for "+2", but only where there's more than fits.
          const deepest = (d) => Math.max(-1, ...lanes.filter((l) => l.from <= d && l.to > d).map((l) => l.lane));
          const full = Array.from({ length: 7 }, (_, d) => deepest(d) >= room);
          const fits = (l) => l.lane < room - 1 || (l.lane === room - 1 && !full.slice(l.from, l.to).some(Boolean));
          return h("div", { class: "week" }, Array.from({ length: 7 }, (_, d) => {
            const day = first + d, here = inOrder(named, day), missing = titles ? lanes.filter((l) => l.from <= d && l.to > d && !fits(l)).length : 0;
            const groups = [...new Set(here.flatMap((p) => p.groups))];
            return h("button", { class: `cell${monthOf(day).m !== me.m ? " other" : ""}${day === data.today ? " today" : ""}`, key: `d${day}`, "aria-label": `${longDay(day, data.today)}, ${here.length ? `${here.length} plan${here.length > 1 ? "s" : ""}` : "nothing planned"}`, onclick: () => page(day) },
              h("span", { class: "n" }, String(new Date(day * 86_400_000).getUTCDate())), !titles && groups.length > 0 && dots(groups.slice(0, Math.max(2, Math.min(4, Math.floor(wide / 0.8))))), missing > 0 && h("span", { class: "plus" }, `+${missing}`));
          }), titles && h("div", { class: "lanes" }, lanes.filter(fits).map(({ plan: p, lane, from, to }) => {
            const bar = p.allDay || to - from > 1;
            return h("button", { class: `chip${bar ? "" : " timed"}`, key: `${w}${p.key}`, style: { "--c": tint(p), "grid-area": `${lane + 1} / ${from + 1} / auto / ${to + 1}` }, "aria-label": `${titleOf(p)}, ${words.full(p, data.today)}`, onclick: () => show(p) },
              bar ? titleOf(p) : [dots(p.groups), wide > 7.5 && h("span", { class: "t" }, words.time(p.from)), h("span", null, titleOf(p))]);
          })));
        }))];
  }

  function days(data, plans) {
    const list = Array.from({ length: across }, (_, i) => data.today + i), side = 2.9, columns = list.map((day) => ({ day, plans, label: longDay(day, data.today) }));
    const cols = { "grid-template-columns": `${side}em repeat(${across}, minmax(0, 1fr))` };
    const whole = plans.filter((p) => !p.hours && (p.allDay || p.to - p.from >= DAY));
    const strip = h("div", { class: "whole", style: cols }, lanesOf(whole, data.today).filter((l) => l.from < across).map(({ plan: p, lane, from, to }) => h("button", { class: "chip", key: `w${p.key}`, style: { "--c": tint(p), "grid-area": `${lane + 1} / ${from + 2} / auto / ${Math.min(to, across) + 2}` }, onclick: () => show(p) }, titleOf(p))));
    const box = h("div", { class: "hoursbox" }, hoursGrid({ columns, words, now: feed.now(), today: data.today, hourHeight: 2.6, side, open: show }));
    return [h("header", null, h("button", { class: "big", onclick: () => frame.openFull() }, dated(data.today, { month: "long", year: "numeric" }))),
      h("div", { class: "some" }, h("div", { class: "heads", style: cols }, h("span"), list.map((day) => h("button", { class: day === data.today ? "today" : "", key: `h${day}`, "aria-label": longDay(day, data.today), onclick: () => page(day) }, h("small", null, dated(day, { weekday: "short" })), h("b", null, String(new Date(day * 86_400_000).getUTCDate()))))),
        strip.childElementCount ? strip : h("span"), box)];
  }

  function list(data, plans) {
    const slim = root.clientWidth / (parseFloat(getComputedStyle(root).fontSize) || 16) < 24, now = feed.now(), out = [];
    for (let day = data.today; day < data.today + 22; day++) {
      const mine = inOrder(plans, day).filter((p) => (!p.hours || day === data.today) && (day > data.today || p.allDay || p.to > now || p.from >= now));
      if (!mine.length && day !== data.today) continue;
      out.push(h("section", null, h("h2", null, h("button", { key: `h${day}`, onclick: () => page(day) }, dayName(day, data.today))),
        mine.length ? mine.map((p) => h("button", { class: "item", key: `${day}${p.key}`, onclick: () => show(p) }, slim ? [dots(p.groups), h("b", null, titleOf(p)), h("span", { class: "t" }, words.on(p, day))] : [h("span", { class: "t" }, words.on(p, day)), dots(p.groups), h("span", null, h("b", null, titleOf(p)), " ", h("span", { class: "w" }, names(p.groups)))])) : h("p", { class: "item dim" }, "Nothing more today.")));
    }
    return [h("header", null, h("button", { class: "big", onclick: () => frame.openFull() }, "Coming up")), h("div", { class: `list${slim ? " slim" : ""}` }, out)];
  }

  function draw(data, problem) {
    const groups = data ? data.groups.filter((g) => (wanted.size ? wanted.has(g.id) : !g.past)) : [], say = emptyWords(data, problem, groups.length);
    if (say) return root.replaceChildren(h("span"), emptyBox(say, () => (data && !data.any ? frame.openSetup() : frame.openFull())));
    if (details) return root.replaceChildren(h("span"), h("div", { class: "aside" }, detailsOf(frame, words, data, details), h("button", { class: "close", "aria-label": "Close", onclick: () => show(null) }, icon("close"))));
    const before = root.querySelector(".hoursbox, .list"), at = before?.scrollTop ?? 0;
    const plans = choose(data.plans, (c) => !wanted.size || wanted.has(c.group));
    root.replaceChildren(...(look === "days" ? days : look === "list" ? list : month)(data, plans));
    const box = root.querySelector(".hoursbox, .list");
    if (!box) return;
    if (before) box.scrollTop = at;
    else if (look === "days") box.scrollTop = (box.scrollHeight / 24) * (scrolled === false ? firstHour([{ day: data.today, plans }], feed.now(), data.today) : scrolled);
    if (look === "days") box.onscroll = () => { scrolled = (box.scrollTop / box.scrollHeight) * 24; };
  }
  // Someone reading the details keeps them while the wall goes on.
  const feed = live(el, frame, { range, draw: (data, problem) => { if (details && root.querySelector(".aside")) { if (root.shown === details) return; } root.shown = details; draw(data, problem); } });
  void feed.load();
  return () => { clearTimeout(away); feed.done(); };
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
  .page { height: 100%; padding: .4em .5em .5em; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: .5em; container-type: size; }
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
  .nav h2 { flex: 1; min-width: 0; text-align: center; font: 700 1.3em/1.2 var(--font-display); overflow-wrap: break-word; }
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
    .top .add { padding: 0; } .top .add span { display: none; }
    .cells { grid-auto-rows: 2.75em; } .plan > button { grid-template-columns: 1.7em minmax(0, 1fr) auto; gap: 0 .4em; } .plan .t { grid-column: 2; grid-row: 2; font-size: .9em; } .plan .dots { grid-column: 1; grid-row: 1; } .plan b { grid-column: 2; grid-row: 1; } .plan .w { display: none; } .plan svg { grid-column: 3; grid-row: 1; } .plan .details { padding-left: 2.3em; }
    .hours { --least: 4.7em; } .plans h2 small { display: none; } .gname .ff-face { display: none; } .pills { flex-wrap: nowrap; overflow: auto; scrollbar-width: none; margin-right: -.5em; } .each .pills { flex-wrap: wrap; }
    .colhead h2 { order: -1; flex-basis: 100%; }  .colhead .wide { margin-left: auto; }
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
  let each = false, foot = null, turning = false, gone = false, calmer = null, groups = null;

  const body = h("div", { class: "body" });
  const again = h("button", { class: "btn round", "aria-label": "Read the calendars again", title: "Read the calendars again", onclick: refresh }, icon("refresh"));
  const gear = h("button", { class: "btn round", "aria-label": "Set up calendars", title: "Set up calendars", onclick: () => frame.openSetup() }, icon("setup"));
  const plus = h("button", { class: "btn add", "aria-label": "Add a plan", onclick: () => write() }, icon("add"), h("span", null, "Add a plan")), title = h("h1", null, "Calendar");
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
    at.sure = at.trouble = null;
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

  /** Opens the form: for a new plan on the day that's chosen, or for one that's there. What was half written comes back. */
  function write(plan = null, cal = null) {
    if (frame.example) return;
    if (!writing || writing.id !== plan?.id || Date.now() - writing.at > DRAFT || !writing.touched) {
      const day = plan ? null : dayText(dayNow(feed.data?.today ?? 0)), only = quiet.groups.size === 1 ? [...quiet.groups][0] : null;
      const [fromDay, from] = (plan?.start ?? day).split("T"), [toDay, to] = (plan?.end ?? day).split("T");
      // A new one is at the next whole hour, today, or else in the morning.
      const next = Math.floor((feed.now() % DAY) / 60) + 1, hour = !plan && dayNow(feed.data.today) === feed.data.today && next < 23 ? next : 9, clock = (n) => `${String(n).padStart(2, "0")}:00`;
      writing = {
        at: Date.now(), touched: false, id: plan?.id, cal, near: plan?.day ?? null, title: plan?.title ?? "", group: plan?.group ?? only, whole: !!plan && !from,
        fromDay, from: from ?? clock(hour), toDay, to: to ?? clock(hour + 1), repeat: plan?.repeat ?? "never", weekdays: plan?.weekdays ?? [], until: plan?.until ?? "", place: plan?.place ?? "", notes: plan?.notes ?? "",
      };
      writing.was = asked(writing);
    }
    at.writing = true;
    body.replaceChildren();
    feed.redraw();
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
    const w = writing, now = asked(w), bad = (text) => complain(w, text);
    if (saving) return;
    if (!now.title) return bad("Give it a title.");
    if (!now.group) return bad("Choose who or what it's for.");
    if (!w.fromDay || !w.toDay || (!w.whole && (!w.from || !w.to))) return bad("Fill in when it starts and ends.");
    let ask = now;
    if (w.id) {
      // Only what's different, so that two people who change other things about it don't undo each other. When it is goes together.
      const other = (f) => String(now[f]) !== String(w.was[f]), when = WHEN.some(other);
      ask = Object.fromEntries(Object.entries(now).filter(([f]) => (WHEN.includes(f) ? when : other(f))));
      if (!Object.keys(ask).length) return leave(true);
      Object.assign(ask, { id: w.id, near: w.near });
    }
    saving = true;
    drawForm();
    let said, trouble = null;
    try { said = await frame.call(w.id ? "change-plan" : "add-plan", { ...ask, cal: w.cal ?? undefined }); } catch (e) { trouble = e.message || "It couldn't be saved. Try again."; }
    saving = false;
    // Whoever pressed Cancel meanwhile has moved on. And this page may be gone: then another one may be here.
    const mine = writing === w;
    if (mine && trouble === null) writing = null;
    if (mine && trouble !== null) complain(w, trouble);
    if (mine && trouble === null) (gone ? pageNow : { saved })?.saved(said.plan); else (gone ? pageNow : { redraw: () => { if (at.writing) drawForm(); } })?.redraw();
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
    calmer = setTimeout(() => { if (w.bad === text) complain(w, ""); }, 12_000);
  }

  function drawForm() {
    const w = writing, active = body.getRootNode().activeElement, before = active?.id || w.focus, key = active?.dataset?.key, scroll = [".form", ".fields"].map((c) => body.querySelector(c)?.scrollTop ?? 0);
    if (w.bad && w.badAt && Date.now() - w.badAt > 12_000) w.bad = "";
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
        w.repeat === "monthly" && date > 28 && h("p", { class: "dim" }, "In a shorter month, it's on the last day."), w.repeat === "yearly" && leap && h("p", { class: "dim" }, "In other years, it's on February 28."),
        field("until", "Until (optional)", input("until", "date", null, w.until, (until) => keep({ until }))),
      ].filter(Boolean)));
      if (focused) [...often.querySelectorAll("[data-key]")].find((e) => e.dataset.key === focused)?.focus({ preventScroll: true });
    }
    again();

    const form = h("form", { class: "body form", onsubmit: (e) => e.preventDefault() }, h("div", { class: "fields" },
      h("div", { class: "what" }, w.id && w.was.repeat !== "never" && h("p", null, "This plan repeats, so all of its days change."), line("title", "What is it?", 120, { enterkeyhint: "done" }),
        h("fieldset", { class: "field" }, h("legend", null, "Who or what is it for?"), pills((groups ?? feed.data?.groups ?? []).map((g) => h("button", { class: "pill", type: "button", key: g.id, "aria-pressed": String(w.group === g.id), onclick: () => change({ group: g.id }) }, h("i", { class: "spot", style: { "--c": g.color } }), h("span", null, g.name)))))),
      h("div", { class: "when" }, h("label", { class: "check" }, h("input", { id: "whole", type: "checkbox", checked: w.whole, onchange: (e) => change({ whole: e.target.checked, ...(e.target.checked || minOf(w.toDay, w.to) >= minOf(w.fromDay, w.from) ? {} : { toDay: w.fromDay }) }) }), h("b", null, "All day")),
        field("from-day", w.whole ? "First day" : "Starts", h("div", { class: "times" }, input("from-day", "date", null, w.fromDay, (fromDay) => starts({ fromDay })), !w.whole && input("from-time", "time", "Starts at", w.from, (from) => starts({ from })))),
        field("to-day", w.whole ? "Last day" : "Ends", h("div", { class: "times" }, input("to-day", "date", null, w.toDay, (toDay) => keep({ toDay })), !w.whole && input("to-time", "time", "Ends at", w.to, (to) => keep({ to })))),
        field("repeat", "Repeats", h("div", { class: "choose" }, h("select", { id: "repeat", onchange: (e) => change({ repeat: e.target.value }) }, REPEATS.map(([value, label]) => h("option", { value, selected: w.repeat === value }, label))), icon("down"))), often),
      h("div", { class: "rest" }, line("place", "Place (optional)", 200), field("notes", "Notes (optional)", h("textarea", { id: "notes", rows: "3", maxlength: "1000", oninput: (e) => keep({ notes: e.target.value }) }, w.notes)))),
    h("div", { class: "end" }, h("p", { class: "bad", id: "bad", role: "alert" }, w.bad ?? ""),       h("div", { class: "acts" }, h("button", { class: "btn main", type: "button", disabled: saving, onclick: save }, saving ? "One moment…" : "Save"), h("button", { class: "btn", type: "button", onclick: () => leave(true) }, "Cancel"), !w.id && h("p", { class: "dim" }, "It's kept on this frame, and doesn't go to anyone's Google or Apple calendar."))));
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
    // Who a plan can be for is more than who has any now.
    if (!groups) frame.call("for").then((all) => { groups = all; if (!gone && writing === w && at.writing) { if (all.length === 1) w.group ??= all[0].id; drawForm(); } }, () => {});
  }

  /** A plan's details, with Change and Remove for what's kept here. The same plan of two people is one line, and two plans. */
  function told(data, p, heading) {
    // Someone who opens the last plan on the screen should see all of it, buttons too.
    const reveal = () => { if (at.reveal === p.key) (box.closest?.(".plan") ?? box).scrollIntoView({ block: "nearest" }); };
    const box = detailsOf(frame, words, data, p, { heading, page: true, loaded: () => { reveal(); at.reveal = null; } }), mine = p.parts.filter((x) => x.change);
    setTimeout(reveal);
    if (!mine.length || frame.example) return box;
    const sure = mine.find((x) => x.id === at.sure);
    const remove = async (part, all) => {
      try { await frame.call("remove-plan", { cal: part.cal, id: part.id, all }); at.sure = at.trouble = null; if (all || !part.repeats) at.plan = null; } catch (e) {
        const text = at.trouble = e.message || "It couldn't be removed. Try again.";
        setTimeout(() => { if (at.trouble === text) { at.trouble = null; feed.redraw(); } }, 12_000);
      }
      void feed.load();
      feed.redraw();
    };
    const change = async (part) => {
      try {
        const { plan } = await frame.call(`plan?cal=${encodeURIComponent(part.cal)}&id=${encodeURIComponent(part.id)}`);
        if (gone) return;
        if (plan) return write(plan, part.cal);
        at.trouble = "Someone has removed this plan.";
      } catch (e) { at.trouble = e.message; }
      void feed.load();
      feed.redraw();
    };
    box.append(h("div", { class: "change" }, at.trouble && h("p", { class: "bad", role: "alert" }, at.trouble),
      sure ? [h("p", null, sure.repeats ? "Remove only this day, or all of them?" : `Remove it${mine.length > 1 ? ` for ${sure.group.name}` : ""}?`), h("div", { class: "acts" }, sure.repeats && h("button", { class: "btn danger", key: "day", onclick: () => remove(sure, false) }, "Only this day"), h("button", { class: "btn danger", key: "all", onclick: () => remove(sure, true) }, sure.repeats ? "All of them" : "Remove"), h("button", { class: "btn", key: "keep", onclick: () => { at.sure = null; feed.redraw(); } }, "Keep it"))]
        : mine.map((part) => h("div", { class: "acts" }, mine.length > 1 && h("span", null, dots([part.group]), part.group.name), h("button", { class: "btn", key: `change${part.id}`, onclick: () => change(part) }, "Change"), h("button", { class: "btn", key: `remove${part.id}`, onclick: () => { at.sure = part.id; at.reveal = p.key; feed.redraw(); } }, "Remove")))));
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
      problem && h("p", { class: "late", role: "status" }, icon("late"), h("span", null, "Can't load your calendars right now, so plans may be missing. Trying again soon…")),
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
      return h("button", { class: [monthOf(d).m !== me.m && "other", d === data.today && "today", d === day && "chosen"].filter(Boolean).join(" "), key: `d${d}`, "aria-current": d === data.today ? "date" : null, "aria-pressed": String(d === day), "aria-label": `${longDay(d, data.today)}, ${here.length ? `${here.length} plan${here.length > 1 ? "s" : ""}` : has(data, d) ? "nothing planned" : "not loaded yet"}`, onclick: () => choosing(d) },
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
      h("div", { class: "nav" }, h("button", { class: "btn round", key: "before", "aria-label": "Month before", onclick: () => turn(-1) }, icon("back")), h("h2", { "aria-live": "polite" }, dated(firstOf(me), { month: "long", year: "numeric" })),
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
      h("div", { class: "rows" }, away ? h("p", null, "Tap a day to see its plans.") : mine.length ? mine.map((p) => {
        const open = at.plan === p.key;
        return h("div", { class: `plan${day === data.today && !p.allDay && p.to <= now && p.from < now ? " over" : ""}` },
          h("button", { key: `p${p.key}`, "aria-expanded": String(open), onclick: () => { at.plan = at.reveal = open ? null : p.key; at.sure = at.trouble = null; feed.redraw(); } }, h("span", { class: "t" }, words.on(p, day)), dots(p.groups), h("b", null, titleOf(p)), h("span", { class: "w" }, names(p.groups)), icon("down")),
          open && told(data, p, false));
      }) : h("p", null, has(data, day) ? "Nothing planned." : problem ? "Can't load this day's plans." : "")));
  }

  function drawColumns(data, plans) {
    const day = dayNow(data.today), side = 2.9, groups = data.groups.filter((g) => (!quiet.groups.size || quiet.groups.has(g.id)) && data.calendars.some((c) => (c.groups ?? [c.group]).includes(g.id) && !quiet.off.has(c.id)));
    const columns = groups.map((g) => ({ day, label: g.name, plans: plans.filter((p) => p.groups.includes(g)).map((p) => (p.groups.length > 1 ? { ...p, groups: [g] } : p)) }));
    const cols = { "grid-template-columns": `${side}em repeat(${groups.length}, minmax(var(--least), 1fr))` };
    const whole = (p) => p.allDay || (p.from <= day * DAY && p.to >= (day + 1) * DAY);
    const show = (p) => { foot = p; at.sure = at.trouble = null; feed.redraw(); }, move = (by) => { foot = null; go({ day: day + by, month: null }); };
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
    title.replaceChildren(!form ? "Calendar" : writing.id ? "Change this plan" : "Add a plan");
    plus.hidden = again.hidden = gear.hidden = form;
    // What someone is typing in stays as it is, whatever happens to the wall.
    if (form) return void (body.querySelector("form") || drawForm());
    const say = emptyWords(data, problem, data?.groups.length);
    if (say) {
      body.className = "";
      const none = data && !data.any;
      return body.replaceChildren(h("div", { class: "empty" }, say[0] && h("b", null, say[0]), none ? [h("span", null, "Add the private link of a calendar, from Google, Apple, Outlook or another one. Or start with a plan of your own: press Add a plan."), h("button", { class: "btn", onclick: () => frame.openSetup() }, icon("add"), "Add a calendar")] : say[1] && h("span", null, say[1])));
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
  if (at.writing) draw(null, null);
  const me = pageNow = { saved, redraw: () => { if (at.writing) drawForm(); else feed.redraw(); } };
  void feed.load();
  return () => { gone = true; if (pageNow === me) pageNow = null; clearTimeout(calmer); clearInterval(bored); if (place === at) at.left = Date.now(); feed.done(); };
}

// ---- Setting up -----------------------------------------------------------------------------------------------------------

const SETUP = `
  .setup { max-width: 42em; display: grid; gap: 1.6em; } .start { scroll-margin-top: 6em; }
  .setup h2 { font: 700 1.15em/1.3 var(--font-display); } .setup p { line-height: 1.4; } .setup .good { font-weight: 600; }
  .entry { width: 100%; display: flex; align-items: center; gap: .7em; padding: .5em .3em; border-bottom: 1px solid var(--line); min-height: 2.8em; } .entry > span:nth-child(2) { flex: 1; min-width: 0; display: grid; line-height: 1.3; overflow-wrap: anywhere; }
  .entry .spot { width: .9em; height: .9em; } .entry b { font-weight: 600; } .entry small { font-size: .88em; color: var(--dim); } .entry small.bad { color: var(--danger); }
  .color { width: 2.4em; height: 2.4em; border-radius: 50%; background: var(--c); border: .2em solid var(--card); outline: .12em solid transparent; } .color[aria-pressed="true"] { outline-color: var(--ink); }
  details.help { border: 1px solid var(--line); border-radius: calc(var(--radius) / 2); padding: .5em .8em; } .help summary { cursor: pointer; font-weight: 600; line-height: 1.8; } .help p { margin: .5em 0; } .help b { font-weight: 600; }
  @media (pointer: coarse) { .color { min-height: 44px; } .color { min-width: 44px; } .help summary { padding: .55em 0; } }
`;

/** What someone typed in a form. Never the link: only that there was one, to say that it has to be pasted again. */
let draft = null;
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
  const start = h("div", { class: "start" }), box = h("div", { class: "setup" });
  el.replaceChildren(h("style", null, BASE + BUTTONS + FIELDS + SETUP), start, box);
  if (draft && Date.now() - draft.at > DRAFT) draft = null;

  async function load() {
    clearTimeout(again);
    try { known = await frame.call("setup"); problem = null; } catch (e) { problem = e.message; }
    if (gone) return;
    if (problem) again = setTimeout(load, 20_000);
    // What someone is typing in stays as it is.
    if (!draft || !box.querySelector("form")) calm.draw();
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
  const found = ({ found: n, skipped }) => `${n ? `${n} plan${n > 1 ? "s" : ""} found.` : "The link works, but there are no plans in the coming year."}${skipped ? ` ${skipped} couldn't be read completely.` : ""}`;

  function drawList() {
    const group = (id) => known.groups.find((g) => g.id === id), own = known.groups.filter((g) => g.id.startsWith("own:"));
    const forWhom = (g) => (g.person ? `For ${g.name}` : g.id === "everyone" ? "For everyone" : `In ${g.name}`);
    const lastRead = (min) => { const today = toMin(known.today) / DAY, day = dayOf(min); return `${day >= today - 1 ? dayName(day, today).toLowerCase() : longDay(day, today)}, ${words.time(min)}`; };
    const about = (c) => {
      const g = group(c.group);
      if (c.left) return ["It was for someone who isn't in the family any more. Choose who it's for.", true];
      if (c.kind === "hours") return [`${forWhom(g)}. ${daysText(c.days)}, ${words.range(hm(c.from), hm(c.to) + (hm(c.to) <= hm(c.from) ? DAY : 0))}`];
      if (c.problem) return [`${c.problem}${c.since ? ` Last read ${lastRead(toMin(c.since))}.` : ""}`, true];
      return [`${forWhom(g)}. ${c.found === null ? "Reading it now…" : `${c.found} plan${c.found === 1 ? "" : "s"}`}${c.titles ? "" : ", shown as Busy"}${c.counts ? "" : ", not in the compact view"}${c.skipped ? `. ${c.skipped} couldn't be read completely` : ""}`];
    };
    const entry = (color, name, [text, bad] = [], act) => h("button", { class: "entry", onclick: act }, h("i", { class: "spot", style: { "--c": color } }), h("span", null, h("b", null, name), text && h("small", { class: bad ? "bad" : "" }, text)), icon("next"));
    const links = known.calendars.filter((c) => c.kind === "link"), hours = known.calendars.filter((c) => c.kind === "hours");
    box.replaceChildren(
      news ? h("p", { class: news.good ? "good" : "bad", role: "status" }, news.text) : "",
      h("section", { class: "stack" }, h("h2", null, "Calendars"), links.length ? h("div", null, links.map((c) => entry(group(c.group).color, c.name, about(c), () => open("calendar", { ...c })))) : h("p", { class: "dim" }, "Add a calendar with its private link. Your frame only reads it, and never shows the link again. Plans can also be kept on the frame itself: on the full page, press Add a plan."),
        h("div", { class: "acts" }, h("button", { class: "btn main", onclick: () => open("calendar", { name: "", group: null, titles: true, counts: true }) }, icon("add"), "Add a calendar"), links.length > 0 && h("button", { class: "btn far", onclick: () => frame.close() }, "Done"))),
      h("section", { class: "stack" }, h("h2", null, "Regular hours"), hours.length ? h("div", null, hours.map((c) => entry(group(c.group).color, c.name, about(c), () => open("hours", { ...c })))) : h("p", { class: "dim" }, "For what's the same every week, like work from Monday to Friday. No link needed."),
        h("div", { class: "acts" }, h("button", { class: "btn", onclick: () => open("hours", { name: "", group: null, counts: true, days: [1, 2, 3, 4, 5], from: "09:00", to: "17:00" }) }, icon("add"), "Add regular hours"))),
      h("section", { class: "stack" }, h("h2", null, "Groups"), h("p", { class: "dim" }, "Each calendar is for someone in the family, for everyone, or for a group you make, like Work, Personal or School."), own.length > 0 && h("div", null, own.map((g) => entry(g.color, g.name, [], () => open("group", { ...g })))),
        h("div", { class: "acts" }, h("button", { class: "btn", onclick: () => open("group", { name: "", color: known.colors[0] }) }, icon("add"), "Add a group"))));
  }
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
    if (d.kind === "group") {
      inside = [h("h2", null, d.id ? "Change this group" : "A new group"), nameField("Name", "School", 30),
        h("fieldset", { class: "field" }, h("legend", null, "Colour"), h("div", { class: "pick" }, known.colors.map((c, i) => h("button", { class: "color", type: "button", key: c, style: { "--c": c }, "aria-label": `Colour ${i + 1}`, "aria-pressed": String(d.color === c), onclick: () => { keep({ color: c }); draw(); } })))),
        bad(), actions(() => send("group", { id: d.id, name: d.name, color: d.color }, ({ id }) => { if (d.under) d.under.group = id; else say("Saved."); const next = d.under; draft = null; if (next) { draft = next; draft.left = false; } renew(); }), { ask: "Its calendars and plans stay, and move to Everyone.", act: () => send("remove-group", { id: d.id }, () => { say(`${d.name} is gone.`); shut(); }) })];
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
        check("titles", "Show what the plans are", "Turn it off to show only “Busy”. Then titles, places and notes are never sent to a screen."), check("counts", "Counts as busy in the compact view", "Turn it off for holidays, birthdays and the like."),
        bad(), actions(save, remove("Its plans go from every screen, and your frame forgets the link. The calendar itself stays as it is."))];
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
    const active = box.getRootNode().activeElement, id = active?.id, key = active?.dataset?.key;
    if (draft) drawForm(); else drawList();
    const again = id ? box.querySelector(`#${CSS.escape(id)}`) : key && [...box.querySelectorAll("[data-key]")].find((e) => e.dataset.key === key);
    again?.focus({ preventScroll: true });
  }
  const calm = steady(el, draw);
  const me = screen = { say, settle, renew, draw, load };
  frame.onRefresh(() => { if (!gone) void load(); });
  void load();
  return () => {
    gone = true;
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
