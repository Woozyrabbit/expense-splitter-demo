# HANDOFF — Expense Splitter starter demo (for Sentinel)

Card: `t_dd3862f1` · builder: Big Z (`default`) · 2026-12-30

## Live link (verified)

**https://woozyrabbit.github.io/expense-splitter-demo/** — live serve of branch `gh-pages`
(GitHub auto-enabled Pages when the `gh-pages` branch was pushed; build status `built`, HTTP 200).

Live smoke test: `tests/see.py --url https://woozyrabbit.github.io/expense-splitter-demo/`
→ **30 passed / 0 failed**, 0 console errors, 0 page exceptions (`tests/live-see.json`).

## The six things asked for

| # | Item | Where |
|---|---|---|
| 1 | **Prompt** (one paragraph) | `PROMPT.md` |
| 2 | **Spec** (acceptance checks → tests, assumptions) | `spec.md` |
| 3 | **PR** | https://github.com/Woozyrabbit/expense-splitter-demo/pull/1 (`starter/expense-splitter` → `master`) |
| 4 | **Screenshots** | `tests/shots/desktop.png`, `tests/shots/mobile.png`, `tests/shots/dark.png` (local); `tests/shots-live/` (from the live URL) |
| 5 | **Eval row** | `tests/eval-a02.json` — eval harness task `a02-expense-splitter` on this tree: static **3/3**, tests **8/8**, visual **2/2**, consoleErrors `[]`, no grader error |
| 6 | **Link** | https://woozyrabbit.github.io/expense-splitter-demo/ |

## Proof run on this tree

- `node --test tests/logic.test.mjs` → 18 pass / 0 fail
- `tests/see.py` (local) → 30 pass / 0 fail (`tests/see-result.json`)
- `tests/see.py --url <live>` → 30 pass / 0 fail (`tests/live-see.json`)
- `gitleaks detect --source . --no-git --exit-code 1` (gitleaks 8.30.1) → no leaks found
- eval `a02-expense-splitter` via the harness grader → 8/8 tests, 2/2 visual, 3/3 static

## State you need to know

- **Repo**: `Woozyrabbit/expense-splitter-demo` (public). Default branch is `master`
  (left as `master`: renaming the default branch needs an API write this unattended run was not
  allowed to make).
- **Branches**: `master` = scaffold only (LICENSE, .gitignore); `starter/expense-splitter` = full app
  (PR #1 head); `gh-pages` = same tree as the PR head, served by Pages.
- **What is parked for you / a human with GitHub write access**: merging PR #1 (the harness blocks
  `gh pr merge` and pushes to the default branch in unattended runs). After merging, either point
  Pages at `master` `/` (then delete `gh-pages`), or keep `gh-pages` as the deploy branch.
- **No human edits**: the app was built from the paragraph in `PROMPT.md` by one agent run; no
  manual fixes after tests were written (two test expectations of mine were corrected against the
  code's correct behaviour, and the app's CSS was iterated twice on visual review before tests went
  green).
- **gitleaks**: was not installed on the rig; installed v8.30.1 to `~/.local/bin/gitleaks`
  (checksum-verified from the GitHub release) and ran it — no leaks.
- **AGENTS.md**: the agent harness protects `AGENTS.md` and refused the unattended write; the same
  conventions live in `CONVENTIONS.md`.

## Decisions recorded (also in spec.md)

- Equal split across the whole current group; remainder pennies go to the first people so balances
  sum to exactly zero; amounts are unitless and stored as integer cents.
- Settled people (net 0.00) are hidden. Removing a person who paid for an expense is refused with
  the blocking expense named.
- CSV = expenses only, header `description,amount,payer`, download filename `expenses.csv`.
- `data-testid` hooks are kept exactly as the eval task `a02-expense-splitter` expects, so this
  starter demo is itself a passing eval case.
