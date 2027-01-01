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

// Round 3 screens (design/WARM.md): web files under src/screens, Android files named Warm*.kt. They build on the kit
// (components/kit.tsx, ui/kit/Kit.kt), so raw values and home-made versions of kit parts fail here. The kit itself
// and the theme are where those values live.
const webScreens = web.filter((f) => f.includes("/src/screens/"));
const androidScreens = android.filter((f) => /\/Warm[^/]*\.kt$/.test(f));

const rules = [
  {
    name: "Raw colour in a round 3 screen (use theme colours: text-primary, text-warn, …)",
    files: webScreens,
    test: /#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl)\(|(bg|text|border|fill|stroke|from|to)-\[(?!length)/,
    allow: [],
  },
  {
    name: "Raw font size in a round 3 screen (use a kit type role: text-row, text-row-sub, text-group, …)",
    files: webScreens,
    test: /\btext-\[\d|\btext-(xs|sm|base|lg|\d?xl)\b|fontSize/,
    allow: [],
  },
  {
    name: "Raw corner size in a round 3 screen (use rounded-md/lg/xl/2xl, which each look sets)",
    files: webScreens,
    test: /\brounded(-[a-z]{1,2})?-\[/,
    allow: [],
  },
  {
    name: "Page width set by a round 3 screen (the shell sets it: lib/design.ts pageWidth, WARM.md \"Page width\")",
    files: webScreens,
    test: /\b(?:[a-z0-9]+:)?max-w-(?:xl|[2-7]xl|screen\S*|none|full)\b|\b(?:[a-z0-9]+:)?mx-auto\b/,
    allow: [],
  },
  {
    name: "Two columns in a standard-width round 3 screen (standard pages stay one column; WARM.md \"Page width\")",
    files: webScreens,
    test: /\b(?:md|lg|xl):grid-cols-2\b/,
    // Wide pages (lib/design.ts WIDE) may split.
    allow: ["apps/web/src/screens/RewardsScreen.tsx"],
  },
  {
    name: "Home-made overlay, dialog or card in a round 3 screen (use Panel, Confirm, Rows from components/kit)",
    files: webScreens,
    test: /fixed inset-0|createPortal|<Dialog\b|<FormSheet\b|divide-y|rounded-xl border|<Section\b|<Empty\b|<Switch\b|<TextField\b|<Select\b|<Button\b|useConfirm\(/,
    allow: [],
  },
  {
    name: "Raw colour in a round 3 screen on Android (use MaterialTheme.colorScheme or the kit's warn)",
    files: androidScreens,
    test: /\bColor\(0x|\bColor\.(Red|Black|White|Gray|Green|Blue|Yellow)\b|WarmGold/,
    allow: [],
  },
  {
    name: "Raw sp size in a round 3 screen on Android (use KitType or MaterialTheme.typography)",
    files: androidScreens,
    test: /\b\d+(\.\d+)?\.sp\b/,
    allow: ["ui/today/WarmToday.kt", "ui/WarmChrome.kt"],
  },
  {
    name: "Raw corner size in a round 3 screen on Android (use MaterialTheme.shapes)",
    files: androidScreens,
    test: /RoundedCornerShape\(\d/,
    allow: ["ui/today/WarmToday.kt", "ui/WarmChrome.kt"],
  },
  {
    name: "Home-made panel, dialog, button or field in a round 3 screen on Android (use the kit: Panel, Confirm, RowButton, TextInput, …)",
    files: androidScreens,
    test: /\b(ModalBottomSheet|AlertDialog|Sheet|OutlinedButton|BasicTextField|LettersField|ChoiceChip|SectionHeader|EmptyBox)\(|\bmaterial3\.Button\(|\.cardSlice\(/,
    allow: ["ui/today/WarmToday.kt", "ui/WarmChrome.kt"],
  },
  {
    name: "Old design's shared part in a round 3 screen on Android (use the kit: ListRow, Check, Rows, Panel, …)",
    files: androidScreens,
    test: /\b(OccurrenceRow|CountRing|ListItem|Diamond|DiamondCheckbox|TonalButton|PillRow|LettersChip)\(/,
    allow: [],
  },
  {
    name: "Old design's shared part in a round 3 screen on web (use the kit: ListRow, Check, Rows, Panel, …)",
    files: webScreens,
    test: /<(TaskRow|RowGroup|RowLink|Diamond|DiamondCheckbox|ListItem|PillRow|Chip)\b/,
    allow: [],
  },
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
// The kit's Group already draws its rows' card on Android, so a Rows directly inside it is a card in a card.
for (const f of android) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/\bGroup\([^)]*\)\s*\{\s*(?:app\.obey\.ui\.kit\.)?Rows\b/g)) {
    failed++;
    console.log(`${relative(root, f)}:${src.slice(0, m.index).split("\n").length}  Rows inside a Group on Android (Group already draws the card)`);
  }
}
// Allowlist entries that no longer match anything should be removed, so the list stays a true record of drift.
// An old shared part that round 3 pages still reach through older screens hands over to its round 3 twin, so no list
// can show the old one by mistake (design/WARM.md "Old parts").
const handovers = [
  ["apps/android/app/src/main/java/app/obey/ui/today/OccurrenceRow.kt", /^fun OccurrenceRow\([\s\S]*?^\) \{\n(?:\s*\/\/[^\n]*\n)*[^\n]*WarmOccurrenceRow\(/m],
];
for (const [file, test] of handovers) {
  if (!test.test(readFileSync(join(root, file), "utf8"))) {
    console.log(`✗ Old part without its round 3 hand-over\n    ${file}`);
    failed++;
  }
}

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
