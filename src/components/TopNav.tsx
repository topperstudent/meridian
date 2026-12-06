import { Ticket } from 'lucide-react';
import type { EventCategory } from '../data/events';

export type CategoryFilter = 'All' | EventCategory;

interface TopNavProps {
  activeCategory: CategoryFilter;
  onSelectCategory: (cat: CategoryFilter) => void;
  bookingCount: number;
  onOpenBookings: () => void;
}

const NAV_CATEGORIES: Array<{ value: CategoryFilter; label: string }> = [
  { value: 'All', label: 'All Events' },
  { value: 'Movies', label: 'Movies' },
  { value: 'Football', label: 'Football' },
  { value: 'Shows', label: 'Shows' },
];

export default function TopNav({
  activeCategory,
  onSelectCategory,
  bookingCount,
  onOpenBookings,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070a12]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectCategory('All')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 rounded-md"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-slate-950 font-display font-bold text-base">
            M
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-slate-50">
            Meridian
          </span>
        </button>

        {/* Center: Single-line Category Filter */}
        <nav
          aria-label="Event categories"
          className="hidden md:flex items-center gap-1"
        >
          {NAV_CATEGORIES.map((item) => {
            const isActive = activeCategory === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => onSelectCategory(item.value)}
                aria-pressed={isActive}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                  isActive
                    ? 'bg-white/10 text-amber-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/5'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: My Bookings Trigger */}
        <button
          type="button"
          onClick={onOpenBookings}
          data-testid="my-bookings-btn"
          className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/5 px-3.5 py-2 text-sm font-medium text-slate-100 whitespace-nowrap hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
        >
          <Ticket className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <span>My Bookings</span>
          <span className="font-mono text-xs text-amber-300 tabular-nums">
            ({bookingCount})
          </span>
        </button>
      </div>
    </header>
  );
}
