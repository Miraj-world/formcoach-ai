import type { RepRecord, SetRecord, VideoRecord } from './types';

const DB_NAME = 'formcoach';
const DB_VERSION = 1;

export interface StoreMap {
  sets: SetRecord;
  reps: RepRecord;
  videos: VideoRecord;
}
export type StoreName = keyof StoreMap;

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const sets = db.createObjectStore('sets', { keyPath: 'id' });
      sets.createIndex('createdAt', 'createdAt');
      const reps = db.createObjectStore('reps', { keyPath: 'id' });
      reps.createIndex('setId', 'setId');
      db.createObjectStore('videos', { keyPath: 'setId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database is open in another tab. Close it and retry.'));
  });
  return dbPromise;
}

/** Closes the connection (tests use this between runs). */
export async function closeDb(): Promise<void> {
  if (!dbPromise) return;
  (await dbPromise).close();
  dbPromise = null;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/** Runs `fn` inside one read-write transaction over the given stores. */
export async function write(stores: StoreName[], fn: (tx: IDBTransaction) => void): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(stores, 'readwrite');
  fn(tx);
  return done(tx);
}

export async function get<S extends StoreName>(store: S, key: string): Promise<StoreMap[S] | undefined> {
  const db = await openDb();
  return wrap(db.transaction(store).objectStore(store).get(key));
}

export async function getAll<S extends StoreName>(store: S): Promise<StoreMap[S][]> {
  const db = await openDb();
  return wrap(db.transaction(store).objectStore(store).getAll());
}

export async function getByIndex<S extends StoreName>(store: S, index: string, key: string): Promise<StoreMap[S][]> {
  const db = await openDb();
  return wrap(db.transaction(store).objectStore(store).index(index).getAll(key));
}

export async function put<S extends StoreName>(store: S, value: StoreMap[S]): Promise<void> {
  return write([store], (tx) => tx.objectStore(store).put(value));
}
