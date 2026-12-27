import { useEffect, useRef, useState } from 'preact/hooks';
import { searchTracks } from '../api/client';
import type { PlayerSnapshot } from '../audio/player';
import { player } from '../audio/player';
import type { Track } from '../types';
import { formatDurationMs } from '../utils/format';
import { Artwork, EqualizerBars } from '../components/Artwork';
import { IconAlert, IconPlus, IconSearch, IconX } from '../components/Icons';

interface SearchViewProps {
  snap: PlayerSnapshot;
  onAddTrack: (track: Track) => void;
}

export function SearchView({ snap, onAddTrack }: SearchViewProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      abortRef.current?.abort();
      setResults([]);
      setLoading(false);
      setError(null);
      setSearched(false);
      return;
    }

    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);

      searchTracks(q, 15, ctrl.signal)
        .then((tracks) => {
          setResults(tracks);
          setSearched(true);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setError(err instanceof Error ? err.message : 'Search failed');
          setResults([]);
          setSearched(true);
        })
        .finally(() => {
          if (abortRef.current === ctrl) {
            setLoading(false);
          }
        });
    }, 320);

    return () => clearTimeout(timer);
  }, [query]);

  return (
    <section class="view">
      <div class="search-bar-wrap">
        <IconSearch size={18} class="search-icon" />
        <input
          id="search-input"
          name="search"
          type="search"
          class="search-input"
          placeholder="Search songs, artists, albums…"
          aria-label="Search songs, artists, or albums"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          enterkeyhint="search"
        />
        {query && (
          <button
            type="button"
            class="search-clear"
            onClick={() => setQuery('')}
            aria-label="Clear search"
          >
            <IconX size={16} />
          </button>
        )}
      </div>

      {loading && (
        <div class="center-loader">
          <span class="spinner" />
          <span>Searching…</span>
        </div>
      )}

      {error && (
        <div class="status-card status-err mt-3">
          <IconAlert size={16} />
          <div>{error}</div>
        </div>
      )}

      {!loading && !searched && !query.trim() && (
        <div class="empty-card empty-compact">
          <IconSearch size={28} class="muted-icon" />
          <p>Search any song to play immediately or add to a playlist.</p>
        </div>
      )}

      {!loading && searched && !error && results.length === 0 && (
        <div class="empty-card empty-compact">
          <p>No tracks found for &ldquo;{query.trim()}&rdquo;.</p>
        </div>
      )}

      {results.length > 0 && (
        <div class="track-list mt-3">
          {results.map((track, idx) => {
            const active = snap.currentTrack?.id === track.id;
            return (
              <div key={`${track.id}-${idx}`} class={`track-row ${active ? 'track-row-active' : ''}`}>
                <button
                  type="button"
                  class="track-row-main"
                  onClick={() => void player.playQueue(results, idx, false)}
                >
                  <div class="track-art-box">
                    <Artwork src={track.artwork} alt={track.title} class="track-art" />
                    {active && (
                      <div class="track-eq-overlay">
                        <EqualizerBars playing={snap.isPlaying} />
                      </div>
                    )}
                  </div>
                  <div class="track-meta">
                    <div class={`track-title ${active ? 'accent-text' : ''}`}>{track.title}</div>
                    <div class="track-artist">
                      {track.artist}
                      {track.album && track.album.toLowerCase() !== track.title.toLowerCase() ? ` · ${track.album}` : ''}
                      {track.durationMs ? ` · ${formatDurationMs(track.durationMs)}` : ''}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  class="icon-btn add-btn"
                  onClick={() => onAddTrack(track)}
                  aria-label={`Add ${track.title} to playlist`}
                >
                  <IconPlus size={18} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
