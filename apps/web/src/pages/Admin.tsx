import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, EmptyState, PageHeader, Skeleton, Tabs } from '../components/ui';

type Tab = 'reports' | 'users' | 'packages' | 'audit';

export default function Admin() {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<Tab>('reports');
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [reports, setReports] = useState<any[] | null>(null);
  const [users, setUsers] = useState<any[] | null>(null);
  const [audit, setAudit] = useState<any[] | null>(null);
  const [packages, setPackages] = useState<any[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isModerator = user && (user.role === 'admin' || user.role === 'moderator');

  useEffect(() => {
    if (!isModerator) return;
    api.admin.stats().then((response) => setStats(response.data)).catch(() => setStats({}));
    api.admin.reports('open').then((response) => setReports(response.data)).catch(() => setReports([]));
    api.admin.users().then((response) => setUsers(response.data)).catch(() => setUsers([]));
    api.packages({ perPage: 50, sort: 'recent' }).then((response) => setPackages(response.data)).catch(() => setPackages([]));
    if (user?.role === 'admin') {
      api.admin.audit().then((response) => setAudit(response.data)).catch(() => setAudit([]));
    }
  }, [isModerator, user?.role]);

  if (!loading && !isModerator) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-xl font-semibold">Moderators only</h1>
        <p className="mt-1 text-sm text-muted">This area requires the moderator or admin role.</p>
        <Link to="/" className="btn mt-4">Back home</Link>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Moderation"
        description="Reports, accounts, featured packages and the audit trail. Every action here is written to the audit log."
      />

      {stats ? (
        <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {Object.entries(stats).map(([key, value]) => (
            <div key={key} className="card px-3 py-2">
              <div className="text-lg font-semibold tabular-nums">{value}</div>
              <div className="text-[11px] capitalize text-muted">{key.replace(/([A-Z])/g, ' $1')}</div>
            </div>
          ))}
        </div>
      ) : null}

      <Tabs
        ariaLabel="Moderation sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'reports', label: 'Reports', badge: reports?.length },
          { id: 'users', label: 'Users' },
          { id: 'packages', label: 'Packages' },
          ...(user?.role === 'admin' ? [{ id: 'audit' as Tab, label: 'Audit log' }] : []),
        ]}
      />

      {notice ? <p className="mt-3 text-sm text-success">{notice}</p> : null}

      <div className="pt-4">
        {tab === 'reports' ? (
          !reports ? (
            <Skeleton className="h-40" />
          ) : reports.length === 0 ? (
            <EmptyState title="No open reports" />
          ) : (
            <ul className="space-y-2">
              {reports.map((report) => (
                <li key={report.id} className="card p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="warning">{report.targetType}</Badge>
                    <span className="font-mono text-xs">{report.targetId}</span>
                    <span className="text-xs text-muted">by {report.reporter ?? 'anonymous'}</span>
                    <span className="ml-auto text-xs text-muted">{new Date(report.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-1">{report.reason}</p>
                  {report.details ? <p className="text-xs text-muted">{report.details}</p> : null}
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      className="btn text-xs"
                      onClick={() =>
                        api.admin.resolveReport(report.id, 'resolved').then(() => {
                          setReports(reports.filter((entry) => entry.id !== report.id));
                          setNotice('Report resolved.');
                        })
                      }
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost text-xs"
                      onClick={() =>
                        api.admin.resolveReport(report.id, 'dismissed').then(() => {
                          setReports(reports.filter((entry) => entry.id !== report.id));
                          setNotice('Report dismissed.');
                        })
                      }
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === 'users' ? (
          !users ? (
            <Skeleton className="h-40" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-hub">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Joined</th>
                    <th>State</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {users.map((entry) => (
                    <tr key={entry.id}>
                      <td><Link className="link" to={`/u/${entry.username}`}>{entry.username}</Link></td>
                      <td className="text-muted">{entry.email}</td>
                      <td><Badge tone={entry.role === 'user' ? 'neutral' : 'primary'}>{entry.role}</Badge></td>
                      <td className="whitespace-nowrap text-muted">{new Date(entry.createdAt).toLocaleDateString()}</td>
                      <td>{entry.disabled ? <Badge tone="danger">disabled</Badge> : <Badge tone="success">active</Badge>}</td>
                      <td>
                        {user?.role === 'admin' && entry.role !== 'admin' ? (
                          <button
                            type="button"
                            className={`btn text-xs ${entry.disabled ? '' : 'btn-danger'}`}
                            onClick={() =>
                              api.admin.setUserDisabled(entry.id, !entry.disabled).then(() => {
                                setUsers(users.map((row) => (row.id === entry.id ? { ...row, disabled: !row.disabled } : row)));
                                setNotice(`${entry.username} ${entry.disabled ? 'enabled' : 'disabled'}.`);
                              })
                            }
                          >
                            {entry.disabled ? 'Enable' : 'Disable'}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {tab === 'packages' ? (
          !packages ? (
            <Skeleton className="h-40" />
          ) : (
            <ul className="space-y-2">
              {packages.map((pkg) => (
                <li key={pkg.name} className="card flex flex-wrap items-center gap-2 p-3 text-sm">
                  <Link className="font-mono font-medium hover:underline" to={`/packages/${pkg.name}`}>{pkg.name}</Link>
                  <span className="text-xs text-muted">{pkg.latest}</span>
                  {pkg.official ? <Badge tone="primary">official</Badge> : null}
                  {pkg.featured ? <Badge tone="success">featured</Badge> : null}
                  {user?.role === 'admin' ? (
                    <button
                      type="button"
                      className="btn ml-auto text-xs"
                      onClick={() =>
                        api.admin.featurePackage(pkg.name, !pkg.featured).then(() => {
                          setPackages(packages.map((row) => (row.name === pkg.name ? { ...row, featured: !row.featured } : row)));
                        })
                      }
                    >
                      {pkg.featured ? 'Unfeature' : 'Feature'}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === 'audit' ? (
          !audit ? (
            <Skeleton className="h-40" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-hub">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Action</th>
                    <th>Actor</th>
                    <th>Target</th>
                    <th>Metadata</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap text-muted">{new Date(entry.created_at).toLocaleString()}</td>
                      <td className="font-mono text-xs">{entry.action}</td>
                      <td>{entry.actor ?? 'system'}</td>
                      <td className="text-xs text-muted">{entry.target_type}:{entry.target_id}</td>
                      <td className="max-w-sm truncate font-mono text-[11px] text-muted">{entry.metadata}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
