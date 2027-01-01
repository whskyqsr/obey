#!/bin/bash
# Seeds Sam (Dominant) and Kitten (submissive) on a local dev API (DEV_AUTH=1, port 3000) for screen renders.
set -euo pipefail
cd "$(dirname "$0")"
REL=$(bash seed-tasks.sh | tail -1)
export REL
bash seed-rewards.sh
for f in seed2 seed-limits seed-agree seed-scenes seed-chastity seed-plans seed-mood seed-week; do python3 $f.py "$REL" || echo "seed $f failed"; done
echo "seeded $REL"
