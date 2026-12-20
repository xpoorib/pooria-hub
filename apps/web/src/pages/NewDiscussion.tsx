import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { PageHeader } from '../components/ui';

const CATEGORIES = [
  ['questions', 'Question — something is unclear or broken in my code'],
  ['bugs', 'Bug report — reproducible defect in the language or tooling'],
  ['features', 'Feature request — proposal for the language or platform'],
  ['showcase', 'Showcase — share code or a project'],
  ['general', 'General — everything else'],
];

export default function NewDiscussion() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('questions');
  const [tags, setTags] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && !user) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-xl font-semibold">Sign in to start a discussion</h1>
        <p className="mt-1 text-sm text-muted">Accounts are free and used only for attribution and moderation.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Link to="/login" className="btn btn-primary">Log in</Link>
          <Link to="/register" className="btn">Create account</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader breadcrumb={[{ label: 'Community', to: '/community' }, { label: 'New discussion' }]} title="Start a discussion" />
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setSubmitting(true);
          setError(null);
          try {
            const response = await api.createDiscussion({
              title,
              body,
              category,
              tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 5),
            });
            navigate(`/community/${response.data.id}`);
          } catch (cause: any) {
            setError(cause.message);
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <div>
          <label className="label" htmlFor="title">Title</label>
          <input id="title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} minLength={8} maxLength={160} required />
          <p className="mt-1 text-xs text-muted">Be specific: “Index out of bounds on nested list” beats “help”.</p>
        </div>
        <div>
          <label className="label" htmlFor="category">Category</label>
          <select id="category" className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
            {CATEGORIES.map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="body">Body (Markdown)</label>
          <textarea id="body" className="input h-64 font-mono text-[13px]" value={body} onChange={(event) => setBody(event.target.value)} minLength={15} maxLength={20000} required />
          <p className="mt-1 text-xs text-muted">
            Fenced blocks tagged <code className="code-inline">pooria</code> are highlighted. Raw HTML is stripped.
          </p>
        </div>
        <div>
          <label className="label" htmlFor="tags">Tags (comma separated, max 5)</label>
          <input id="tags" className="input" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="modules, error-handling" />
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Posting…' : 'Post discussion'}
          </button>
          <Link to="/community" className="btn btn-ghost">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
