// Expense Splitter — pure logic first, DOM wiring at the bottom.
// No dependencies, no build step. Imported by the page as an ES module and by
// the Node test suite directly.

export const STORAGE_KEY = "expense-splitter-v1";

/* ---------- money ---------- */

export function money(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return sign + Math.floor(abs / 100) + "." + String(abs % 100).padStart(2, "0");
}

// Parses a typed amount ("12", "12.5", "12.50") into integer cents.
// Rejects blanks, negatives, zero, exponents, more than 2 decimals.
export function parseAmountToCents(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return { ok: false, error: "Enter an amount." };
  if (!/^\d*(?:\.\d{1,2})?$/.test(s)) {
    return { ok: false, error: "Amount must be a positive number, like 12.50." };
  }
  const value = Number(s);
  const cents = Math.round(value * 100);
  if (!Number.isFinite(cents) || cents <= 0) {
    return { ok: false, error: "Amount must be more than zero." };
  }
  if (cents > 100000000) {
    return { ok: false, error: "Amount is too large (max 1,000,000.00)." };
  }
  return { ok: true, cents };
}

/* ---------- split / settle ---------- */

// Splits totalCents equally between n people without losing a cent:
// any remainder penny goes to the first people in the list.
export function splitEqual(totalCents, n) {
  if (!Number.isInteger(n) || n <= 0) return [];
  const base = Math.floor(totalCents / n);
  const rem = totalCents - base * n;
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) out[i] = base + (i < rem ? 1 : 0);
  return out;
}

// Net balance per person in cents: positive = is owed, negative = owes.
export function computeBalances(people, expenses) {
  const net = Object.create(null);
  if (!Array.isArray(people) || people.length === 0) return {};
  for (const name of people) net[name] = 0;
  for (const e of expenses || []) {
    if (!e || typeof e.payer !== "string" || !(e.payer in net)) continue;
    if (!Number.isInteger(e.amountCents) || e.amountCents <= 0) continue;
    net[e.payer] += e.amountCents;
    const shares = splitEqual(e.amountCents, people.length);
    for (let i = 0; i < people.length; i += 1) net[people[i]] -= shares[i];
  }
  return { ...net };
}

// Minimal-ish settlement: biggest debtor pays biggest creditor repeatedly.
export function settleUp(net) {
  const creditors = [];
  const debtors = [];
  for (const name of Object.keys(net)) {
    const v = net[name];
    if (v > 0) creditors.push({ name, cents: v });
    else if (v < 0) debtors.push({ name, cents: -v });
  }
  const order = (a, b) => b.cents - a.cents || a.name.localeCompare(b.name);
  creditors.sort(order);
  debtors.sort(order);
  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < creditors.length && j < debtors.length) {
    const c = creditors[i];
    const d = debtors[j];
    const pay = Math.min(c.cents, d.cents);
    if (pay > 0) transfers.push({ from: d.name, to: c.name, amountCents: pay });
    c.cents -= pay;
    d.cents -= pay;
    if (c.cents === 0) i += 1;
    if (d.cents === 0) j += 1;
  }
  return transfers;
}

/* ---------- CSV ---------- */

