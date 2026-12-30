import test from "node:test";
import assert from "node:assert/strict";

import {
  money,
  parseAmountToCents,
  splitEqual,
  computeBalances,
  settleUp,
  csvField,
  expensesToCsv,
  emptyState,
  sanitizeState,
  addPerson,
  addExpense,
  removeExpense,
  removePerson,
} from "../app.js";

test("money formats cents as plain pounds-style decimals", () => {
  assert.equal(money(0), "0.00");
  assert.equal(money(4000), "40.00");
  assert.equal(money(1234), "12.34");
  assert.equal(money(5), "0.05");
  assert.equal(money(-2060), "-20.60");
});

test("parseAmountToCents accepts normal positive amounts", () => {
  assert.deepEqual(parseAmountToCents("60"), { ok: true, cents: 6000 });
  assert.deepEqual(parseAmountToCents("12.5"), { ok: true, cents: 1250 });
  assert.deepEqual(parseAmountToCents("12.50"), { ok: true, cents: 1250 });
  assert.deepEqual(parseAmountToCents(" 0.99 "), { ok: true, cents: 99 });
  assert.deepEqual(parseAmountToCents("19.99"), { ok: true, cents: 1999 });
});

test("parseAmountToCents rejects blanks, zero, negatives, junk and over-precision", () => {
  for (const bad of ["", "   ", null, undefined, "0", "0.00", "-5", "-0.01", "abc", "1e3", "12.345", "12.", ".", "1,000"]) {
    const r = parseAmountToCents(bad);
    assert.equal(r.ok, false, `expected rejection for ${JSON.stringify(bad)}`);
    assert.ok(typeof r.error === "string" && r.error.length > 0);
  }
  assert.equal(parseAmountToCents("1000000.01").ok, false, "over the cap");
});

test("splitEqual splits evenly with no lost cents", () => {
  assert.deepEqual(splitEqual(6000, 3), [2000, 2000, 2000]);
  assert.deepEqual(splitEqual(1000, 3), [334, 333, 333]);
  assert.deepEqual(splitEqual(2, 3), [1, 1, 0]);
  assert.deepEqual(splitEqual(100, 1), [100]);
  assert.deepEqual(splitEqual(100, 0), []);
  for (const [total, n] of [[1000, 3], [1, 7], [9999, 4], [12345, 6]]) {
    const shares = splitEqual(total, n);
    assert.equal(shares.reduce((a, b) => a + b, 0), total, `sum for ${total}/${n}`);
    assert.equal(Math.max(...shares) - Math.min(...shares) <= 1, true, `spread for ${total}/${n}`);
  }
});

test("computeBalances: 60 paid by Ana for three people", () => {
  const net = computeBalances(["Ana", "Ben", "Cara"], [{ id: 1, desc: "Dinner", amountCents: 6000, payer: "Ana" }]);
  assert.equal(net.Ana, 4000);
  assert.equal(net.Ben, -2000);
  assert.equal(net.Cara, -2000);
});

test("computeBalances: second expense settles Ben exactly", () => {
  const people = ["Ana", "Ben", "Cara"];
  const expenses = [
    { id: 1, desc: "Dinner", amountCents: 6000, payer: "Ana" },
    { id: 2, desc: "Taxi", amountCents: 3000, payer: "Ben" },
  ];
  const net = computeBalances(people, expenses);
  assert.equal(net.Ana, 3000);
  assert.equal(net.Ben, 0);
  assert.equal(net.Cara, -3000);
});

test("computeBalances ignores expenses from unknown payers and empty groups", () => {
  assert.deepEqual(computeBalances([], []), {});
  assert.deepEqual(computeBalances([], [{ desc: "x", amountCents: 100, payer: "Ana" }]), {});
  const net = computeBalances(["Ana"], [{ desc: "x", amountCents: 100, payer: "Ghost" }]);
  assert.deepEqual(net, { Ana: 0 });
});

