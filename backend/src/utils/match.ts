import { createHash } from 'node:crypto';

const PENALTY_KEYWORDS = [
  'karaoke',
  'remix',
  'cover',
  'slowed',
  'reverb',
  'sped up',
  'nightcore',
  '8d',
  'instrumental',
  'tribute',
  'lo-fi',
  'lofi',
  'mashup',
  'live',
  'acoustic',
  'demo',
  'parody',
  'ringtone',
];

export function stableTrackId(parts: string[]): string {
  return createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 16);
}

const YT_NOISE_SEGMENT_RE =
  /^(?:official\s+(?:music\s+)?(?:video|audio|visuali[sz]er|lyric(?:al)?(?:\s+video)?)|lyric(?:al)?(?:\s+video)?|full\s+(?:song|video|audio)|new\s+release|video\s+song|music\s+video|audio\s+song|teaser|trailer|promo|hd|4k|8d|lyrics|jukebox|video\s+jukebox|audio\s+jukebox|out\s+now|trending|special|exclusive)$/i;

const YT_NOISE_LABEL_RE =
  /\b(?:yrf|yash\s+raj\s+films|t-?series|sony\s+music(?:\s+india)?|zee\s+music(?:\s+company)?|tips\s+official|saregama|speed\s+records|desimelodies|raah\s+records|vevo|topic|records|entertainment|music\s+company)\b/i;

export function isLikelyLabel(artist: string): boolean {
  const cleaned = artist.replace(/\band\s+\d+\s+more\b/gi, '').trim();
  if (!cleaned) return true;
  return YT_NOISE_LABEL_RE.test(cleaned);
}

/**
 * Cleans noisy YouTube-style titles like:
 * "Lyrical | Dil To Pagal Hai Song | Shah Rukh Khan, Madhuri | Uttam, Lata"
 * -> "Dil To Pagal Hai"
 */
export function cleanSearchTitle(rawTitle: string): string {
  const stripped = rawTitle
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.includes('|')) {
    const parts = stripped
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const meaningful = parts.filter((part) => !YT_NOISE_SEGMENT_RE.test(part));
    if (meaningful.length > 0) {
      return meaningful[0]
        .replace(/\b(?:official\s+(?:music\s+)?(?:video|audio|visuali[sz]er)|full\s+(?:song|video|audio)|lyrical|video\s+song|audio\s+song|song|4k|hd)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
  }

  return stripped
    .replace(/\b(?:official\s+(?:music\s+)?(?:video|audio|visuali[sz]er)|full\s+(?:song|video|audio)|lyrical|video\s+song|audio\s+song|4k|hd)\b/gi, ' ')
    .replace(/\s+-\s+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(feat|ft|featuring)\.?\s+[^,&;-]*/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(value: string): string[] {
  const norm = normalizeText(value);
  return norm ? norm.split(' ').filter(Boolean) : [];
}

function tokenJaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function tokenRecall(target: string[], candidate: string[]): number {
  if (target.length === 0 || candidate.length === 0) return 0;
  const candSet = new Set(candidate);
  let hits = 0;
  for (const token of target) {
    if (candSet.has(token)) hits++;
  }
  return hits / target.length;
}

function splitArtists(artist: string): string[] {
  return artist
    .split(/[,&;/]|\b(?:feat|ft|featuring|with|and|x)\b\.?/i)
    .map((s) => normalizeText(s))
    .filter(Boolean);
}

export interface MatchCandidate {
  title: string;
  artist: string;
  durationMs?: number;
}

export interface MatchTarget {
  title: string;
  artist: string;
  durationMs?: number;
}

/**
 * Scores a candidate track against a target track on a 0..100+ scale.
 * Penalizes alternate versions (karaoke, remix, cover, slowed, etc.) unless the target asks for them.
 */
export function scoreTrackMatch(target: MatchTarget, candidate: MatchCandidate): number {
  const targetTitleNorm = normalizeText(target.title);
  const candTitleNorm = normalizeText(candidate.title);
  const targetTitleTokens = targetTitleNorm ? targetTitleNorm.split(' ') : [];
  const candTitleTokens = candTitleNorm ? candTitleNorm.split(' ') : [];

  let titleScore = 0;
  if (targetTitleNorm && candTitleNorm) {
    if (targetTitleNorm === candTitleNorm) {
      titleScore = 50;
    } else if (candTitleNorm.includes(targetTitleNorm) || targetTitleNorm.includes(candTitleNorm)) {
      const lenRatio =
        Math.min(targetTitleNorm.length, candTitleNorm.length) /
        Math.max(targetTitleNorm.length, candTitleNorm.length);
      titleScore = 30 + 18 * lenRatio;
    } else {
      const jaccard = tokenJaccard(targetTitleTokens, candTitleTokens);
      const recall = tokenRecall(targetTitleTokens, candTitleTokens);
      titleScore = 45 * (0.55 * recall + 0.45 * jaccard);
    }
  }

  let artistScore = 0;
  const targetArtists = splitArtists(target.artist);
  const candArtists = splitArtists(candidate.artist);
  const candArtistNorm = normalizeText(candidate.artist);
  const targetArtistNorm = normalizeText(target.artist);

  if (targetArtists.length === 0) {
    artistScore = 15; // neutral when target has no artist
  } else if (candArtistNorm && targetArtistNorm && candArtistNorm === targetArtistNorm) {
    artistScore = 35;
  } else {
    let matchedCount = 0;
    for (const ta of targetArtists) {
      if (candArtists.some((ca) => ca === ta || ca.includes(ta) || ta.includes(ca))) {
        matchedCount++;
      }
    }
    const artistOverlap = matchedCount / targetArtists.length;
    const tokenOverlap = tokenRecall(tokenize(target.artist), tokenize(candidate.artist));
    artistScore = 35 * Math.max(artistOverlap, tokenOverlap * 0.9);
  }

  let durationScore = 0;
  if (target.durationMs && candidate.durationMs && target.durationMs > 0 && candidate.durationMs > 0) {
    const diffSec = Math.abs(target.durationMs - candidate.durationMs) / 1000;
    if (diffSec <= 3) durationScore = 15;
    else if (diffSec <= 8) durationScore = 12;
    else if (diffSec <= 15) durationScore = 7;
    else if (diffSec <= 30) durationScore = 2;
    else if (diffSec > 60) durationScore = -12;
    else durationScore = -5;
  } else {
    durationScore = 5;
  }

  const targetRawLower = target.title.toLowerCase();
  const candRawLower = candidate.title.toLowerCase();
  let penalty = 0;
  for (const kw of PENALTY_KEYWORDS) {
    const re = new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (re.test(candRawLower) && !re.test(targetRawLower)) {
      penalty += kw === 'karaoke' || kw === 'parody' || kw === 'ringtone' ? 35 : 18;
    }
  }

  return titleScore + artistScore + durationScore - penalty;
}
