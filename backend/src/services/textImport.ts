import type { ImportedPlaylist, Track } from '../types.js';
import { stableTrackId } from '../utils/match.js';

function parseCsvLine(line: string, delimiter = ','): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function detectCsvColumns(headerLine: string): {
  delimiter: string;
  titleIdx: number;
  artistIdx: number;
  albumIdx: number;
  durationIdx: number;
} | null {
  const delimiter = headerLine.includes('\t') ? '\t' : ',';
  const headers = parseCsvLine(headerLine, delimiter).map((h) => h.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim());
  if (headers.length < 2) return null;

  const findIdx = (patterns: RegExp[]): number =>
    headers.findIndex((h) => patterns.some((re) => re.test(h)));

  const titleIdx = findIdx([/^(track name|track|title|song name|song|name)$/]);
  const artistIdx = findIdx([/^(artist name|artist name s|artists?|performer|singer|author)$/]);
  if (titleIdx === -1) return null;

  const albumIdx = findIdx([/^(album name|album|release)$/]);
  const durationIdx = findIdx([/^(duration ms|duration|length)$/]);

  return { delimiter, titleIdx, artistIdx, albumIdx, durationIdx };
}

function parsePlainLine(line: string): { title: string; artist: string } | null {
  // Strip leading list numbering like "1. " or "12) " or "- "
  const cleaned = line
    .replace(/^\s*(?:\d+[.)]\s+|[-*•]\s+)/, '')
    .trim();
  if (!cleaned) return null;

  const sepMatch = cleaned.match(/^(.+?)\s+(?:[-–—|]|\bby\b)\s+(.+)$/i);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    // If line used "Title by Artist", swap to title/artist directly
    if (/\s+\bby\b\s+/i.test(cleaned)) {
      return { title: left, artist: right };
    }
    // Standard "Artist - Title"
    return { artist: left, title: right };
  }

  return { title: cleaned, artist: '' };
}

export function importTextOrCsv(text: string, name?: string): ImportedPlaylist {
  const rawLines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (rawLines.length === 0) {
    throw new Error('No tracks found in the provided text.');
  }

  const tracks: Track[] = [];
  const csvHeader = detectCsvColumns(rawLines[0]);

  if (csvHeader) {
    for (let i = 1; i < rawLines.length; i++) {
      const cols = parseCsvLine(rawLines[i], csvHeader.delimiter);
      const title = cols[csvHeader.titleIdx]?.trim();
      if (!title) continue;

      const artist = csvHeader.artistIdx >= 0 ? cols[csvHeader.artistIdx]?.trim() || 'Unknown Artist' : 'Unknown Artist';
      const album = csvHeader.albumIdx >= 0 ? cols[csvHeader.albumIdx]?.trim() || undefined : undefined;
      let durationMs: number | undefined;
      if (csvHeader.durationIdx >= 0 && cols[csvHeader.durationIdx]) {
        const parsedNum = Number(cols[csvHeader.durationIdx]);
        if (Number.isFinite(parsedNum) && parsedNum > 0) {
          durationMs = parsedNum > 10_000 ? Math.round(parsedNum) : Math.round(parsedNum * 1000);
        }
      }

      tracks.push({
        id: stableTrackId(['text', title.toLowerCase(), artist.toLowerCase(), String(i)]),
        title,
        artist,
        ...(album ? { album } : {}),
        ...(durationMs ? { durationMs } : {}),
        sourcePlatform: 'text',
      });
    }
  } else {
    for (let i = 0; i < rawLines.length; i++) {
      const parsed = parsePlainLine(rawLines[i]);
      if (!parsed || !parsed.title) continue;

      const artist = parsed.artist || 'Unknown Artist';
      tracks.push({
        id: stableTrackId(['text', parsed.title.toLowerCase(), artist.toLowerCase(), String(i)]),
        title: parsed.title,
        artist,
        sourcePlatform: 'text',
      });
    }
  }

  if (tracks.length === 0) {
    throw new Error('Could not parse any tracks from the provided input.');
  }

  return {
    name: name?.trim() || 'Imported Playlist',
    platform: 'text',
    tracks,
  };
}
