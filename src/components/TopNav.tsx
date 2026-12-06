import { LogOut, Smartphone, Ticket } from 'lucide-react';
import type { EventCategory } from '../data/events';

export type CategoryFilter = 'All' | EventCategory;
export type AppMode = 'catalog' | 'partner';

interface TopNavProps {
  appMode: AppMode;
  activeCategory: CategoryFilter;
  onSelectCategory: (cat: CategoryFilter) => void;
  onSelectPartnerMode: () => void;
  bookingCount: number;
  onOpenBookings: () => void;
  customerMaskedPhone: string | null;
  onOpenCustomerAuth: () => void;
  onCustomerSignOut: () => void;
}

const NAV_CATEGORIES: Array<{
  value: CategoryFilter;
  label: string;
  underlineClass: string;
}> = [
  { value: 'All', label: 'All Events', underlineClass: 'bg-slate-950' },
  { value: 'Movies', label: 'Movies', underlineClass: 'bg-rose-600' },
  { value: 'Football', label: 'Football', underlineClass: 'bg-emerald-600' },
  { value: 'Basketball', label: 'Basketball', underlineClass: 'bg-orange-600' },
  { value: 'Shows', label: 'Shows', underlineClass: 'bg-blue-600' },
];

export default function TopNav({
  appMode,
  activeCategory,
  onSelectCategory,
  onSelectPartnerMode,
  bookingCount,
  onOpenBookings,
  customerMaskedPhone,
  onOpenCustomerAuth,
  onCustomerSignOut,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectCategory('All')}
          className="flex shrink-0 items-center gap-2.5 text-left whitespace-nowrap rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-600 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-950 text-amber-400 font-display font-bold text-base shadow-sm">
            M
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-slate-950">
            Meridian
          </span>
        </button>

        {/* Zone 2: Clean Single-Line Text Navigation Links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-5">
          {NAV_CATEGORIES.map((item) => {
            const isActive = appMode === 'catalog' && activeCategory === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => onSelectCategory(item.value)}
                aria-pressed={isActive}
                className={`relative py-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-600 ${
                  isActive ? 'text-slate-950' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-[1px] h-[2.5px] rounded-full ${item.underlineClass}`}
                  />
                )}
              </button>
            );
          })}

          <button
            type="button"
            data-testid="nav-partner-studio"
            onClick={onSelectPartnerMode}
            aria-pressed={appMode === 'partner'}
            className={`relative py-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-600 ${
              appMode === 'partner' ? 'text-slate-950' : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Partner Studio
            {appMode === 'partner' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-[1px] h-[2.5px] rounded-full bg-amber-500"
              />
            )}
          </button>
        </nav>

        {/* Zone 3: Mobile Sign-In + My Bookings */}
        <div className="flex shrink-0 items-center gap-2">
          {customerMaskedPhone ? (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
              <Smartphone className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span className="hidden sm:inline font-mono">{customerMaskedPhone}</span>
              <button
                type="button"
                onClick={onCustomerSignOut}
                aria-label="Sign out of mobile account"
                title="Sign out"
                className="ml-0.5 rounded-md p-1 text-emerald-800 hover:bg-emerald-200/70 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="customer-signin-btn"
              onClick={onOpenCustomerAuth}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
            >
              <Smartphone className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenBookings}
            data-testid="my-bookings-btn"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shadow-xs hover:bg-slate-800 active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
          >
            <Ticket className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span className="hidden sm:inline">My Bookings</span>
            <span className="sm:hidden">Tickets</span>
            <span className="font-mono text-xs text-amber-300 tabular-nums">
              ({bookingCount})
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
