import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, relativeTime, type Project } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Avatar, Badge, EmptyState, ErrorState, PageHeader, Skeleton } from '../components/ui';

export default function Projects() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    repoUrl: '',
    homepage: '',
    technologies: '',
    tags: '',
    pooriaVersion: '>=0.1.0',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const q = params.get('q') ?? '';

  const load = () => {
    setError(null);
    api
      .projects({ q })
      .then((response) => setItems(response.data))
      .catch((cause) => setError(cause.message));
  };

  useEffect(load, [q]);

  return (
    <div>
      <PageHeader
        title="Project showcase"
        description="Real projects built with POORIA. Every entry links to its repository; descriptions are reviewed by moderators."
        actions={
          user ? (
            <button type="button" className="btn btn-primary" onClick={() => setShowForm((value) => !value)}>
              {showForm ? 'Close form' : 'Publish a project'}
            </button>
          ) : (
            <Link to="/login" className="btn">Sign in to publish</Link>
          )
        }
      />

      {showForm && user ? (
        <form
          className="card mb-6 space-y-3 p-5"
          onSubmit={async (event) => {
            event.preventDefault();
            setFormError(null);
            try {
              const response = await api.createProject({
                name: form.name,
                description: form.description,
                repoUrl: form.repoUrl || undefined,
                homepage: form.homepage || undefined,
                technologies: form.technologies.split(',').map((s) => s.trim()).filter(Boolean),
                tags: form.tags.split(',').map((s) => s.trim()).filter(Boolean),
                pooriaVersion: form.pooriaVersion || undefined,
              });
              setSaved(response.data.slug);
              setShowForm(false);
              setForm({ name: '', description: '', repoUrl: '', homepage: '', technologies: '', tags: '', pooriaVersion: '>=0.1.0' });
              load();
            } catch (cause: any) {
              setFormError(cause.message);
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="project-name">Name</label>
              <input id="project-name" className="input" required minLength={2} maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="project-repo">GitHub repository</label>
              <input id="project-repo" className="input" type="url" placeholder="https://github.com/you/project" value={form.repoUrl} onChange={(e) => setForm({ ...form, repoUrl: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="project-description">Description (20+ characters)</label>
            <textarea id="project-description" className="input h-24" required minLength={20} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="project-tech">Technologies</label>
              <input id="project-tech" className="input" placeholder="POORIA, C11" value={form.technologies} onChange={(e) => setForm({ ...form, technologies: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="project-tags">Tags</label>
              <input id="project-tags" className="input" placeholder="cli, tooling" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="project-version">POORIA range</label>
              <input id="project-version" className="input" value={form.pooriaVersion} onChange={(e) => setForm({ ...form, pooriaVersion: e.target.value })} />
            </div>
          </div>
          {formError ? <p className="text-sm text-danger">{formError}</p> : null}
          <button type="submit" className="btn btn-primary">Publish project</button>
        </form>
      ) : null}

      {saved ? <div className="card mb-4 p-3 text-sm text-success">Project published. It is listed below.</div> : null}

      <div className="mb-4">
        <input
          type="search"
          defaultValue={q}
          placeholder="Search projects"
          aria-label="Search projects"
          className="input sm:max-w-md"
          onChange={(event) => {
            const next = new URLSearchParams(params);
            if (event.target.value) next.set('q', event.target.value);
            else next.delete('q');
            setParams(next, { replace: true });
          }}
        />
      </div>

      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!error && !items ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-40" />)}</div>
      ) : null}
      {items && items.length === 0 ? (
        <EmptyState title="No projects yet" description="Be the first to publish what you built with POORIA." />
      ) : null}

      {items && items.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((project) => (
            <article key={project.id} className="card flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/projects/${project.slug}`} className="font-semibold hover:underline">
                  {project.name}
                </Link>
                {project.featured ? <Badge tone="primary">featured</Badge> : null}
              </div>
              <p className="mt-1 line-clamp-3 flex-1 text-[13px] text-muted">{project.description}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {project.technologies.slice(0, 4).map((tech) => (
                  <span key={tech} className="chip">{tech}</span>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2 border-t border-border pt-2 text-[11px] text-muted">
                <Avatar name={project.author.username} url={project.author.avatarUrl} size={18} />
                <span>{project.author.username}</span>
                <span>· {relativeTime(project.createdAt)}</span>
                {project.repoUrl ? (
                  <a className="ml-auto link" href={project.repoUrl} target="_blank" rel="noreferrer noopener">repo</a>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
