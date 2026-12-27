import { useEffect, useState } from 'preact/hooks';
import type { Playlist, Track } from '../types';
import { plural } from '../utils/format';
import { PlaylistCover } from './Artwork';
import { IconPlus, IconX } from './Icons';

interface PlaylistPickerProps {
  track: Track | null;
  playlists: Playlist[];
  onClose: () => void;
  onSelect: (playlistId: string, track: Track) => void;
  onCreateAndAdd: (name: string, track: Track) => void;
}

export function PlaylistPicker({
  track,
  playlists,
  onClose,
  onSelect,
  onCreateAndAdd,
}: PlaylistPickerProps) {
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!track) {
      setCreating(false);
      setNewName('');
    }
  }, [track]);

  if (!track) return null;

  const handleCreate = (e: Event) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateAndAdd(trimmed, track);
    setNewName('');
    setCreating(false);
    onClose();
  };

  return (
    <div class="modal-backdrop" onClick={onClose}>
      <div class="sheet-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div class="sheet-header">
          <div>
            <h3>Add to Playlist</h3>
            <p class="sheet-sub">{track.title} · {track.artist}</p>
          </div>
          <button type="button" class="icon-btn" onClick={onClose} aria-label="Close">
            <IconX size={20} />
          </button>
        </div>

        {creating ? (
          <form class="inline-create-form" onSubmit={handleCreate}>
            <input
              id="picker-new-pl-name"
              name="picker-playlist-name"
              type="text"
              class="text-input"
              aria-label="New playlist name"
              placeholder="New playlist name"
              value={newName}
              onInput={(e) => setNewName((e.target as HTMLInputElement).value)}
              autoFocus
            />
            <div class="row-gap">
              <button type="button" class="btn btn-ghost" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button type="submit" class="btn btn-primary" disabled={!newName.trim()}>
                Create & Add
              </button>
            </div>
          </form>
        ) : (
          <button type="button" class="picker-new-row" onClick={() => setCreating(true)}>
            <span class="picker-plus-box">
              <IconPlus size={20} />
            </span>
            <span>New Playlist</span>
          </button>
        )}

        <div class="picker-list">
          {playlists.length === 0 ? (
            <p class="empty-hint">No playlists yet. Create one above.</p>
          ) : (
            playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                class="picker-row"
                onClick={() => {
                  onSelect(pl.id, track);
                  onClose();
                }}
              >
                <PlaylistCover playlist={pl} class="picker-thumb" />
                <div class="picker-meta">
                  <div class="picker-name">{pl.name}</div>
                  <div class="picker-count">{plural(pl.tracks.length, 'track')}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
