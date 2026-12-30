# Expense Splitter — starter demo

**Live:** https://woozyrabbit.github.io/expense-splitter-demo/

One paragraph of plain English (`PROMPT.md`) went in; a working static web app came out: split
group expenses equally, see **who owes whom** (net balances plus the fewest payments that settle
the group), and **Export CSV** (`description,amount,payer`) to copy or download.

Everything runs in the browser. No build step, no dependencies, no network calls, no accounts —
state lives in `localStorage` under `expense-splitter-v1` and works offline.

![desktop](tests/shots/desktop.png)

## What it does

- **People** — add names (trimmed, case-insensitively unique); remove a person with `×` unless they
  have paid for an expense (then you are told which one to remove first).
- **Expenses** — description, positive amount to 2 decimals, who paid. Every expense is split
  equally across the current group; remainder pennies go to the first people so sums never drift.
- **Who owes whom** — a green/red net balance per person (`Ana is owed 40.00`, `Ben owes 20.00`,
  settled people hidden) and a "fewest payments to settle" list (`Cara pays Ana 30.00`).
- **Export CSV** — fills a copyable textarea and downloads `expenses.csv`, header
  `description,amount,payer`, one row per expense, RFC-style quoting for commas/quotes/newlines.
- **Guard rails** — no expense before there is a person; empty description, `0`, negatives, junk
  amounts and duplicates are refused with a visible message; corrupt `localStorage` is sanitised on
  load.
- **Look & feel** — responsive two-column desktop / single-column mobile, light and dark themes
  from `prefers-color-scheme`, labelled inputs, keyboard-friendly forms, no console errors.

## Files

```
index.html            markup + CSS (light/dark, responsive)
app.js                pure logic (money, split, balances, settleUp, CSV, state) + DOM wiring
tests/logic.test.mjs  18 Node unit tests (incl. 200 random-group property trials)
tests/see.py          Playwright SEE: 30 checks, desktop + mobile + dark, 3 screenshots
tests/shots/          desktop.png, mobile.png, dark.png
tests/eval-a02.json   eval harness output for task a02-expense-splitter
tests/see-result.json SEE output (30 passed / 0 failed)
PROMPT.md             the one-paragraph prompt
spec.md               acceptance checks mapped to tests + recorded assumptions
CONVENTIONS.md        repo conventions and commands for agents
```

## Run it locally

```bash
python3 -m http.server 8000          # then open http://127.0.0.1:8000/
# or just open index.html — ES modules need http(s) on some browsers, so the server is safer
```

## Test it

```bash
node --test tests/logic.test.mjs     # 18 unit tests, no dependencies
# SEE (needs Playwright + Chromium; on the rig: ~/bigz-work/megacook-fork/.venv/bin/python)
~/bigz-work/megacook-fork/.venv/bin/python tests/see.py
~/bigz-work/megacook-fork/.venv/bin/python tests/see.py --url https://woozyrabbit.github.io/expense-splitter-demo/
```

## Deploy

GitHub Pages serves `main` from the repo root (`/`). Push to `main`, Pages rebuilds, the link above
updates. No workflow, no build artifacts.

## License

MIT — see `LICENSE`.
