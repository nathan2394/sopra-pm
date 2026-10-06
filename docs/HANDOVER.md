# SOPRA PM — System Handover Pack

Generated 5 Oct 2026 from the **live database** (`SOPRA_PM` on `sopra-db.sopra.services`)
and the running API. The numbered files in `database/migrations/` no longer describe
the database accurately — see "Schema drift" below. Use
[`database/schema_current.sql`](../database/schema_current.sql) as the source of truth.

---

## 1. Database schema

Full DDL: [`database/schema_current.sql`](../database/schema_current.sql) — generated from
`sys.tables` / `sys.columns` / `sys.foreign_keys`, so it is what the server actually runs.

### Tables

| Table | Rows | Purpose |
|---|---:|---|
| `TeamMembers` | 16 | People. Also the login account (`Email` + bcrypt `PasswordHash`); no separate users table. Carries `TelegramId` and `IsActive` that no code reads yet. |
| `Projects` | 16 | Top-level grouping. `Code` (NXS, TMS…) prefixes every backlog ref. |
| `Sprints` | 22 | Weekly buckets, `<Month> W<n>`, one quarter at a time. |
| `BacklogItems` | 87 | The deliverable. Carries 4 assignee roles, sprint, phase, dates, `Url`. |
| `Tasks` | 117 | Daily work under a backlog item. One assignee, own status, optional `Blocker`. Since migration 008 also `WorkDate` (the day the work is for), `CompletedAt`, `DailyNote`. |
| `BacklogAttachments` | 9 | Images/PDFs stored in-row (`VARBINARY(MAX)`). |
| `Activity` | 272 | Comments + auto-logged field changes on backlog items. |
| `PendingSupports` | 4 | Cross-member support requests. **Not surfaced in any UI yet.** |
| `UserSessions` | 0 | Empty. **Unused** — auth is stateless JWT. |
| `BacklogItemsBU` | 42 | Backup copy of BacklogItems. **Not referenced by any code.** |

### ERD

```mermaid
erDiagram
    TeamMembers ||--o{ Projects : owns
    TeamMembers ||--o{ Tasks : "assigned"
    TeamMembers ||--o{ Activity : "actor"
    TeamMembers ||--o{ BacklogAttachments : "uploaded"
    TeamMembers ||--o{ PendingSupports : "requester/target"
    Projects    ||--o{ BacklogItems : groups
    Sprints     ||--o{ BacklogItems : schedules
    BacklogItems ||--o{ Tasks : "broken into"
    BacklogItems ||--o{ BacklogAttachments : has
    BacklogItems ||--o{ Activity : "logged on"
    Tasks        ||--o{ PendingSupports : "raises"

    TeamMembers {
        int Id PK
        nvarchar Name
        nvarchar Role "Backend Dev | QA | AI Engineer | UI-UX | Product Manager"
        nvarchar Email "login"
        nvarchar PasswordHash "bcrypt; NULL = login disabled"
        nvarchar Areas "comma-separated"
        int CapacitySp
    }
    Projects {
        int Id PK
        nvarchar Name
        nvarchar Code "ref prefix"
        int OwnerId FK
        nvarchar Status "Active | Paused | Completed | Archived"
    }
    Sprints {
        int Id PK
        int SprintNumber UK
        nvarchar Name
        nvarchar Quarter
        date StartDate
        date EndDate
        nvarchar Status "Planned | Active | Completed"
    }
    BacklogItems {
        int Id PK
        nvarchar WbRef UK "PROJECTCODE-NNN"
        nvarchar Title
        int ProjectId FK
        int SprintId FK
        int DevAssigneeId FK
        int QaAssigneeId FK
        int UiuxAssigneeId FK
        int DataEngAssigneeId FK "AI Engineer"
        nvarchar Status "Backlog | In Progress | Pending | In Review | Done"
        nvarchar Phase
        date TargetDate
        date ActualDate "delivery date"
        int PercentDone
        nvarchar Url
    }
    Tasks {
        int Id PK
        nvarchar Title
        int BacklogItemId FK
        int AssigneeId FK
        varchar Status "Complete | Incomplete"
        nvarchar Blocker
        datetime CreatedAt
        datetime UpdatedAt
    }
    BacklogAttachments {
        int Id PK
        int ItemId FK
        nvarchar Name
        nvarchar ContentType
        varbinary Data
    }
    Activity {
        int Id PK
        int ItemId "NO FK - see drift"
        nvarchar Kind "comment | change"
        int ActorId FK
        nvarchar Field
        nvarchar FromValue
        nvarchar ToValue
    }
```

