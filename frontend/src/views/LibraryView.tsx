import { useState } from 'preact/hooks';
import type { Playlist } from '../types';
import { PLATFORM_META, plural } from '../utils/format';
import { PlaylistCover } from '../components/Artwork';
import { IconImport, IconMusic, IconPlus } from '../components/Icons';

interface LibraryViewProps {
  playlists: Playlist[];
  onOpenPlaylist: (id: string) => void;
  onCreatePlaylist: (name: string) => void;
  onGoImport: () => void;
}

export function LibraryView({
  playlists,
  onOpenPlaylist,
  onCreatePlaylist,
  onGoImport,
}: LibraryViewProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const totalTracks = playlists.reduce((sum, p) => sum + p.tracks.length, 0);

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    onCreatePlaylist(clean);
    setNewName('');
    setCreating(false);
  };

  return (
    <section class="view">
      <div class="stats-row">
        <div class="stat-card">
          <div class="stat-val">{playlists.length}</div>
          <div class="stat-label">{playlists.length === 1 ? 'Playlist' : 'Playlists'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-val">{totalTracks}</div>
          <div class="stat-label">{totalTracks === 1 ? 'Track' : 'Tracks'}</div>
        </div>
      </div>

      <div class="quick-actions">
        <button type="button" class="btn btn-primary btn-flex" onClick={() => setCreating(true)}>
          <IconPlus size={18} /> New Playlist
        </button>
        <button type="button" class="btn btn-surface btn-flex" onClick={onGoImport}>
          <IconImport size={18} /> Import Playlist
        </button>
      </div>

      {creating && (
        <form class="inline-panel" onSubmit={handleSubmit}>
          <label class="field-label" for="new-pl-name">
            Playlist Name
          </label>
          <input
            id="new-pl-name"
            name="new-playlist-name"
            type="text"
            class="text-input"
            placeholder="Late Night Drives"
            value={newName}
            onInput={(e) => setNewName((e.target as HTMLInputElement).value)}
            autoFocus
          />
          <div class="row-gap mt-2">
            <button type="button" class="btn btn-ghost" onClick={() => setCreating(false)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-flex" disabled={!newName.trim()}>
              Create Playlist
            </button>
          </div>
        </form>
      )}

      {playlists.length === 0 ? (
        <div class="empty-card empty-hero">
          <div class="empty-icon">
            <IconMusic size={34} />
          </div>
          <h2>Your library is empty</h2>
          <p>Paste a link from Spotify, YouTube Music, Apple Music, JioSaavn, or Amazon Music to start listening.</p>
          <button type="button" class="btn btn-primary" onClick={onGoImport}>
            <IconImport size={18} /> Import Your First Playlist
          </button>
        </div>
      ) : (
        <div class="playlist-grid">
          {playlists.map((pl) => {
            const meta = PLATFORM_META[pl.platform] || PLATFORM_META.text;
            return (
              <button
                key={pl.id}
                type="button"
                class="playlist-card"
                onClick={() => onOpenPlaylist(pl.id)}
              >
                <div class="pl-card-cover-wrap">
                  <PlaylistCover playlist={pl} class="pl-card-cover" />
                  <span class="platform-pill pl-card-badge" style={{ color: meta.color, background: 'rgba(9,9,11,0.82)' }}>
                    {meta.short}
                  </span>
                </div>
                <div class="pl-card-title">{pl.name}</div>
                <div class="pl-card-sub">{plural(pl.tracks.length, 'track')}</div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
