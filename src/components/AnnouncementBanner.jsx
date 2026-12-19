import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Megaphone } from 'lucide-react';

export default function AnnouncementBanner({ announcements = [] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const count = announcements.length;

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(0);
    }
  }, [count, activeIndex]);

  useEffect(() => {
    if (count <= 1 || isPaused) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, 3000);
    return () => clearInterval(timer);
  }, [count, isPaused]);

  if (count === 0) return null;

  const current = announcements[activeIndex] || announcements[0];

  const bannerInner = (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900/5 shadow-xs">
      <img
        src={current.imageUrl}
        alt={current.title || 'Platform announcement'}
        className="h-full w-full object-cover"
      />

      {(current.title || current.linkUrl) && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-slate-950/80 via-slate-950/40 to-transparent px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2">
            <Megaphone className="h-4 w-4 shrink-0 text-indigo-300" />
            <span className="truncate text-xs font-semibold sm:text-sm">
              {current.title || 'Announcement'}
            </span>
          </div>
          {current.linkUrl && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur">
              <span>Open</span>
              <ExternalLink className="h-3 w-3" />
            </span>
          )}
        </div>
      )}
    </div>
  );

  return (
    <section
      aria-label="Announcements"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="relative mx-auto w-full max-w-4xl"
    >
      <div className="relative">
        {current.linkUrl ? (
          <a
            href={current.linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-2xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {bannerInner}
          </a>
        ) : (
          bannerInner
        )}

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev - 1 + count) % count)}
              aria-label="Previous announcement"
              className="absolute top-1/2 left-2.5 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/60 text-white shadow-sm backdrop-blur transition hover:bg-slate-900/85"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % count)}
              aria-label="Next announcement"
              className="absolute top-1/2 right-2.5 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/60 text-white shadow-sm backdrop-blur transition hover:bg-slate-900/85"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="mt-2.5 flex items-center justify-center gap-1.5">
          {announcements.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              aria-label={`Show announcement ${idx + 1}`}
              onClick={() => setActiveIndex(idx)}
              className={`h-2 rounded-full transition-all ${
                idx === activeIndex ? 'w-6 bg-indigo-600' : 'w-2 bg-slate-300 hover:bg-slate-400'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
