import { useEffect, useRef, useState } from 'preact/hooks';
import { checkHealth } from '../api/client';
import { player } from '../audio/player';
import type { AppSettings, AudioQualityPref, HealthResponse } from '../types';
import { getDefaultApiBaseUrl, normalizeBaseUrl, plural } from '../utils/format';
import { IconAlert, IconCheck, IconRetry, IconTrash, IconUpload, IconX } from './Icons';

interface SettingsSheetProps {
  open: boolean;
  settings: AppSettings;
  playlistCount: number;
  trackCount: number;
  canInstall: boolean;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => void;
  onInstallPwa: () => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;
  onClearAllData: () => void;
  onNotify: (msg: string, type: 'info' | 'success' | 'error') => void;
}

export function SettingsSheet({
  open,
  settings,
  playlistCount,
  trackCount,
  canInstall,
  onClose,
  onSaveSettings,
  onInstallPwa,
  onExportBackup,
  onImportBackup,
  onClearAllData,
  onNotify,
}: SettingsSheetProps) {
  const [urlDraft, setUrlDraft] = useState(settings.apiBaseUrl);
  const [qualityDraft, setQualityDraft] = useState<AudioQualityPref>(settings.quality);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setUrlDraft(settings.apiBaseUrl);
      setQualityDraft(settings.quality);
      setHealth(null);
      setHealthError(null);
      setConfirmReset(false);
    } else {
      setConfirmReset(false);
    }
  }, [open, settings.apiBaseUrl, settings.quality]);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = setTimeout(() => setConfirmReset(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmReset]);

  if (!open) return null;

  const isDirty =
    normalizeBaseUrl(urlDraft) !== settings.apiBaseUrl || qualityDraft !== settings.quality;

  const handleSave = () => {
    const qualityChanged = qualityDraft !== settings.quality;
    const next = {
      apiBaseUrl: normalizeBaseUrl(urlDraft),
      quality: qualityDraft,
    };
    onSaveSettings(next);
    setUrlDraft(next.apiBaseUrl);
    if (qualityChanged) {
      player.clearCache();
    }
    onNotify('Settings saved', 'success');
  };

  const handleTest = async () => {
    setTesting(true);
    setHealth(null);
    setHealthError(null);
    const target = normalizeBaseUrl(urlDraft);
    try {
      const res = await checkHealth(target);
      setHealth(res);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Unable to reach backend');
    } finally {
      setTesting(false);
    }
  };

  const handleClearCache = () => {
    player.clearCache();
    onNotify('Stream cache cleared', 'info');
  };

  const handleBackupFile = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    void onImportBackup(file);
  };

  return (
    <div class="modal-backdrop" onClick={onClose}>
      <div class="sheet-modal sheet-tall" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Settings">
        <div class="sheet-header">
          <div>
            <h3>Settings</h3>
            <p class="sheet-sub">OpenMusic Android PWA</p>
          </div>
          <button type="button" class="icon-btn" onClick={onClose} aria-label="Close settings">
            <IconX size={20} />
          </button>
        </div>

        <div class="settings-section">
          <label class="field-label" for="api-url-input">
            Backend API URL
          </label>
          <input
            id="api-url-input"
            name="api-url"
            type="url"
            class="text-input"
            placeholder={getDefaultApiBaseUrl()}
            value={urlDraft}
            onInput={(e) => setUrlDraft((e.target as HTMLInputElement).value)}
          />
          <div class="row-gap mt-2">
            <button type="button" class="btn btn-surface btn-flex" onClick={handleTest} disabled={testing}>
              {testing ? <span class="spinner spinner-sm" /> : <IconRetry size={15} />}
              {testing ? 'Testing…' : 'Test Connection'}
            </button>
          </div>

          {health && (
            <div class="status-card status-ok">
              <IconCheck size={16} />
              <div>
                <strong>Online</strong> — {health.service || 'OpenMusic API'}
                <div class="status-sub">
                  YouTube fallback (yt-dlp): {health.ytdlpAvailable ? 'Available' : 'Unavailable'}
                </div>
              </div>
            </div>
          )}

          {healthError && (
            <div class="status-card status-err">
              <IconAlert size={16} />
              <div>
                <strong>Offline</strong>
                <div class="status-sub">{healthError}</div>
              </div>
            </div>
          )}
        </div>

        <div class="settings-section">
          <div class="field-label">Audio Quality Preference</div>
          <div class="segmented" role="group" aria-label="Audio quality preference">
            {(['high', 'balanced', 'data-saver'] as AudioQualityPref[]).map((q) => (
              <button
                key={q}
                type="button"
                aria-pressed={qualityDraft === q}
                class={`seg-btn ${qualityDraft === q ? 'seg-active' : ''}`}
                onClick={() => setQualityDraft(q)}
              >
                {q === 'high' ? 'High' : q === 'balanced' ? 'Balanced' : 'Data Saver'}
              </button>
            ))}
          </div>
          <p class="helper-text">
            High (320 kbps), Balanced (160 kbps), Data Saver (96 kbps). Applies to newly loaded tracks;
            falls back to backend proxy automatically when needed.
          </p>
        </div>

        <div class="settings-section">
          <button
            type="button"
            class="btn btn-primary btn-full"
            onClick={handleSave}
          >
            {isDirty ? 'Save Changes' : 'Save Settings'}
          </button>
        </div>

        {canInstall && (
          <div class="settings-section">
            <button type="button" class="btn btn-surface btn-full" onClick={onInstallPwa}>
              <IconUpload size={16} />
              Install OpenMusic App
            </button>
          </div>
        )}

        <div class="settings-section">
          <div class="field-label">Storage &amp; Backup</div>
          <p class="helper-text">
            {plural(playlistCount, 'playlist')} ({plural(trackCount, 'track')}) stored locally in IndexedDB.
            Export a JSON backup before clearing browser data or switching devices.
          </p>
          <div class="row-gap mt-2">
            <button type="button" class="btn btn-surface btn-flex" onClick={() => void onExportBackup()}>
              Export Backup
            </button>
            <button type="button" class="btn btn-surface btn-flex" onClick={() => backupInputRef.current?.click()}>
              Restore Backup
            </button>
            <input
              ref={backupInputRef}
              id="backup-file-input"
              name="backup-file"
              type="file"
              accept=".json,application/json"
              aria-label="Restore playlist library backup JSON file"
              class="sr-only"
              onChange={handleBackupFile}
            />
          </div>
          <div class="row-gap mt-2">
            <button type="button" class="btn btn-surface btn-flex" onClick={handleClearCache}>
              Clear Stream Cache
            </button>
            {confirmReset ? (
              <>
                <button
                  type="button"
                  class="btn btn-ghost"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="btn btn-danger"
                  onClick={() => {
                    onClearAllData();
                    setConfirmReset(false);
                    onClose();
                  }}
                >
                  Wipe {playlistCount}
                </button>
              </>
            ) : (
              <button type="button" class="btn btn-ghost" onClick={() => setConfirmReset(true)}>
                <IconTrash size={15} /> Reset Library
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
