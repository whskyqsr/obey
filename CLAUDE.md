# Working on Fealty

- Read [design/WARM.md](design/WARM.md) before changing anything a person sees, on web or Android: round 3 is the app's design and that file is binding. [DESIGN.md](DESIGN.md) still governs the Classic look (Letters colours, fonts, icons and navigation). `node scripts/design-check.mjs` (run in CI) enforces the parts a script can check.
- A UI change isn't finished until the screen matches its round 3 board at phone and desktop width and on Android, in both Warm and Classic, and the status table in [design/WARM.md](design/WARM.md) says so.