export function csvField(value) {
  const s = String(value);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function expensesToCsv(expenses) {
  const lines = ["description,amount,payer"];
  for (const e of expenses || []) {
    lines.push([csvField(e.desc), money(e.amountCents), csvField(e.payer)].join(","));
  }
  return lines.join("\n");
}

/* ---------- state ---------- */

export function emptyState() {
  return { people: [], expenses: [] };
}

// Defensive load: whatever is in localStorage is untrusted input.
export function sanitizeState(raw) {
  const out = emptyState();
  if (!raw || typeof raw !== "object") return out;
  const seen = new Set();
  for (const p of Array.isArray(raw.people) ? raw.people : []) {
    if (typeof p !== "string") continue;
    const name = p.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.people.push(name);
  }
  const people = new Set(out.people);
  let nextId = 1;
  for (const e of Array.isArray(raw.expenses) ? raw.expenses : []) {
    if (!e || typeof e !== "object") continue;
    const desc = typeof e.desc === "string" ? e.desc.trim().slice(0, 80) : "";
    const amountCents = typeof e.amountCents === "number" ? Math.round(e.amountCents) : NaN;
    if (!desc || !Number.isFinite(amountCents) || amountCents <= 0) continue;
    if (typeof e.payer !== "string" || !people.has(e.payer)) continue;
    out.expenses.push({ id: nextId, desc, amountCents, payer: e.payer });
    nextId += 1;
  }
  return out;
}

export function addPerson(state, raw) {
  const name = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Type a name first." };
  if (name.length > 40) return { ok: false, error: "Names can be at most 40 characters." };
  if (state.people.some((p) => p.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: '"' + name + '" is already in the group.' };
  }
  return { ok: true, state: { people: [...state.people, name], expenses: [...state.expenses] } };
}

export function addExpense(state, { desc, amountRaw, payer }) {
  if (state.people.length === 0) {
    return { ok: false, error: "Add at least one person before adding an expense." };
  }
  const text = String(desc ?? "").trim();
  if (!text) return { ok: false, error: "Give the expense a description." };
  if (text.length > 80) return { ok: false, error: "Descriptions can be at most 80 characters." };
  const parsed = parseAmountToCents(amountRaw);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const who = String(payer ?? "");
  if (!state.people.includes(who)) return { ok: false, error: "Pick who paid." };
  const nextId = state.expenses.reduce((m, e) => Math.max(m, e.id), 0) + 1;
  return {
    ok: true,
    state: {
      people: [...state.people],
      expenses: [...state.expenses, { id: nextId, desc: text, amountCents: parsed.cents, payer: who }],
    },
  };
}

export function removeExpense(state, id) {
  return { people: [...state.people], expenses: state.expenses.filter((e) => e.id !== id) };
}

// A person who paid for an expense can only be removed after those expenses are.
export function removePerson(state, name) {
  const blockers = state.expenses.filter((e) => e.payer === name);
  if (blockers.length > 0) {
    return {
      ok: false,
      error:
        name +
        " paid for " +
        (blockers.length === 1 ? '"' + blockers[0].desc + '"' : blockers.length + " expenses") +
        ". Remove those first.",
    };
  }
  return { ok: true, state: { people: state.people.filter((p) => p !== name), expenses: [...state.expenses] } };
}

/* ---------- DOM wiring (browser only) ---------- */

function initApp() {
  const doc = document;
  const byId = (id) => doc.getElementById(id);

  const personForm = byId("person-form");
  const personInput = byId("person-input");
  const personError = byId("person-error");
  const personList = byId("person-list");

  const expenseForm = byId("expense-form");
  const expenseDesc = byId("expense-desc");
  const expenseAmount = byId("expense-amount");
  const expensePayer = byId("expense-payer");
  const expenseError = byId("form-error");
  const expenseList = byId("expense-list");
  const expenseEmpty = byId("expense-empty");

  const balancesEl = byId("balances");
  const settlementsEl = byId("settlements");
  const balanceEmpty = byId("balance-empty");
  const totalSpentEl = byId("total-spent");

  const exportBtn = byId("export-csv");
  const copyBtn = byId("copy-csv");
  const csvOutput = byId("csv-output");

  if (!personForm || !expenseForm) return;

  let state = loadState();
  let csrfCopyTimer = 0;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? sanitizeState(JSON.parse(raw)) : emptyState();
    } catch {
      return emptyState();
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* private mode or full storage: the app still works for this visit */
    }
  }

  function setError(el, msg) {
    if (el) el.textContent = msg || "";
  }

  function el(tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function shareLabel(amountCents, n) {
    const shares = splitEqual(amountCents, n);
    if (shares.length === 0) return "";
    const lo = shares[shares.length - 1];
    const hi = shares[0];
    return lo === hi ? money(hi) + " each" : money(lo) + "–" + money(hi) + " each";
  }

  function renderPayerSelect() {
    const previous = expensePayer.value;
    expensePayer.textContent = "";
    if (state.people.length === 0) {
      const opt = el("option", "", "Add a person first");
      opt.value = "";
      expensePayer.appendChild(opt);
      return;
    }
    for (const name of state.people) {
      const opt = el("option", "", name);
      opt.value = name;
      expensePayer.appendChild(opt);
    }
    if (state.people.includes(previous)) expensePayer.value = previous;
  }

  function renderPeople() {
    personList.textContent = "";
    for (const name of state.people) {
      const li = el("li", "chip");
      li.setAttribute("data-testid", "person-row");
      li.appendChild(el("span", "chip-name", name));
      const x = el("button", "chip-x", "×");
      x.type = "button";
      x.setAttribute("data-testid", "person-remove");
      x.setAttribute("aria-label", "Remove " + name);
      x.addEventListener("click", () => {
        const res = removePerson(state, name);
        if (!res.ok) {
          setError(personError, res.error);
          return;
        }
        state = res.state;
        setError(personError, "");
        persist();
        render();
      });
      li.appendChild(x);
      personList.appendChild(li);
    }
  }

  function renderExpenses() {
    expenseList.textContent = "";
    for (const e of state.expenses) {
      const li = el("li", "expense");
      li.setAttribute("data-testid", "expense-row");

      const main = el("div", "expense-main");
      main.appendChild(el("strong", "expense-desc", e.desc));
      main.appendChild(
        el(
          "span",
          "expense-meta",
          money(e.amountCents) + " · paid by " + e.payer + " · " + shareLabel(e.amountCents, state.people.length),
        ),
      );

      const remove = el("button", "icon-btn", "Remove");
      remove.type = "button";
      remove.setAttribute("data-testid", "expense-remove");
      remove.setAttribute("aria-label", "Remove expense: " + e.desc);
      remove.addEventListener("click", () => {
        state = removeExpense(state, e.id);
        persist();
        render();
      });

      li.appendChild(main);
      li.appendChild(remove);
      expenseList.appendChild(li);
    }
    if (expenseEmpty) expenseEmpty.hidden = state.expenses.length > 0;
  }

  function renderBalances() {
    const net = computeBalances(state.people, state.expenses);
    balancesEl.textContent = "";
    settlementsEl.textContent = "";
    let balanceCount = 0;

    for (const name of state.people) {
      const v = net[name] || 0;
      if (v === 0) continue; // settled people are hidden
      const row = el("div", "bal " + (v > 0 ? "owed" : "owes"));
      row.setAttribute("data-testid", "balance-row");
      row.textContent = name + (v > 0 ? " is owed " : " owes ") + money(Math.abs(v));
      balancesEl.appendChild(row);
      balanceCount += 1;
    }

    const transfers = settleUp(net);
    for (const t of transfers) {
      const li = el("li", "settle-row");
      li.setAttribute("data-testid", "settlement-row");
      li.textContent = t.from + " pays " + t.to + " " + money(t.amountCents);
      settlementsEl.appendChild(li);
    }

    const hasData = state.people.length > 0 && state.expenses.length > 0;
    if (balanceEmpty) balanceEmpty.hidden = hasData;
    const settledNote = byId("all-settled");
    if (settledNote) {
      settledNote.hidden = !(hasData && balanceCount === 0);
    }
  }

  function render() {
    const total = state.expenses.reduce((sum, e) => sum + e.amountCents, 0);
    if (totalSpentEl) totalSpentEl.textContent = money(total);
    renderPeople();
    renderPayerSelect();
    renderExpenses();
    renderBalances();
    csvOutput.value = ""; // populated when Export CSV is pressed
  }

  function downloadCsv(csv) {
    try {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = doc.createElement("a");
      a.href = url;
      a.download = "expenses.csv";
      a.style.display = "none";
      doc.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      /* the CSV is still in the textarea for manual copy */
    }
  }

  personForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const res = addPerson(state, personInput.value);
    if (!res.ok) {
      setError(personError, res.error);
      personInput.focus();
      return;
    }
    state = res.state;
    personInput.value = "";
    setError(personError, "");
    persist();
    render();
    personInput.focus();
  });

  expenseForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const res = addExpense(state, {
      desc: expenseDesc.value,
      amountRaw: expenseAmount.value,
      payer: expensePayer.value,
    });
    if (!res.ok) {
      setError(expenseError, res.error);
      if (!expenseDesc.value.trim()) expenseDesc.focus();
      else if (!expenseAmount.value.trim()) expenseAmount.focus();
      return;
    }
    state = res.state;
    expenseDesc.value = "";
    expenseAmount.value = "";
    setError(expenseError, "");
    persist();
    render();
    expenseDesc.focus();
  });

  exportBtn.addEventListener("click", () => {
    const csv = expensesToCsv(state.expenses);
    csvOutput.value = csv;
    downloadCsv(csv);
  });

  copyBtn.addEventListener("click", async () => {
    const csv = csvOutput.value || expensesToCsv(state.expenses);
    csvOutput.value = csv;
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(csv);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        csvOutput.focus();
        csvOutput.select();
        copied = doc.execCommand("copy");
      } catch {
        copied = false;
      }
    }
    copyBtn.textContent = copied ? "Copied" : "Select & copy";
    clearTimeout(csrfCopyTimer);
    csrfCopyTimer = setTimeout(() => {
      copyBtn.textContent = "Copy";
    }, 1600);
  });

  render();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }
}
