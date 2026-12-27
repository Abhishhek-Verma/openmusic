import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { importAppleMusic } from './services/apple.js';
import { importJioSaavn, searchJioSaavn } from './services/jiosaavn.js';
import { resolveStream } from './services/resolver.js';
import { importSpotify } from './services/spotify.js';
import { importTextOrCsv } from './services/textImport.js';
import { getCachedYtdlpStatus, importYouTube, probeYtdlp } from './services/youtube.js';
import type { ImportRequest, Platform, ResolveRequest, TextImportRequest } from './types.js';
import { BROWSER_USER_AGENT, validateHttpUrl, validateStreamUrl } from './utils/http.js';

const APP_VERSION = '1.0.0';
const STARTED_AT = Date.now();
const PORT = Number.parseInt(process.env.PORT ?? '3001', 10) || 3001;

const rawCors = process.env.CORS_ORIGIN?.trim() || '*';
const allowedOrigins =
  rawCors === '*'
    ? '*'
    : rawCors
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

function matchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function normalizeSpotifyUri(raw: string): string {
  const match = raw.match(/^spotify:(playlist|album|track):([a-zA-Z0-9]+)$/i);
  if (!match) return raw;
  return `https://open.spotify.com/${match[1].toLowerCase()}/${match[2]}`;
}

function detectPlatform(url: URL, hint?: Platform): Exclude<Platform, 'auto' | 'text'> | null {
  if (hint && hint !== 'auto' && hint !== 'text') {
    return hint;
  }

  const host = url.hostname.toLowerCase();
  if (matchesDomain(host, 'spotify.com') || matchesDomain(host, 'spotify.link')) return 'spotify';
  if (matchesDomain(host, 'youtube.com') || host === 'youtu.be') return 'youtube';
  if (matchesDomain(host, 'music.apple.com') || matchesDomain(host, 'itunes.apple.com')) return 'apple';
  if (matchesDomain(host, 'jiosaavn.com') || matchesDomain(host, 'saavn.com')) return 'jiosaavn';
  if (/(?:^|\.)music\.amazon\.[a-z.]+$/i.test(host)) return 'amazon';
  if (/(?:^|\.)amazon\.[a-z.]+$/i.test(host) && url.pathname.includes('/music')) return 'amazon';
  return null;
}

const app = new Hono();

app.use(
  '*',
  cors({
    origin: allowedOrigins,
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Range'],
    exposeHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges'],
  }),
);

app.onError((err, c) => {
  console.error('[openmusic-api]', err);
  return c.json(
    {
      error: err.message || 'Internal server error',
      code: 'INTERNAL_ERROR',
    },
    500,
  );
});

app.notFound((c) => c.json({ error: 'Not found', code: 'NOT_FOUND' }, 404));

// 1. Health check
app.get('/api/health', async (c) => {
  // Ensure probe has resolved at least once
  const ytdlpAvailable = (await probeYtdlp()) || getCachedYtdlpStatus();
  return c.json({
    ok: true,
    service: 'openmusic-api',
    uptime: Math.floor((Date.now() - STARTED_AT) / 1000),
    ytdlpAvailable,
    version: APP_VERSION,
  });
});

// 2. Import playlist / album / track from URL
app.post('/api/import', async (c) => {
  let body: Partial<ImportRequest>;
  try {
    body = (await c.req.json()) as Partial<ImportRequest>;
  } catch {
    return c.json({ error: 'Invalid JSON request body.', code: 'BAD_REQUEST' }, 400);
  }

  const rawUrlInput = typeof body.url === 'string' ? body.url.trim() : '';
  if (!rawUrlInput) {
    return c.json({ error: 'Missing required field "url".', code: 'BAD_REQUEST' }, 400);
  }

  const rawUrl = normalizeSpotifyUri(rawUrlInput);
  const parsedUrl = validateHttpUrl(rawUrl);
  if (!parsedUrl) {
    return c.json({ error: 'Invalid or disallowed URL.', code: 'BAD_REQUEST' }, 400);
  }

  const platform = detectPlatform(parsedUrl, body.platform);
  if (!platform) {
    return c.json(
      {
        error: 'Unsupported URL. Supported platforms: Spotify, JioSaavn, Apple Music, YouTube / YouTube Music.',
        code: 'UNSUPPORTED_PLATFORM',
      },
      400,
    );
  }

  if (platform === 'amazon') {
    return c.json(
      {
        error:
          'Amazon Music blocks automated playlist reading. Export or paste "Artist - Title" lines using the Text / CSV tab.',
        code: 'UNSUPPORTED_SCRAPE',
      },
      422,
    );
  }

  try {
    const normalizedUrl = parsedUrl.toString();
    let playlist;
    switch (platform) {
      case 'spotify':
        playlist = await importSpotify(normalizedUrl);
        break;
      case 'jiosaavn':
        playlist = await importJioSaavn(normalizedUrl);
        break;
      case 'apple':
        playlist = await importAppleMusic(normalizedUrl);
        break;
      case 'youtube':
        playlist = await importYouTube(normalizedUrl);
        break;
    }
    return c.json(playlist);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to import playlist.';
    return c.json({ error: message, code: 'IMPORT_FAILED' }, 422);
  }
});

// 3. Import from plain text or CSV
app.post('/api/import/text', async (c) => {
  let body: Partial<TextImportRequest>;
  try {
    body = (await c.req.json()) as Partial<TextImportRequest>;
  } catch {
    return c.json({ error: 'Invalid JSON request body.', code: 'BAD_REQUEST' }, 400);
  }

  const text = typeof body.text === 'string' ? body.text : '';
  if (!text.trim()) {
    return c.json({ error: 'Missing required field "text".', code: 'BAD_REQUEST' }, 400);
  }

  try {
    const playlist = importTextOrCsv(text, typeof body.name === 'string' ? body.name : undefined);
    return c.json(playlist);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to parse text input.';
    return c.json({ error: message, code: 'PARSE_FAILED' }, 422);
  }
});

