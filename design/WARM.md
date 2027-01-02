# Round 3 redesign ("Warm"): rules and status

Round 3 (Dec 2026) is the app's design. It was built behind a preview switch and became the default in the
switch-over PR (Jan 2027). This file is binding for every screen; `DESIGN.md` still holds the Letters rules, which now
apply only to the Classic look's colours, fonts, icons and navigation (below). The old Letters page layouts were
deleted after the switch-over (Jan 2027), with no visible change.

## The spec

- Mockups: `/mnt/project-files/mockups/redesign-2026-12c/screens/NNN-*.png` (canvas https://claude.ai/artifact/RGQK5ueU7x9JdNwfA93XGR).
  Phone boards apply to web under 768px and to Android; `121`–`127` are desktop.
- Generator and exact CSS: `mockups/redesign-2026-12c/source/w.cjs` (`CSS.w` holds every Warm token and component style).
- Jake's decisions, in order: project memory `fealty-redesign-2026-12.md`. Later decisions win over the boards:
  Bricolage Grotesque + Onest (not Newsreader + Inter), the Combined calendar (`calendar-compare/combined-*.png`),
  and header icon toggles for two-view pages (`icon-toggle/after/`).

## Turning it on

It is always on. The old preview switches (`?design=new`, the seven taps on Android's version line) are gone; the web
clears the old `fealty.design` flag on load.

## Classic option (Jake, 2026-12-31)

Each person can pick "Classic" instead: the current (Letters) colours, fonts, icons and navigation (Today / Week / Us,
the raised +, the current sidebar), with the round 3 page layouts. It is one choice for style and navigation together,
not a second copy of the old screens. So the switch-over PR keeps the Letters tokens, fonts, icons and navigation, and
pages must not assume one navigation (back links, where + and Calendar live, Us or More).

Every page uses the round 3 layouts. One flag, on both platforms: `warmLook` (web) / `Design.warmLook` (Android)
means they wear round 3's look (colours, fonts, checkboxes, buttons, tab bar and sidebar); Classic is `!warmLook`
(`Design.classic`). Pages never branch for layout; anything that is style or navigation (theme, shell, `Diamond`, the
kit's `Check`, button shapes, back arrow, widgets) branches on `warmLook`.
Settings > Theme > Look sets it (`setLook` / `Design.setClassic`), per device, and reloads.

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

### Page width (desktop)

The shell sets it (`pageWidth` in `apps/web/src/lib/design.ts`); a page never caps or centres itself, so a round 3 screen
may not use `max-w-xl`…`max-w-7xl`, `max-w-none` or `mx-auto` on its page wrapper (the design check fails on them in
`src/screens/`; small caps like `max-w-xs` on a line of text are fine).

- **Standard** (one column: lists, details, forms, questionnaires): content stops at `max-w-3xl`, and stays one column
  (no `lg:grid-cols-2`: two columns in 768 px squeeze both; the design check fails on it in standard screens).
- **Wide** (Today's two columns, Calendar, Notes/Journal list and detail, Rewards, Settings): fills the space.
- Both start at the same left edge (the page gutter after the sidebar); the title and content line up on every page.
  A new wide page is added to `WIDE` in `lib/design.ts`, by the build thread.

## Components (use these; don't make your own)

Every round 3 screen is built from one kit, so it looks the same everywhere and works in both Warm and Classic. Web:
`apps/web/src/components/kit.tsx`. Android: `apps/android/.../ui/kit/Kit.kt`. Same names on both.

| Need | Use | Notes |
| --- | --- | --- |
| Page title, back arrow, header icons | `PageHeader` (web `components/ui.tsx`), Android `TopAppBar` + `KitType.pageTitle` as Today/Rewards do | Back goes where the page was opened from; never hard-code "More" or "Us" (Classic has Us). |
| Switch between a page's two views | `ViewToggle` in the header's tools | Week/Month, Rules/Protocols, Notes/Journal. Never tabs or a segmented control. |
| The page's main number | `Summary` | Points, streak, time locked. One per page. |
| A titled list | `Group` (web) / `GroupTitle` + rows (Android lazy lists) | Title is a plain noun ("Owed", "Spend"); count on the right when it helps. | On Android, `Group` already draws the card: put rows straight in it, never `Rows` (the design check fails it).
| Rows in a card | `Rows` + `ListRow` (Android in a LazyColumn: `Modifier.rowSlice(first, last)` + `ListRow`) | One line of title, one grey line under it. Tap opens or edits; the chevron shows that. |
| A card with no rows (web only) | `Tile` (`active` outlines it in the accent; `tint` fills it, for your own comment) | Desktop day columns, a block of text. Never hand-roll `rounded-xl border`. |
| Small figures in a row | `Figures` + `Figure(value, label)` (up to three) | Stats tiles. One big figure is `Summary`. |
| Tick box | `Check(on, tone)`: tone accent / missed ("!") / off (dash) | Rounded 6px square. As a `ListRow` lead; web `ListRow leadSeparate` when the box is its own button. |
| A row that ends or removes something | `ListRow danger` (web and Android) | Title in the error colour: "End the dynamic", "Delete for me". |
| Eyebrow over a title | `PageHeader` `eyebrow` (web and Android) | Small accent caps: "MONTHLY REVIEW". |
| Rows inside a Panel (Android) | `Rows(inset = false)` | The Panel already pads 20dp. |
| The action on a row | `RowButton` (main), `GhostButton` (second), `TextAction` (quiet) | At most one filled button per row. |
| A value or status at the end of a row | `RowValue`, `Status` (tone done/missed/waiting/muted) | Missed is error red, waiting is gold. |
| Nothing yet | `EmptyState` | One line, at most one action, no explainer. |
| A form, a picker, a list of actions | `Panel` | Slides up on phones, a right drawer on desktop (web 1024px+). Title + close; `footer` holds one `PrimaryButton`, Delete as a danger `TextAction` under it. |
| Fields | `Field` + `TextInput` / `TextBox` / `SelectBox` / `Chips`; yes/no in `SwitchRows` + `SwitchRow` | Label above, plain noun ("Name", "Points"), no help text unless it changes what someone does. Android `TextInput(password = true)` / `email = true` for sign-in; web passes `type`. |
| Pick one of a few | `Chips` | Up to about five short options. More than that: a `ListRow` that opens a `Panel`. |
| A setting on a form (who, when, points) | `ToggleChip` | Outlined, filled accent once set, tap opens its panel (task form, board 045). |
| Are you sure? | `Confirm` (web `useAsk()` for one per page) | Only for a yes/no that is hard to undo. Danger actions get `danger`. Anything with a field is a `Panel`. |

Reference screens to copy from: web `apps/web/src/screens/RewardsScreen.tsx` (page, rows, row actions, the reward
form as a Panel) and `screens/ConsequencesScreen.tsx` (a picker Panel, an assign form); Android
`ui/rewards/WarmRewards.kt` (lazy list rows) and `ui/rewards/WarmEditors.kt` (form Panels).

### Rules the design check enforces

`node scripts/design-check.mjs` (in CI) checks round 3 screen files: web files under `apps/web/src/screens/`, Android
files named `Warm*.kt`. So put new screens there, and have the live page render them (see `pages/Rewards.tsx`, or on
Android call your `Warm*.kt` code from the screen).
In those files it fails on: raw colours (hex, `Color(0x…)`, `WarmGold`: use theme colours and the kit's `warn`), raw
font sizes (`text-[13px]`, `13.sp`: use the kit type roles `text-page-title`, `text-stat`, `text-panel-title`,
`text-group`, `text-row`, `text-row-sub`, `text-reading` (notes, protocols, descriptions), `text-field-label`, `text-meta`, or `KitType` on Android), raw corner sizes
(use `rounded-md/lg/xl/2xl` or `MaterialTheme.shapes`), and home-made overlays, dialogs, cards, buttons and fields.
If the kit is missing something, ask the build thread to add it rather than drawing your own.

### Old parts

The old design's shared parts fail in those files too: `OccurrenceRow`, `CountRing`, `ListItem`, `Diamond`,
`DiamondCheckbox`, `TonalButton`, `PillRow` and `LettersChip` on Android; `TaskRow`, `RowGroup`, `RowLink`, `Diamond`,
`ListItem`, `PillRow` and `Chip` on web. Use `ListRow`, `Check`, `Rows`/`rowSlice` and `Panel` instead. An old part
that older screens still draw in round 3 hands over to its round 3 twin, and the check fails
if the hand-over goes: Android `OccurrenceRow` → `ui/today/WarmOccurrenceRow.kt` (board 012: `ListRow` + `Check`, the
5/8 box and +1; `dense` for the calendar's open day, board 056). Web `TaskRow` and `CountRing` draw round 3
themselves (56px rows, the time line, the 5/8 box, +1).

### Spacing, words and icons (Warm and Classic)

- Page side padding 16px on phone web / 20dp on Android (the kit's `Group`, `Rows`, `PageGutter`), 24px desktop. 24 between groups, 8 between a group title and its card.
- Rows at least 56 tall. Panels 20 in from the sides and at the bottom, 20 between fields.
- Action tiles go in `TileGrid` (web and Android): up to five share one row at equal widths, six or more split into even rows (6 as 3 + 3, 7 as 4 + 3), so no tile sits alone on a row. Labels never wrap or get cut: if one won't fit five across (large text, a narrow phone), the row splits evenly instead (5 as 3 + 2). Tighten the gaps before shrinking text. On phones the task panel's tiles show the icon alone, with the name kept for screen readers (Jake, Jan 1 2027); desktop and tablets keep the labels.
- Words: sentence case, no full stops on labels and buttons, "submissive" always lowercase, "Dominant" capitalised.
  Name people alone ("Kitten", "You"), never "Kitten's plan". No explainer text under titles or settings.
  Buttons say the action ("Spend", "Give it", "Save"), not "OK" or "Submit".
- Icons: Material Symbols Rounded on web, Material Icons Outlined on Android (Filled only for a state that is "on").
  Don't hard-code colours on icons; tint with theme colours. Classic may swap icons later, so use the
  icon that names the thing (bolt, redeem, stars), not a decorative one.
- Never assume the navigation: a page must work whether it's reached from More (Warm) or Us (Classic), and from a deep link.

## Checking Android screens

There is no emulator in a thread's container, so Android screens are checked on GitHub's: `.github/workflows/android-shots.yml`
and `.github/shots/` (seed, `drive.py`, `plan.txt`). They are never merged to main, but stay in its history: to use them, run
`git checkout b8e5de9 -- .github/shots .github/workflows/android-shots.yml` on your branch, commit that separately, put your branch name in the workflow's `branches`, list your steps in `plan.txt`
(`user dom|sub`, `tap <exact text or content description>`, `tapc <text contained>`, `shot <name>`, `back`, `scroll`, `scrollup`),
and push. The new design is switched on for you. When the run finishes, save its job log
(`gh api repos/whskyqsr/obey/actions/jobs/<job id>/logs > log.txt`) and run `python3 .github/shots/fetch.py log.txt out/`
(a thread's container can't download artifacts), then compare each PNG with its board. Remove the files in a later commit before the PR merges.

## Who edits what

The work is split across threads (Jake, 2026-12-31). Shared files belong to the build thread ("Build the full Fealty
redesign"); other threads ask it for changes there instead of editing them, so the kit stays one kit:
`components/kit.tsx`, `components/ui.tsx`, `components/WarmShell.tsx`, `components/TaskRow.tsx`, `components/TaskPanel.tsx`,
`index.css`, `theme/`, `lib/design.ts`, `ui/kit/`, `ui/theme/`, `ui/WarmChrome.kt`, `ui/MoreScreen.kt`, `ui/today/`,
`scripts/design-check.mjs`, `ui/common/Components.kt`, and this file's sections above the status table. Each thread
updates its own rows in the status table. `components/MarkdownEditor.tsx` belongs to thread 2 (Notes and Journal).
The Classic look (Jake, 2026-12-31) is one choice on Settings > App > Appearance, built by thread 3 as a "Look" choice;
the build thread wires what it switches.

## Status

Owners: build = the thread "Build the full Fealty redesign"; thread 2 = Rules, Notes and Journal, Limits, Agreement,
Scenes, Chastity; thread 3 = Location, Stats, Kits, Your dynamic, Safe call, Settings and sign-in, then the check-ins.

| Area | Boards | Owner | Web | Android |
| --- | --- | --- | --- | --- |
| Foundations: switch, colours, fonts, tab bar, sidebar, More, + grid | 044, 045, 070, 071, 121 | build | done | done (tablet keeps the rail for now) |
| Sign in, setup list, invite, app lock, solo | 001–011 | thread 3 | done (setup list is `SetupCard`, for the build thread to mount on Today; PIN lock as board 010) | built (app lock stays the phone's own lock, not a PIN); emulator check pending |
| Today (submissive, Dominant, Yours, Coming up, Done fold) | 012–018, 028–032, 127 | build | done (Needs you cards per boards 029–030; desktop in two columns, boards 121/127) | done, not run on a device |
| Task actions: swipe, panel, proof, ritual, count, more time, send back | 013–027, 033–039 | build | tap panel, one-tap More time with Undo; finish, photo terms, count and send back are Panels (`screens/ActionPanels.tsx`), ritual runner restyled with a step timer | same (`today/WarmActionPanels.kt`), not run on a device |
| Safe call | 041–043 | thread 3 | done | built; emulator check pending |
| New: type grid and forms, recurrence, plans | 044–050 | build | type grid; task form as title + chips (a page on phones, a right drawer on desktop via `lib/taskForm.ts`, board 123; the time chip opens straight on a time field at the task's time, suggested times and All day under it); plan form is a Panel (`screens/PlanEditorScreen.tsx`: name, who / day / time / repeats chips, pickers under them); the clash sheet (050: all-at-once choice or one each, Keep / Move / Skip per task) and the plan view are Panels | type grid; task form as title + chips (the time chip opens straight on the clock at the task's time, suggested times and All day under it; seen in Android screens, Warm and Classic); plan form is a kit Panel (in `plans/Plans.kt`); clash sheet is a Panel (board 050); the plan view is still a Letters dialog |
| All tasks, task page, history, pause | 051–055, 123 | build | All tasks done (`screens/AllTasksScreen.tsx`); task page: eyebrow, title, week of tick boxes, figures, due row, actions and comments (`screens/TaskPageParts.tsx`); history (`screens/TaskHistoryList.tsx`); the fix-an-entry dialog is still Letters | All tasks done (`tasks/WarmTaskList.kt`); task page: eyebrow, title, week, figures, due row, actions and comments (`tasks/WarmTaskDetail.kt`; count and place tasks keep the shared row); history (`WarmHistoryRows`); the fix-an-entry dialog is still Letters |
| Calendar week and month (Combined) | 056–060, 122 | build | phone week and month done (no "Daily tasks" switch: the later Combined board has none); desktop week done as "Wide today, fitted" (picked Dec 31; `screens/WarmWeekDesk.tsx`) | week and month marks done; month plan lines run unbroken, one lane per long plan (up to 3), a dash for a short one, as on web; month overview still Letters rows |
| Rewards, spending, adjust | 061–066, 125 | build | done on the kit; the editor and Adjust (board 066: − and + in fives) are Panels (board 065's "Ask me first" is decided against: Jake, Jan 1 2027, the points are the submissive's to spend as they want) | done on the kit; editor, Adjust (board 066) and spend-to-get-out are Panels |
| Consequences | 067–069 | build | done on the kit; editor, picker and assign are Panels (board 068's "Due" and "Needs your approval" are on assign, where they live) | done on the kit; editor and assign are Panels |
| More | 070–071 | build | done | done |
| Rules, protocols, rule log | 072–077 | thread 2 | done (no "Agreed by both", "Propose a change" or "owned up" switch: no such features; Jake prefers them left out) | done |
| Notes, journal, history, mood chart | 078–083, 124 | thread 2 | done (mood chart is a Panel from the journal's header; tags and pin/private/let-edit in the note's ⋯ menu) | done |
| Limits | 084–085 | thread 2 | done (results, fill-in and Your limits from Settings share the icon answers; the saved image draws them too, Classic keeps diamonds) | done (Your limits uses the same steps and Panels; the saved image draws the icons, Classic keeps diamonds) |
| Agreement | 086–089 | thread 2 | done (Versions and past versions open in a Panel; sections edit in a Panel) | done (sections reorder by dragging their handle) |
| Scenes | 090–092 | thread 2 | done (logging a scene, your side and the morning after are Panels; sides stay hidden until you share yours, so no "Blind until" switch; the check-in time is the app's next morning) | done |
| Chastity | 093–095 | thread 2 | done (asks, time, photo check, keybox and starting a lock are Panels; no "Hide the time" switch on a running lock, since the app sets that only when the lock starts; "Set a time" kept) | done |
| Location, places, curfew | 096–099 | thread 3 | done | built; emulator check pending |
| Stats, monthly review | 100–102 | thread 3 | done | built; emulator check pending |
| Kits | 103–104 | thread 3 | done | built; emulator check pending |
| Your dynamic, pause, switcher, ended | 105–111 | thread 3 | done (pause takes a reason) | built; emulator check pending |
| Settings, features, notifications, appearance, AI access, delete | 112–118, 126 | thread 3 | done (Look: Warm / Classic in Theme; board 117's per-dynamic Connect Claude box not built, AI approval is per account) | built (Look row; no Light/Dark setting on Android); emulator check pending |
| Android notifications and widgets | 119–120 | build | n/a | buttons on reminders (Done, More time), approvals (Approve, Send back), curfew (I'm home) and asks for more time (Allow, Keep it) via `push/PushActions.kt`; widgets wear the Warm colours. Buttons need the phone unlocked (Android 12+; older versions open the app instead), none show with app lock on, and discreet mode uses plain labels (OK, Yes, Later, Open). Board 120's "Quick" widget: Done next ticks the next one-tap task; Safe call only opens the Safe call sheet (a home-screen tap never sends one), shown as the hand alone unless widget names are on. Not run on a device |
| Mood (and energy) check-ins, built last | `mood-energy/mood-energy.png`; feeling words and the by-day history in project files `mockups/mood-words/` (Jake, Jan 2 2027) | thread 3 | done (setting, chart, and `MoodAskCard` / `PartnerMoodCard` / `MoodNeedsYou` for the build thread to mount on Today); feeling words, alert words and the by-day history checked at 390 and 1440, Warm and Classic | built, with the two-step reminder notification; feeling words checked on the Android screens run (Warm); the partner card drops the name with one partner (Jake, Jan 2 2027), checked at 390 and 1440 and on the Android screens run, Warm and Classic; emulator check pending |
