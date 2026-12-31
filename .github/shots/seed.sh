# Temporary (round 3 build): seeds Sam (Dominant) and Kitten (submissive) with tasks, rewards and consequences.
set -euo pipefail
cd "$(dirname "$0")"
REL=$(bash seed-tasks.sh | tail -1)
REL=$REL bash seed-rewards.sh
echo "seeded $REL"
