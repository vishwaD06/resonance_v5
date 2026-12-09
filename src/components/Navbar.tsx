import React from 'react';
import { Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export type AppRoute =
  | 'landing'
  | 'auth'
  | 'interview'
  | 'preferences'
  | 'match'
  | 'community'
  | 'security'
  | 'admin';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export function Navbar({ currentRoute, onNavigate }: NavbarProps) {
  const { firebaseUser, emailVerified, isAdmin, logout } = useAuth();

  const isAuthenticatedWorkspace = Boolean(firebaseUser && emailVerified);

  const navLinks: Array<{ label: string; route: AppRoute; anchor?: string }> =
    isAuthenticatedWorkspace
      ? [
          { label: 'Interview', route: 'interview' },
          { label: 'Preferences', route: 'preferences' },
          { label: 'Matches', route: 'match' },
          { label: 'Community', route: 'community' },
          { label: 'Security', route: 'security' },
          ...(isAdmin ? [{ label: 'Admin Ops', route: 'admin' as AppRoute }] : []),
        ]
      : [
          { label: 'Features', route: 'landing', anchor: '#features' },
          { label: 'How It Works', route: 'landing', anchor: '#how-it-works' },
          { label: 'Personas', route: 'landing', anchor: '#personas' },
          { label: 'Waitlist', route: 'landing', anchor: '#waitlist' },
        ];

  const handleLinkClick = (item: { label: string; route: AppRoute; anchor?: string }) => {
    onNavigate(item.route);
    if (item.anchor) {
      setTimeout(() => {
        const target = document.querySelector(item.anchor!);
        if (target) target.scrollIntoView({ behavior: 'smooth' });
      }, 50);
    }
  };

  return (
    <header className="sticky top-0 z-40 h-20 bg-[#ffe17c] border-b-2 border-black">
      <div className="max-w-7xl mx-auto px-6 h-full flex items-center justify-between gap-8">
        {/* Left: Logo with 10x10 black square containing #ffe17c bolt */}
        <button
          type="button"
          onClick={() => onNavigate(isAuthenticatedWorkspace ? 'match' : 'landing')}
          className="inline-flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="w-10 h-10 bg-black border-2 border-black rounded-lg flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5 text-[#ffe17c] fill-[#ffe17c]" />
          </span>
          <span className="font-display text-2xl font-extrabold tracking-tighter text-black">
            Resonance
          </span>
        </button>

        {/* Center: Horizontal links in bold Satoshi */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-bold text-black">
          {navLinks.map((item) => {
            const active = currentRoute === item.route && !item.anchor;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLinkClick(item)}
                className={`whitespace-nowrap shrink-0 cursor-pointer transition-transform duration-150 hover:-translate-y-0.5 ${
                  active ? 'underline decoration-2 underline-offset-4' : 'hover:underline decoration-2 underline-offset-4'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Primary Neo-Brutalist action button */}
        <div className="flex items-center gap-3 shrink-0">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => void logout()}
              className="px-5 py-2.5 text-sm font-bold bg-black text-white border-2 border-black rounded-xl nb-shadow-sm hover:translate-x-1 hover:translate-y-1 hover:shadow-none transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="px-5 py-2.5 text-sm font-bold bg-black text-white border-2 border-black rounded-xl nb-shadow-sm hover:translate-x-1 hover:translate-y-1 hover:shadow-none transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start Free Trial
            </button>
          )}
        </div>
      </div>

      {/* Mobile horizontal quick-nav */}
      <nav className="flex md:hidden items-center gap-4 px-6 py-2 bg-[#ffe17c] border-b-2 border-black overflow-x-auto text-xs font-bold text-black">
        {navLinks.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => handleLinkClick(item)}
            className={`whitespace-nowrap shrink-0 cursor-pointer ${
              currentRoute === item.route && !item.anchor ? 'underline decoration-2' : ''
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </header>
  );
}
