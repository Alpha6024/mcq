import { useState, useEffect, useCallback } from 'react';
import { soundManager } from '../utils/soundManager.js';

/**
 * React hook providing reactive sound settings and playback helpers.
 */
export function useSound() {
  const [state, setState] = useState(() => soundManager.getState());

  useEffect(() => {
    return soundManager.subscribe(setState);
  }, []);

  const playSound = useCallback((key, options) => {
    return soundManager.play(key, options);
  }, []);

  const stopAllSounds = useCallback(() => {
    soundManager.stopAll();
  }, []);

  const setEnabled = useCallback((enabled) => {
    soundManager.setEnabled(enabled);
  }, []);

  const toggleEnabled = useCallback(() => {
    soundManager.toggleEnabled();
  }, []);

  const setVolume = useCallback((volume) => {
    soundManager.setVolume(volume);
  }, []);

  return {
    enabled: state.enabled,
    volume: state.volume,
    isUnlocked: state.isUnlocked,
    availableSounds: state.availableSounds,
    playSound,
    stopAllSounds,
    setEnabled,
    toggleEnabled,
    setVolume,
  };
}
