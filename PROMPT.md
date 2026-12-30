# The one-paragraph prompt

> Build me a small expense-splitter web app I can open straight in the browser with no setup: let me add the people in our group, then add each expense with a description, an amount and who paid for it, and split every expense equally between everyone in the group so the app shows who owes whom — each person's net balance and the shortest list of payments that settles the group. Let me remove a mistaken expense and remove a person (unless they already paid for something), refuse nonsense input like a blank description, a zero or negative amount, a duplicated name, or an expense added before anyone is in the group — with a clear message each time, keep everything in localStorage so a reload brings it all back, and give me an Export CSV button that produces a `description,amount,payer` CSV in a copyable box and as a downloadable `expenses.csv`. No build step, no external libraries or fonts, one page that works offline, looks great on a phone and on a desktop in light or dark mode, and is fully labelled and keyboard-friendly.

## What it became

- Live link: https://woozyrabbit.github.io/expense-splitter-demo/
- Repo: https://github.com/Woozyrabbit/expense-splitter-demo
- Files: `index.html` (markup + CSS), `app.js` (logic + DOM wiring), `tests/` (unit, SEE, eval row), `tests/shots/` (screenshots).