// 4. Search JioSaavn
app.get('/api/search', async (c) => {
  const q = c.req.query('q')?.trim() ?? '';
  if (!q) {
    return c.json({ error: 'Missing required query parameter "q".', code: 'BAD_REQUEST' }, 400);
  }

  const rawLimit = Number.parseInt(c.req.query('limit') ?? '15', 10);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, rawLimit)) : 15;

  try {
    const tracks = await searchJioSaavn(q, limit);
    return c.json({ tracks });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Search failed.';
    return c.json({ error: message, code: 'SEARCH_FAILED' }, 502);
  }
});

// 5. Resolve playable audio stream
app.post('/api/resolve', async (c) => {
  let body: Partial<ResolveRequest>;
  try {
    body = (await c.req.json()) as Partial<ResolveRequest>;
  } catch {
    return c.json({ error: 'Invalid JSON request body.', code: 'BAD_REQUEST' }, 400);
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const artist = typeof body.artist === 'string' ? body.artist.trim() : '';
  if (!title) {
    return c.json({ error: 'Missing required field "title".', code: 'BAD_REQUEST' }, 400);
  }

  const quality =
    body.quality === 'data-saver' || body.quality === 'balanced' || body.quality === 'high'
      ? body.quality
      : 'high';

  const resolved = await resolveStream({
    title,
    artist,
    quality,
    ...(typeof body.durationMs === 'number' && Number.isFinite(body.durationMs) ? { durationMs: body.durationMs } : {}),
    ...(body.audioProvider === 'jiosaavn' || body.audioProvider === 'youtube'
      ? { audioProvider: body.audioProvider }
      : {}),
    ...(typeof body.audioId === 'string' && body.audioId.trim() ? { audioId: body.audioId.trim() } : {}),
  });

  if (!resolved) {
    return c.json({ error: 'No playable stream found', code: 'STREAM_NOT_FOUND' }, 404);
  }

  return c.json(resolved);
});

// 6. CORS / Range-aware audio stream proxy with strict SSRF protection
app.get('/api/stream', async (c) => {
  const rawUrl = c.req.query('url')?.trim() ?? '';
  if (!rawUrl) {
    return c.json({ error: 'Missing required query parameter "url".', code: 'BAD_REQUEST' }, 400);
  }

  const validated = validateStreamUrl(rawUrl);
  if (!validated) {
    return c.json({ error: 'Stream host is not allowed.', code: 'FORBIDDEN_HOST' }, 403);
  }

  const upstreamHeaders = new Headers({
    'User-Agent': BROWSER_USER_AGENT,
    Accept: '*/*',
  });

  const range = c.req.header('range');
  if (range) {
    upstreamHeaders.set('Range', range);
  }

  let currentUrl = validated;
  let upstream: Response | null = null;
  const maxRedirects = 3;

  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      if (matchesDomain(currentUrl.hostname.toLowerCase(), 'jiosaavn.com') || matchesDomain(currentUrl.hostname.toLowerCase(), 'saavncdn.com')) {
        upstreamHeaders.set('Referer', 'https://www.jiosaavn.com/');
      } else {
        upstreamHeaders.delete('Referer');
      }

      upstream = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers: upstreamHeaders,
        redirect: 'manual',
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location || hop === maxRedirects) {
          return c.json({ error: 'Too many redirects or missing redirect target.', code: 'UPSTREAM_ERROR' }, 502);
        }
        let resolvedLocation: string;
        try {
          resolvedLocation = new URL(location, currentUrl).toString();
        } catch {
          return c.json({ error: 'Invalid redirect URL.', code: 'FORBIDDEN_HOST' }, 403);
        }
        const nextUrl = validateStreamUrl(resolvedLocation);
        if (!nextUrl) {
          return c.json({ error: 'Redirect target host is not allowed.', code: 'FORBIDDEN_HOST' }, 403);
        }
        currentUrl = nextUrl;
        continue;
      }
      break;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream stream error.';
    return c.json({ error: message, code: 'UPSTREAM_ERROR' }, 502);
  }

  if (!upstream) {
    return c.json({ error: 'Upstream stream error.', code: 'UPSTREAM_ERROR' }, 502);
  }

  const responseHeaders = new Headers();
  const contentType = upstream.headers.get('content-type');
  const contentLength = upstream.headers.get('content-length');
  const contentRange = upstream.headers.get('content-range');

  if (contentType) responseHeaders.set('Content-Type', contentType);
  if (contentLength) responseHeaders.set('Content-Length', contentLength);
  if (contentRange) responseHeaders.set('Content-Range', contentRange);
  responseHeaders.set('Accept-Ranges', 'bytes');
  if (upstream.ok || upstream.status === 206) {
    responseHeaders.set('Cache-Control', 'private, max-age=1800');
  } else {
    responseHeaders.set('Cache-Control', 'no-store');
  }

  const status = upstream.status === 206 ? 206 : upstream.ok ? 200 : upstream.status;
  return new Response(upstream.body, {
    status,
    headers: responseHeaders,
  });
});

// Warm up yt-dlp availability check in background
void probeYtdlp().then((available) => {
  console.log(`[openmusic-api] yt-dlp available: ${available}`);
});

const server = serve(
  {
    fetch: app.fetch,
    port: PORT,
  },
  (info) => {
    console.log(`[openmusic-api] listening on http://localhost:${info.port}`);
  },
);

const shutdown = (signal: string) => {
  console.log(`[openmusic-api] received ${signal}, shutting down...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5_000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
