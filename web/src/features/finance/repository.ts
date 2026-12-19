import type { FinanceAccount, FinanceTransaction } from "./types";

const DATABASE_NAME = "dhansetu-local";
const DATABASE_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("transactions")) {
        database.createObjectStore("transactions", { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains("accounts")) {
        database.createObjectStore("accounts", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readAll<T>(storeName: "transactions" | "accounts"): Promise<T[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database
      .transaction(storeName, "readonly")
      .objectStore(storeName)
      .getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
}

async function write<T>(storeName: "transactions" | "accounts", value: T): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database
      .transaction(storeName, "readwrite")
      .objectStore(storeName)
      .put(value);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export const financeRepository = {
  async getTransactions(): Promise<FinanceTransaction[]> {
    return readAll<FinanceTransaction>("transactions");
  },
  async getAccounts(): Promise<FinanceAccount[]> {
    return readAll<FinanceAccount>("accounts");
  },
  async saveTransaction(transaction: FinanceTransaction): Promise<void> {
    await write("transactions", transaction);
  },
  async saveAccount(account: FinanceAccount): Promise<void> {
    await write("accounts", account);
  },
};