### Two status vocabularies — do not conflate

| | Values |
|---|---|
| `BacklogItems.Status` | `Backlog`, `In Progress`, `Pending`, `In Review`, `Done` |
| `Tasks.Status` | `Complete`, `Incomplete` (older rows may say `Completed` / `In Progress`) |

`TaskEndpoints.Normalize()` and `taskStatus()` in `constants.js` fold the legacy
spellings. Migration `007` converts the stored values but **has not been run on the
live database** — it still holds `Completed` / `In Progress`.

### Schema drift — worth knowing before any redesign

1. **`BacklogItems` has no foreign keys at all.** `ProjectId`, `SprintId` and the four
   assignee columns were declared with FKs in `schema.sql` but none exist on the server.
   Referential integrity is enforced only by the API.
2. **`Activity.ItemId` has no FK either**, and the `ON DELETE CASCADE` is gone —
   **10 Activity rows are already orphaned** (point at deleted backlog items).
3. `Tasks` FKs exist but have **no delete rule**, so the API deletes child tasks
   explicitly before deleting a backlog item.
4. `BacklogItemsBU`, `PendingSupports` and `UserSessions` are not read by the
   application.

---

## 2. Backend API

44 endpoints, ASP.NET Core 7 minimal APIs. Swagger at `/swagger` when `SWAGGER_ENABLED=true`.
Auth is a JWT bearer token from `POST /api/auth/login`; **three endpoints are public**:
`GET /api/`, `GET /api/health`, `POST /api/auth/login`, plus `GET /api/public/weekly`.

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login` · `GET /api/auth/me` |
| Team | `GET/POST /api/team` · `GET/PATCH/DELETE /api/team/{id}` |
| Projects | `GET/POST /api/projects` · `GET/PATCH/DELETE /api/projects/{id}` · `GET /api/projects/{id}/summary` |
| Sprints | `GET/POST /api/sprints` · `GET/PATCH/DELETE /api/sprints/{id}` |
| Backlog | `GET/POST /api/backlog` · `GET/PATCH/DELETE /api/backlog/{id}` · `GET /api/backlog/next-ref` |
| Tasks | `GET/POST /api/backlog/{id}/tasks` · `PATCH/DELETE /api/tasks/{id}` · `GET /api/tasks/daily` |
| Attachments | `GET/POST /api/backlog/{id}/attachments` · `GET/DELETE /api/attachments/{id}` |
| Activity | `GET /api/backlog/{id}/activity` · `POST /api/backlog/{id}/comments` · `DELETE /api/activity/{id}` |
| Dashboards | `GET /api/dashboard/summary` · `/quarterly` · `/sprint-velocity` · `/team-workload` |
| Reporting | `GET /api/insights/weekly` (token) · `GET /api/public/weekly` (**no auth**) |

JSON is snake_case both directions. Errors are `{"detail": "..."}`.

---

## 3. Pages

| Menu | What it does today |
|---|---|
| **Dashboard** | Portfolio totals, completion %, breakdown by priority and system, quarterly trend. |
| **Projects** | CRUD for projects; each has a detail page with phase roll-up and completion. |
| **Backlog** | The master list. Filter/search, grouped by project, full edit dialog (fields, reference URL, pasted screenshots/PDF, tasks, activity). WB ref auto-numbers from the project code. |
| **Sprint Board** | Kanban over one sprint, drag a card between Backlog / In Progress / In Review / Done. Clicking a card opens the same edit dialog. |
| **Daily Tasks** | Per-day task tracking: who did what, grouped by project → backlog item. Filters by date, member, project, status. |
| **Weekly Summary** | The management report — KPIs, risks, delivered items, composition charts with drill-down. Identical view to the public link. |
| **Sprints** | CRUD for sprints (number, name, quarter, dates, goal, capacity). |
| **Roadmap** | Quarter → sprint → item timeline with date/project/status filters, status and progress per line. |
| **Team** | CRUD for members, roles, areas, capacity; workload view. |
| **`/report/weekly`** | Public, no login, no navigation — the weekly report for management. |

---

## 4. One real lifecycle — Nexora Syneron (NXS)

Project `NXS · Nexora Syneron`, id 4, status Active, owner Nathan — **18 backlog items**.

```
PROJECT   NXS · Nexora Syneron  (owner: Nathan)
│
├─ NXS-002  Receiving Task List Production in Warehouse
│     status   In Progress · phase Phase 1
│     dates    target 2026-08-31 · actual 2026-09-22
│     sprint   September W4 (2026-09-22 → 2026-09-30)
│     people   dev Andre · qa Finta
│     ├─ task  Lokasi berdasarkan item yang di registrasi            Andre   Complete
│     ├─ task  field baru untuk replace UoM item...                  Andre   Complete
│     └─ task  filter task berdasarkan nomor PO / PDO                Andre   Complete
│     activity 11 entries (comments + field changes)
│
├─ NXS-011  Module COA untuk QC dan Checklist untuk Outbound
│     status   In Progress · sprint September W5
│     people   dev Andre · uiux Mukaram
│     ├─ task  modul input QC COA                     Andre    Complete
│     │        BLOCKER: butuh list pertanyaan diperlukan pada QC COA
│     ├─ task  validasi qc coa by item & by customer  Andre    Complete
│     ├─ task  update module input QC COA by Item     Andre    Complete
│     ├─ task  bug fix submit qc COA...               Andre    Complete
│     └─ task  Perbaikan DO atau surat jalan...       Mukaram  Complete
│
└─ NXS-019  Case 1 pallet ngeblocking ke 2 location
      status  Backlog · sprint Oktober W2 (2026-10-08 → 2026-10-14)
      people  dev Andre · uiux Mukaram
      tasks   none yet
