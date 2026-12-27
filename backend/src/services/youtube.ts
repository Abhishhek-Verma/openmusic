import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ImportedPlaylist, ResolvedStream, Track } from '../types.js';
import { safeFetch } from '../utils/http.js';
import { stableTrackId } from '../utils/match.js';

const execFileAsync = promisify(execFile);

let cachedYtdlpAvailable: boolean | null = null;

export function isYtdlpEnabledByEnv(): boolean {
  return process.env.YTDLP_ENABLED !== 'false';
}

export async function probeYtdlp(): Promise<boolean> {
  if (!isYtdlpEnabledByEnv()) return false;
  if (cachedYtdlpAvailable !== null) return cachedYtdlpAvailable;

  try {
    await execFileAsync('yt-dlp', ['--version'], { timeout: 5_000 });
    cachedYtdlpAvailable = true;
  } catch {
    cachedYtdlpAvailable = false;
  }
  return cachedYtdlpAvailable;
}

export function getCachedYtdlpStatus(): boolean {
  if (!isYtdlpEnabledByEnv()) return false;
  return cachedYtdlpAvailable === true;
}

function parseLengthSeconds(text?: string): number | undefined {
  if (!text) return undefined;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
  if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  return undefined;
}

function parseArtistAndTitle(rawTitle: string, channel?: string): { title: string; artist: string } {
  const cleaned = rawTitle
    .replace(/\s*\((?:official\s+)?(?:music\s+)?(?:video|audio|lyric(?:s)?|visualizer|mv|hd|4k)\)\s*/gi, ' ')
    .replace(/\s*\[(?:official\s+)?(?:music\s+)?(?:video|audio|lyric(?:s)?|visualizer|mv|hd|4k)\]\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const sepMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (sepMatch) {
    return { artist: sepMatch[1].trim(), title: sepMatch[2].trim() };
  }

  const artist = channel ? channel.replace(/\s*-\s*Topic$/i, '').trim() : 'Unknown Artist';
  return { title: cleaned || rawTitle.trim(), artist: artist || 'Unknown Artist' };
}

function extractJsonObjectAfter(source: string, marker: string): unknown | null {
  const idx = source.indexOf(marker);
  if (idx === -1) return null;

  const start = source.indexOf('{', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1)) as unknown;
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}

function extractText(node: unknown): string | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const obj = node as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    const joined = obj.runs.map((r) => r.text ?? '').join('').trim();
    return joined || undefined;
  }
  return undefined;
}

function collectPlaylistVideos(node: unknown, out: Track[], seen: Set<string>, depth = 0): void {
  if (depth > 25 || !node || typeof node !== 'object') return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectPlaylistVideos(item, out, seen, depth + 1);
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  const renderer = obj.playlistVideoRenderer as Record<string, unknown> | undefined;
  if (renderer && typeof renderer.videoId === 'string') {
    const videoId = renderer.videoId;
    if (!seen.has(videoId)) {
      seen.add(videoId);
      const rawTitle = extractText(renderer.title) ?? '';
      const channel = extractText(renderer.shortBylineText);
      const lengthText = extractText(renderer.lengthText);
      const lengthSeconds =
        typeof renderer.lengthSeconds === 'string'
          ? Number.parseInt(renderer.lengthSeconds, 10) * 1000
          : parseLengthSeconds(lengthText);

      const thumbs = (renderer.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails;
      const artwork = Array.isArray(thumbs) && thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url : undefined;

      if (rawTitle) {
        const { title, artist } = parseArtistAndTitle(rawTitle, channel);
        out.push({
          id: stableTrackId(['youtube', videoId]),
          title,
          artist,
          ...(lengthSeconds && Number.isFinite(lengthSeconds) && lengthSeconds > 0
            ? { durationMs: lengthSeconds }
            : {}),
          ...(artwork ? { artwork } : {}),
          sourcePlatform: 'youtube',
          sourceId: videoId,
        });
      }
    }
    return;
  }

  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') {
      collectPlaylistVideos(value, out, seen, depth + 1);
    }
  }
}

async function importYouTubeFromHtml(url: string, listId: string | null, videoId: string | null): Promise<ImportedPlaylist | null> {
  const fetchUrl = listId
    ? `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`
    : videoId
      ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
      : url;

  const res = await safeFetch(fetchUrl, {
    timeoutMs: 15_000,
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
      Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+417',
    },
  });

  if (!res.ok) return null;
  const html = await res.text();

  const initialData = extractJsonObjectAfter(html, 'var ytInitialData =') as Record<string, unknown> | null;
  if (!initialData) return null;

  if (listId) {
    const tracks: Track[] = [];
    const seen = new Set<string>();
    collectPlaylistVideos(initialData, tracks, seen);
    if (tracks.length === 0) return null;

    const metadata = (initialData.metadata as { playlistMetadataRenderer?: { title?: string; description?: string } } | undefined)
      ?.playlistMetadataRenderer;
    const name = metadata?.title?.trim() || 'YouTube Playlist';
    const description = metadata?.description?.trim() || undefined;
    const artwork = tracks[0]?.artwork;

    const warnings: string[] = [];
    if (tracks.length >= 100) {
      warnings.push(
        'YouTube web playlist extraction reads the first ~100 videos when yt-dlp is unavailable. Export large playlists or use yt-dlp for all tracks.',
      );
    }

    return {
      name,
      ...(description ? { description } : {}),
      ...(artwork ? { artwork } : {}),
      platform: 'youtube',
      sourceUrl: url,
      tracks,
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  }

  if (videoId) {
    const playerData = extractJsonObjectAfter(html, 'var ytInitialPlayerResponse =') as
      | {
          videoDetails?: {
            videoId?: string;
            title?: string;
            author?: string;
            lengthSeconds?: string;
            thumbnail?: { thumbnails?: Array<{ url?: string }> };
          };
        }
      | null;

    const details = playerData?.videoDetails;
    if (!details?.title) return null;

    const { title, artist } = parseArtistAndTitle(details.title, details.author);
    const secs = details.lengthSeconds ? Number.parseInt(details.lengthSeconds, 10) : NaN;
    const thumbs = details.thumbnail?.thumbnails;
    const artwork = Array.isArray(thumbs) && thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url : undefined;

    return {
      name: title,
      ...(artwork ? { artwork } : {}),
      platform: 'youtube',
      sourceUrl: url,
      tracks: [
        {
          id: stableTrackId(['youtube', videoId]),
          title,
          artist,
          ...(Number.isFinite(secs) && secs > 0 ? { durationMs: secs * 1000 } : {}),
          ...(artwork ? { artwork } : {}),
          sourcePlatform: 'youtube',
          sourceId: videoId,
        },
      ],
    };
  }

  return null;
}

