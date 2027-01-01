# Calendar

Your calendars on the wall, for [Family Frame](https://github.com/atamsingh/family-frame). See who's busy and when, or a month, a few
days or a list. For Google, Apple, Outlook and any other calendar with a private iCal link, and for plans you add right on the wall.

![The full page, by day and at night](docs/page.png)

## Install

In your frame, open Settings and paste this under Modules:

```
atamsingh/family-frame-module-calendar
```

You get the newest version, pinned: it won't change until you choose to. Then **Set up Calendar** opens by itself. Press **Add a
calendar** there. Or skip that, and just [add plans](#add-a-plan).

## Add a plan

On the full page, choose a day and press **Add a plan**. It can be for someone in the family, a group or everyone, and it can repeat.

![Adding a plan](docs/plan.png)

- **It's kept on your frame.** It shows in every view, but not in anyone's Google or Apple calendar.
- **To change or remove it**, tap it on the full page. If it repeats, you can remove one day or all of them. A change is for all of them.
- **Plans from a link can only be changed in their own calendar.** Tap one to see which.
- On the 31st of every month means the last day of shorter ones. And 29 February is 28 February in other years.

### With Claude or another assistant

Connect one in your frame's Settings, under AI and keys. Then just ask, or give it a photo of a schedule: "Put these games in Maya's
calendar."

| It can | |
|---|---|
| See plans | Between two days, for someone, or with some words in it. A plan that shows as "Busy" stays "Busy" |
| Add plans | Up to 60 at once. One with the same title, start and person or group isn't added twice |
| Change plans, remove plans | Only those kept on your frame |

## Set it up

Everything is on one screen, for all the tiles together. To open it again later:

- In Settings, press Modules, then Calendar, then **Set up Calendar**.
- While arranging the wall, press any Calendar tile, then **Set up Calendar**.
- On the full page, press the button at the top right.

What's on it:

| | |
|---|---|
| **Calendars** | A name, its private link, and who or what it's for. As many as you like, up to 40 |
| **Regular hours** | For what's the same every week, like work from Monday to Friday, 9 to 5. No link needed |
| **Groups** | Every calendar is for someone in the family, for everyone, or for a group you make, like Work, Personal or School. So the calendar can be about people, about areas of life, or a bit of both |

Two choices for each calendar:

- **Show what the plans are.** Off, it only says "Busy". Then its titles, places and notes are never sent to a screen.
- **Counts as busy in the compact view.** Turn it off for holidays and birthdays.

### Where do I find the link?

| | |
|---|---|
| **Google Calendar** | On a computer: Settings, then your calendar under Settings for my calendars, then Integrate calendar. Copy the **Secret address in iCal format** ([help](https://support.google.com/calendar/answer/37648)) |
| **Apple** | In Calendar on an iPhone or Mac, or on icloud.com/calendar: the calendar's info or sharing button. Turn on **Public Calendar** and copy the link ([help](https://support.apple.com/guide/icloud/share-a-calendar-mm6b1a9479/icloud)) |
| **Outlook** | On the web: Settings, Calendar, Shared calendars. Under **Publish a calendar**, choose the calendar and how much to show, press Publish, and copy the ICS link ([help](https://support.microsoft.com/en-us/outlook/share-your-calendar-in-outlook-on-the-web)) |

Some work and school accounts don't allow this. And these links can be a while behind: your frame looks every 15 minutes, but the
service may take some hours to put a change in.

## Views

Drag a tile's corner to any size from the smallest to the largest. It shows more, or in larger letters, when there's more room. A tile's Text size makes them smaller, with more to see, or larger, with less.

![The views at the sizes to start with](docs/views.png)

| View | From, to | What it shows |
|---|---|---|
| Compact | 4x2 to 24x12 | Who's busy today, and until when. A small tile says it in words, a larger one has a bar for everyone, and then tomorrow too. With one person, each day has its own bar. Tap a plan to see what it is, or an empty spot to see how long someone is free |
| Standard | 3x3 to 24x20 | A month, a few days with hours, or a list. A month has the plans in it, or next to it when they don't fit. A low tile, or a very busy day, has each day's plans as a list instead of hours. Tap a plan for its details, or a day for its page |
| Page | Full page | The month, and the plans of the day you tap. **Show in calendar** puts everyone's day next to each other. **Add a plan** is here too |

Compact leaves out whole days, plans marked as free, and calendars that don't count.

![The full page on a wide screen](docs/wide.png)

![A day, with everyone next to each other](docs/day.png)

The buttons above the month show only some people or groups, or switch off single calendars. That's for a quick look: after two
minutes without a touch, everything is back.

## Settings

Each one on the wall has its own.

| Setting | |
|---|---|
| Look | For Standard: month, days with hours, or a list |
| People and groups | Whose plans it shows. Empty shows all of them. The full page always starts with everyone |
| First day of the week | What's usual on this screen, or Sunday, Monday or Saturday |
| Hours | Same as this screen, 12 hour or 24 hour |

## When something's wrong

| It says | What to do |
|---|---|
| Hasn't been updated since… | The calendar can't be read right now. Its last plans stay, and your frame keeps trying. Look in the setup for why |
| That link opens a web page | It's the link for people. Copy the iCal one, which often ends in `.ics` |
| Its link doesn't work any more | Someone made a new link, or stopped sharing. Copy the new one, and press Replace it |
| Some plans couldn't be read completely | A plan in there is broken, or repeats too often. The rest is fine |

## What goes where

| | |
|---|---|
| **The links** | Kept by your frame, encrypted. They're used to read the calendar, and never sent to a screen, shown again or written in a log |
| **Plans from links** | In your frame's memory, from 2 months back to 13 months ahead. They're read again after a restart, and never saved |
| **Plans you add** | Saved in your frame, for up to 5000 plans. If you go back to version 1.0.0 they're hidden, and they're back when you update |
| **To the services** | Your frame asks each calendar's own service for it. Nobody else is asked anything |
| **What your frame sends** | Up to about 45 MB a month for plans, with five calendars and two screens that show three tiles each. That's if something changes at every check, so usually less. A free host has about 5 GB |

- Only `https` links work, and only to addresses on the internet. A calendar on your own network can't be added.
- Anyone who's signed in to your frame can add, change and remove calendars and plans here, but can't see a link.
- A phone or screen that came in with a link from you can do that with plans, but it can't set up calendars, unless you switch on **Modules can be set
  up here** for it in Settings.
- A calendar can be 10 MB. A plan that repeats without end is cut off, and one calendar that fails never holds up the others.

It also shows what other modules share as `calendar.entry`, under Everyone.

## Themes

Colours and fonts come from the frame's theme. People keep their own colour, and groups have the one you give them.

![The same views in every theme](docs/themes.png)

## Change it

There's no build step: `views.js` draws, `server.js` reads the calendars. At the bottom of `server.js` is
[rrule.js](https://github.com/jkbrzt/rrule) 2.8.1, unchanged, which works out repeating plans. `node --test` checks everything
without touching the internet.

To try it with a made-up family, start a frame like this from its own folder, and add `https://calendar.example/sam.ics`:

```bash
npx tsx --import ../family-frame-module-calendar/pretend/calendars.mjs src/server/main.ts
```

[pretend/calendars.mjs](pretend/calendars.mjs) says which others there are. Addresses that end in `.example` stay on your computer. The
module itself has no setting for this.

**How it's kept:** what people set up is in `store` as `calendar:<id>`, with a `kind`: `link` or `hours`. Plans people add are there as
`plan:<id>`, and one day of a plan that repeats is called `<id>.<day>`.

**For a calendar with a sign-in, one day:** the page and the assistants add, change and remove plans through `writable` in `server.js`. It
has one entry now, for this frame: `get`, `has`, `add`, `change` and `remove`. Another kind of calendar would be one more, with its secret
in `rails.secrets` under its id, like a link. Views show **Change** and **Remove** for every calendar that says `change: true`. Each linked
plan already keeps its `uid`, its `rid` (which one of a series, or null) and its `seq`.

To redo the pictures, run this in a copy of the Family Frame repo:

```bash
npm run pictures -- ../family-frame-module-calendar
```

`wide.png`, `day.png` and `plan.png` are from a real frame with the made-up family.

To release a version, change `version` in `module.json`, commit, and tag the commit with the same number, like `v1.1.0`.

## Licence

[MIT](LICENSE). rrule.js has its own BSD licence, which is in `server.js`.
