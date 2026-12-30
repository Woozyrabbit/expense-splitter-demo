#!/usr/bin/env python3
"""SEE + click-through check for the Expense Splitter demo.

Drives real headless Chromium through the main flow, desktop and mobile,
collects console errors, saves screenshots, and prints one JSON summary.

Run with a Python that has Playwright installed, e.g.:
  ~/bigz-work/megacook-fork/.venv/bin/python tests/see.py
Targets the local files by default; pass --url to test a deployed page.
"""
import argparse
import functools
import http.server
import json
import os
import re
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(HERE, "shots")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(root):
    handler = functools.partial(Quiet, directory=root)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}/"


def T(testid):
    return f'[data-testid="{testid}"]'


class Checker:
    def __init__(self):
        self.results = []

    def check(self, name, ok, detail=""):
        self.results.append({"id": name, "ok": bool(ok), "detail": str(detail)[:300]})
        return bool(ok)


def run(url, shots):
    os.makedirs(shots, exist_ok=True)
    ck = Checker()
    console_errors = []
    page_errors = []

    def attach(page):
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))

    def add_person(page, name):
        page.fill(T("person-input"), name)
        page.click(T("person-add"))

    def add_expense(page, desc, amount, payer):
        page.fill(T("expense-desc"), desc)
        page.fill(T("expense-amount"), str(amount))
        page.select_option(T("expense-payer"), label=payer)
        page.click(T("expense-add"))

    def balance_texts(page):
        return [el.inner_text() for el in page.query_selector_all(T("balance-row"))]

    def settlement_texts(page):
        return [el.inner_text() for el in page.query_selector_all(T("settlement-row"))]

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # ---------------- desktop main flow ----------------
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        attach(page)
        page.goto(url, wait_until="load", timeout=20000)

        ck.check("page-title", page.title() == "Expense Splitter", page.title())
        ck.check("no-console-errors-fresh-load", not console_errors, " | ".join(console_errors))

        # guard: no expense without people
        page.fill(T("expense-desc"), "Ghost lunch")
        page.fill(T("expense-amount"), "10")
        page.click(T("expense-add"))
        ck.check("expense-blocked-with-no-people", page.locator(T("expense-row")).count() == 0,
                 page.locator(T("expense-row")).count())

        # people
        for name in ("Ana", "Ben", "Cara"):
            add_person(page, name)
        opts = [o.inner_text().strip() for o in page.query_selector_all(T("expense-payer") + " option")]
        ck.check("payer-select-lists-three-people", opts == ["Ana", "Ben", "Cara"], opts)
        ck.check("person-rows-three", page.locator(T("person-row")).count() == 3,
                 page.locator(T("person-row")).count())

        # duplicate person rejected
        add_person(page, "ana")
        ck.check("duplicate-person-rejected", page.locator(T("person-row")).count() == 3)
        ck.check("person-error-shown", "already" in (page.inner_text("#person-error") or "").lower(),
                 page.inner_text("#person-error"))

        # first expense
        add_expense(page, "Dinner", 60, "Ana")
        ck.check("expense-row-added", page.locator(T("expense-row")).count() == 1)
        rows = balance_texts(page)
        ck.check("balances-after-dinner",
                 rows == ["Ana is owed 40.00", "Ben owes 20.00", "Cara owes 20.00"], rows)
        settle = settlement_texts(page)
        ck.check("settlement-after-dinner-single-payer",
                 len(settle) == 2 and all("pays Ana 20.00" in s for s in settle), settle)

        # second expense settles Ben
        add_expense(page, "Taxi", 30, "Ben")
        rows = balance_texts(page)
        joined = " | ".join(rows)
        ck.check("balances-after-taxi",
                 len(rows) == 2 and "Ana is owed 30.00" in joined and "Cara owes 30.00" in joined and "Ben" not in joined,
                 rows)
        settle = settlement_texts(page)
        ck.check("settlement-after-taxi", settle == ["Cara pays Ana 30.00"], settle)
        ck.check("total-spent", page.inner_text(T("total-spent")) == "90.00", page.inner_text(T("total-spent")))

        # bad inputs rejected
        for desc, amount in (("", "10"), ("Zero", "0"), ("Negative", "-5"), ("Junk", "abc")):
            add_expense(page, desc, amount, "Ana")
        ck.check("bad-expenses-rejected", page.locator(T("expense-row")).count() == 2,
                 page.locator(T("expense-row")).count())
        ck.check("expense-error-shown", len((page.inner_text("#form-error") or "").strip()) > 0,
                 page.inner_text("#form-error"))

        # reload keeps everything
        page.reload(wait_until="load")
        ck.check("reload-keeps-people", page.locator(T("person-row")).count() == 3)
        ck.check("reload-keeps-expenses", page.locator(T("expense-row")).count() == 2)
        ck.check("reload-keeps-balances", balance_texts(page) == ["Ana is owed 30.00", "Cara owes 30.00"],
                 balance_texts(page))
        ck.check("localstorage-written", page.evaluate("localStorage.length") > 0,
                 page.evaluate("localStorage.length"))

        # CSV export (text area + real download)
        with page.expect_download(timeout=5000) as dl:
            page.click(T("export-csv"))
        download = dl.value
        dl_path = download.path()
        with open(dl_path, "r", encoding="utf-8") as fh:
            downloaded = fh.read()
        csv_value = page.input_value(T("csv-output"))
        expected_csv = "description,amount,payer\nDinner,60.00,Ana\nTaxi,30.00,Ben"
        ck.check("csv-textarea", csv_value == expected_csv, csv_value)
        ck.check("csv-download-content", downloaded == expected_csv, downloaded[:200])
        ck.check("csv-download-filename", download.suggested_filename == "expenses.csv", download.suggested_filename)

        # remove the taxi (second row): balances recalculate, then re-add for the showcase
        page.locator(T("expense-remove")).nth(1).click()
        ck.check("remove-expense-updates",
                 page.locator(T("expense-row")).count() == 1
                 and balance_texts(page) == ["Ana is owed 40.00", "Ben owes 20.00", "Cara owes 20.00"],
                 balance_texts(page))
        add_expense(page, "Taxi", 30, "Ben")

        # showcase state for screenshots: richer group
        add_person(page, "Dan")
        add_expense(page, "Farmers market", 47.30, "Cara")
        add_expense(page, "Cinema tickets", 52.00, "Ana")
        rows = balance_texts(page)
        settle = settlement_texts(page)
        ck.check("showcase-balances-render", len(rows) >= 2 and len(settle) >= 1, {"rows": rows, "settle": settle})
        ck.check("no-horizontal-overflow-desktop",
                 page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 8)
        page.screenshot(path=os.path.join(shots, "desktop.png"), full_page=True)
        ctx.close()

        # ---------------- mobile ----------------
        ctx_m = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True,
                                    has_touch=True)
        pm = ctx_m.new_page()
        mob_errors = []
        pm.on("console", lambda m: mob_errors.append(m.text) if m.type == "error" else None)
        pm.on("pageerror", lambda e: mob_errors.append(str(e)))
        pm.goto(url, wait_until="load", timeout=20000)
        for name in ("Ana", "Ben", "Cara", "Dan"):
            pm.fill(T("person-input"), name)
            pm.click(T("person-add"))
        for desc, amount, payer in (("Dinner", 60, "Ana"), ("Taxi", 30, "Ben"), ("Farmers market", 47.30, "Cara"),
                                    ("Cinema tickets", 52, "Ana")):
            pm.fill(T("expense-desc"), desc)
            pm.fill(T("expense-amount"), str(amount))
            pm.select_option(T("expense-payer"), label=payer)
            pm.click(T("expense-add"))
        overflow = pm.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        ck.check("mobile-no-horizontal-overflow", overflow <= 8, overflow)
        ck.check("mobile-balances-render", len(balance_texts(pm)) >= 2, balance_texts(pm))
        ck.check("mobile-no-console-errors", not mob_errors, " | ".join(mob_errors))
        pm.screenshot(path=os.path.join(shots, "mobile.png"), full_page=True)
        ctx_m.close()

        # ---------------- dark mode desktop ----------------
        ctx_d = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
        pd = ctx_d.new_page()
        pd.goto(url, wait_until="load", timeout=20000)
        for name in ("Ana", "Ben", "Cara", "Dan"):
            pd.fill(T("person-input"), name)
            pd.click(T("person-add"))
        for desc, amount, payer in (("Dinner", 60, "Ana"), ("Taxi", 30, "Ben"), ("Farmers market", 47.30, "Cara"),
                                    ("Cinema tickets", 52, "Ana")):
            pd.fill(T("expense-desc"), desc)
            pd.fill(T("expense-amount"), str(amount))
            pd.select_option(T("expense-payer"), label=payer)
            pd.click(T("expense-add"))
        pd.click(T("export-csv"))
        pd.screenshot(path=os.path.join(shots, "dark.png"), full_page=True)
        ctx_d.close()

        browser.close()

    ck.check("no-page-exceptions", not page_errors, " | ".join(page_errors))
    ck.check("no-console-errors-desktop-flow", not console_errors, " | ".join(console_errors))

    passed = sum(1 for r in ck.results if r["ok"])
    summary = {
        "url": url,
        "checks": ck.results,
        "passed": passed,
        "failed": len(ck.results) - passed,
        "total": len(ck.results),
        "console_errors": console_errors + page_errors + mob_errors,
        "screenshots": sorted(os.path.join(shots, f) for f in os.listdir(shots) if f.endswith(".png")),
    }
    print(json.dumps(summary, indent=2))
    return 0 if summary["failed"] == 0 else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=None, help="test a deployed URL instead of the local files")
    ap.add_argument("--shots", default=SHOTS)
    args = ap.parse_args()
    httpd = None
    if args.url:
        url = args.url
    else:
        httpd, url = serve(ROOT)
    try:
        sys.exit(run(url, args.shots))
    finally:
        if httpd:
            httpd.shutdown()


if __name__ == "__main__":
    main()
