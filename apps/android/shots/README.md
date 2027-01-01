# Android screens without an emulator

The **Android screens** workflow (`.github/workflows/android-screens.yml`) draws the real app on the JVM with
Robolectric and Roborazzi, signed in as the seeded Sam (Dominant) or Kitten (submissive), and saves a PNG for each
`shot` in `plan.txt`. It starts the dev API with sample data while Gradle compiles, so a run takes a few minutes
instead of the emulator's ~25. Use it for layout checks: Warm and Classic, every page and panel.

Keep the emulator for what Robolectric can't draw: notifications, widgets, the map (MapLibre is native code), the
phone's own unlock prompt, and anything that needs a real device. Screens here have no status bar, so the page starts
at the very top; boards show one.

## Running it

1. Edit `plan.txt` on your branch (see below) and push. A push to a `claude/` branch that changes this folder starts
   the workflow. To run it again without changing the plan:
   `gh api -X POST repos/whskyqsr/obey/actions/workflows/android-screens.yml/dispatches -f ref=<branch>`
   (or Actions tab > Android screens > Run workflow).
2. Screens come back as the `android-screens` artifact. Where artifact downloads are blocked, read them from the log:
   `gh api repos/whskyqsr/obey/actions/jobs/<job id>/logs > log.txt; python3 apps/android/shots/fetch.py log.txt out/`

It never runs on pull requests, so it is not a merge check.

## Plan

One step per line; `#` starts a comment.

| Step | Does |
| --- | --- |
| `user dom` / `user sub` | Starts a fresh app as Sam or Kitten, in Warm. `user sub classic` starts in Classic. Each `user` block is its own test, so one failing block doesn't stop the rest. |
| `tap Text` | Taps the first element whose text or description is exactly `Text`. Waits up to 10 s for it to appear. |
| `tapl Text` | Same, the last match (the More tab, when task rows also say "More"). |
| `tapc Text` | Taps the first element whose text contains `Text`. |
| `type Text` | Types `Text` into the first text field on screen. |
| `back` | System back. |
| `scroll` / `scrollup` | One swipe on the biggest scrolling area. |
| `wait 2` | Waits two seconds. |
| `shot name` | Saves `name.png` (the whole screen, with any open panel or dialog). |

A tap that finds nothing ends that block only: the screens it already saved stay, the other blocks still run, and the miss is listed (with the text that was on screen) in the log's "Missed steps" step and in `missed.txt`. The run itself fails only if the app doesn't build or no screen comes out.

## Sample data

`seed/seed.sh` runs against `localhost:3000` with dev sign-in on: tasks, rewards and consequences, rules and protocols,
notes and journal entries, Limits answers, an agreement with a proposed change, scenes, and a chastity lock. Add to
the seed scripts when a screen needs more. Use Sam and Kitten in sample data, never real people's names.

## Running it on your own machine

With Postgres and the API running (`DEV_AUTH=1`) and the seed loaded, from `apps/android`:

```
./gradlew testDebugUnitTest --tests 'app.obey.shots.*' -Pobey.apiBaseUrl=http://127.0.0.1:3000/ -Pfealty.shots=shots/plan.txt
```

Screens land in `apps/android/build/shots/`. Without `-Pfealty.shots`, `./gradlew test` skips them.
