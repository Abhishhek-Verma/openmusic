import type { ImportedPlaylist, Track } from '../types.js';
import { safeFetch } from '../utils/http.js';
import { stableTrackId } from '../utils/match.js';

interface SpotifyCoverSource {
  url?: string;
  height?: number;
  width?: number;
}

interface SpotifyTrackItem {
  uri?: string;
  uid?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
}

interface SpotifyEntity {
  type?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  uri?: string;
  duration?: number;
  coverArt?: {
    sources?: SpotifyCoverSource[];
  };
  trackList?: SpotifyTrackItem[];
  authors?: Array<{ name?: string }>;
}

interface SpotifyNextData {
  props?: {
    pageProps?: {
      state?: {
        data?: {
          entity?: SpotifyEntity;
        };
      };
    };
  };
}

function parseSpotifyUrl(rawUrl: string): { kind: 'playlist' | 'album' | 'track'; id: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  // Handle localized paths like /intl-en/playlist/<id>
  const match = parsed.pathname.match(/\/(playlist|album|track)\/([a-zA-Z0-9]+)/i);
  if (!match) return null;

  return {
    kind: match[1].toLowerCase() as 'playlist' | 'album' | 'track',
    id: match[2],
  };
}

function extractIdFromUri(uri?: string): string | undefined {
  if (!uri) return undefined;
  const parts = uri.split(':');
  return parts.length >= 3 ? parts[parts.length - 1] : undefined;
}

function pickBestArtwork(sources?: SpotifyCoverSource[]): string | undefined {
  if (!Array.isArray(sources) || sources.length === 0) return undefined;
  const sorted = [...sources]
    .filter((s) => Boolean(s.url))
    .sort((a, b) => (b.width ?? b.height ?? 0) - (a.width ?? a.height ?? 0));
  return sorted[0]?.url;
}

export async function importSpotify(url: string): Promise<ImportedPlaylist> {
  const parsed = parseSpotifyUrl(url);
  if (!parsed) {
    throw new Error('Could not parse Spotify URL. Expected a playlist, album, or track link.');
  }

  const embedUrl = `https://open.spotify.com/embed/${parsed.kind}/${parsed.id}`;
  const res = await safeFetch(embedUrl, {
    timeoutMs: 15_000,
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!res.ok) {
    throw new Error(`Spotify embed page returned HTTP ${res.status}. Make sure the ${parsed.kind} is public.`);
  }

  const html = await res.text();
  const nextDataMatch = html.match(/<script\s+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!nextDataMatch) {
    throw new Error('Could not find Spotify embed metadata (__NEXT_DATA__).');
  }

  let nextData: SpotifyNextData;
  try {
    nextData = JSON.parse(nextDataMatch[1]) as SpotifyNextData;
  } catch {
    throw new Error('Failed to parse Spotify embed JSON payload.');
  }

  const entity = nextData.props?.pageProps?.state?.data?.entity;
  if (!entity) {
    throw new Error('Spotify embed did not include playlist/track metadata.');
  }

  const artwork = pickBestArtwork(entity.coverArt?.sources);
  const name = (entity.title ?? entity.name ?? `Spotify ${parsed.kind}`).trim();
  const tracks: Track[] = [];

  if (parsed.kind === 'track') {
    const title = (entity.title ?? entity.name ?? '').trim();
    const artist =
      (entity.subtitle ??
        entity.authors
          ?.map((a) => a.name)
          .filter(Boolean)
          .join(', ') ??
        'Unknown Artist').trim();
    if (title) {
      tracks.push({
        id: stableTrackId(['spotify', parsed.id]),
        title,
        artist: artist || 'Unknown Artist',
        ...(entity.duration && entity.duration > 0 ? { durationMs: entity.duration } : {}),
        ...(artwork ? { artwork } : {}),
        sourcePlatform: 'spotify',
        sourceId: parsed.id,
      });
    }
  } else if (Array.isArray(entity.trackList)) {
    for (let i = 0; i < entity.trackList.length; i++) {
      const item = entity.trackList[i];
      const title = item.title?.trim();
      if (!title) continue;

      const sourceId = extractIdFromUri(item.uri) ?? item.uid ?? `${parsed.id}-${i}`;
      const artist = item.subtitle?.replace(/\u00a0/g, ' ').trim() || 'Unknown Artist';
      const durationMs = item.duration && item.duration > 0 ? item.duration : undefined;

      tracks.push({
        id: stableTrackId(['spotify', sourceId]),
        title,
        artist,
        ...(parsed.kind === 'album' ? { album: name } : {}),
        ...(durationMs ? { durationMs } : {}),
        ...(artwork ? { artwork } : {}),
        sourcePlatform: 'spotify',
        sourceId,
      });
    }
  }

  if (tracks.length === 0) {
    throw new Error('No tracks found in this Spotify link. Ensure the playlist is public.');
  }

  const warnings: string[] = [];
  if (tracks.length >= 100) {
    warnings.push(
      'Spotify embeds cap playlists at ~100 tracks. Export the full playlist to CSV (e.g. Exportify) and use the Text / CSV tab to import all tracks.',
    );
  }

  return {
    name,
    ...(artwork ? { artwork } : {}),
    platform: 'spotify',
    sourceUrl: url,
    tracks,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
