import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Megaphone } from 'lucide-react';

/**
 * Compact, creative 16:9 Announcement Showcase.
 * Shows up to 3 announcement cards side-by-side on tablet/desktop (reducing vertical height),
 * and cycles every 3 seconds with Previous/Next controls when more banners exist.
 */
export default function AnnouncementBanner({ announcements = [] }) {
  const [startIndex, setStartIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const count = announcements.length;

  useEffect(() => {
    if (startIndex >= count && count > 0) {
      setStartIndex(0);
    }
  }, [count, startIndex]);

  useEffect(() => {
    if (count <= 1 || isPaused) return undefined;
    const timer = setInterval(() => {
      setStartIndex((prev) => (prev + 1) % count);
    }, 3000);
    return () => clearInterval(timer);
  }, [count, isPaused]);

  if (count === 0) return null;

  // Pick up to 3 visible cards starting from startIndex (wrapping around smoothly when count >= 3)
  const visibleCount = Math.min(3, count);
  const visibleCards = Array.from({ length: visibleCount }, (_, offset) => {
    const idx = (startIndex + offset) % count;
    return { item: announcements[idx], origIdx: idx };
  });

  const handlePrev = () => {
    setStartIndex((prev) => (prev - 1 + count) % count);
  };

  const handleNext = () => {
    setStartIndex((prev) => (prev + 1) % count);
  };

  const gridColsClass =
    visibleCount === 1
      ? 'grid-cols-1 max-w-md'
      : visibleCount === 2
        ? 'grid-cols-1 sm:grid-cols-2 max-w-3xl'
        : 'grid-cols-1 sm:grid-cols-3';

  return (
    <section
      aria-label="Announcements"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="space-y-2.5"
    >
      {/* Compact Header with Previous / Next Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Megaphone className="h-3.5 w-3.5 text-indigo-600" />
          <span>Announcements</span>
          {count > 1 && (
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
              {startIndex + 1}/{count}
            </span>
          )}
        </div>

        {count > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous announcement"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next announcement"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Creative 3-per-page 16:9 Grid (on mobile <sm shows active 1 card; on sm+ shows up to 3 compact cards) */}
      <div className={`grid gap-3 ${gridColsClass}`}>
        {visibleCards.map(({ item, origIdx }, slotIdx) => {
          // On narrow mobile screens, only display the first active slot so vertical height stays tiny
          const mobileVisibilityClass = slotIdx > 0 ? 'hidden sm:block' : 'block';

          const cardContent = (
            <div className="group relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200/90 bg-slate-900/5 shadow-xs transition hover:border-indigo-300 hover:shadow-md">
              <img
                src={item.imageUrl}
                alt={item.title || `Announcement ${origIdx + 1}`}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />

              {(item.title || item.linkUrl) && (
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent px-3 py-2 text-white">
                  <span className="truncate text-xs font-semibold">
                    {item.title || 'Announcement'}
                  </span>
                  {item.linkUrl && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold backdrop-blur">
                      <span>Open</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
              )}
            </div>
          );

          return item.linkUrl ? (
            <a
              key={`${item.id}-${slotIdx}`}
              href={item.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${mobileVisibilityClass} rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500`}
            >
              {cardContent}
            </a>
          ) : (
            <div key={`${item.id}-${slotIdx}`} className={mobileVisibilityClass}>
              {cardContent}
            </div>
          );
        })}
      </div>

      {/* Subtle indicator dots when multiple announcements exist */}
      {count > 1 && (
        <div className="flex items-center justify-center gap-1.5 pt-0.5">
          {announcements.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              aria-label={`View announcement ${idx + 1}`}
              onClick={() => setStartIndex(idx)}
              className={`h-1.5 rounded-full transition-all ${
                idx === startIndex ? 'w-5 bg-indigo-600' : 'w-1.5 bg-slate-300 hover:bg-slate-400'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
