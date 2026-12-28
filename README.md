# Daily Compass

Daily Compass is a personal, editable daily schedule and learning companion.

GitHub is the source of truth for the schedule. Muse reads the config, shows the day on iPhone, records completion, and checks in when a section is ending so missed tasks can be finished, moved, or consciously dropped.

## Structure

```text
config/
  schedule.json          Recurring sections, tasks and check-in times
  overrides/
    YYYY-MM-DD.json      One-day additions, removals and moves
data/
  completions/
    YYYY-MM-DD.json      What was completed, moved or dropped that day
docs/
  how-it-works.md        Editing guide and data formats
code/                    Personal code folder
```

## Editing

- Change the recurring routine in `config/schedule.json`.
- Add something for one day only in `config/overrides/YYYY-MM-DD.json`.
- Or simply tell Muse what to add, move or remove; Muse can update the relevant file for you.

The `code/` folder is for personal use. Muse should not edit it unless explicitly asked.
