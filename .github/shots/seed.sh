# Temporary (round 3 build): seeds Sam (Dominant) and Kitten (submissive) with tasks, rewards and consequences.
set -euo pipefail
cd "$(dirname "$0")"
REL=$(bash seed-tasks.sh | tail -1)
REL=$REL bash seed-rewards.sh
REL=$REL bash seed-loc.sh
PGPASSWORD=obey psql -h localhost -U obey obey -c "with n as (select o.id, row_number() over (order by o.due_at) rn from occurrences o join task_series s on s.id=o.series_id where s.curfew_until is not null) update occurrences o set due_at = o.due_at - interval '7 days', status = (case when n.rn=4 then 'missed' when n.rn=7 then 'pending' else 'completed' end) from n where n.id=o.id and n.rn<=7"
echo "seeded $REL"