interface YtDlpPlaylistJson {
  title?: string;
  description?: string;
  id?: string;
  channel?: string;
  uploader?: string;
  duration?: number;
  thumbnail?: string;
  entries?: Array<{
    id?: string;
    title?: string;
    channel?: string;
    uploader?: string;
    duration?: number;
    thumbnails?: Array<{ url?: string }>;
  }>;
}

async function importYouTubeWithYtdlp(url: string): Promise<ImportedPlaylist> {
  const { stdout } = await execFileAsync('yt-dlp', ['--flat-playlist', '-J', '--no-warnings', url], {
    timeout: 30_000,
    maxBuffer: 20 * 1024 * 1024,
  });

  const data = JSON.parse(stdout) as YtDlpPlaylistJson;
  const tracks: Track[] = [];

  if (Array.isArray(data.entries)) {
    for (const entry of data.entries) {
      if (!entry.id || !entry.title || entry.title === '[Deleted video]' || entry.title === '[Private video]') {
        continue;
      }
      const { title, artist } = parseArtistAndTitle(entry.title, entry.channel ?? entry.uploader);
      const artwork = entry.thumbnails?.[entry.thumbnails.length - 1]?.url;
      tracks.push({
        id: stableTrackId(['youtube', entry.id]),
        title,
        artist,
        ...(typeof entry.duration === 'number' && entry.duration > 0 ? { durationMs: entry.duration * 1000 } : {}),
        ...(artwork ? { artwork } : {}),
        sourcePlatform: 'youtube',
        sourceId: entry.id,
      });
    }
  } else if (data.id && data.title) {
    const { title, artist } = parseArtistAndTitle(data.title, data.channel ?? data.uploader);
    tracks.push({
      id: stableTrackId(['youtube', data.id]),
      title,
      artist,
      ...(typeof data.duration === 'number' && data.duration > 0 ? { durationMs: data.duration * 1000 } : {}),
      ...(data.thumbnail ? { artwork: data.thumbnail } : {}),
      sourcePlatform: 'youtube',
      sourceId: data.id,
    });
  }

  if (tracks.length === 0) {
    throw new Error('No playable tracks found in this YouTube link.');
  }

  return {
    name: data.title?.trim() || 'YouTube Playlist',
    ...(data.description ? { description: data.description.trim() } : {}),
    ...(data.thumbnail ?? tracks[0]?.artwork ? { artwork: data.thumbnail ?? tracks[0]?.artwork } : {}),
    platform: 'youtube',
    sourceUrl: url,
    tracks,
  };
}

export async function importYouTube(url: string): Promise<ImportedPlaylist> {
  let listId: string | null = null;
  let videoId: string | null = null;

  try {
    const parsed = new URL(url);
    listId = parsed.searchParams.get('list');
    videoId = parsed.searchParams.get('v');
    if (!videoId && parsed.hostname.toLowerCase() === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0];
      if (seg) videoId = seg;
    }
  } catch {
    throw new Error('Invalid YouTube URL.');
  }

  // Fast path: HTML ytInitialData extraction (no subprocess)
  try {
    const htmlResult = await importYouTubeFromHtml(url, listId, videoId);
    if (htmlResult && htmlResult.tracks.length > 0) {
      return htmlResult;
    }
  } catch {
    // Fall through to yt-dlp
  }

  if (await probeYtdlp()) {
    return importYouTubeWithYtdlp(url);
  }

  throw new Error('Could not extract tracks from YouTube URL. Ensure the playlist or video is public.');
}

export async function resolveWithYtdlp(title: string, artist: string, durationMs?: number): Promise<ResolvedStream | null> {
  if (!(await probeYtdlp())) return null;

  const query = `ytsearch1:${title} ${artist} audio`.trim();
  try {
    const { stdout } = await execFileAsync(
      'yt-dlp',
      ['-f', 'bestaudio[ext=m4a]/bestaudio', '--get-url', '--get-id', '--no-playlist', '--no-warnings', query],
      { timeout: 25_000, maxBuffer: 2 * 1024 * 1024 },
    );

    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const streamUrl = lines.find((l) => /^https?:\/\//i.test(l));
    const audioId = lines.find((l) => !/^https?:\/\//i.test(l)) ?? stableTrackId(['yt', title, artist]);

    if (!streamUrl) return null;

    return {
      streamUrl,
      proxyUrl: `/api/stream?url=${encodeURIComponent(streamUrl)}`,
      provider: 'youtube',
      audioId,
      title,
      artist,
      ...(durationMs ? { durationMs } : {}),
      quality: 'm4a/bestaudio',
      expiresAt: Date.now() + 2 * 60 * 60 * 1000,
    };
  } catch {
    return null;
  }
}
