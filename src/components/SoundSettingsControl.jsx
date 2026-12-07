import { useState, useRef, useEffect } from 'react';
import { Volume2, VolumeX, SlidersHorizontal, Play } from 'lucide-react';
import { useSound } from '../hooks/useSound.js';

const CORE_SOUND_LABELS = [
  { key: 'start', label: 'Start' },
  { key: 'correct', label: 'Correct' },
  { key: 'wrong', label: 'Wrong' },
  { key: 'submit', label: 'Submit' },
];

export default function SoundSettingsControl({ compact = false, showTestButtons = true }) {
  const { enabled, volume, availableSounds, toggleEnabled, setEnabled, setVolume, playSound } =
    useSound();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const isMuted = !enabled || volume === 0;

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  // Include any extra sound files dropped in /sounds/ beyond the core 4
  const extraKeys = availableSounds.filter(
    (k) => !CORE_SOUND_LABELS.some((item) => item.key === k)
  );
  const testButtons = [
    ...CORE_SOUND_LABELS,
    ...extraKeys.map((k) => ({ key: k, label: k.charAt(0).toUpperCase() + k.slice(1) })),
  ];

  return (
    <div ref={containerRef} className="relative flex items-center gap-1">
      {/* Direct 1-tap Mute / Unmute button */}
      <button
        type="button"
        onClick={() => {
          if (isMuted && volume === 0) {
            setVolume(70);
            setEnabled(true);
          } else {
            toggleEnabled();
          }
        }}
        aria-label={isMuted ? 'Unmute sounds' : 'Mute sounds'}
        title={isMuted ? 'Sound Off (tap to turn on)' : `Sound On (${volume}%)`}
        className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition sm:px-3 sm:text-sm ${
          isMuted
            ? 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
            : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
        }`}
      >
        {isMuted ? (
          <VolumeX className="h-4 w-4 shrink-0" />
        ) : (
          <Volume2 className="h-4 w-4 shrink-0" />
        )}
        {!compact && <span className="hidden sm:inline">{isMuted ? 'Muted' : `${volume}%`}</span>}
      </button>

      {/* Sound Settings Popover Trigger */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Sound settings"
        title="Sound settings"
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50"
      >
        <SlidersHorizontal className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Sound settings"
          className="fixed right-3 top-16 z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:absolute sm:right-0 sm:top-full sm:mt-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900">Sound Effects</span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              onClick={toggleEnabled}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                enabled ? 'bg-indigo-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600">
              <label htmlFor="sound-volume-slider">Volume</label>
              <span className="font-semibold text-slate-900">{volume}%</span>
            </div>
            <input
              id="sound-volume-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-indigo-600"
            />
          </div>

          {showTestButtons && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <span className="block text-xs font-medium text-slate-500">Test Sound Events</span>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {testButtons.map((btn) => {
                  const isAvailable = availableSounds.includes(btn.key);
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      disabled={isMuted}
                      onClick={() => playSound(btn.key, { dedupeMs: 0 })}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Play className="h-3 w-3 text-indigo-600" />
                      <span>{btn.label}</span>
                      {!isAvailable && <span className="text-[10px] text-slate-400">(none)</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
