import type { ImportedPlaylist, Track } from '../types.js';
import { decodeHtmlEntities, safeFetch } from '../utils/http.js';
import { stableTrackId } from '../utils/match.js';

interface AppleArtwork {
  url?: string;
  width?: number;
  height?: number;
}

interface AppleTrackCandidate {
  id?: string;
  type?: string;
  attributes?: {
    name?: string;
    artistName?: string;
    albumName?: string;
    durationInMillis?: number;
    artwork?: AppleArtwork;
  };
  title?: string;
  subtitleLinks?: Array<{ title?: string }>;
  contentDescriptor?: {
    identifiers?: { storeAdamID?: string };
    kind?: string;
  };
  artwork?: {
    dictionary?: AppleArtwork;
    url?: string;
  };
}

function formatAppleArtwork(rawUrl?: string, size = 500): string | undefined {
  if (!rawUrl) return undefined;
  return rawUrl
    .replace('{w}', String(size))
    .replace('{h}', String(size))
    .replace('{f}', 'jpg')
    .replace('{c}', 'bb');
}

function extractMetaContent(html: string, property: string): string | undefined {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i');
  const m1 = html.match(re1);
  if (m1) return decodeHtmlEntities(m1[1].trim());

  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i');
  const m2 = html.match(re2);
  if (m2) return decodeHtmlEntities(m2[1].trim());

  return undefined;
}

function collectSongsRecursively(node: unknown, out: Track[], seen: Set<string>, depth = 0): void {
  if (depth > 28 || node === null || node === undefined) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectSongsRecursively(item, out, seen, depth + 1);
    }
    return;
  }

  if (typeof node !== 'object') return;
  const obj = node as AppleTrackCandidate & Record<string, unknown>;

  // Classic Apple Music JSON shape: { type: 'songs', attributes: { name, artistName, ... } }
  if (
    obj.attributes &&
    typeof obj.attributes === 'object' &&
    typeof obj.attributes.name === 'string' &&
    typeof obj.attributes.artistName === 'string' &&
    (obj.type === 'songs' || obj.type === 'song' || !obj.type)
  ) {
    const title = decodeHtmlEntities(obj.attributes.name.trim());
    const artist = decodeHtmlEntities(obj.attributes.artistName.trim());
    const sourceId = typeof obj.id === 'string' ? obj.id : `${title.toLowerCase()}::${artist.toLowerCase()}`;
    const dedupeKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
    if (title && artist && !seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      const album = obj.attributes.albumName ? decodeHtmlEntities(obj.attributes.albumName.trim()) : undefined;
      const durationMs =
        typeof obj.attributes.durationInMillis === 'number' && obj.attributes.durationInMillis > 0
          ? obj.attributes.durationInMillis
          : undefined;
      const artwork = formatAppleArtwork(obj.attributes.artwork?.url);

      out.push({
        id: stableTrackId(['apple', sourceId]),
        title,
        artist,
        ...(album ? { album } : {}),
        ...(durationMs ? { durationMs } : {}),
        ...(artwork ? { artwork } : {}),
        sourcePlatform: 'apple',
        sourceId,
      });
    }
    return;
  }

  // Newer serialized-server-data track lockup shape
  if (
    obj.contentDescriptor?.kind === 'song' &&
    typeof obj.title === 'string' &&
    Array.isArray(obj.subtitleLinks) &&
    obj.subtitleLinks.length > 0 &&
    typeof obj.subtitleLinks[0]?.title === 'string'
  ) {
    const title = decodeHtmlEntities(obj.title.trim());
    const artist = decodeHtmlEntities(obj.subtitleLinks[0].title.trim());
    const sourceId = obj.contentDescriptor.identifiers?.storeAdamID ?? `${title.toLowerCase()}::${artist.toLowerCase()}`;
    const dedupeKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
    if (title && artist && !seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      const artwork = formatAppleArtwork(obj.artwork?.dictionary?.url ?? obj.artwork?.url);
      out.push({
        id: stableTrackId(['apple', sourceId]),
        title,
        artist,
        ...(artwork ? { artwork } : {}),
        sourcePlatform: 'apple',
        sourceId,
      });
    }
  }

  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') {
      collectSongsRecursively(value, out, seen, depth + 1);
    }
  }
}

export async function importAppleMusic(url: string): Promise<ImportedPlaylist> {
  const res = await safeFetch(url, {
    timeoutMs: 15_000,
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!res.ok) {
    throw new Error(`Apple Music page returned HTTP ${res.status}. Make sure the link is public.`);
  }

  const html = await res.text();
  const tracks: Track[] = [];
  const seen = new Set<string>();

  const scriptMatch = html.match(
    /<script[^>]+id="serialized-server-data"[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/i,
  );
  if (scriptMatch) {
    try {
      const json = JSON.parse(scriptMatch[1]) as unknown;
      collectSongsRecursively(json, tracks, seen);
    } catch {
      // Fall through to check error
    }
  }

  if (tracks.length === 0) {
    // Fallback check for alternate shoebox script tag
    const shoeboxMatch = html.match(
      /<script[^>]+id="shoebox-media-api-cache-amp-music"[^>]*>([\s\S]*?)<\/script>/i,
    );
    if (shoeboxMatch) {
      try {
        const outer = JSON.parse(shoeboxMatch[1]) as Record<string, string>;
        for (const value of Object.values(outer)) {
          if (typeof value === 'string') {
            try {
              collectSongsRecursively(JSON.parse(value) as unknown, tracks, seen);
            } catch {
              // ignore non-JSON entries
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }

  if (tracks.length === 0) {
    throw new Error('Could not extract tracks from Apple Music page. Ensure the playlist or album is public.');
  }

  const ogTitle = extractMetaContent(html, 'og:title');
  const name = ogTitle
    ? ogTitle.replace(/\s*[-–|]\s*Apple\s*Music\s*$/i, '').trim()
    : 'Apple Music Playlist';
  const description = extractMetaContent(html, 'og:description');
  const artwork = extractMetaContent(html, 'og:image') ?? tracks[0]?.artwork;

  return {
    name,
    ...(description ? { description } : {}),
    ...(artwork ? { artwork } : {}),
    platform: 'apple',
    sourceUrl: url,
    tracks,
  };
}
