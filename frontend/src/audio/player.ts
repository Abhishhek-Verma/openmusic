import type { AudioQualityPref, RepeatMode, ResolvedStream, Track } from '../types';
import { resolveTrackStream } from '../api/client';
import {
  clearPlayerSnapshot,
  getApiBaseUrl,
  loadPlayerSnapshot,
  loadSettings,
  savePlayerSnapshot,
} from '../db/storage';
import { shuffleList, trackKey } from '../utils/format';

export interface PlayerSnapshot {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  resolved: ResolvedStream | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  bufferedPct: number;
  shuffle: boolean;
  repeat: RepeatMode;
  error: string | null;
  usingProxy: boolean;
}

type Listener = (snapshot: PlayerSnapshot) => void;
type ToastCallback = (message: string, type: 'info' | 'success' | 'error') => void;

interface CacheEntry {
  stream: ResolvedStream;
  cachedAt: number;
}

class AudioEngine {
  private audio: HTMLAudioElement;
  private listeners = new Set<Listener>();
  private streamCache = new Map<string, CacheEntry>();
  private inflightResolves = new Map<string, Promise<ResolvedStream>>();
  private originalQueue: Track[] = [];
  private queue: Track[] = [];
  private currentIndex = -1;
  private resolved: ResolvedStream | null = null;
  private isPlaying = false;
  private isLoading = false;
  private currentTime = 0;
  private duration = 0;
  private bufferedPct = 0;
  private shuffle = false;
  private repeat: RepeatMode = 'off';
  private error: string | null = null;
  private usingProxy = false;
  private attemptStage: 'direct' | 'proxy' | 'reresolve-direct' | 'reresolve-proxy' = 'direct';
  private prefetchedForIndex = -1;
  private loadSeq = 0;
  private consecutiveFailures = 0;
  private pendingSeek: number | null = null;
  private lastPersistAt = 0;
  private onToast: ToastCallback | null = null;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.setAttribute('playsinline', 'true');
    this.configureAudioSession();
    this.bindAudioEvents();
    this.bindMediaSessionHandlers();
    this.restoreSnapshot();
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.persistSnapshot(true));
      window.addEventListener('beforeunload', () => this.persistSnapshot(true));
    }
  }

  private restoreSnapshot(): void {
    const saved = loadPlayerSnapshot();
    if (!saved) return;
    this.queue = saved.queue;
    this.originalQueue = saved.originalQueue;
    this.currentIndex = saved.currentIndex;
    this.currentTime = saved.currentTime;
    this.duration = saved.duration;
    this.shuffle = saved.shuffle;
    this.repeat = saved.repeat;
    this.pendingSeek = saved.currentTime > 0 ? saved.currentTime : null;
    if (this.currentTrack) {
      this.updateMediaMetadata(this.currentTrack, null);
    }
  }

  private persistSnapshot(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastPersistAt < 3000) return;
    this.lastPersistAt = now;
    if (!this.queue.length || this.currentIndex < 0) {
      clearPlayerSnapshot();
      return;
    }
    savePlayerSnapshot({
      queue: this.queue,
      originalQueue: this.originalQueue,
      currentIndex: this.currentIndex,
      currentTime: this.currentTime,
      duration: this.duration,
      shuffle: this.shuffle,
      repeat: this.repeat,
    });
  }

  public setToastHandler(fn: ToastCallback): void {
    this.onToast = fn;
  }

  private configureAudioSession(): void {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Unsupported browser
    }
  }

  private bindAudioEvents(): void {
    this.audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.error = null;
      this.updatePlaybackState();
      this.emit();
    });

    this.audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.updatePlaybackState();
      this.persistSnapshot(true);
      this.emit();
    });

    this.audio.addEventListener('waiting', () => {
      if (this.currentTrack) {
        this.isLoading = true;
        this.emit();
      }
    });

    this.audio.addEventListener('playing', () => {
      this.isLoading = false;
      this.isPlaying = true;
      this.error = null;
      this.consecutiveFailures = 0;
      this.updatePlaybackState();
      this.persistSnapshot(true);
      this.emit();
      // Prefetch next track once current starts playing smoothly
      this.maybePrefetchNext(true);
    });

    this.audio.addEventListener('canplay', () => {
      this.isLoading = false;
      this.emit();
    });

    this.audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
        this.duration = this.audio.duration;
      }
      if (this.pendingSeek !== null) {
        const target = Math.max(0, this.duration > 0 ? Math.min(this.pendingSeek, this.duration) : this.pendingSeek);
        this.pendingSeek = null;
        try {
          this.audio.currentTime = target;
          this.currentTime = target;
        } catch {
          // ignore if seek rejected
        }
      }
      this.updatePositionState();
      this.emit();
    });

    this.audio.addEventListener('durationchange', () => {
      if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
        this.duration = this.audio.duration;
        this.updatePositionState();
        this.emit();
      }
    });

    this.audio.addEventListener('timeupdate', () => {
      this.currentTime = this.audio.currentTime || 0;
      if (this.audio.buffered.length > 0 && this.duration > 0) {
        const end = this.audio.buffered.end(this.audio.buffered.length - 1);
        this.bufferedPct = Math.min(100, (end / this.duration) * 100);
      }
      if (this.duration > 0 && this.currentTime / this.duration >= 0.6) {
        this.maybePrefetchNext(false);
      }
      this.persistSnapshot(false);
      this.emit();
    });

    this.audio.addEventListener('ended', () => {
      this.handleTrackEnded();
    });

    this.audio.addEventListener('error', () => {
      if (!this.currentTrack || !this.audio.src) return;
      this.handleStreamFailure();
    });
  }

  private bindMediaSessionHandlers(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // unsupported action
      }
    };
    safeSet('play', () => {
      void this.play();
    });
    safeSet('pause', () => {
      this.pause();
    });
    safeSet('previoustrack', () => {
      void this.prev();
    });
    safeSet('nexttrack', () => {
      void this.next(false);
    });
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        this.seek(details.seekTime);
      }
    });
    safeSet('seekbackward', (details) => {
      const offset = details.seekOffset || 10;
      this.seek(Math.max(0, this.currentTime - offset));
    });
    safeSet('seekforward', (details) => {
      const offset = details.seekOffset || 10;
      this.seek(Math.min(this.duration || this.currentTime + offset, this.currentTime + offset));
    });
  }

  private updateMediaMetadata(track: Track, resolved?: ResolvedStream | null): void {
    if (!('mediaSession' in navigator)) return;
    const art = resolved?.artwork || track.artwork;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album || 'OpenMusic',
      artwork: art
        ? [
            { src: art, sizes: '256x256', type: 'image/jpeg' },
            { src: art, sizes: '512x512', type: 'image/jpeg' },
          ]
        : [],
    });
  }

  private updatePlaybackState(): void {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = this.isPlaying ? 'playing' : 'paused';
  }

  private updatePositionState(): void {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    if (!Number.isFinite(this.duration) || this.duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: this.duration,
        playbackRate: this.audio.playbackRate || 1,
        position: Math.min(this.duration, Math.max(0, this.currentTime)),
      });
    } catch {
      // ignore invalid position state
    }
  }

  private get currentTrack(): Track | null {
    return this.queue[this.currentIndex] ?? null;
  }

  public getSnapshot(): PlayerSnapshot {
    return {
      queue: this.queue,
      currentIndex: this.currentIndex,
      currentTrack: this.currentTrack,
      resolved: this.resolved,
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      currentTime: this.currentTime,
      duration: this.duration,
      bufferedPct: this.bufferedPct,
      shuffle: this.shuffle,
      repeat: this.repeat,
      error: this.error,
      usingProxy: this.usingProxy,
    };
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  public clearCache(): void {
    this.streamCache.clear();
  }

  private getActiveQuality(): AudioQualityPref {
    return loadSettings().quality;
  }

  private getStreamCacheKey(track: Track, quality: AudioQualityPref): string {
    return `${trackKey(track)}:${quality}`;
  }

  private getCachedStream(track: Track, quality = this.getActiveQuality()): ResolvedStream | null {
    const key = this.getStreamCacheKey(track, quality);
    const entry = this.streamCache.get(key);
    if (!entry) return null;
    const now = Date.now();
    // Respect expiresAt (subtract 30s safety buffer) or default 45 min TTL
    if (entry.stream.expiresAt && entry.stream.expiresAt - 30_000 <= now) {
      this.streamCache.delete(key);
      return null;
    }
    if (!entry.stream.expiresAt && now - entry.cachedAt > 45 * 60_000) {
      this.streamCache.delete(key);
      return null;
    }
    return entry.stream;
  }

  private async resolveStream(track: Track, forceRefresh = false): Promise<ResolvedStream> {
    const quality = this.getActiveQuality();
    const key = this.getStreamCacheKey(track, quality);
    if (!forceRefresh) {
      const cached = this.getCachedStream(track, quality);
      if (cached) return cached;
      const inflight = this.inflightResolves.get(key);
      if (inflight) return inflight;
    }

    const promise = resolveTrackStream(track, quality)
      .then((stream) => {
        this.streamCache.set(key, { stream, cachedAt: Date.now() });
        this.inflightResolves.delete(key);
        return stream;
      })
      .catch((err) => {
        this.inflightResolves.delete(key);
        throw err;
      });

    this.inflightResolves.set(key, promise);
    return promise;
  }

  private buildProxyUrl(stream: ResolvedStream): string {
    const base = getApiBaseUrl();
    if (stream.proxyUrl.startsWith('http://') || stream.proxyUrl.startsWith('https://')) {
      return stream.proxyUrl;
    }
    return `${base}${stream.proxyUrl.startsWith('/') ? '' : '/'}${stream.proxyUrl}`;
  }

  private maybePrefetchNext(resetCheck: boolean): void {
    const nextIdx = this.currentIndex + 1;
    if (nextIdx >= this.queue.length) return;
    if (!resetCheck && this.prefetchedForIndex === nextIdx) return;
    this.prefetchedForIndex = nextIdx;
    const nextTrack = this.queue[nextIdx];
    if (nextTrack && !this.getCachedStream(nextTrack)) {
      void this.resolveStream(nextTrack).catch(() => {
        // Silent prefetch failure
      });
    }
  }

  public async playQueue(tracks: Track[], startIndex = 0, shuffleMode?: boolean): Promise<void> {
    if (!tracks.length) return;
    this.originalQueue = [...tracks];
    const shouldShuffle = typeof shuffleMode === 'boolean' ? shuffleMode : this.shuffle;
    this.shuffle = shouldShuffle;

    if (shouldShuffle) {
      const first = tracks[Math.max(0, Math.min(startIndex, tracks.length - 1))];
      this.queue = shuffleList(tracks, first);
      this.currentIndex = 0;
    } else {
      this.queue = [...tracks];
      this.currentIndex = Math.max(0, Math.min(startIndex, tracks.length - 1));
    }
    this.prefetchedForIndex = -1;
    await this.loadAndPlayCurrent(false);
  }

  public async playTrack(track: Track): Promise<void> {
    const existingIdx = this.queue.findIndex((t) => t.id === track.id);
    if (existingIdx >= 0) {
      this.currentIndex = existingIdx;
      await this.loadAndPlayCurrent(false);
      return;
    }
    await this.playQueue([track], 0, false);
  }

  public async playQueueIndex(index: number): Promise<void> {
    if (index < 0 || index >= this.queue.length) return;
    this.currentIndex = index;
    await this.loadAndPlayCurrent(false);
  }

  public addToQueue(track: Track): void {
    this.originalQueue.push(track);
    this.queue.push(track);
    this.emit();
  }

  public removeFromQueue(index: number): void {
    if (index < 0 || index >= this.queue.length) return;
    const removed = this.queue[index];
    this.queue = this.queue.filter((_, i) => i !== index);
    this.originalQueue = this.originalQueue.filter((t) => t.id !== removed.id);
    if (index < this.currentIndex) {
      this.currentIndex -= 1;
    } else if (index === this.currentIndex) {
      if (this.queue.length === 0) {
        this.stop();
        return;
      }
      this.currentIndex = Math.min(this.currentIndex, this.queue.length - 1);
      void this.loadAndPlayCurrent(false);
      return;
    }
    this.emit();
  }

  public stop(): void {
    this.loadSeq += 1;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.queue = [];
    this.originalQueue = [];
    this.currentIndex = -1;
    this.resolved = null;
    this.isPlaying = false;
    this.isLoading = false;
    this.currentTime = 0;
    this.duration = 0;
    this.bufferedPct = 0;
    this.error = null;
    this.pendingSeek = null;
    clearPlayerSnapshot();
    this.emit();
  }

  private scheduleAutoSkip(seq: number, trackTitle: string): void {
    this.consecutiveFailures += 1;
    const maxAttempts = Math.min(this.queue.length, 5);
    if (this.queue.length > 1 && this.consecutiveFailures < maxAttempts) {
      this.error = `Unavailable — skipping "${trackTitle}"`;
      this.onToast?.(`Skipped "${trackTitle}" (unavailable)`, 'error');
      this.emit();
      setTimeout(() => {
        if (seq === this.loadSeq) {
          void this.next(true);
        }
      }, 650);
    } else {
      this.consecutiveFailures = 0;
      this.onToast?.(`Failed to load "${trackTitle}"`, 'error');
      this.emit();
    }
  }

  private async loadAndPlayCurrent(forceRefresh: boolean, preserveSeek = false): Promise<void> {
    const track = this.currentTrack;
    if (!track) return;
    const seq = ++this.loadSeq;

    this.isLoading = true;
    this.error = null;
    if (!preserveSeek) {
      this.currentTime = 0;
      this.pendingSeek = null;
      this.duration = track.durationMs ? track.durationMs / 1000 : 0;
    }
    this.bufferedPct = 0;
    this.attemptStage = forceRefresh ? 'reresolve-direct' : 'direct';
    this.usingProxy = false;
    this.updateMediaMetadata(track, null);
    this.persistSnapshot(true);
    this.emit();

    let stream: ResolvedStream;
    try {
      stream = await this.resolveStream(track, forceRefresh);
    } catch (err) {
      if (seq !== this.loadSeq) return;
      const msg = err instanceof Error ? err.message : 'Unable to load track';
      this.isLoading = false;
      this.isPlaying = false;
      this.error = msg;
      this.scheduleAutoSkip(seq, track.title);
      return;
    }

    if (seq !== this.loadSeq) return;
    this.resolved = stream;
    if (stream.durationMs && stream.durationMs > 0) {
      this.duration = stream.durationMs / 1000;
    }
    this.updateMediaMetadata(track, stream);
    this.audio.src = stream.streamUrl;
    this.audio.load();

    try {
      await this.audio.play();
    } catch (err) {
      if (seq !== this.loadSeq) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        this.isLoading = false;
        this.isPlaying = false;
        this.error = 'Tap play to start playback';
        this.emit();
        return;
      }
      // Direct CDN stream rejected — fall through to proxy / re-resolve cascade
      await this.handleStreamFailure();
    }
  }

  private async handleStreamFailure(): Promise<void> {
    const track = this.currentTrack;
    if (!track) return;
    const seq = this.loadSeq;

    if (this.attemptStage === 'direct' && this.resolved) {
      this.attemptStage = 'proxy';
      this.usingProxy = true;
      this.isLoading = true;
      this.emit();
      this.audio.src = this.buildProxyUrl(this.resolved);
      this.audio.load();
      try {
        await this.audio.play();
        return;
      } catch (err) {
        if (seq !== this.loadSeq) return;
        if (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'NotAllowedError')) {
          this.isLoading = false;
          this.isPlaying = false;
          this.error = err.name === 'NotAllowedError' ? 'Tap play to start playback' : null;
          this.emit();
          return;
        }
      }
    }

    if (this.attemptStage === 'proxy') {
      this.attemptStage = 'reresolve-direct';
      this.usingProxy = false;
      this.isLoading = true;
      this.emit();
      try {
        const fresh = await this.resolveStream(track, true);
        if (seq !== this.loadSeq) return;
        this.resolved = fresh;
        this.audio.src = fresh.streamUrl;
        this.audio.load();
        await this.audio.play();
        return;
      } catch (err) {
        if (seq !== this.loadSeq) return;
        if (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'NotAllowedError')) {
          this.isLoading = false;
          this.isPlaying = false;
          this.error = err.name === 'NotAllowedError' ? 'Tap play to start playback' : null;
          this.emit();
          return;
        }
      }
    }

    if (this.attemptStage === 'reresolve-direct' && this.resolved) {
      this.attemptStage = 'reresolve-proxy';
      this.usingProxy = true;
      this.isLoading = true;
      this.emit();
      this.audio.src = this.buildProxyUrl(this.resolved);
      this.audio.load();
      try {
        await this.audio.play();
        return;
      } catch (err) {
        if (seq !== this.loadSeq) return;
        if (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'NotAllowedError')) {
          this.isLoading = false;
          this.isPlaying = false;
          this.error = err.name === 'NotAllowedError' ? 'Tap play to start playback' : null;
          this.emit();
          return;
        }
      }
    }

    if (seq !== this.loadSeq) return;
    this.isLoading = false;
    this.isPlaying = false;
    this.error = 'Stream unavailable';
    this.scheduleAutoSkip(seq, track.title);
  }

  public async retryCurrent(): Promise<void> {
    if (!this.currentTrack) return;
    this.consecutiveFailures = 0;
    await this.loadAndPlayCurrent(true);
  }

  public async play(): Promise<void> {
    if (!this.currentTrack) return;
    if (!this.audio.src) {
      await this.loadAndPlayCurrent(false, this.currentTime > 0);
      return;
    }
    try {
      await this.audio.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        this.error = 'Tap play to start playback';
        this.emit();
        return;
      }
      await this.loadAndPlayCurrent(true, this.currentTime > 0);
    }
  }

  public pause(): void {
    this.audio.pause();
  }

  public togglePlay(): void {
    if (!this.currentTrack) return;
    if (this.isPlaying) {
      this.pause();
    } else {
      void this.play();
    }
  }

  public seek(seconds: number): void {
    if (!Number.isFinite(seconds)) return;
    const clamped = Math.max(0, this.duration > 0 ? Math.min(seconds, this.duration) : seconds);
    this.currentTime = clamped;
    if (this.audio.readyState >= 1) {
      try {
        this.audio.currentTime = clamped;
        this.pendingSeek = null;
      } catch {
        this.pendingSeek = clamped;
      }
    } else {
      this.pendingSeek = clamped;
    }
    this.updatePositionState();
    this.persistSnapshot(true);
    this.emit();
  }

  private handleTrackEnded(): void {
    if (this.repeat === 'one') {
      this.audio.currentTime = 0;
      void this.audio.play();
      return;
    }
    void this.next(true);
  }

  public async next(auto = false): Promise<void> {
    if (!this.queue.length) return;
    if (this.currentIndex < this.queue.length - 1) {
      this.currentIndex += 1;
      await this.loadAndPlayCurrent(false);
      return;
    }
    if (this.repeat === 'all' || !auto) {
      this.currentIndex = 0;
      await this.loadAndPlayCurrent(false);
      return;
    }
    this.isPlaying = false;
    this.currentTime = 0;
    this.audio.currentTime = 0;
    this.emit();
  }

  public async prev(): Promise<void> {
    if (!this.queue.length) return;
    if (this.currentTime > 3) {
      this.seek(0);
      return;
    }
    if (this.currentIndex > 0) {
      this.currentIndex -= 1;
      await this.loadAndPlayCurrent(false);
      return;
    }
    if (this.repeat === 'all') {
      this.currentIndex = this.queue.length - 1;
      await this.loadAndPlayCurrent(false);
      return;
    }
    this.seek(0);
  }

  public toggleShuffle(): void {
    const active = this.currentTrack;
    this.shuffle = !this.shuffle;
    if (this.queue.length > 1 && active) {
      if (this.shuffle) {
        this.queue = shuffleList(this.originalQueue, active);
        this.currentIndex = 0;
      } else {
        this.queue = [...this.originalQueue];
        const idx = this.queue.findIndex((t) => t.id === active.id);
        this.currentIndex = idx >= 0 ? idx : 0;
      }
      this.prefetchedForIndex = -1;
    }
    this.emit();
  }

  public cycleRepeat(): void {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    this.emit();
  }
}

export const player = new AudioEngine();
