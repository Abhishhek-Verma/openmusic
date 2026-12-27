import type { AppSettings, Playlist, RepeatMode, Track } from '../types';
import { getDefaultApiBaseUrl, normalizeBaseUrl } from '../utils/format';

const DB_NAME = 'openmusic_db';
const DB_VERSION = 1;
const STORE_PLAYLISTS = 'playlists';
const SETTINGS_KEY = 'openmusic_settings_v1';
const PLAYER_STATE_KEY = 'openmusic_player_v1';

export interface PersistedPlayerState {
  queue: Track[];
  originalQueue: Track[];
  currentIndex: number;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

export interface LibraryBackup {
  app: 'openmusic';
  version: 1;
  exportedAt: string;
  playlists: Playlist[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) {
        const store = db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

function runTx<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_PLAYLISTS, mode);
        const store = tx.objectStore(STORE_PLAYLISTS);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB operation failed'));
      })
  );
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  try {
    const list = await runTx<Playlist[]>('readonly', (store) => store.getAll());
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function savePlaylist(playlist: Playlist): Promise<Playlist> {
  const next: Playlist = { ...playlist, updatedAt: Date.now() };
  await runTx('readwrite', (store) => store.put(next));
  return next;
}

export async function deletePlaylist(id: string): Promise<void> {
  await runTx('readwrite', (store) => store.delete(id));
}

export async function clearAllPlaylists(): Promise<void> {
  await runTx('readwrite', (store) => store.clear());
}

export function loadSettings(): AppSettings {
  const fallback: AppSettings = {
    apiBaseUrl: getDefaultApiBaseUrl(),
    quality: 'high',
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      apiBaseUrl: parsed.apiBaseUrl ? normalizeBaseUrl(parsed.apiBaseUrl) : fallback.apiBaseUrl,
      quality:
        parsed.quality === 'high' || parsed.quality === 'balanced' || parsed.quality === 'data-saver'
          ? parsed.quality
          : fallback.quality,
    };
  } catch {
    return fallback;
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const clean: AppSettings = {
    apiBaseUrl: normalizeBaseUrl(settings.apiBaseUrl),
    quality: settings.quality,
  };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
  } catch {
    // ignore quota errors
  }
  return clean;
}

export function getApiBaseUrl(): string {
  return loadSettings().apiBaseUrl;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function exportLibraryBackup(): Promise<LibraryBackup> {
  const playlists = await getAllPlaylists();
  return {
    app: 'openmusic',
    version: 1,
    exportedAt: new Date().toISOString(),
    playlists,
  };
}

export async function importLibraryBackup(rawJson: string): Promise<{ imported: number; playlists: Playlist[] }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON backup file.');
  }
  const obj = parsed as Partial<LibraryBackup>;
  if (!obj || !Array.isArray(obj.playlists)) {
    throw new Error('Backup file is missing a valid playlists array.');
  }

  let imported = 0;
  for (const item of obj.playlists) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.name !== 'string' || !Array.isArray(item.tracks)) {
      continue;
    }
    const clean: Playlist = {
      id: item.id,
      name: item.name,
      description: typeof item.description === 'string' ? item.description : undefined,
      artwork: typeof item.artwork === 'string' ? item.artwork : undefined,
      platform: item.platform || 'text',
      sourceUrl: typeof item.sourceUrl === 'string' ? item.sourceUrl : undefined,
      tracks: item.tracks,
      warnings: Array.isArray(item.warnings) ? item.warnings : undefined,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    };
    await runTx('readwrite', (store) => store.put(clean));
    imported++;
  }

  const playlists = await getAllPlaylists();
  return { imported, playlists };
}

export function savePlayerSnapshot(state: PersistedPlayerState): void {
  try {
    if (!state.queue.length || state.currentIndex < 0) {
      localStorage.removeItem(PLAYER_STATE_KEY);
      return;
    }
    // Cap stored queue size to protect localStorage quota
    const safeQueue = state.queue.slice(0, 200);
    const safeOriginal = state.originalQueue.slice(0, 200);
    const payload: PersistedPlayerState = {
      queue: safeQueue,
      originalQueue: safeOriginal,
      currentIndex: Math.min(state.currentIndex, safeQueue.length - 1),
      currentTime: Number.isFinite(state.currentTime) && state.currentTime >= 0 ? state.currentTime : 0,
      duration: Number.isFinite(state.duration) && state.duration > 0 ? state.duration : 0,
      shuffle: Boolean(state.shuffle),
      repeat: state.repeat === 'all' || state.repeat === 'one' ? state.repeat : 'off',
    };
    localStorage.setItem(PLAYER_STATE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export function loadPlayerSnapshot(): PersistedPlayerState | null {
  try {
    const raw = localStorage.getItem(PLAYER_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPlayerState>;
    if (!Array.isArray(parsed.queue) || parsed.queue.length === 0) return null;
    const idx =
      typeof parsed.currentIndex === 'number' && parsed.currentIndex >= 0 && parsed.currentIndex < parsed.queue.length
        ? parsed.currentIndex
        : 0;
    return {
      queue: parsed.queue,
      originalQueue: Array.isArray(parsed.originalQueue) && parsed.originalQueue.length > 0 ? parsed.originalQueue : parsed.queue,
      currentIndex: idx,
      currentTime: typeof parsed.currentTime === 'number' && parsed.currentTime >= 0 ? parsed.currentTime : 0,
      duration: typeof parsed.duration === 'number' && parsed.duration > 0 ? parsed.duration : 0,
      shuffle: Boolean(parsed.shuffle),
      repeat: parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'off',
    };
  } catch {
    return null;
  }
}

export function clearPlayerSnapshot(): void {
  try {
    localStorage.removeItem(PLAYER_STATE_KEY);
  } catch {
    // ignore
  }
}
