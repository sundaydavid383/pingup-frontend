import React, { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { APP_NAME } from '../../constants/appConfig';
import { BTN_PRIMARY, DISPLAY_FONT, scrollToSection } from './landingStyles';

// `section` links scroll on the landing page; from other pages they go to "/#id".
const NAV_LINKS = [
  { label: 'Features', section: 'features' },
  { label: 'Bible', section: 'bible' },
  { label: 'Community', to: '/community' },
  { label: 'About', to: '/about' },
];

const linkClass =
  'text-sm font-medium text-[var(--text-secondary)] hover:text-white transition-colors focus:outline-none focus-visible:text-white focus-visible:underline underline-offset-8';

const LandingNavbar = ({ onAuthClick }) => {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close the mobile menu on Escape or when resizing up to desktop.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    const mq = window.matchMedia('(min-width: 768px)');
    const onMq = (e) => e.matches && setOpen(false);
    document.addEventListener('keydown', onKey);
    mq.addEventListener?.('change', onMq);
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener?.('change', onMq);
    };
  }, [open]);

  useEffect(() => setOpen(false), [location.pathname]);

  const goToSection = (id) => {
    setOpen(false);
    if (location.pathname === '/' && scrollToSection(id)) return;
    navigate(`/#${id}`);
  };

  const auth = (tab) => {
    setOpen(false);
    onAuthClick?.(tab);
  };

  const renderLink = (item, className) =>
    item.section ? (
      <button key={item.label} type="button" onClick={() => goToSection(item.section)} className={className}>
        {item.label}
      </button>
    ) : (
      <Link key={item.label} to={item.to} className={className}>
        {item.label}
      </Link>
    );

  return (
    <header
      className={`sticky top-0 z-50 transition-colors duration-300 border-b ${
        scrolled || open
          ? 'bg-[rgba(15,23,42,0.9)] backdrop-blur-lg border-white/[0.08]'
          : 'bg-transparent border-transparent'
      }`}
    >
      <nav className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4" aria-label="Main">
        <Link
          to="/"
          onClick={() => location.pathname === '/' && window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <img src="/icons/icon-192.png" alt="" className="w-8 h-8 rounded-lg object-contain" />
          <span className="text-white text-lg" style={DISPLAY_FONT}>
            {APP_NAME}
          </span>
        </Link>

        <div className="hidden md:flex items-center gap-8">{NAV_LINKS.map((l) => renderLink(l, linkClass))}</div>

        <div className="hidden md:flex items-center gap-3">
          <button type="button" onClick={() => auth('login')} className={`${linkClass} px-3 py-2`}>
            Log in
          </button>
          <button type="button" onClick={() => auth('signup')} className={`${BTN_PRIMARY} !px-5 !py-2.5 !text-sm`}>
            Join free
          </button>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="landing-mobile-menu"
          className="md:hidden -mr-2 p-2 rounded-lg text-[var(--text-secondary)] hover:text-white hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </nav>

      {open && (
        <div id="landing-mobile-menu" className="md:hidden border-t border-white/[0.08] landing-menu-in">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-col">
            {NAV_LINKS.map((l) =>
              renderLink(
                l,
                'text-left py-3 text-base font-medium text-[var(--text-secondary)] hover:text-white border-b border-white/[0.05] focus:outline-none focus-visible:text-white'
              )
            )}
            <div className="grid grid-cols-2 gap-3 pt-4 pb-2">
              <button
                type="button"
                onClick={() => auth('login')}
                className="rounded-xl py-3 text-sm font-semibold text-white border border-white/15 hover:bg-white/5"
              >
                Log in
              </button>
              <button type="button" onClick={() => auth('signup')} className={`${BTN_PRIMARY} !text-sm`}>
                Join free
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .landing-menu-in { animation: landingMenuIn .2s ease-out; }
        @keyframes landingMenuIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .landing-menu-in { animation: none; } }
      `}</style>
    </header>
  );
};

export default LandingNavbar;
