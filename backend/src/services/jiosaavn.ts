import CryptoJS from 'crypto-js';
import type { AudioQualityPref, ImportedPlaylist, ResolvedStream, Track } from '../types.js';
import { decodeHtmlEntities, safeFetch } from '../utils/http.js';
import { stableTrackId } from '../utils/match.js';

const JIOSAAVN_API_BASE = 'https://www.jiosaavn.com/api.php';
const DES_KEY = CryptoJS.enc.Utf8.parse('38346591');

interface RawSaavnArtist {
  name?: string;
  role?: string;
}

interface RawSaavnSong {
  id?: string;
  title?: string;
  song?: string;
  subtitle?: string;
  album?: string;
  image?: string;
  duration?: string | number;
  more_info?: {
    album?: string;
    duration?: string | number;
    encrypted_media_url?: string;
    '320kbps'?: string | boolean;
    artistMap?: {
      primary_artists?: RawSaavnArtist[];
      featured_artists?: RawSaavnArtist[];
      artists?: RawSaavnArtist[];
    };
    singers?: string;
  };
  primary_artists?: string;
  singers?: string;
  encrypted_media_url?: string;
  '320kbps'?: string | boolean;
}

interface RawSaavnCollection {
  id?: string;
  title?: string;
  listname?: string;
  name?: string;
  header_desc?: string;
  subtitle?: string;
  image?: string;
  list?: RawSaavnSong[];
  songs?: RawSaavnSong[];
}

export function decryptJioSaavnUrl(
  encryptedMediaUrl: string,
  has320 = true,
  qualityPref: AudioQualityPref = 'high',
): { url: string; quality: string } | null {
  if (!encryptedMediaUrl) return null;
  try {
    const ciphertext = CryptoJS.enc.Base64.parse(encryptedMediaUrl.trim());
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext } as CryptoJS.lib.CipherParams,
      DES_KEY,
      {
        mode: CryptoJS.mode.ECB,
        padding: CryptoJS.pad.Pkcs7,
      },
    );
    let url = decrypted.toString(CryptoJS.enc.Utf8).trim();
    if (!url || !/^https?:\/\//i.test(url)) return null;

    if (url.startsWith('http://')) {
      url = 'https://' + url.slice('http://'.length);
    }

    const suffixRegex = /_(48|96|160|320)\.mp4$/i;
    if (suffixRegex.test(url)) {
      if (qualityPref === 'data-saver') {
        return { url: url.replace(suffixRegex, '_96.mp4'), quality: '96kbps' };
      }
      if (qualityPref === 'balanced') {
        return { url: url.replace(suffixRegex, '_160.mp4'), quality: '160kbps' };
      }
      if (has320) {
        return { url: url.replace(suffixRegex, '_320.mp4'), quality: '320kbps' };
      }
      return { url: url.replace(suffixRegex, '_160.mp4'), quality: '160kbps' };
    }

    return { url, quality: '96kbps' };
  } catch {
    return null;
  }
}

