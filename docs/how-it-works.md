# How Daily Compass works

## Daily flow

1. Muse reads `config/schedule.json`.
2. Muse applies that date's file from `config/overrides/`, if one exists.
3. The resulting Morning, Afternoon, Evening and Night tasks are shown on iPhone.
4. Ticking a task off updates that date's completion record.
5. Near each section's `check_in_time`, Muse checks for unfinished tasks and sends a short companion message only when something needs attention.
6. A missed task can be completed late, moved, or dropped. Rest is a valid decision, not a failure.

## Editing without Muse

Edit the JSON files directly in GitHub, including from the GitHub mobile app. Keep task `id` values stable once completion history exists; change the `title` freely.

## Editing through Muse

Examples:

- "Add 20 minutes of SQL joins tomorrow afternoon only."
- "Move React to the evening today."
- "Remove Gen AI revision this Sunday."
- "From next week, make Spring Boot 30 minutes instead of 45."

One-day requests belong in an override file. Permanent routine changes belong in `schedule.json`.
