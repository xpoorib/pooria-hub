import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatDate, formatNumber } from '../lib/api';
import { Avatar, Badge, EmptyState, ErrorState, Skeleton } from '../components/ui';

export default function Profile() {
  const { username = '' } = useParams();
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    api
      .profile(username)
      .then((response) => setData(response.data))
      .catch((cause) => setError(cause.message));
  }, [username]);

  if (error) return <ErrorState message={error} />;
  if (!data) return <Skeleton className="h-64" />;

  const { profile, packages, projects, discussions } = data;

  return (
    <div>
      <div className="card mb-6 flex flex-wrap items-center gap-4 p-5">
        <Avatar name={profile.username} url={profile.avatarUrl} size={64} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">{profile.displayName ?? profile.username}</h1>
            <span className="font-mono text-sm text-muted">@{profile.username}</span>
            {profile.role !== 'user' ? <Badge tone="primary">{profile.role}</Badge> : null}
          </div>
          {profile.bio ? <p className="mt-1 max-w-2xl text-sm text-muted">{profile.bio}</p> : null}
          <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
            <span>joined {formatDate(profile.createdAt)}</span>
            {profile.website ? (
              <a className="link" href={profile.website} target="_blank" rel="noreferrer noopener">website</a>
            ) : null}
            {profile.github ? (
              <a className="link" href={`https://github.com/${profile.github}`} target="_blank" rel="noreferrer noopener">github</a>
            ) : null}
          </div>
        </div>
      </div>

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Packages</h2>
        {packages.length === 0 ? (
          <EmptyState title="No published packages" />
        ) : (
          <ul className="space-y-2">
            {packages.map((pkg: any) => (
              <li key={pkg.name} className="card flex flex-wrap items-center gap-2 p-3 text-sm">
                <Link className="font-mono font-medium hover:underline" to={`/packages/${pkg.name}`}>{pkg.name}</Link>
                <span className="text-xs text-muted">{pkg.latest}</span>
                <span className="text-xs text-muted tabular-nums">{formatNumber(pkg.downloads)} downloads</span>
                <span className="ml-auto text-xs text-muted">{pkg.versionCount} versions</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Projects</h2>
          {projects.length === 0 ? (
            <EmptyState title="No projects" />
          ) : (
            <ul className="space-y-2">
              {projects.map((project: any) => (
                <li key={project.id} className="card p-3 text-sm">
                  <Link className="font-medium hover:underline" to={`/projects/${project.slug}`}>{project.name}</Link>
                  <p className="line-clamp-2 text-xs text-muted">{project.description}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Recent discussions</h2>
          {discussions.length === 0 ? (
            <EmptyState title="No discussions" />
          ) : (
            <ul className="space-y-2">
              {discussions.map((discussion: any) => (
                <li key={discussion.id} className="card p-3 text-sm">
                  <Link className="font-medium hover:underline" to={`/community/${discussion.id}`}>{discussion.title}</Link>
                  <p className="text-xs text-muted">{discussion.category} · {discussion.commentCount} replies</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
