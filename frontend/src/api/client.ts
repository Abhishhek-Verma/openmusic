import type {
  AudioQualityPref,
  HealthResponse,
  ImportedPlaylist,
  Platform,
  ResolvedStream,
  Track,
} from '../types';
import { getApiBaseUrl } from '../db/storage';
import { normalizeBaseUrl } from '../utils/format';

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  baseUrlOverride?: string,
  timeoutMs = 45000
): Promise<T> {
  const baseUrl = baseUrlOverride ? normalizeBaseUrl(baseUrlOverride) : getApiBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : null;

    if (!res.ok) {
      const msg =
        (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' && data.error) ||
        (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string' && data.message) ||
        `Request failed (${res.status})`;
      throw new ApiError(msg, res.status);
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out. If the backend is waking up on Render, try again in a few seconds.');
    }
    throw new Error(err instanceof Error ? err.message : 'Network error. Is the backend reachable?');
  } finally {
    clearTimeout(timer);
  }
}

export function checkHealth(baseUrlOverride?: string): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health', { method: 'GET' }, baseUrlOverride, 45000);
}

export function importPlaylistUrl(url: string, platform: Platform = 'auto'): Promise<ImportedPlaylist> {
  return requestJson<ImportedPlaylist>(
    '/api/import',
    {
      method: 'POST',
      body: JSON.stringify({ url: url.trim(), platform }),
    },
    undefined,
    60000
  );
}

export function importPlaylistText(name: string, text: string): Promise<ImportedPlaylist> {
  return requestJson<ImportedPlaylist>(
    '/api/import/text',
    {
      method: 'POST',
      body: JSON.stringify({ name: name.trim() || 'Imported Playlist', text }),
    },
    undefined,
    45000
  );
}

export async function searchTracks(query: string, limit = 15, signal?: AbortSignal): Promise<Track[]> {
  const q = query.trim();
  if (!q) return [];
  const baseUrl = getApiBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  const onExternalAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const res = await fetch(`${baseUrl}/api/search?q=${encodeURIComponent(q)}&limit=${limit}`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Search failed (${res.status})`);
    }
    const data = (await res.json()) as { tracks?: Track[] };
    return Array.isArray(data.tracks) ? data.tracks : [];
  } catch (err) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Search timed out. Check your backend connection.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export function resolveTrackStream(track: Track, quality: AudioQualityPref = 'high'): Promise<ResolvedStream> {
  return requestJson<ResolvedStream>(
    '/api/resolve',
    {
      method: 'POST',
      body: JSON.stringify({
        title: track.title,
        artist: track.artist,
        durationMs: track.durationMs,
        audioProvider: track.audioProvider,
        audioId: track.audioId,
        quality,
      }),
    },
    undefined,
    50000
  );
}
