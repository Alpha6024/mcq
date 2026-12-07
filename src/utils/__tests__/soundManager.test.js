import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  extractSoundKey,
  buildSoundRegistry,
  soundManager,
  SOUND_STORAGE_KEY,
  soundRegistry,
} from '../soundManager.js';

describe('soundManager utilities', () => {
  it('normalizes sound filenames and extensions into registry keys', () => {
    expect(extractSoundKey('../../sounds/start.mpeg')).toBe('start');
    expect(extractSoundKey('../../sounds/submit.mp3')).toBe('submit');

    const reg = buildSoundRegistry({
      '../../sounds/start.mpeg': '/assets/start.mpeg',
      '../../sounds/correct.mpeg': '/assets/correct.mpeg',
      '../../sounds/wrong.mpeg': '/assets/wrong.mpeg',
      '../../sounds/submit.mp3': '/assets/submit.mp3',
    });

    expect(Object.keys(reg)).toEqual(['start', 'correct', 'wrong', 'submit']);
  });

  it('discovers all four sound files in the project sounds folder', () => {
    expect(soundRegistry).toHaveProperty('start');
    expect(soundRegistry).toHaveProperty('correct');
    expect(soundRegistry).toHaveProperty('wrong');
    expect(soundRegistry).toHaveProperty('submit');
  });
});

describe('soundManager playback, mute, volume, and resilience', () => {
  let mockStore;
  let audioInstances;

  beforeEach(() => {
    mockStore = {};
    audioInstances = [];

    globalThis.localStorage = {
      getItem: vi.fn((k) => (k in mockStore ? mockStore[k] : null)),
      setItem: vi.fn((k, v) => {
        mockStore[k] = String(v);
      }),
    };

    globalThis.Audio = vi.fn().mockImplementation((src) => {
      const instance = {
        src,
        preload: '',
        volume: 1,
        currentTime: 0,
        paused: true,
        load: vi.fn(),
        pause: vi.fn(() => {
          instance.paused = true;
        }),
        play: vi.fn(() => {
          instance.paused = false;
          return Promise.resolve();
        }),
      };
      audioInstances.push(instance);
      return instance;
    });

    soundManager.audioCache.clear();
    soundManager.lastPlayedAt.clear();
    soundManager.setEnabled(true);
    soundManager.setVolume(80);
  });

  it('plays start, correct, wrong, and submit sounds and prevents overlapping duplicates', async () => {
    const r1 = await soundManager.play('start', { dedupeMs: 200 });
    expect(r1).toEqual({ played: true });

    // Rapid duplicate call from re-render is suppressed
    const rDup = await soundManager.play('start', { dedupeMs: 200 });
    expect(rDup).toEqual({ played: false, reason: 'deduped' });

    const rCorrect = await soundManager.play('correct', { dedupeMs: 0 });
    const rWrong = await soundManager.play('wrong', { dedupeMs: 0 });
    const rSubmit = await soundManager.play('submit', { dedupeMs: 0 });

    expect(rCorrect).toEqual({ played: true });
    expect(rWrong).toEqual({ played: true });
    expect(rSubmit).toEqual({ played: true });
  });

  it('handles missing audio files gracefully without throwing', async () => {
    const res = await soundManager.play('nonexistent_fifth_sound', { dedupeMs: 0 });
    expect(res).toEqual({ played: false, reason: 'missing_file' });
  });

  it('persists mute toggle and clamped volume (0-100) in localStorage and skips playback when muted', async () => {
    soundManager.setVolume(135);
    expect(soundManager.getState().volume).toBe(100);

    soundManager.setVolume(45);
    expect(soundManager.getState().volume).toBe(45);
    expect(JSON.parse(mockStore[SOUND_STORAGE_KEY])).toEqual({ enabled: true, volume: 45 });

    soundManager.toggleEnabled();
    expect(soundManager.getState().enabled).toBe(false);
    expect(JSON.parse(mockStore[SOUND_STORAGE_KEY])).toEqual({ enabled: false, volume: 45 });

    const res = await soundManager.play('correct', { dedupeMs: 0 });
    expect(res).toEqual({ played: false, reason: 'muted' });
  });
});
