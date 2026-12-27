import type { AudioQualityPref, ResolveRequest, ResolvedStream } from '../types.js';
import { TtlLruCache } from '../utils/cache.js';
import { cleanSearchTitle, isLikelyLabel, normalizeText, scoreTrackMatch } from '../utils/match.js';
import { buildStreamFromRawSong, getJioSaavnStreamById, searchJioSaavnRaw } from './jiosaavn.js';
import { resolveWithYtdlp } from './youtube.js';

const STREAM_CACHE = new TtlLruCache<ResolvedStream>(500, 20 * 60 * 1000);
const MIN_JIOSAAVN_SCORE = 52;
const MIN_CLEANED_TITLE_SCORE = 45;

function buildCacheKey(req: ResolveRequest, quality: AudioQualityPref): string {
  if (req.audioProvider && req.audioId) {
    return `${req.audioProvider}:${req.audioId}:${quality}`;
  }
  const t = normalizeText(req.title);
  const a = normalizeText(req.artist);
  const d = req.durationMs ? Math.round(req.durationMs / 5000) : 0;
  return `q:${t}|${a}|${d}:${quality}`;
}

async function findBestJioSaavnMatch(
  query: string,
  targetTitle: string,
  targetArtist: string,
  durationMs: number | undefined,
  minScore: number,
  quality: AudioQualityPref,
): Promise<ResolvedStream | null> {
  const candidates = await searchJioSaavnRaw(query, 12);
  let bestScore = -Infinity;
  let bestCandidate: (typeof candidates)[number] | null = null;

  for (const candidate of candidates) {
    const score = scoreTrackMatch(
      { title: targetTitle, artist: targetArtist, durationMs },
      { title: candidate.track.title, artist: candidate.track.artist, durationMs: candidate.track.durationMs },
    );
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = candidate;
    }
  }

  if (!bestCandidate || bestScore < minScore) return null;

  let stream = buildStreamFromRawSong(bestCandidate.raw, quality);
  if (!stream && bestCandidate.track.audioId) {
    stream = await getJioSaavnStreamById(bestCandidate.track.audioId, quality);
  }
  return stream;
}

export async function resolveStream(req: ResolveRequest): Promise<ResolvedStream | null> {
  const quality: AudioQualityPref =
    req.quality === 'data-saver' || req.quality === 'balanced' || req.quality === 'high'
      ? req.quality
      : 'high';
  const key = buildCacheKey(req, quality);
  const cached = STREAM_CACHE.get(key);
  if (cached) return cached;

  // 1. Fast path: explicit JioSaavn audioId
  if (req.audioProvider === 'jiosaavn' && req.audioId) {
    try {
      const direct = await getJioSaavnStreamById(req.audioId, quality);
      if (direct) {
        STREAM_CACHE.set(key, direct);
        return direct;
      }
    } catch {
      // Fall through to search resolver
    }
  }

  // 2. Primary resolver: JioSaavn search + fuzzy scoring
  const artistQuery = req.artist && req.artist.toLowerCase() !== 'unknown artist' ? req.artist : '';
  const searchQuery = `${req.title} ${artistQuery}`.trim();

  if (searchQuery) {
    try {
      const primary = await findBestJioSaavnMatch(
        searchQuery,
        req.title,
        artistQuery,
        req.durationMs,
        MIN_JIOSAAVN_SCORE,
        quality,
      );
      if (primary) {
        STREAM_CACHE.set(key, primary);
        return primary;
      }
    } catch {
      // Fall through to cleaned title query
    }

    // 2b. Cleaned-title fallback for noisy YouTube video titles ("Lyrical | Song | Cast | Label")
    const cleanedTitle = cleanSearchTitle(req.title);
    const cleanedArtist = isLikelyLabel(artistQuery) ? '' : artistQuery.replace(/\band\s+\d+\s+more\b/gi, '').trim();
    const cleanedQuery = `${cleanedTitle} ${cleanedArtist}`.trim();
    if (
      cleanedTitle &&
      cleanedQuery &&
      cleanedQuery.toLowerCase() !== searchQuery.toLowerCase() &&
      !/\bjukebox\b/i.test(req.title)
    ) {
      try {
        const cleanedMatch = await findBestJioSaavnMatch(
          cleanedQuery,
          cleanedTitle,
          cleanedArtist,
          req.durationMs,
          cleanedArtist ? MIN_JIOSAAVN_SCORE : MIN_CLEANED_TITLE_SCORE,
          quality,
        );
        if (cleanedMatch) {
          STREAM_CACHE.set(key, cleanedMatch);
          return cleanedMatch;
        }
      } catch {
        // Fall through to yt-dlp fallback
      }
    }
  }

  // 3. Fallback resolver: yt-dlp (if installed and enabled)
  const ytStream = await resolveWithYtdlp(req.title, artistQuery, req.durationMs);
  if (ytStream) {
    STREAM_CACHE.set(key, ytStream);
    return ytStream;
  }

  return null;
}
