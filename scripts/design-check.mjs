#!/usr/bin/env node
// Fails on UI patterns DESIGN.md bans. Files on an allowlist are known drift: remove each entry when its screen is matched to the mockup.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const walk = (dir, ext) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "node_modules" || f === "build" ? [] : walk(p, ext);
    return ext.some((e) => p.endsWith(e)) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
const web = walk(join(root, "apps/web/src"), [".tsx", ".ts"]);
const android = walk(join(root, "apps/android/app/src/main"), [".kt"]);

const rules = [
  {
    name: "Boxed text field on Android (use LettersField)",
    files: android,
    test: /\b(OutlinedTextField|material3\.TextField)\b|^import androidx\.compose\.material3\.TextField$/m,
    allow: [],
  },
  {
    name: "Card on Android (use hairlines)",
    files: android,
    test: /\b(Card|ElevatedCard|OutlinedCard)\(/,
    allow: [],
  },
  {
    name: "Material chip, segmented or tonal button on Android (use ChoiceChip, PillRow, TonalButton)",
    files: android,
    test: /\b(FilterChip|AssistChip|InputChip|SuggestionChip|SegmentedButton|SingleChoiceSegmentedButtonRow|FilledTonalButton|FilledTonalIconButton)\(/,
    allow: [],
  },
  {
    name: "Card on web (use hairlines)",
    files: web,
    test: /<Card\b/,
    allow: [],
  },
  {
    name: "Raw colour on web (use theme tokens)",
    files: web,
    test: /(bg|text|border|fill|stroke)-\[#[0-9a-fA-F]{3,8}\]|["'`]#[0-9a-fA-F]{6}\b/,
    allow: ["theme/", "components/PlaceMap.tsx", "components/SafeCall.tsx"],
  },
  {
    name: "Raw colour on Android (use MaterialTheme.colorScheme)",
    files: android,
    test: /\bColor\(0x/,
    allow: ["ui/theme/", "ui/SafeCall.kt"],
  },
  {
    name: 'Capital "Submissive" in user-facing text (always lowercase)',
    files: [...web, ...android],
    test: /"[^"]*(?<![.\w])Submissive\b[^"]*"|>[^<{]*(?<![.\w])Submissive\b/,
    allow: [],
  },
  {
    name: "Explainer help text in Settings (DESIGN.md: no explainers)",
    files: web.filter((f) => /pages\/Settings\.tsx|components\/(NotificationTypes|QuietHours|AppLock)\.tsx$/.test(f)),
    test: /\bhelp="/,
    allow: [],
  },
  {
    name: "Date or time picker dialog on Android (use DatePickerSheet or Sheet)",
    files: android,
    test: /\b(DatePickerDialog|TimePickerDialog)\(/,
    allow: [],
  },
  {
    name: 'Create button labelled "New <thing>" on Android top bar (use "New" or +)',
    files: android,
    test: /ExtendedFloatingActionButton\([^)]*text = \{ Text\("New \w+/,
    allow: [],
  },
];

let failed = 0;
for (const r of rules) {
  for (const f of r.files) {
    const rel = relative(root, f);
    if (r.allow.some((a) => rel.includes(a))) continue;
    readFileSync(f, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (line.trim().startsWith("//") || line.trim().startsWith("*")) return;
        if (r.test.test(line)) {
          failed++;
          console.log(`${rel}:${i + 1}  ${r.name}\n    ${line.trim().slice(0, 140)}`);
        }
      });
  }
}
// An AlertDialog is only for a short yes/no confirm. One that holds a field, a picker, a choice or a list is a form
// and should be a Sheet (DESIGN.md, Look). This spans lines, so it's checked call by call rather than line by line.
const formParts = /\b(LettersField|TextField|TimePicker|DatePicker|ChoiceChip|PillSegment|PillRow|RadioButton|Checkbox|DiamondCheckbox|Switch|LettersChip|LazyColumn)\(/;
for (const f of android) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/\bAlertDialog\(/g)) {
    let i = m.index + m[0].length;
    for (let depth = 1; depth && i < src.length; i++) depth += src[i] === "(" ? 1 : src[i] === ")" ? -1 : 0;
    const part = src.slice(m.index, i).match(formParts);
    if (part) {
      failed++;
      console.log(`${relative(root, f)}:${src.slice(0, m.index).split("\n").length}  Form in an AlertDialog on Android (use Sheet)\n    holds ${part[1]}`);
    }
  }
}
// Allowlist entries that no longer match anything should be removed, so the list stays a true record of drift.
for (const r of rules)
  for (const a of r.allow) {
    const hits = r.files.filter((f) => relative(root, f).includes(a) && readFileSync(f, "utf8").split("\n").some((l) => r.test.test(l)));
    if (!hits.length) {
      failed++;
      console.log(`Allowlist entry "${a}" under "${r.name}" no longer matches: remove it from scripts/design-check.mjs.`);
    }
  }
if (failed) {
  console.log(`\n${failed} design problem(s). See DESIGN.md.`);
  process.exit(1);
}
console.log("Design check passed.");
