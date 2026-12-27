import type { Platform } from '../types';

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const secStr = secs < 10 ? `0${secs}` : `${secs}`;
  if (hrs > 0) {
    const minStr = mins < 10 ? `0${mins}` : `${mins}`;
    return `${hrs}:${minStr}:${secStr}`;
  }
  return `${mins}:${secStr}`;
}

export function formatDurationMs(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '';
  return formatTime(ms / 1000);
}

export function uid(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function detectPlatform(url: string): Exclude<Platform, 'auto' | 'text'> | null {
  const value = url.trim().toLowerCase();
  if (!value) return null;
  if (value.includes('open.spotify.com') || value.includes('spotify.link') || value.startsWith('spotify:')) {
    return 'spotify';
  }
  if (value.includes('music.youtube.com') || value.includes('youtube.com') || value.includes('youtu.be')) {
    return 'youtube';
  }
  if (value.includes('music.apple.com') || value.includes('itunes.apple.com')) {
    return 'apple';
  }
  if (value.includes('jiosaavn.com') || value.includes('saavn.com')) {
    return 'jiosaavn';
  }
  if (value.includes('music.amazon.') || value.includes('amazon.com/music') || value.includes('amazon.in/music')) {
    return 'amazon';
  }
  return null;
}

export const PLATFORM_META: Record<
  Exclude<Platform, 'auto'>,
  { label: string; short: string; color: string; bg: string }
> = {
  spotify: { label: 'Spotify', short: 'Spotify', color: '#34d399', bg: 'rgba(16, 185, 129, 0.14)' },
  youtube: { label: 'YouTube Music', short: 'YouTube', color: '#f87171', bg: 'rgba(239, 68, 68, 0.14)' },
  apple: { label: 'Apple Music', short: 'Apple', color: '#fb7185', bg: 'rgba(244, 63, 94, 0.14)' },
  jiosaavn: { label: 'JioSaavn', short: 'JioSaavn', color: '#2dd4bf', bg: 'rgba(20, 184, 166, 0.14)' },
  amazon: { label: 'Amazon Music', short: 'Amazon', color: '#38bdf8', bg: 'rgba(14, 165, 233, 0.14)' },
  text: { label: 'Custom / CSV', short: 'Local', color: '#a1a1aa', bg: 'rgba(161, 161, 170, 0.14)' },
};

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed || getDefaultApiBaseUrl();
}

export function getDefaultApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:3001';
}

export function trackKey(track: { id: string; audioProvider?: string; audioId?: string; title: string; artist: string }): string {
  if (track.audioProvider && track.audioId) {
    return `${track.audioProvider}:${track.audioId}`;
  }
  return `${track.id}:${track.title.toLowerCase()}:${track.artist.toLowerCase()}`;
}

export function plural(count: number, singular: string, pluralWord?: string): string {
  return `${count} ${count === 1 ? singular : pluralWord || `${singular}s`}`;
}

export function shuffleList<T>(items: T[], pinFirst?: T): T[] {
  const pool = pinFirst ? items.filter((item) => item !== pinFirst) : [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pinFirst ? [pinFirst, ...pool] : pool;
}