```

**How each layer surfaces**

| Layer | Where it lives | Where it shows |
|---|---|---|
| Project | `Projects` | Projects page, Roadmap grouping, report charts |
| Backlog item | `BacklogItems` | Backlog page, Sprint Board card, Roadmap line |
| Sprint | `Sprints` ← `BacklogItems.SprintId` | Sprint Board, Roadmap, Sprints page |
| Task | `Tasks` ← `BacklogItemId` | Edit dialog, Daily Tasks, Weekly drill-down |
| Daily activity | `Tasks.CreatedAt/UpdatedAt` | Daily Tasks (per date), Weekly Summary (per week) |
| **Deployment** | **does not exist** | — |

### Gap: there is no deployment concept

Nothing in the schema records a release, environment, build or deploy date. The closest
proxy is `BacklogItems.ActualDate`, which the Weekly Summary reports as "Delivered This
Week" — but it is a date field a human types, not a deployment record. If deployment
tracking matters, that is a genuine addition (new table), not a reshape of what exists.

### Other gaps worth noting

- **No audit trail on tasks.** `Activity` logs backlog-item changes only; task edits are silent.
  (Enhancement guideline §31 — still open.)
- **No time tracking.** `CapacitySp` and `StoryPoints` exist but nothing records effort spent.
- **`PendingSupports` is orphaned** — 4 rows, a reasonable idea, no UI and no API.
- **Attachments live in the database** (`VARBINARY(MAX)`), fine at 9 rows, worth watching.
- **`TeamMembers.TelegramId` / `IsActive`** exist on the server but are not read or written
  by the API or the UI — presumably staged for a notification feature.
