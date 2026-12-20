import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted" role="status" aria-live="polite">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-primary" aria-hidden />
      {label ?? 'Loading…'}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      <div aria-hidden className="mb-1 text-2xl">∅</div>
      <h3 className="text-base font-semibold">{title}</h3>
      {description ? <p className="max-w-md text-sm text-muted">{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card border-danger/40 px-6 py-8 text-center">
      <h3 className="text-base font-semibold text-danger">Something went wrong</h3>
      <p className="mx-auto mt-1 max-w-lg text-sm text-muted">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn mt-4">
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  title,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
  title?: string;
}) {
  const tones: Record<string, string> = {
    neutral: 'border-border text-muted',
    primary: 'border-primary/50 text-primary',
    success: 'border-success/40 text-success',
    warning: 'border-warning/50 text-warning',
    danger: 'border-danger/50 text-danger',
    info: 'border-blue-400/40 text-blue-400',
  };
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumb?: { label: string; to?: string }[];
}) {
  return (
    <header className="mb-6 border-b border-border pb-5">
      {breadcrumb?.length ? (
        <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted">
          {breadcrumb.map((item, index) => (
            <span key={`${item.label}-${index}`} className="flex items-center gap-1">
              {index > 0 ? <span aria-hidden>/</span> : null}
              {item.to ? (
                <Link to={item.to} className="hover:text-fg">
                  {item.label}
                </Link>
              ) : (
                <span>{item.label}</span>
              )}
            </span>
          ))}
        </nav>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description ? <div className="mt-1.5 max-w-3xl text-sm text-muted">{description}</div> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

export function CodeBlock({ code, caption }: { code: string; caption?: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border border-border">
      {caption ? (
        <figcaption className="border-b border-border bg-surface2 px-3 py-1.5 text-xs text-muted">{caption}</figcaption>
      ) : null}
      <pre className="overflow-x-auto bg-[var(--code-bg)] p-4 font-mono text-[13px] leading-6 text-[var(--code-fg)]">
        <code>{code}</code>
      </pre>
    </figure>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
}: {
  tabs: { id: T; label: string; badge?: string | number }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex flex-wrap gap-1 border-b border-border">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
            value === tab.id ? 'border-primary text-fg' : 'border-transparent text-muted hover:text-fg'
          }`}
        >
          {tab.label}
          {tab.badge !== undefined ? <span className="ml-1.5 text-xs text-muted">{tab.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Markdown({ html, className = '' }: { html: string; className?: string }) {
  // Content is sanitised with an allow-list on the server before it gets here.
  return <div className={`prose-hub ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Avatar({ name, url, size = 32 }: { name: string; url?: string | null; size?: number }) {
  const initials = name.slice(0, 2).toUpperCase();
  if (url) {
    return (
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        className="rounded-full border border-border object-cover"
        loading="lazy"
      />
    );
  }
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-surface2 text-xs font-semibold text-muted"
    >
      {initials}
    </span>
  );
}

export function PaginationBar({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-2 text-sm">
      <button type="button" className="btn" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </button>
      <span className="text-muted">
        Page {page} of {totalPages}
      </span>
      <button type="button" className="btn" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next
      </button>
    </nav>
  );
}
