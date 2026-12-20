import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatDate, type Project } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Avatar, Badge, ErrorState, Skeleton } from '../components/ui';

export default function ProjectDetail() {
  const { slug = '' } = useParams();
  const { user } = useAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .project(slug)
      .then((response) => setProject(response.data))
      .catch((cause) => setError(cause.message));
  }, [slug]);

  if (error) return <ErrorState message={error} />;
  if (!project) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-3xl">
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-muted">
        <Link to="/projects" className="hover:text-fg">Projects</Link> / <span>{project.name}</span>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted">
            <Avatar name={project.author.username} url={project.author.avatarUrl} size={20} />
            <Link to={`/u/${project.author.username}`} className="hover:text-fg">{project.author.username}</Link>
            <span>· {formatDate(project.createdAt)}</span>
            {project.pooriaVersion ? <span>· POORIA {project.pooriaVersion}</span> : null}
          </div>
        </div>
        <div className="flex gap-2">
          {project.repoUrl ? (
            <a className="btn text-xs" href={project.repoUrl} target="_blank" rel="noreferrer noopener">Repository</a>
          ) : null}
          {project.homepage ? (
            <a className="btn text-xs" href={project.homepage} target="_blank" rel="noreferrer noopener">Website</a>
          ) : null}
        </div>
      </div>

      <div className="card mt-4 p-5">
        <p className="whitespace-pre-line text-[15px] leading-7">{project.description}</p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {project.technologies.map((tech) => <span key={tech} className="chip">{tech}</span>)}
          {project.tags.map((tag) => <span key={tag} className="chip">#{tag}</span>)}
        </div>
        {project.screenshots.length ? (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {project.screenshots.map((src) => (
              <img key={src} src={src} alt="" className="rounded border border-border" loading="lazy" />
            ))}
          </div>
        ) : null}
        <div className="mt-4 flex items-center gap-3 border-t border-border pt-3 text-xs">
          <button
            type="button"
            className="btn text-xs"
            disabled={!user}
            onClick={() =>
              api.react('project', project.id, 'like').then((response) => setProject({ ...project, reactions: response.data.counts })).catch(() => undefined)
            }
          >
            like {project.reactions.like ?? 0}
          </button>
          {user ? (
            <button
              type="button"
              className="text-muted hover:text-danger"
              onClick={() => {
                const reason = window.prompt('Why are you reporting this project?');
                if (reason) api.report({ targetType: 'project', targetId: project.id, reason }).catch(() => undefined);
              }}
            >
              report
            </button>
          ) : null}
          {project.featured ? <Badge tone="primary">featured by maintainers</Badge> : null}
        </div>
      </div>
    </article>
  );
}
