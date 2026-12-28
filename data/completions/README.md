# Daily completions

One file per date, named `YYYY-MM-DD.json`, records what happened that day.

Example:

```json
{
  "date": "2026-12-29",
  "tasks": {
    "sql-practice": {
      "status": "completed",
      "completed_at": "2026-12-29T09:15:00+05:30"
    },
    "react-learning": {
      "status": "moved",
      "moved_to": "2026-12-30",
      "note": "Too tired tonight; protecting sleep."
    }
  }
}
```

Useful statuses are `completed`, `moved`, `dropped`, and `missed`. The point is honest patterns over time, not a perfect streak.
