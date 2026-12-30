# Goals app

A private goal tracker for one person, on iPhone (Home Screen web app) and computer.

## Structure
Area > yearly goal > quarterly goal > weekly task. Habits run alongside and are logged per day.

Quarterly goal types
- `count`: reach a number by quarter end (or a due date). Shows pace.
- `monthly`: a number each month. Shows this month's pace.
- `once`: done or not, optional due date.
- `judge`: no tracking. Rated met / partly / missed once, at quarter end.

## Rules
- Checking off is press and hold (about half a second). The circle fills, then ticks. Items needing several a day need one hold each. Holding a finished item clears it.
- A finished task adds to its linked count goal.
- Weekly score: every task and habit weighs the same. Habits earn partial credit. Moved and dropped tasks count as missed. Scrolling is logged, not scored. One workout week a month may be one short.
- Weeks run Monday to Sunday. Past days can be filled in for 7 days.
- Changing a goal's wording, target, type or due date keeps the old version.
- No activity for 7 days shows a fresh start instead of a backlog.

## Hosting and sync
- Code: GitHub Pages. No goals in this repo.
- Data: one `data.json` in a separate private repo, read and written through the GitHub API.
- Each device holds a GitHub key limited to that one repo. Without it the site shows only a setup screen.
- Each change is stored as a small edit, replayed on the newest copy before saving. If another device saved first, GitHub rejects the write and the app retries, so neither device's edits are lost.

## Not included
Written reviews (kept in Google Docs), journal text, networking tracker, grades.
