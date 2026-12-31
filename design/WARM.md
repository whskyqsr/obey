# Round 3 redesign ("Warm"): build plan and status

The round 3 redesign (Dec 2026) is being built behind a preview switch, so the live app never shows a mix of the two looks.
When every row below is done on web and Android, and Jake has approved it, one PR makes Warm the default, deletes the
Letters code, and replaces `DESIGN.md` and `scripts/design-check.mjs` with Warm's rules. Until then `DESIGN.md` still
governs the live (Letters) design.

## The spec

- Mockups: `/mnt/project-files/mockups/redesign-2026-12c/screens/NNN-*.png` (canvas https://claude.ai/artifact/RGQK5ueU7x9JdNwfA93XGR).
  Phone boards apply to web under 768px and to Android; `121`–`127` are desktop.
- Generator and exact CSS: `mockups/redesign-2026-12c/source/w.cjs` (`CSS.w` holds every Warm token and component style).
- Jake's decisions, in order: project memory `fealty-redesign-2026-12.md`. Later decisions win over the boards:
  Bricolage Grotesque + Onest (not Newsreader + Inter), the Combined calendar (`calendar-compare/combined-*.png`),
  and header icon toggles for two-view pages (`icon-toggle/after/`).

## Turning it on

- Web: open any page with `?design=new` (`?design=old` turns it off). Settings > Look has a switch while it's on.
- Android: Settings > You, tap the version line at the bottom seven times, then turn on "New design". It stays shown while on.

## Classic option (Jake, 2026-12-31)

Each person can pick "Classic" instead: the current (Letters) colours, fonts, icons and navigation (Today / Week / Us,
the raised +, the current sidebar), with the round 3 page layouts. It is one choice for style and navigation together,
not a second copy of the old screens. So the switch-over PR keeps the Letters tokens, fonts, icons and navigation, and
pages must not assume one navigation (back links, where + and Calendar live, Us or More). Today `isWarm` (web) and
`Design.warm` (Android) gate both; they will split into a look and a navigation flag when the setting is built.

## Look

- Paper `#F6F1EA`, cards `#FFFCF8` with a `#E8DFD4` hairline and 14px corners, ink `#2A2320`, muted `#8A7E75`.
- Accent: plum `#7A3B5E` by default. The accent choice stays (four more: oxblood, pine, indigo, ink), because every
  current feature stays; that was Claude's call, not Jake's.
- Bricolage Grotesque 600 for titles and numbers, Onest for everything else. Titles are 32px (34px desktop).
- Buttons 12px corners: filled accent for the main action, hairline-outlined for the rest. Chips are outlined, filled accent when on.
- Checkboxes are rounded squares (6px), filled accent when done. Plans are a 4px coloured bar: Dominant blue, submissive
  the accent, both gold.
- Slide-up panels for actions and forms on phones; desktop forms open as a right-side drawer.

## Structure

- Phone tab bar: Today, Calendar, + (type grid), Rewards, More. Consequences sit under Rewards; everything else under More;
  Settings is the last row of More and holds You / your dynamic / Notifications / App.
- Desktop: one sidebar (dynamic switcher, New, Today/Calendar/Rewards, More's sections, Safe call and Settings at the bottom).
- Swipe a task row for quick actions (submissive: right Done, left More time; Dominant: right Mark done, left Skip);
  tap a row for a panel with every action.
- Back returns to where you were, with what was typed still there.

## Status

| Area | Boards | Web | Android |
| --- | --- | --- | --- |
| Foundations: switch, colours, fonts, tab bar, sidebar, More, + grid | 044, 045, 070, 071, 121 | done | done (tablet keeps the rail for now) |
| Sign in, setup list, invite, app lock, solo | 001–011 | — | — |
| Today (submissive, Dominant, Yours, Coming up, Done fold) | 012–018, 028–032, 127 | done (Needs you heading still to do) | done, not run on a device |
| Task actions: swipe, panel, proof, ritual, count, more time, send back | 013–027, 033–039 | tap panel, one-tap More time with Undo (proof, ritual, count, send back still the Letters sheets) | same, not run on a device |
| Safe call | 041–043 | — | — |
| New: type grid and forms, recurrence, plans | 044–050 | — | — |
| All tasks, task page, history, pause | 051–055, 123 | — | — |
| Calendar week and month (Combined) | 056–060, 122 | — | — |
| Rewards, spending, adjust | 061–066, 125 | done (editors are still dialogs) | done, not run on a device |
| Consequences | 067–069 | done (editor and assign are still dialogs) | done, not run on a device |
| More | 070–071 | done | done |
| Rules, protocols, rule log | 072–077 | — | — |
| Notes, journal, history, mood chart | 078–083, 124 | — | — |
| Limits | 084–085 | — | — |
| Agreement | 086–089 | — | — |
| Scenes | 090–092 | — | — |
| Chastity | 093–095 | — | — |
| Location, places, curfew | 096–099 | — | — |
| Stats, monthly review | 100–102 | — | — |
| Kits | 103–104 | — | — |
| Your dynamic, pause, switcher, ended | 105–111 | — | — |
| Settings, features, notifications, appearance, AI access, delete | 112–118, 126 | — | — |
| Android notifications and widgets | 119–120 | n/a | — |
| Mood (and energy) check-ins, built last | `mood/mood-checkin.png` | — | — |