function upgradeImage(imageUrl?: string): string | undefined {
  if (!imageUrl) return undefined;
  const secure = imageUrl.replace(/^http:\/\//i, 'https://');
  return secure.replace(/-(?:50x50|150x150)\./, '-500x500.');
}

function extractArtist(raw: RawSaavnSong): string {
  const primary = raw.more_info?.artistMap?.primary_artists;
  if (Array.isArray(primary) && primary.length > 0) {
    const names = primary.map((a) => a.name).filter((n): n is string => Boolean(n));
    if (names.length > 0) return decodeHtmlEntities(names.join(', '));
  }
  const allArtists = raw.more_info?.artistMap?.artists;
  if (Array.isArray(allArtists) && allArtists.length > 0) {
    const names = allArtists.map((a) => a.name).filter((n): n is string => Boolean(n));
    if (names.length > 0) return decodeHtmlEntities(names.slice(0, 3).join(', '));
  }
  if (raw.primary_artists) return decodeHtmlEntities(raw.primary_artists);
  if (raw.more_info?.singers) return decodeHtmlEntities(raw.more_info.singers);
  if (raw.singers) return decodeHtmlEntities(raw.singers);
  if (raw.subtitle) {
    const firstPart = raw.subtitle.split(' - ')[0];
    return decodeHtmlEntities(firstPart.trim());
  }
  return 'Unknown Artist';
}

function parseDurationMs(value?: string | number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const seconds = typeof value === 'number' ? value : Number.parseInt(value, 10);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return seconds * 1000;
}

function mapSongToTrack(raw: RawSaavnSong): Track | null {
  const id = raw.id?.trim();
  const rawTitle = raw.title ?? raw.song;
  if (!id || !rawTitle) return null;

  const title = decodeHtmlEntities(rawTitle.trim());
  const artist = extractArtist(raw);
  const albumRaw = raw.more_info?.album ?? raw.album;
  const album = albumRaw ? decodeHtmlEntities(albumRaw.trim()) : undefined;
  const durationMs = parseDurationMs(raw.more_info?.duration ?? raw.duration);
  const artwork = upgradeImage(raw.image);

  return {
    id: stableTrackId(['jiosaavn', id]),
    title,
    artist,
    ...(album ? { album } : {}),
    ...(durationMs ? { durationMs } : {}),
    ...(artwork ? { artwork } : {}),
    sourcePlatform: 'jiosaavn',
    sourceId: id,
    audioProvider: 'jiosaavn',
    audioId: id,
  };
}

async function saavnGet<T>(params: Record<string, string>): Promise<T> {
  const url = new URL(JIOSAAVN_API_BASE);
  url.searchParams.set('_format', 'json');
  url.searchParams.set('_marker', '0');
  url.searchParams.set('ctx', 'web6dot0');
  url.searchParams.set('api_version', '4');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await safeFetch(url.toString(), {
    timeoutMs: 12_000,
    headers: {
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://www.jiosaavn.com/',
    },
  });

  if (!res.ok) {
    throw new Error(`JioSaavn API returned HTTP ${res.status}`);
  }

  return (await res.json()) as T;
}

export interface JioSaavnSearchResult {
  track: Track;
  raw: RawSaavnSong;
}

export async function searchJioSaavnRaw(query: string, limit = 15): Promise<JioSaavnSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const safeLimit = Math.max(1, Math.min(50, limit));
  const data = await saavnGet<{ results?: RawSaavnSong[] }>({
    __call: 'search.getResults',
    q: trimmed,
    n: String(safeLimit),
    p: '1',
  });

  const results = Array.isArray(data?.results) ? data.results : [];
  const mapped: JioSaavnSearchResult[] = [];
  for (const raw of results) {
    const track = mapSongToTrack(raw);
    if (track) mapped.push({ track, raw });
  }
  return mapped;
}

export async function searchJioSaavn(query: string, limit = 15): Promise<Track[]> {
  const results = await searchJioSaavnRaw(query, limit);
  return results.map((r) => r.track);
}

export function buildStreamFromRawSong(
  raw: RawSaavnSong,
  qualityPref: AudioQualityPref = 'high',
): ResolvedStream | null {
  const encryptedUrl = raw.more_info?.encrypted_media_url ?? raw.encrypted_media_url;
  const audioId = raw.id?.trim();
  if (!encryptedUrl || !audioId) return null;

  const flag320 = raw.more_info?.['320kbps'] ?? raw['320kbps'];
  const has320 = flag320 === true || flag320 === 'true';
  const decrypted = decryptJioSaavnUrl(encryptedUrl, has320, qualityPref);
  if (!decrypted) return null;

  const title = decodeHtmlEntities((raw.title ?? raw.song ?? 'Unknown Title').trim());
  const artist = extractArtist(raw);
  const artwork = upgradeImage(raw.image);
  const durationMs = parseDurationMs(raw.more_info?.duration ?? raw.duration);

  return {
    streamUrl: decrypted.url,
    proxyUrl: `/api/stream?url=${encodeURIComponent(decrypted.url)}`,
    provider: 'jiosaavn',
    audioId,
    title,
    artist,
    ...(artwork ? { artwork } : {}),
    ...(durationMs ? { durationMs } : {}),
    quality: decrypted.quality,
    expiresAt: Date.now() + 2 * 60 * 60 * 1000,
  };
}