test("settleUp produces transfers that clear every balance with the fewest payments", () => {
  const net = { Ana: 4000, Ben: -2000, Cara: -2000 };
  const t = settleUp(net);
  assert.equal(t.length, 2);
  const byPayer = Object.fromEntries(t.map((x) => [x.from, x]));
  assert.equal(byPayer.Ben.to, "Ana");
  assert.equal(byPayer.Ben.amountCents, 2000);
  assert.equal(byPayer.Cara.amountCents, 2000);

  assert.deepEqual(settleUp({ Ana: 0, Ben: 0 }), []);

  // 3 debtors, 2 creditors: 4 transfers is a minimal spanning settlement
  const t2 = settleUp({ A: 5000, B: 3000, C: -3000, D: -2500, E: -2500 });
  assert.equal(t2.length, 4);
  const received = {};
  for (const k of ["A", "B", "C", "D", "E"]) received[k] = 0;
  for (const x of t2) {
    received[x.from] += x.amountCents; // paid out
    received[x.to] -= x.amountCents; // taken in
  }
  assert.equal(received.A, -5000);
  assert.equal(received.B, -3000);
  assert.equal(received.C, 3000);
  assert.equal(received.D, 2500);
  assert.equal(received.E, 2500);
});

test("penny remainders still balance to the cent", () => {
  const people = ["Ana", "Ben", "Cara"];
  const net = computeBalances(people, [{ id: 1, desc: "Snacks", amountCents: 1000, payer: "Ana" }]);
  assert.equal(net.Ana + net.Ben + net.Cara, 0);
  const transfers = settleUp(net);
  const moved = transfers.reduce((s, x) => s + x.amountCents, 0);
  assert.equal(moved, net.Ana);
  assert.equal(net.Ana, 666);
  assert.equal(net.Ben, -333);
  assert.equal(net.Cara, -333);
});

test("csvField escapes commas, quotes and newlines", () => {
  assert.equal(csvField("Dinner"), "Dinner");
  assert.equal(csvField("Dinner, drinks"), '"Dinner, drinks"');
  assert.equal(csvField('He said "hi"'), '"He said ""hi"""');
  assert.equal(csvField("line1\nline2"), '"line1\nline2"');
});

test("expensesToCsv: fixed header and one row per expense", () => {
  const csv = expensesToCsv([
    { id: 1, desc: "Dinner", amountCents: 6000, payer: "Ana" },
    { id: 2, desc: "Taxi", amountCents: 3000, payer: "Ben" },
  ]);
  assert.equal(csv, "description,amount,payer\nDinner,60.00,Ana\nTaxi,30.00,Ben");
});

test("expensesToCsv with no expenses is just the header", () => {
  assert.equal(expensesToCsv([]), "description,amount,payer");
});

test("addPerson trims, collapses spaces and rejects blanks and duplicates", () => {
  let r = addPerson(emptyState(), "  Ana  ");
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.people, ["Ana"]);

  r = addPerson(r.state, "ana");
  assert.equal(r.ok, false);
  assert.match(r.error, /already/);

  assert.equal(addPerson(emptyState(), "   ").ok, false);
  assert.equal(addPerson(emptyState(), "x".repeat(41)).ok, false);

  r = addPerson(emptyState(), "Mary  Jane");
  assert.deepEqual(r.state.people, ["Mary Jane"]);
});

test("addExpense needs people, a description, a positive amount and a real payer", () => {
  const noPeople = addExpense(emptyState(), { desc: "Dinner", amountRaw: "10", payer: "Ana" });
  assert.equal(noPeople.ok, false);
  assert.match(noPeople.error, /person/);

  const state = addPerson(addPerson(addPerson(emptyState(), "Ana").state, "Ben").state, "Cara").state;

  assert.equal(addExpense(state, { desc: "", amountRaw: "10", payer: "Ana" }).ok, false);
  assert.equal(addExpense(state, { desc: "Dinner", amountRaw: "0", payer: "Ana" }).ok, false);
  assert.equal(addExpense(state, { desc: "Dinner", amountRaw: "-5", payer: "Ana" }).ok, false);
  assert.equal(addExpense(state, { desc: "Dinner", amountRaw: "10", payer: "Nobody" }).ok, false);
  assert.equal(addExpense(state, { desc: "Dinner", amountRaw: "10", payer: "" }).ok, false);

  const ok = addExpense(state, { desc: "  Dinner ", amountRaw: "60", payer: "Ana" });
  assert.equal(ok.ok, true);
  assert.equal(ok.state.expenses.length, 1);
  assert.deepEqual(ok.state.expenses[0], { id: 1, desc: "Dinner", amountCents: 6000, payer: "Ana" });
});

