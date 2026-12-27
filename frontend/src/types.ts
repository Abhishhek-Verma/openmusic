export type Platform = 'spotify' | 'youtube' | 'apple' | 'jiosaavn' | 'amazon' | 'text' | 'auto';
export type AudioSource = 'jiosaavn' | 'youtube';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  artwork?: string;
  sourcePlatform: Exclude<Platform, 'auto'>;
  sourceId?: string;
  audioProvider?: AudioSource;
  audioId?: string;
}

export interface ImportedPlaylist {
  name: string;
  description?: string;
  artwork?: string;
  platform: Exclude<Platform, 'auto'>;
  sourceUrl?: string;
  tracks: Track[];
  warnings?: string[];
}

export interface ResolvedStream {
  streamUrl: string;
  proxyUrl: string;
  provider: AudioSource;
  audioId: string;
  title: string;
  artist: string;
  artwork?: string;
  durationMs?: number;
  quality?: string;
  expiresAt?: number;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  ytdlpAvailable: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  artwork?: string;
  platform: Exclude<Platform, 'auto'>;
  sourceUrl?: string;
  tracks: Track[];
  warnings?: string[];
  createdAt: number;
  updatedAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';
export type TabId = 'library' | 'import' | 'search';
export type AudioQualityPref = 'high' | 'balanced' | 'data-saver';

export interface AppSettings {
  apiBaseUrl: string;
  quality: AudioQualityPref;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}
