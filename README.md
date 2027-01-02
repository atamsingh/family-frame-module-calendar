# Calendar

Your calendars on the wall, for [Family Frame](https://github.com/atamsingh/family-frame). See who's busy and when, or a month, a few
days or a list. It shows Google calendars and saves events in them, reads Apple, Outlook and any other calendar with a private iCal
link, and keeps events on the frame if you like.

![The full page, by day and at night](docs/page.png)

## Install

In your frame, open Settings and paste this under Modules:

```
atamsingh/family-frame-module-calendar
```

You get the newest version, pinned: it won't change until you choose to. Then **Set up Calendar** opens by itself. Start with
[Google](#google), or with [a private link](#other-calendars-with-a-private-link). Or skip that, and just [add events](#add-an-event).

## Add an event

On the full page, choose a day and press **Add an event**. It can be for someone in the family, a group or everyone, and it can repeat.

![Adding an event](docs/plan.png)

- **Where it's saved:** in the Google calendar of whoever it's for, when the frame may add events there. Or choose **Only on this
  frame**: then it shows in every view here, but in nobody's Google or Apple calendar.
- **To change or remove it**, tap it on the full page. If it repeats, choose **Only this day** or **All of them**.
- **If Google can't be reached**, the form stays and says so. An event is never quietly saved somewhere else.
- **Events from a link can only be changed in their own calendar.** Tap one to see which.
- Every month on the 31st: kept on the frame, that's the last day of shorter months. In Google, those months are skipped. The form says
  so. And 29 February, kept on the frame, is 28 February in other years.

### With Claude or another assistant

Connect one in your frame's Settings, under AI and keys. Then just ask, or give it a photo of a schedule: "Put these games in Maya's
calendar."

| It can | |
|---|---|
| See events | Between two days, for someone, or with some words in it. An event that shows as "Busy" stays "Busy" |
| Add events | Up to 60 at once, in Google or only on your frame, the same as above. One with the same title, start and person or group isn't added twice |
| Change events, remove events | Those kept on your frame, and those in Google that you can change here too. One day or all of them |

## Set it up

Everything is on one screen, for all the tiles together. To open it again later:

- In Settings, press Modules, then Calendar, then **Set up Calendar**.
- While arranging the wall, press any Calendar tile, then **Set up Calendar**.
- On the full page, press the button at the top right.

What's on it:

| | |
|---|---|
| **Google** | The frame's key, and the Google calendars that are shared with it |
| **Other calendars** | A name, its private link, and who or what it's for |
| **Regular hours** | For what's the same every week, like work from Monday to Friday, 9 to 5. No link needed |
| **Groups** | Every calendar is for someone in the family, for everyone, or for a group you make, like Work, Personal or School. So the calendar can be about people, about areas of life, or a bit of both |

![The setup, with Google calendars](docs/setup.png)

Two choices for each calendar:

- **Show what the events are.** Off, it only says "Busy". Then its titles, places and notes are never sent to a screen or an assistant,
  and nothing can be added to it or changed from here.
- **Counts as busy in the compact view.** Turn it off for holidays and birthdays.

Together that's up to 40 calendars.

### Google

Your frame gets an account of its own at Google, a kind of robot. You share calendars with it, like with a person. Nobody signs in to
Google on the frame. Two guides in the setup show each step, with drawings:

1. **Make the frame's Google account.** Once, on a computer, in about 10 minutes, and it's free. At the end you have a key file. Drop it
   in the setup. Press **Show me how** there.
2. **Share a calendar with the frame.** Everyone does this in their own Google account, with the frame's address. **Copy these steps**
   gives you a text to send them. Then press **Add a Google calendar**.

What you choose when sharing decides what the frame may do:

| In Google | On the frame |
|---|---|
| **Make changes and see event details** | See, add, change and remove events. This is the one to choose |
| **See event details** | Look only |
| **See only free/busy** | See when it's busy, not with what |

A change in Google is on the wall within about 2 minutes while a screen is on, and within 15 minutes otherwise. A change you make here
shows right away.

**What can only be changed in Google:**

- Invitations from someone else, and events that Google makes itself, like birthdays and those from Gmail.
- Private events. They show as "Busy" here.
- Guests. You can change an event that has them, but Google doesn't tell them about it.
- When an event is, if it repeats in a way your frame doesn't know, like every first Monday. You can change its title and place, and one
  of its days.
- Notes that are very long or have links or formatting in them.
- Anything more than 2 months ago or 13 months ahead.
- Whose calendar an event is in. Add it for the other person, and remove this one.

**The key** is like a password for the frame's account. With it, someone can see and change the calendars that are shared with that
account, and nothing else of yours. Your frame keeps it encrypted and never shows it again. The key itself isn't sent to
Google either: your frame only signs its questions with it. Once it's in your frame, delete the file you downloaded.

**To switch it off,** do any of these:

- For one calendar: in its settings in Google, take away the frame's address under Shared with. Or remove the calendar in the setup.
- For all of them: in the setup, press **Change the key**, then **Remove the key**. Nothing is deleted in Google.
- If someone else may have the key: in Google Cloud, open the account's **Keys** and press the bin next to it. Then it doesn't work
  anywhere any more. Make a new one and give it to your frame: your calendars stay.

Work and school accounts often don't allow sharing with someone outside, or making a key.

### Other calendars, with a private link

Your frame only reads these. It works for Google calendars too, if you'd rather not make a key.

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
| Compact | 4x2 to 24x12 | Who's busy today, and until when. A small tile says it in words, a larger one has a bar for everyone, and then tomorrow too. With one person, each day has its own bar. Tap an event to see what it is, or an empty spot to see how long someone is free |
| Standard | 3x3 to 24x20 | A month, a few days with hours, or a list. A month has the events in it, or next to it when they don't fit. A low tile, or a very busy day, has each day's events as a list instead of hours. Tap an event for its details, or a day for its page |
| Page | Full page | The month, and the events of the day you tap. **Show in calendar** puts everyone's day next to each other. **Add an event** is here too |

Compact leaves out whole days, events marked as free, and calendars that don't count.

![The full page on a wide screen](docs/wide.png)

![A day, with everyone next to each other](docs/day.png)

The buttons above the month show only some people or groups, or switch off single calendars. That's for a quick look: after two
minutes without a touch, everything is back.

## Settings

Each one on the wall has its own.

| Setting | |
|---|---|
| Look | For Standard: month, days with hours, or a list |
| People and groups | Whose events it shows. Empty shows all of them. The full page always starts with everyone |
| First day of the week | What's usual on this screen, or Sunday, Monday or Saturday |
| Hours | Same as this screen, 12 hour or 24 hour |

## When something's wrong

| It says | What to do |
|---|---|
| Hasn't been updated since… | The calendar can't be read right now. Its last events stay, and your frame keeps trying. Look in the setup for why |
| This calendar isn't shared with the frame yet | Share it with the frame's address, and check that you typed the calendar's address right. It can take a moment before Google knows |
| Can only look | In Google, choose **Make changes and see event details** for the frame's address |
| Google Calendar isn't switched on | Do step 2 of the first guide, wait a few minutes, and press Try again |
| That link opens a web page | It's the link for people. Copy the iCal one, which often ends in `.ics` |
| Its link doesn't work any more | Someone made a new link, or stopped sharing. Copy the new one, and press Replace it |
| Some events couldn't be read completely | An event in there is broken, or repeats too often. The rest is fine |

## What goes where

| | |
|---|---|
| **The links** | Kept by your frame, encrypted. They're used to read the calendar, and never sent to a screen, shown again or written in a log |
| **The Google key** | Kept by your frame, encrypted. From the file it only takes the account's address, the key and the key's number. It's never sent to a screen, shown again or written in a log |
| **Events from Google and from links** | In your frame's memory, from 2 months back to 13 months ahead. They're read again after a restart, and never saved |
| **Events you save in Google** | In that Google calendar, like any other. Not on your frame |
| **Events only on this frame** | Saved in your frame, for up to 5000 events. If you go back to version 1.0.0 they're hidden, and they're back when you update |
| **To the services** | Your frame asks each calendar's own service for it. For Google calendars that's only `oauth2.googleapis.com` and `www.googleapis.com`, whatever other addresses are in the key file. Nobody else is asked anything |
| **What your frame sends** | Up to about 45 MB a month for events, with five calendars and two screens that show three tiles each. That's if something changes at every check, so usually less. Each Google calendar adds an estimated 40 to 50 MB a month with a screen that's always on, mostly for asking what's new. A free host has about 5 GB |

- Only `https` links work, and only to addresses on the internet. A calendar on your own network can't be added.
- Anyone who's signed in to your frame can add, change and remove calendars and events here, but can't see a link or the key.
- A phone or screen that came in with a link from you can do that with events, but it can't set up calendars, unless you switch on **Modules can be set
  up here** for it in Settings.
- If you go back to version 1.3.2, Google calendars are hidden. They're back when you update again.
- A calendar can be 10 MB. An event that repeats without end is cut off, and one calendar that fails never holds up the others.

It also shows what other modules share as `calendar.entry`, under Everyone.

## Themes

Colours and fonts come from the frame's theme. People keep their own colour, and groups have the one you give them.

![The same views in every theme](docs/themes.png)

## Change it

There's no build step: `views.js` draws, `server.js` reads the calendars. At the bottom of `server.js` is
[rrule.js](https://github.com/jkbrzt/rrule) 2.8.1, unchanged, which works out repeating events. `node --test` checks everything
without touching the internet.

To try it with a made-up family, start a frame like this from its own folder, and add `https://calendar.example/sam.ics`:

```bash
PRETEND_KEY=.data/pretend-key.json npx tsx --import ../family-frame-module-calendar/pretend/calendars.mjs src/server/main.ts
```

[pretend/calendars.mjs](pretend/calendars.mjs) says which others there are. Addresses that end in `.example` stay on your computer. The
module itself has no setting for this.

Google is a pretend one then, in [pretend/google.mjs](pretend/google.mjs). `PRETEND_KEY` is where a new key file is made for it, to drop
in the setup. Then add `sam@gmail.example`. Don't commit that file, or any key.

**How it's kept:** what people set up is in `store` as `calendar:<id>`, with a `kind`: `link` or `hours`. Google
calendars are `google:<id>`, and `google` has the account's address. Events kept on the frame are `plan:<id>`, and one day of an event that
repeats is called `<id>.<day>`. In the code, an event is a plan.

**Calendars you can change:** the page and the assistants add, change and remove events through `writable` in `server.js`. It has an entry
for this frame and one for each Google calendar the frame may change. Another kind of calendar would be one more, with its secret in
`rails.secrets`. Views show **Change** and **Remove** for every calendar that says `change: true`, except for events with `fixed: true`.

**When Google changes its pages:** each step and each drawing in the guides is a small function near the end of `views.js`, under "The two
guides".

To redo the pictures, run this in a copy of the Family Frame repo:

```bash
npm run pictures -- ../family-frame-module-calendar
```

`wide.png`, `day.png`, `plan.png` and `setup.png` are from a real frame with the made-up family.

To release a version, change `version` in `module.json`, commit, and tag the commit with the same number, like `v1.1.0`.

## Licence

[MIT](LICENSE). rrule.js has its own BSD licence, which is in `server.js`.