test("removeExpense drops only the selected expense", () => {
  let s = addPerson(emptyState(), "Ana").state;
  s = addExpense(s, { desc: "Dinner", amountRaw: "60", payer: "Ana" }).state;
  s = addExpense(s, { desc: "Taxi", amountRaw: "30", payer: "Ana" }).state;
  const after = removeExpense(s, 1);
  assert.equal(after.expenses.length, 1);
  assert.equal(after.expenses[0].desc, "Taxi");
});

test("removePerson refuses when they paid for an expense, otherwise drops them", () => {
  let s = addPerson(addPerson(addPerson(emptyState(), "Ana").state, "Ben").state, "Cara").state;
  s = addExpense(s, { desc: "Dinner", amountRaw: "60", payer: "Ana" }).state;

  const blocked = removePerson(s, "Ana");
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /Dinner/);

  const removed = removePerson(s, "Cara");
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.state.people, ["Ana", "Ben"]);
  // the remaining group now shares the same expense two ways
  const net = computeBalances(removed.state.people, removed.state.expenses);
  assert.equal(net.Ana, 3000);
  assert.equal(net.Ben, -3000);
});

test("sanitizeState is defensive about localStorage junk", () => {
  assert.deepEqual(sanitizeState(null), emptyState());
  assert.deepEqual(sanitizeState("nope"), emptyState());
  assert.deepEqual(sanitizeState({ people: [1, null, "  ", "Ana", "ana"], expenses: "no" }), {
    people: ["Ana"],
    expenses: [],
  });
  const cleaned = sanitizeState({
    people: ["Ana", "Ben"],
    expenses: [
      { desc: "", amountCents: 100, payer: "Ana" },
      { desc: "Bad", amountCents: -50, payer: "Ana" },
      { desc: "Ghost", amountCents: 500, payer: "Cara" },
      { desc: "Ok", amountCents: 1200, payer: "Ben" },
      { desc: "Float", amountCents: "abc", payer: "Ana" },
    ],
  });
  assert.equal(cleaned.expenses.length, 1);
  assert.deepEqual(cleaned.expenses[0], { id: 1, desc: "Ok", amountCents: 1200, payer: "Ben" });
});

test("random groups: balances always sum to zero and settleUp clears them", () => {
  const rng = (() => {
    let x = 123456789;
    return () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return ((x >>> 0) % 100000) / 100000;
    };
  })();
  for (let trial = 0; trial < 200; trial += 1) {
    const n = 1 + Math.floor(rng() * 6);
    const people = Array.from({ length: n }, (_, i) => "P" + i);
    const expenses = Array.from({ length: 1 + Math.floor(rng() * 8) }, (_, i) => ({
      id: i + 1,
      desc: "e" + i,
      amountCents: 1 + Math.floor(rng() * 50000),
      payer: people[Math.floor(rng() * n)],
    }));
    const net = computeBalances(people, expenses);
    const total = people.reduce((s, p) => s + net[p], 0);
    assert.equal(total, 0, `trial ${trial}: balances do not sum to zero`);
    const transfers = settleUp(net);
    const cleared = Object.fromEntries(people.map((p) => [p, net[p]]));
    for (const t of transfers) {
      assert.ok(t.amountCents > 0);
      cleared[t.from] += t.amountCents;
      cleared[t.to] -= t.amountCents;
    }
    for (const p of people) assert.equal(cleared[p], 0, `trial ${trial}: ${p} not cleared`);
    assert.ok(transfers.length <= Math.max(0, 2 * n - 2));
  }
});
