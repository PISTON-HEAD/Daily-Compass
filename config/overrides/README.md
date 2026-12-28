# One-day overrides

Create one file per date, named `YYYY-MM-DD.json`, when a change should apply to that day only.

Example:

```json
{
  "date": "2026-12-29",
  "add": [
    {
      "section": "afternoon",
      "id": "extra-sql-joins",
      "title": "Extra SQL joins practice",
      "duration_minutes": 20
    }
  ],
  "remove_task_ids": [],
  "move": [
    {
      "task_id": "react-learning",
      "to_section": "evening"
    }
  ],
  "notes": "Anything useful to remember about this day."
}
```

- `add` creates tasks for that date only.
- `remove_task_ids` hides recurring tasks for that date only.
- `move` changes a recurring task's section for that date only.
- The recurring routine in `../schedule.json` stays unchanged.
