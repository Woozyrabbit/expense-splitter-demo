# spec.md — Expense Splitter starter demo

Source of truth: `PROMPT.md` (one paragraph). Every acceptance check below maps to a test that
actually runs. Tests live in `tests/logic.test.mjs` (Node unit tests), `tests/see.py` (headless
Chromium click-through + screenshots), and the shared eval harness task
`a02-expense-splitter` (`tests/eval-a02.json`).

## Acceptance checks → tests

| # | Acceptance check | Test |
|---|---|---|
| A1 | `index.html` is a real page; no external network resources; every JS file parses | `a02-expense-splitter`: `index-html`, `offline`, `js-syntax` (eval static checks) |
| A2 | Adding people fills the "Paid by" select with exactly those names | `a02-expense-splitter-add-people-populates-payer`; SEE `payer-select-lists-three-people` |
| A3 | Blank / duplicate (case-insensitive) names are rejected with a message | unit `addPerson trims…`; SEE `duplicate-person-rejected`, `person-error-shown` |
| A4 | No expense can be added before there is at least one person | `a02-expense-splitter-expense-needs-a-person`; SEE `expense-blocked-with-no-people` |
| A5 | Blank description, zero, negative or non-numeric amounts are rejected; nothing is added | `a02-expense-splitter-rejects-bad-expense-input`; unit `parseAmountToCents rejects…`, `addExpense needs…`; SEE `bad-expenses-rejected`, `expense-error-shown` |
| A6 | 60 paid by Ana for 3 people → Ana is owed 40.00, Ben owes 20.00, Cara owes 20.00 | `a02-expense-splitter-first-expense-splits-equally`; unit `computeBalances: 60 paid by Ana…`; SEE `balances-after-dinner` |
| A7 | A second expense (30 paid by Ben) clears Ben; settled people are hidden | `a02-expense-splitter-second-expense-updates-balances`; unit `computeBalances: second expense settles Ben…`; SEE `balances-after-taxi` |
| A8 | "Who owes whom": fewest-payment settlement list clears every balance to the cent | unit `settleUp produces transfers…`, `penny remainders…`, `random groups…` (200 random trials); SEE `settlement-after-dinner-single-payer`, `settlement-after-taxi` |
| A9 | Everything survives a reload via localStorage; corrupted storage is sanitised | `a02-expense-splitter-survives-reload`; unit `sanitizeState is defensive…`; SEE `reload-keeps-*`, `localstorage-written` |
| A10 | Export CSV fills a copyable textarea AND downloads `expenses.csv` with header `description,amount,payer` and one row per expense | `a02-expense-splitter-csv-export-lists-expenses`; unit `expensesToCsv…`, `csvField escapes…`; SEE `csv-textarea`, `csv-download-content`, `csv-download-filename` |
| A11 | Removing an expense recalculates balances; removing a payer is refused until their expenses are gone | unit `removeExpense drops…`, `removePerson refuses…`; SEE `remove-expense-updates` |
| A12 | No console errors or page exceptions on load or through the flow | `a02-expense-splitter-no-console-errors`; SEE `no-console-errors-*`, `no-page-exceptions` |
| A13 | Desktop (1280×800) and mobile (390×844) render visibly, no horizontal overflow, light and dark themes | `a02-expense-splitter-render-desktop`, `render-mobile`; SEE `mobile-no-horizontal-overflow`, `no-horizontal-overflow-desktop`; screenshots `tests/shots/{desktop,mobile,dark}.png` |
| A14 | One page, no build step, no external libraries or fonts, works offline | eval static `offline`; app is `index.html` + `app.js` only |

## Recorded assumptions (INTAKE)

- **Equal split among the whole current group** for every expense (no per-expense participant picker,
  no weighted splits). Adding or removing a non-payer reshuffles shares across the group.
- **Amounts are unitless** (no currency symbol/selector) so balances read `Ana is owed 40.00` and the
  CSV stays `Dinner,60.00,Ana`. Internally all money is integer cents.
- **Remainder pennies** from an uneven split go to the first people in the group order
  (`10.00` among 3 → `3.34 / 3.33 / 3.33`), so balances always sum to zero to the cent.
- **Settled people (net 0.00) are hidden** from the balances list.
- **Removing a person who has paid** is refused rather than deleting or orphaning their expenses.
- **CSV** has expenses only: `description,amount,payer`.
- **Storage key** `expense-splitter-v1`; state is sanitised on load as untrusted input.
- **Demo test hook contract**: `data-testid` attributes (`person-input`, `person-add`, `person-row`,
  `expense-desc`, `expense-amount`, `expense-payer`, `expense-add`, `expense-row`, `balance-row`,
  `settlement-row`, `export-csv`, `csv-output`) are kept stable so the eval harness can grade this app
  as task `a02-expense-splitter`.
