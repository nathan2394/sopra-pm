# SOPRA PM — What changed, and how to use it

Everything below follows the enhancement guideline: **no new tables**, only columns,
API and UI. The live database already has all of it, and the **backend is deployed**.
The **frontend is not yet rebuilt**, so the screens marked ⏳ appear once it is.

---

## 1. Daily tasks now have a real date  ✅ API · ⏳ screen

**The problem.** "Today's tasks" was worked out from `CreatedAt`/`UpdatedAt`. Fixing a
typo on a two-week-old task dragged it into today. There was no way to plan tomorrow.

**Now.** Every task carries `WorkDate` — the day the work is *for*. All 117 existing
tasks were backfilled, so nothing disappeared.

Three dates that used to be one:

| Field | Means |
|---|---|
| `work_date` | the day this task is planned for |
| `completed_at` | the moment it was actually finished |
| backlog `actual_date` | the day the deliverable was delivered |

**How to use it**

- Creating a task takes a date; leave it blank and it means today.
- Moving a task to tomorrow is just changing its work date — it leaves today's list
  and appears on tomorrow's.
- Marking a task Complete stamps `completed_at`. Reopening clears it, so that field
  always means "finished at", never "last touched".
- `daily_note` is the person's own note for the day.

```bash
# plan a task for Wednesday
POST /api/backlog/{id}/tasks
{ "title": "Validate QC COA", "assignee_id": 5, "work_date": "2026-10-07" }

# a developer's day
GET /api/tasks/daily?date=2026-10-07&member_id=5

# what slipped: still open, day already passed
GET /api/tasks/daily?overdue=true

# what is stuck
GET /api/tasks/daily?has_blocker=true
```

---

## 2. Sprint is a commitment, not a folder  ✅ API · ⏳ board header

**How to use it.** Open the Sprint Board and the header now reads:

```
CAPACITY 346 SP   COMMITTED 2 SP   DONE 0 SP   REMAINING 2 SP
Sprint progress 0%          1 blocked · 1 overdue · 6 carry-over
```

Progress is measured in **story points**, not task counts — five one-point chores is
not the same commitment as one five-point item. Task counts stay as supporting detail.

```bash
GET /api/sprints/{id}/metrics
```

Returns capacity, committed, done, remaining, progress, utilization, over-capacity,
item counts by status, risks, and the carry-over candidate list.

**Over-capacity is a warning, never a block.** Committing 24 SP against a 20 SP
capacity is allowed — sometimes deliberate — and the header simply says
`Over capacity +4 SP`.

**Closing a sprint.** Unfinished items are listed as carry-over candidates. Nothing
moves on its own; the PM decides:

```bash
POST /api/sprints/{id}/carry-over
{ "item_ids": [11, 19], "target_sprint_id": 23 }   # → next sprint
{ "item_ids": [11],     "target_sprint_id": null } # → back to unplanned backlog
```

A completed sprint rejects new work: *"NXS-011 cannot be assigned to completed sprint
Agustus W1."* **Unplanned backlog** needs no new status — it is simply an item with
no sprint.

---

## 3. Backlog answers questions in one query  ✅ API · ⏳ filters in UI

```bash
GET /api/backlog?unplanned=true       # not in any sprint        → 4 today
GET /api/backlog?overdue=true         # past target, not Done    → 13 today
GET /api/backlog?has_blocker=true     # a task underneath is stuck → 7 today
GET /api/backlog?target_from=2026-10-01&target_to=2026-10-31
GET /api/backlog?release_code=REL-2026-10-09
GET /api/backlog?deployment_status=Ready
```

Every item also carries its task roll-up, computed once in SQL:

```json
"task_summary": { "total": 5, "complete": 4, "incomplete": 1, "blocked": 1 }
```

So a list screen never has to fetch tasks per row to show progress.

---

## 4. Blockers can now ask someone for help  ✅ API · ⏳ button

A blocker said "this is stuck". It never said **who** could unstick it. The
`PendingSupports` table was already there with the right shape, unused — it is now
wired up.

```bash
POST /api/tasks/{taskId}/support
{ "message": "Need the QC question list", "target_member_id": 8 }

GET   /api/supports?status=WAITING        # my queue
GET   /api/supports?target_member_id=8    # what is waiting on me
PATCH /api/supports/{id}  { "status": "RESOLVED" }
```

Each request carries the task, backlog item, project and both people, so the person
receiving it has the context without asking.

---

## 5. Releases without a releases table  ✅ API · ⏳ Deployment Planner

Items sharing a `ReleaseCode` are one release. Four new fields on a backlog item:
`ReleaseCode`, `DeploymentEnvironment` (Dev/UAT/Production), `DeploymentStatus`
(Not Ready/Ready/Deployed/Rolled Back), `DeploymentDate`.

**How to use it** — the **Deployments** page:

1. It lists delivered work (Done / In Review) not yet in a release.
2. Tick the items going out together.
3. Give the release a code, e.g. `REL-2026-10-09`, and press Add.
4. Set environment, status and date per item as it moves.

**Deliberate limit:** this records the *current* deployment state, not a history. One
item deployed Dev → UAT → Production keeps only the latest. A real deploy history
needs an event table, which the guideline rules out for now.

---

## 6. Phases are ordered  ✅ data

`PhaseOrder` was derived from the phase number — `Phase 1`→1, `Phase 2`→2, `BUGS`→
unordered so it sorts last. 70 of 87 items got an order without anyone retyping
anything. The Roadmap can group Project → Phase → Backlog whenever that view is built.

---

## 7. Data quality is checkable  ✅ API

```bash
GET /api/admin/data-integrity
```

Twelve checks, read-only, never repairs. It matters because the live database has
lost most of its foreign keys — integrity now rests on the API alone, and this is how
you find out when something slipped past it.

Failing today:

| Check | Count | What it means |
|---|---:|---|
| `orphan_activity` | 10 | comments/changes whose backlog item was deleted |
| `task_legacy_status` | 117 | migration 007 not run — harmless, API normalises on read |
| `sprint_overlap_same_quarter` | 3 | `September W5` vs `W4`, `NOT PLANNED` vs October |

---

## 8. Effort tracking  ✅ API, optional

`estimated_hours` / `actual_hours` on a task. Nothing requires them; they exist so
workload can eventually be measured in effort rather than task count, because task
size varies enormously.

---

## What is NOT done

- **Telegram reminders.** The data is ready (`TelegramId`, `IsActive`, `WorkDate`),
  but there is no bot token in the configuration. Supply one and the 08:00 / 12:00 /
  16:30 triggers can be wired.
- **Roadmap phase-primary view.** `PhaseOrder` is populated and waiting; the page
  still groups quarter → sprint.
- **Task audit trail.** Task edits are still silent. Deliberately deferred — adding
  task events to `Activity` risks a second class of orphan rows until the missing
  foreign keys are dealt with.
- **Migration 007.** Left unrun on purpose, per §33.

---

## One behaviour change to expect

The weekly report window went from ~55 tasks to **97**. It now selects on `WorkDate`
instead of "created or touched in this week", so work done during the week but last
edited outside it is included, and vice versa. If Friday's numbers look different to
the team, this is why.
