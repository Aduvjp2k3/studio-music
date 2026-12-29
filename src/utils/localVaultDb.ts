import type { TrackSourceType } from '../types/studio';

/**
 * Persistent IndexedDB Browser Vault (`studio-local-vault-v1`)
 * Stores user-uploaded MP3/WAV/M4A/FLAC/OGG blobs, direct audio streams, and
 * private browser-persisted cloud downloads so tracks survive reloads & play offline.
 */

export interface StoredLocalTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  duration: number;
  coverUrl: string;
  sourceType: TrackSourceType;
  sourceUrl?: string;
  sizeBytes?: number;
  favorite: boolean;
  createdAt: string;
  peaks: number[];
  fileBlob?: Blob;
  fileName?: string;
  mimeType?: string;
  mediaKind?: 'audio' | 'video';
}

const DB_NAME = 'studio-local-vault-v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getAllLocalVaultTracks(): Promise<StoredLocalTrack[]> {
  const db = await openVaultDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as StoredLocalTrack[]) : [];
        items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        resolve(items);
      };
      req.onerror = () => resolve([]);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function putLocalVaultTrack(record: StoredLocalTrack): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function updateLocalVaultTrack(
  id: string,
  patch: Partial<Pick<StoredLocalTrack, 'favorite' | 'duration' | 'title' | 'artist' | 'coverUrl'>>,
): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredLocalTrack | undefined;
        if (existing) {
          store.put({ ...existing, ...patch });
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function updateLocalTrackCover(id: string, coverUrl: string): Promise<void> {
  return updateLocalVaultTrack(id, { coverUrl });
}

export async function deleteLocalVaultTrack(id: string): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
