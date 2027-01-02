# Goals app

A private goal tracker for one person, on iPhone (Home Screen web app) and computer.

## Structure
Area > yearly goal > quarterly goal > weekly task. Habits run alongside and are logged per day.

Quarterly goal types
- `count`: reach a number by quarter end (or a due date). Shows pace.
- `monthly`: a number each month. Shows this month's pace and any missed months. Met only if every month is.
- `once`: done or not, optional due date.
- `judge`: no tracking. Rated met / partly / missed once, at quarter end.

## Rules
- Checking off is press and hold (about half a second). The circle fills, then ticks. Items needing several a day or week need one hold each, and a tap takes one back. Holding a finished single item clears it.
- A finished task adds to its linked count goal.
- Weekly score: every task and habit weighs the same. Habits earn partial credit. Moved and dropped tasks count as missed. Scrolling is logged, not scored. One workout week a month may be one short.
- Sleep and scrolling are logged in hours. The buttons move them by half an hour, or a number can be typed. Going below 0 clears the day, and only logged days count toward the average.
- Weeks run Monday to Sunday. Past days can be filled in for 7 days.
- The day ends at 5 AM.
- Changing a habit's target only affects that day onward.
- Each month has one Bible book, picked from the list of 66. Holding a chapter marks it read, and holding it again undoes that. Reading the last chapter finishes the book. Chapters are kept per book, so a book can run into the next month. Picking a book finished in an earlier month starts it over.
- A once-a-week habit named like “Read 50 pages” is tracked by page number: a start page and the page you’re on. Reaching the number in its name shows a Complete button, which checks it off. The next week starts from the last page, and a new book mid-week keeps the pages already read.
- Progress logged before or after a goal's quarter counts toward the goal.
- The last week of a quarter offers a wrap-up: judge goals, rate yearly goals, and move or drop what's unfinished. A moved count goal takes only what's left.
- Changing a goal's wording, target, type or due date keeps the old version.
- No activity for 7 days shows a fresh start instead of a backlog.

## Hosting and sync
- Code: GitHub Pages. No goals in this repo.
- Data: one `data.json` in a separate private repo, read and written through the GitHub API.
- The key is the GOALS_KEY secret of this repo. `.github/workflows/pages.yml` writes it into `key.js` on the published site only, so no device asks for one. By choice, anyone who opens the site can read and edit the goals, and the key can be read from the page, so it must only reach the data repo. The workflow refuses any other key.
- Without the secret, each device asks for a key once and keeps it in the link after the #.
- There is no web manifest linked, because its start address would drop the key from the Home Screen icon.
- Each change is stored as a small edit, replayed on the newest copy before saving. If another device saved first, GitHub rejects the write and the app retries, so neither device's edits are lost.

## Not included
Written reviews (kept in Google Docs), journal text, networking tracker, grades.
