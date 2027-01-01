# Temporary (round 3 build): seeds Sam (Dominant) and Kitten (submissive) with tasks, rewards and consequences.
set -euo pipefail
cd "$(dirname "$0")"
REL=$(bash seed-tasks.sh | tail -1)
REL=$REL bash seed-rewards.sh
for f in seed2 seed-limits seed-agree seed-scenes seed-chastity seed-clash; do REL=$REL python3 t2/$f.py $REL || echo "seed $f failed"; done
echo "seeded $REL"
