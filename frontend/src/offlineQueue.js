import { openDB } from "idb";

const DB_NAME = "finance-offline-db";
const DB_VERSION = 1;
const STORE_NAME = "pendingTransactions";

function getDB() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    },
  });
}

export async function queueTransaction(tx) {
  const db = await getDB();
  const record = {
    id: crypto.randomUUID(),
    ...tx,
    queuedAt: new Date().toISOString(),
  };
  await db.add(STORE_NAME, record);
  return record;
}

export async function getQueuedTransactions() {
  const db = await getDB();
  return db.getAll(STORE_NAME);
}

export async function removeQueuedTransaction(id) {
  const db = await getDB();
  return db.delete(STORE_NAME, id);
}
