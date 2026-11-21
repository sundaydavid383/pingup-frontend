import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { APP_NAME } from '../../constants/appConfig';
import { DISPLAY_FONT, scrollToSection } from './landingStyles';

const linkClass =
  'text-sm text-[var(--text-secondary)] hover:text-white transition-colors focus:outline-none focus-visible:text-white focus-visible:underline underline-offset-4';

const LandingFooter = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const goToSection = (id) => {
    if (location.pathname === '/' && scrollToSection(id)) return;
    navigate(`/#${id}`);
  };

  return (
    <footer className="border-t border-white/[0.08] bg-[var(--bg-main)]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
        <div className="grid grid-cols-2 sm:grid-cols-[2fr_1fr_1fr] gap-10">
          <div className="col-span-2 sm:col-span-1 max-w-xs">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <img src="/icons/icon-192.png" alt="" className="w-8 h-8 rounded-lg object-contain" />
              <span className="text-lg text-white" style={DISPLAY_FONT}>
                {APP_NAME}
              </span>
            </Link>
            <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
              Where faith meets community. Connect spiritually, grow together.
            </p>
          </div>

          <nav aria-label="Product">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-white/90 mb-4">Product</h3>
            <ul className="space-y-3">
              <li>
                <button type="button" onClick={() => goToSection('features')} className={linkClass}>
                  Features
                </button>
              </li>
              <li>
                <button type="button" onClick={() => goToSection('bible')} className={linkClass}>
                  Bible search
                </button>
              </li>
              <li>
                <Link to="/community" className={linkClass}>
                  Community
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="Company">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-white/90 mb-4">Company</h3>
            <ul className="space-y-3">
              <li>
                <Link to="/about" className={linkClass}>
                  About
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-12 pt-6 border-t border-white/[0.08] text-sm text-[var(--text-muted)] text-center sm:text-left">
          © {new Date().getFullYear()} {APP_NAME}. All rights reserved.
        </div>
      </div>
    </footer>
  );
};

export default LandingFooter;
