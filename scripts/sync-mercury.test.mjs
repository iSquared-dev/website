import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertNoSecrets,
  buildSnapshot,
  lastFour,
  publicAccount,
  publicTransaction,
} from "./sync-mercury.mjs";

test("lastFour keeps only the trailing digits", () => {
  assert.equal(lastFour("123456789"), "6789");
  assert.equal(lastFour("12"), null);
});

test("publicAccount drops account and routing numbers", () => {
  const published = publicAccount({
    id: "acct_1",
    name: "iSquared",
    nickname: "Project checking",
    kind: "checking",
    status: "active",
    accountNumber: "000111222333",
    routingNumber: "021000021",
    dashboardLink: "https://app.mercury.com/accounts/secret",
    currentBalance: 12.5,
    availableBalance: 12.5,
  });

  assert.deepEqual(published, {
    id: "acct_1",
    name: "Project checking",
    kind: "checking",
    status: "active",
    last4: "2333",
    currentBalance: 12.5,
    availableBalance: 12.5,
  });
  assert.equal("accountNumber" in published, false);
  assert.equal("routingNumber" in published, false);
});

test("publicTransaction keeps the ledger fields and drops extras", () => {
  const published = publicTransaction({
    id: "tx_1",
    accountId: "acct_1",
    amount: -4.2,
    status: "sent",
    kind: "outgoingPayment",
    counterpartyName: "Example Host",
    bankDescription: "HOSTING",
    postedAt: "2027-01-04T00:00:00Z",
    createdAt: "2027-01-03T00:00:00Z",
    dashboardLink: "https://app.mercury.com/transactions/secret",
    note: "internal note",
  });

  assert.equal(published.counterpartyName, "Example Host");
  assert.equal(published.amount, -4.2);
  assert.equal("dashboardLink" in published, false);
  assert.equal("note" in published, false);
});

test("buildSnapshot totals live balances and refuses secrets", () => {
  const snapshot = buildSnapshot({
    syncedAt: "2027-01-05T00:00:00.000Z",
    accounts: [
      {
        id: "acct_1",
        name: "iSquared",
        kind: "checking",
        status: "active",
        accountNumber: "999988887777",
        routingNumber: "021000021",
        currentBalance: 20,
        availableBalance: 18,
      },
    ],
    transactions: [
      { id: "in", amount: 25, counterpartyName: "Ko-fi", postedAt: "2027-01-02T00:00:00Z" },
      { id: "out", amount: -5, counterpartyName: "Host", postedAt: "2027-01-03T00:00:00Z" },
    ],
  });

  assert.equal(snapshot.status, "live");
  assert.equal(snapshot.totals.currentBalance, 20);
  assert.equal(snapshot.totals.inflow, 25);
  assert.equal(snapshot.totals.outflow, -5);
  assert.equal(snapshot.accounts[0].last4, "7777");
  assertNoSecrets(snapshot);
  assert.throws(() => assertNoSecrets({ accountNumber: "123" }), /sensitive field/);
});
