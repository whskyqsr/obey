# Pulls the screenshots out of an "Android screens" run's log into a folder (artifact downloads are blocked in some containers).
# Usage: gh api repos/whskyqsr/obey/actions/jobs/<job id>/logs > log.txt; python3 fetch.py log.txt out/
import base64, os, re, sys

out = sys.argv[2]
os.makedirs(out, exist_ok=True)
name, parts = None, []
for line in open(sys.argv[1], encoding="utf-8", errors="replace"):
    line = re.sub(r"^\S+Z ", "", line.rstrip("\n"))
    if line.startswith("===SHOT "):
        name, parts = line.split()[1], []
    elif line.startswith("B64 ") and name:
        parts.append(line[4:])
    elif line.startswith("===END ") and name:
        open(os.path.join(out, name + ".png"), "wb").write(base64.b64decode("".join(parts)))
        print("saved", name)
        name = None