export async function getJioSaavnStreamById(
  songId: string,
  qualityPref: AudioQualityPref = 'high',
): Promise<ResolvedStream | null> {
  const id = songId.trim();
  if (!id) return null;

  const data = await saavnGet<Record<string, unknown>>({
    __call: 'song.getDetails',
    pids: id,
  });

  let raw: RawSaavnSong | undefined;
  if (Array.isArray(data?.songs) && data.songs.length > 0) {
    raw = data.songs[0] as RawSaavnSong;
  } else if (data && typeof data[id] === 'object' && data[id] !== null) {
    raw = data[id] as RawSaavnSong;
  }

  if (!raw) return null;
  return buildStreamFromRawSong(raw, qualityPref);
}

function parseJioSaavnUrl(rawUrl: string): { type: 'playlist' | 'album' | 'song'; token: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  const token = segments[segments.length - 1];
  if (!token) return null;

  if (segments.includes('playlist') || segments.includes('featured')) {
    return { type: 'playlist', token };
  }
  if (segments.includes('album')) {
    return { type: 'album', token };
  }
  if (segments.includes('song')) {
    return { type: 'song', token };
  }

  return null;
}

export async function importJioSaavn(url: string): Promise<ImportedPlaylist> {
  const parsed = parseJioSaavnUrl(url);
  if (!parsed) {
    throw new Error('Could not parse JioSaavn URL. Expected a playlist, album, or song link.');
  }

  let data: RawSaavnCollection | null = null;
  try {
    data = await saavnGet<RawSaavnCollection>({
      __call: 'webapi.get',
      token: parsed.token,
      type: parsed.type,
      includeMetaTags: '0',
      n: '100',
    });
  } catch {
    data = null;
  }

  const hasSongs = (d: RawSaavnCollection | null): boolean =>
    Boolean(d && ((Array.isArray(d.list) && d.list.length > 0) || (Array.isArray(d.songs) && d.songs.length > 0)));

  if (!hasSongs(data) && parsed.type === 'playlist') {
    data = await saavnGet<RawSaavnCollection>({
      __call: 'playlist.getDetails',
      listid: parsed.token,
    });
  }

  if (!data) {
    throw new Error('Failed to load JioSaavn content.');
  }

  const rawList = Array.isArray(data.list) ? data.list : Array.isArray(data.songs) ? data.songs : [];
  const tracks: Track[] = [];
  for (const item of rawList) {
    const track = mapSongToTrack(item);
    if (track) tracks.push(track);
  }

  if (tracks.length === 0 && parsed.type === 'song') {
    // Handle case where webapi.get returned song directly at top level
    const directSong = mapSongToTrack(data as unknown as RawSaavnSong);
    if (directSong) tracks.push(directSong);
  }

  if (tracks.length === 0) {
    throw new Error('No tracks found in this JioSaavn link.');
  }

  const name = decodeHtmlEntities(
    (data.title ?? data.listname ?? data.name ?? `JioSaavn ${parsed.type}`).trim(),
  );
  const description = data.header_desc
    ? decodeHtmlEntities(data.header_desc.trim())
    : data.subtitle
      ? decodeHtmlEntities(data.subtitle.trim())
      : undefined;
  const artwork = upgradeImage(data.image) ?? tracks[0]?.artwork;

  return {
    name,
    ...(description ? { description } : {}),
    ...(artwork ? { artwork } : {}),
    platform: 'jiosaavn',
    sourceUrl: url,
    tracks,
  };
}
