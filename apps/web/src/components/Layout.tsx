import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { Avatar } from './ui';

const NAV = [
  { to: '/packages', key: 'nav.packages' as const },
  { to: '/playground', key: 'nav.playground' as const },
  { to: '/docs', key: 'nav.docs' as const },
  { to: '/community', key: 'nav.community' as const },
  { to: '/snippets', key: 'nav.snippets' as const },
  { to: '/learn', key: 'nav.learn' as const },
  { to: '/projects', key: 'nav.projects' as const },
  { to: '/ecosystem', key: 'nav.ecosystem' as const },
];

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-md py-1 pr-2" aria-label="POORIA Hub home">
      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary font-mono text-lg font-bold text-primaryfg">
        P
      </span>
      <span className="leading-none">
        <span className="block text-sm font-semibold tracking-wide">POORIA Hub</span>
        <span className="block text-[11px] text-muted">language · registry · playground</span>
      </span>
    </Link>
  );
}

function SearchBox() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const query = value.trim();
        if (query.length >= 2) navigate(`/search?q=${encodeURIComponent(query)}`);
      }}
      className="relative hidden md:block"
    >
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={t('nav.searchPlaceholder')}
        aria-label={t('nav.search')}
        className="input w-64 pl-8 text-[13px] lg:w-72"
      />
      <span aria-hidden className="pointer-events-none absolute left-2.5 top-2 text-sm text-muted">
        ⌕
      </span>
    </form>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Link to="/login" className="btn btn-ghost text-[13px]">
          {t('nav.login')}
        </Link>
        <Link to="/register" className="btn btn-primary text-[13px]">
          {t('nav.register')}
        </Link>
      </div>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-md border border-border bg-surface px-2 py-1.5 text-sm hover:border-muted"
      >
        <Avatar name={user.username} url={user.avatarUrl} size={22} />
        <span className="max-w-24 truncate">{user.displayName ?? user.username}</span>
      </button>
      {open ? (
        <div role="menu" className="card absolute right-0 z-30 mt-2 w-48 overflow-hidden p-1 shadow-xl">
          <Link role="menuitem" to={`/u/${user.username}`} className="block rounded px-3 py-2 text-sm hover:bg-surface2" onClick={() => setOpen(false)}>
            Profile
          </Link>
          <Link role="menuitem" to="/publish" className="block rounded px-3 py-2 text-sm hover:bg-surface2" onClick={() => setOpen(false)}>
            {t('nav.publish')}
          </Link>
          <Link role="menuitem" to="/notifications" className="block rounded px-3 py-2 text-sm hover:bg-surface2" onClick={() => setOpen(false)}>
            {t('nav.notifications')}
          </Link>
          <Link role="menuitem" to="/settings" className="block rounded px-3 py-2 text-sm hover:bg-surface2" onClick={() => setOpen(false)}>
            {t('nav.settings')}
          </Link>
          {user.role === 'admin' || user.role === 'moderator' ? (
            <Link role="menuitem" to="/admin" className="block rounded px-3 py-2 text-sm hover:bg-surface2" onClick={() => setOpen(false)}>
              {t('nav.admin')}
            </Link>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-3 py-2 text-left text-sm text-danger hover:bg-surface2"
            onClick={() => {
              setOpen(false);
              void logout();
            }}
          >
            {t('nav.logout')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const { theme, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primaryfg"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-border bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
          <Logo />
          <nav aria-label="Primary" className="hidden items-center gap-0.5 lg:flex">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                    isActive ? 'bg-surface2 text-fg' : 'text-muted hover:text-fg'
                  }`
                }
              >
                {t(item.key)}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <SearchBox />
            <button type="button" onClick={toggle} className="btn btn-ghost h-9 w-9 p-0 text-sm" aria-label={t('label.theme')} title={t('label.theme')}>
              {theme === 'dark' ? '☀' : '☾'}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'fa' : 'en')}
              className="btn btn-ghost h-9 px-2 text-xs"
              aria-label={t('label.language')}
              title={t('label.language')}
            >
              {lang === 'en' ? 'EN' : 'فا'}
            </button>
            <div className="hidden sm:block">
              <UserMenu />
            </div>
            <button
              type="button"
              className="btn btn-ghost h-9 w-9 p-0 lg:hidden"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Menu"
            >
              ☰
            </button>
          </div>
        </div>
        {menuOpen ? (
          <div id="mobile-nav" className="border-t border-border bg-surface px-4 py-3 lg:hidden">
            <nav aria-label="Mobile" className="grid grid-cols-2 gap-1">
              {NAV.map((item) => (
                <NavLink key={item.to} to={item.to} className="rounded px-2 py-2 text-sm text-muted hover:bg-surface2 hover:text-fg">
                  {t(item.key)}
                </NavLink>
              ))}
            </nav>
            <div className="mt-3 sm:hidden">
              <UserMenu />
            </div>
          </div>
        ) : null}
      </header>

      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        {children}
      </main>

      <footer className="mt-10 border-t border-border bg-surface/60">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="font-semibold">POORIA Hub</div>
            <p className="mt-1 text-xs text-muted">
              The developer platform for the POORIA programming language. Pre-1.0 software: functionality is verified, production
              readiness is not claimed.
            </p>
          </div>
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Platform</div>
            <ul className="space-y-1 text-xs">
              <li><Link className="hover:text-fg" to="/packages">Registry</Link></li>
              <li><Link className="hover:text-fg" to="/playground">Playground</Link></li>
              <li><Link className="hover:text-fg" to="/docs">Documentation</Link></li>
              <li><Link className="hover:text-fg" to="/learn">Learning paths</Link></li>
            </ul>
          </div>
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Community</div>
            <ul className="space-y-1 text-xs">
              <li><Link className="hover:text-fg" to="/community">Discussions</Link></li>
              <li><Link className="hover:text-fg" to="/projects">Project showcase</Link></li>
              <li><Link className="hover:text-fg" to="/ecosystem">Ecosystem directory</Link></li>
              <li><a className="hover:text-fg" href="https://github.com/xpoorib/pooria-hub" rel="noreferrer noopener" target="_blank">Source code</a></li>
            </ul>
          </div>
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Language</div>
            <ul className="space-y-1 text-xs">
              <li><a className="hover:text-fg" href="https://github.com/xpoorib/pooria-language" rel="noreferrer noopener" target="_blank">pooria-language</a></li>
              <li><Link className="hover:text-fg" to="/docs/installation">Installation</Link></li>
              <li><Link className="hover:text-fg" to="/docs/troubleshooting">Troubleshooting</Link></li>
              <li><Link className="hover:text-fg" to="/docs/security">Security model</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-border px-4 py-4 text-center text-xs text-muted">
          MIT licensed · POORIA {new Date().getFullYear()} · Counts and releases on this site come from the API, never from fixtures.
        </div>
      </footer>
    </div>
  );
}
