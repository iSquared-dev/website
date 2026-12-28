#!/usr/bin/env node
/**
 * Pull a public, redacted snapshot of the iSquared Mercury account.
 *
 * Reads MERCURY_API_TOKEN from the environment. Never writes the token, full
 * account numbers, routing numbers, or dashboard links into data/finances.json.
 *
 * Usage:
 *   MERCURY_API_TOKEN=... node scripts/sync-mercury.mjs
 *
 * Optional:
 *   MERCURY_ACCOUNT_ID   Limit the snapshot to one Mercury account UUID.
 *   MERCURY_API_BASE     Override the API root (default https://api.mercury.com/api/v1).
 *   MERCURY_LEDGER_START First transaction date to include (default 2027-01-01).
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_PATH = path.join(ROOT, "data", "finances.json");
const DEFAULT_API_BASE = "https://api.mercury.com/api/v1";
const DEFAULT_LEDGER_START = "2027-01-01";

const SENSITIVE_KEY = /accountNumber|routingNumber|dashboardLink|token|secret|password|authorization/i;

export function lastFour(accountNumber) {
  const digits = String(accountNumber || "").replace(/\D/g, "");
  if (digits.length < 4) return null;
  return digits.slice(-4);
}

export function publicAccount(account) {
  return {
    id: account.id || null,
    name: account.nickname || account.name || "iSquared Mercury account",
    kind: account.kind || null,
    status: account.status || null,
    last4: lastFour(account.accountNumber),
    currentBalance: numberOrNull(account.currentBalance),
    availableBalance: numberOrNull(account.availableBalance),
  };
}

export function publicTransaction(tx) {
  return {
    id: tx.id || null,
    accountId: tx.accountId || null,
    postedAt: tx.postedAt || null,
    createdAt: tx.createdAt || null,
    amount: numberOrNull(tx.amount),
    status: tx.status || null,
    kind: tx.kind || null,
    counterpartyName: tx.counterpartyName || tx.bankDescription || "Mercury transaction",
    description: tx.bankDescription || null,
  };
}

export function assertNoSecrets(value, trail = "snapshot") {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoSecrets(item, `${trail}[${index}]`));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(key)) {
      throw new Error(`Refusing to write sensitive field ${trail}.${key}`);
    }
    assertNoSecrets(child, `${trail}.${key}`);
  }
}

export function buildSnapshot({ accounts, transactions, syncedAt = new Date().toISOString() }) {
  const publicAccounts = accounts.map(publicAccount);
  const publicTransactions = transactions
    .map(publicTransaction)
    .sort((a, b) => String(b.postedAt || b.createdAt || "").localeCompare(String(a.postedAt || a.createdAt || "")));

  const currentBalance = sum(publicAccounts.map((account) => account.currentBalance));
  const availableBalance = sum(publicAccounts.map((account) => account.availableBalance));
  const inflow = sum(publicTransactions.filter((tx) => (tx.amount || 0) > 0).map((tx) => tx.amount));
  const outflow = sum(publicTransactions.filter((tx) => (tx.amount || 0) < 0).map((tx) => tx.amount));

  const snapshot = {
    schemaVersion: 1,
    status: "live",
    liveSyncBegins: DEFAULT_LEDGER_START,
    source: "mercury",
    syncedAt,
    currency: "USD",
    accounts: publicAccounts,
    transactions: publicTransactions,
    totals: {
      currentBalance,
      availableBalance,
      inflow,
      outflow,
      transactionCount: publicTransactions.length,
    },
    publicNote:
      "Live snapshot from the dedicated iSquared Mercury account. Account numbers, routing numbers, and API credentials are omitted.",
  };

  assertNoSecrets(snapshot);
  return snapshot;
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sum(values) {
  return values.reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0);
}

function requireToken() {
  const token = String(process.env.MERCURY_API_TOKEN || "").trim();
  if (!token) {
    throw new Error("MERCURY_API_TOKEN is not set. The pending snapshot was left unchanged.");
  }
  return token;
}

async function mercuryGet(apiBase, token, pathname, searchParams = {}) {
  const url = new URL(pathname.replace(/^\//, ""), apiBase.endsWith("/") ? apiBase : `${apiBase}/`);
  for (const [key, value] of Object.entries(searchParams)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Mercury ${url.pathname} failed (${response.status}): ${body.slice(0, 300)}`);
  }

  return response.json();
}

function listFrom(payload, keys) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

async function listAccounts(apiBase, token) {
  const accounts = [];
  let startAfter = "";

  for (let page = 0; page < 50; page += 1) {
    const payload = await mercuryGet(apiBase, token, "accounts", {
      limit: 1000,
      order: "asc",
      start_after: startAfter,
    });
    const batch = listFrom(payload, ["accounts", "data"]);
    accounts.push(...batch);
    if (batch.length < 1000) break;
    startAfter = batch[batch.length - 1]?.id || "";
    if (!startAfter) break;
  }

  return accounts;
}

async function listAccountTransactions(apiBase, token, accountId, startDate) {
  const transactions = [];
  let offset = 0;
  const limit = 500;

  for (let page = 0; page < 100; page += 1) {
    const payload = await mercuryGet(apiBase, token, `account/${accountId}/transactions`, {
      limit,
      offset,
      start: startDate,
      order: "desc",
    });
    const batch = listFrom(payload, ["transactions", "data"]);
    transactions.push(...batch);
    const total = Number(payload?.total);
    offset += batch.length;
    if (batch.length < limit) break;
    if (Number.isFinite(total) && offset >= total) break;
  }

  return transactions;
}

export async function syncMercurySnapshot() {
  const token = requireToken();
  const apiBase = String(process.env.MERCURY_API_BASE || DEFAULT_API_BASE).replace(/\/$/, "");
  const ledgerStart = String(process.env.MERCURY_LEDGER_START || DEFAULT_LEDGER_START);
  const onlyAccountId = String(process.env.MERCURY_ACCOUNT_ID || "").trim();

  let accounts = await listAccounts(apiBase, token);
  accounts = accounts.filter((account) => account && account.status !== "deleted" && account.status !== "archived");
  if (onlyAccountId) {
    accounts = accounts.filter((account) => account.id === onlyAccountId);
    if (accounts.length === 0) {
      throw new Error("MERCURY_ACCOUNT_ID did not match an active Mercury account.");
    }
  }
  if (accounts.length === 0) {
    throw new Error("Mercury returned no active accounts.");
  }

  const transactions = [];
  for (const account of accounts) {
    const rows = await listAccountTransactions(apiBase, token, account.id, ledgerStart);
    transactions.push(...rows);
  }

  const snapshot = buildSnapshot({ accounts, transactions });
  await mkdir(path.dirname(OUT_PATH), { recursive: true });
  await writeFile(OUT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  return snapshot;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  syncMercurySnapshot()
    .then((snapshot) => {
      console.log(
        `Wrote ${path.relative(ROOT, OUT_PATH)} with ${snapshot.accounts.length} account(s) and ${snapshot.transactions.length} transaction(s).`,
      );
    })
    .catch((error) => {
      console.error(error.message || error);
      process.exitCode = 1;
    });
}
