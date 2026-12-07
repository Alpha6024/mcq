const STORAGE_KEY = 'mcq_preparation_sound_settings_v1';

const DEFAULT_SETTINGS = {
  enabled: true,
  volume: 80, // 0 - 100
};

// Discover all audio files in /sounds dynamically at build time (Vite)
const rawSoundModules = import.meta.glob('../../sounds/*.{mp3,mpeg,wav,ogg,m4a,aac}', {
  eager: true,
  query: '?url',
  import: 'default',
});

/**
 * Extract normalized sound key from file path (e.g. "../../sounds/start.mpeg" -> "start").
 */
export function extractSoundKey(filePath) {
  const fileName = String(filePath).split('/').pop() || '';
  return fileName.replace(/\.[^.]+$/, '').toLowerCase();
}

export function buildSoundRegistry(modulesMap) {
  const registry = {};
  for (const [path, url] of Object.entries(modulesMap || {})) {
    const key = extractSoundKey(path);
    if (key && typeof url === 'string' && url.length > 0) {
      registry[key] = url;
    }
  }
  return registry;
}

const soundRegistry = buildSoundRegistry(rawSoundModules);

function loadStoredSettings() {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTINGS };
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const enabled = typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_SETTINGS.enabled;
    const volume =
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.min(100, Math.max(0, Math.round(parsed.volume)))
        : DEFAULT_SETTINGS.volume;
    return { enabled, volume };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveStoredSettings(settings) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

class SoundManager {
  constructor() {
    this.settings = loadStoredSettings();
    this.audioCache = new Map();
    this.listeners = new Set();
    this.isUnlocked = false;
    this.unlockListenersAttached = false;
    this.lastPlayedAt = new Map();
    this.audioContext = null;

    this.preloadAll();
    this.attachFirstInteractionUnlock();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // ignore listener errors
      }
    }
  }

  getState() {
    return {
      enabled: this.settings.enabled,
      volume: this.settings.volume,
      isUnlocked: this.isUnlocked,
      availableSounds: Object.keys(soundRegistry),
    };
  }

  preloadAll() {
    if (typeof Audio === 'undefined') return;
    for (const [key, url] of Object.entries(soundRegistry)) {
      this.getOrCreateAudio(key, url);
    }
  }

  getOrCreateAudio(key, urlOverride) {
    if (typeof Audio === 'undefined') return null;
    if (this.audioCache.has(key)) {
      return this.audioCache.get(key);
    }
    const url = urlOverride || soundRegistry[key];
    if (!url) return null;

    try {
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.volume = this.getNormalizedVolume();
      audio.load();
      this.audioCache.set(key, audio);
      return audio;
    } catch {
      return null;
    }
  }

  getNormalizedVolume() {
    if (!this.settings.enabled) return 0;
    return Math.min(1, Math.max(0, this.settings.volume / 100));
  }

  attachFirstInteractionUnlock() {
    if (typeof window === 'undefined' || this.unlockListenersAttached) return;
    this.unlockListenersAttached = true;

    const handleFirstGesture = () => {
      this.unlockAudio();
      window.removeEventListener('pointerdown', handleFirstGesture, true);
      window.removeEventListener('touchstart', handleFirstGesture, true);
      window.removeEventListener('keydown', handleFirstGesture, true);
      window.removeEventListener('click', handleFirstGesture, true);
    };

    window.addEventListener('pointerdown', handleFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { capture: true, passive: true });
    window.addEventListener('click', handleFirstGesture, { capture: true, passive: true });
  }

  unlockAudio() {
    if (this.isUnlocked) return;
    this.isUnlocked = true;

    try {
      const AudioCtx =
        typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (AudioCtx) {
        if (!this.audioContext) {
          this.audioContext = new AudioCtx();
        }
        if (this.audioContext.state === 'suspended') {
          this.audioContext.resume().catch(() => {});
        }
      }
    } catch {
      // ignore AudioContext restriction errors
    }

    this.notify();
  }

  setEnabled(enabled) {
    const nextEnabled = Boolean(enabled);
    this.settings = { ...this.settings, enabled: nextEnabled };
    saveStoredSettings(this.settings);
    this.syncAudioVolumes();
    if (!nextEnabled) {
      this.stopAll();
    }
    this.notify();
  }

  toggleEnabled() {
    this.setEnabled(!this.settings.enabled);
  }

  setVolume(volume) {
    const clamped = Math.min(100, Math.max(0, Math.round(Number(volume) || 0)));
    this.settings = {
      ...this.settings,
      volume: clamped,
      // Automatically unmute if user raises volume > 0 from 0
      enabled: clamped > 0 ? this.settings.enabled : this.settings.enabled,
    };
    saveStoredSettings(this.settings);
    this.syncAudioVolumes();
    this.notify();
  }

  syncAudioVolumes() {
    const vol = this.getNormalizedVolume();
    for (const audio of this.audioCache.values()) {
      try {
        audio.volume = vol;
      } catch {
        // ignore
      }
    }
  }

  stopAll() {
    for (const audio of this.audioCache.values()) {
      try {
        if (!audio.paused) {
          audio.pause();
        }
        audio.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  /**
   * Play a sound effect by key ("start", "correct", "wrong", "submit", etc.).
   * Gracefully no-ops if muted, missing, or blocked by browser autoplay policy.
   */
  async play(key, { allowOverlap = false, dedupeMs = 120 } = {}) {
    const normalizedKey = String(key || '').toLowerCase();
    if (!normalizedKey) return { played: false, reason: 'empty_key' };
    if (!this.settings.enabled || this.settings.volume <= 0) {
      return { played: false, reason: 'muted' };
    }

    const now = Date.now();
    const lastTime = this.lastPlayedAt.get(normalizedKey) || 0;
    if (dedupeMs > 0 && now - lastTime < dedupeMs) {
      return { played: false, reason: 'deduped' };
    }

    const audio = this.getOrCreateAudio(normalizedKey);
    if (!audio) {
      return { played: false, reason: 'missing_file' };
    }

    this.unlockAudio();
    this.lastPlayedAt.set(normalizedKey, now);

    try {
      // Prevent overlapping copies of the same or previous cue unnecessarily
      if (!allowOverlap) {
        this.stopAll();
      } else if (!audio.paused) {
        audio.pause();
        audio.currentTime = 0;
      }

      audio.volume = this.getNormalizedVolume();
      audio.currentTime = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        await playPromise;
      }
      return { played: true };
    } catch {
      return { played: false, reason: 'playback_blocked_or_error' };
    }
  }
}

export const soundManager = new SoundManager();
export { STORAGE_KEY as SOUND_STORAGE_KEY, soundRegistry };
