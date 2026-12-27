export type Platform = 'spotify' | 'youtube' | 'apple' | 'jiosaavn' | 'amazon' | 'text' | 'auto';
export type SourcePlatform = Exclude<Platform, 'auto'>;
export type AudioSource = 'jiosaavn' | 'youtube';
export type AudioQualityPref = 'high' | 'balanced' | 'data-saver';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  artwork?: string;
  sourcePlatform: SourcePlatform;
  sourceId?: string;
  audioProvider?: AudioSource;
  audioId?: string;
}

export interface ImportedPlaylist {
  name: string;
  description?: string;
  artwork?: string;
  platform: SourcePlatform;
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

export interface ImportRequest {
  url: string;
  platform?: Platform;
}

export interface TextImportRequest {
  name?: string;
  text: string;
}

export interface ResolveRequest {
  title: string;
  artist: string;
  durationMs?: number;
  audioProvider?: AudioSource;
  audioId?: string;
  quality?: AudioQualityPref;
}
