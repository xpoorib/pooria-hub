import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, relativeTime, type CommentNode, type DiscussionDetail } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Avatar, Badge, ErrorState, Markdown, Skeleton } from '../components/ui';

export default function DiscussionPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [discussion, setDiscussion] = useState<DiscussionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .discussion(id)
      .then((response) => setDiscussion(response.data))
      .catch((cause) => setError(cause.message));
  }, [id]);

  useEffect(load, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!discussion) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const isModerator = user?.role === 'admin' || user?.role === 'moderator';
  const isAuthor = user?.username === discussion.author.username;
  const likeCount = discussion.reactions.like ?? 0;

  const react = async () => {
    try {
      const response = await api.react('discussion', discussion.id, 'like');
      setDiscussion({
        ...discussion,
        reactions: response.data.counts,
      });
    } catch (cause: any) {
      setError(cause.message);
    }
  };

  const moderate = async (patch: Record<string, unknown>) => {
    try {
      await api.updateDiscussion(discussion.id, patch);
      load();
    } catch (cause: any) {
      setError(cause.message);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_16rem]">
      <article className="min-w-0">
        <nav aria-label="Breadcrumb" className="mb-2 text-xs text-muted">
          <Link to="/community" className="hover:text-fg">Community</Link> / <span>{discussion.category}</span>
        </nav>
        <h1 className="text-2xl font-semibold tracking-tight">{discussion.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
          <Avatar name={discussion.author.username} url={discussion.author.avatarUrl} size={24} />
          <Link to={`/u/${discussion.author.username}`} className="hover:text-fg">{discussion.author.username}</Link>
          <span>· {relativeTime(discussion.createdAt)}</span>
          <span>· {discussion.views} views</span>
          {discussion.status !== 'open' ? <Badge tone="success">{discussion.status}</Badge> : null}
          {discussion.locked ? <Badge tone="warning">locked</Badge> : null}
        </div>

        <div className="card mt-4 p-5">
          <Markdown html={discussion.bodyHtml} />
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <button type="button" className="btn text-xs" onClick={react} disabled={!user}>
              like <span className="tabular-nums text-muted">{likeCount}</span>
            </button>
            {user ? (
              <ReportButton targetType="discussion" targetId={discussion.id} />
            ) : (
              <Link to="/login" className="text-xs text-muted hover:text-fg">Sign in to react</Link>
            )}
            {isAuthor || isModerator ? (
              <button
                type="button"
                className="btn btn-danger ml-auto text-xs"
                onClick={async () => {
                  if (!confirm('Delete this discussion?')) return;
                  await api.deleteDiscussion(discussion.id);
                  navigate('/community');
                }}
              >
                Delete
              </button>
            ) : null}
          </div>
        </div>

        <h2 className="mt-8 mb-3 text-base font-semibold">
          {discussion.comments.length} {discussion.comments.length === 1 ? 'reply' : 'replies'}
        </h2>
        <div className="space-y-4">
          {discussion.comments.map((comment) => (
            <CommentView key={comment.id} comment={comment} discussionId={discussion.id} onChanged={load} />
          ))}
          {discussion.comments.length === 0 ? <p className="text-sm text-muted">No replies yet.</p> : null}
        </div>

        <div className="card mt-6 p-4">
          <h2 className="mb-2 text-sm font-semibold">Write a reply</h2>
          {user ? (
            discussion.locked ? (
              <p className="text-sm text-muted">This discussion is locked.</p>
            ) : (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  setSending(true);
                  setError(null);
                  try {
                    await api.createComment(discussion.id, reply);
                    setReply('');
                    load();
                  } catch (cause: any) {
                    setError(cause.message);
                  } finally {
                    setSending(false);
                  }
                }}
              >
                <textarea
                  className="input h-32 font-mono text-[13px]"
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  placeholder="Answer, reproduce or add context. Markdown supported."
                  minLength={2}
                  required
                />
                {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
                <button type="submit" className="btn btn-primary mt-2 text-xs" disabled={sending}>
                  {sending ? 'Posting…' : 'Post reply'}
                </button>
              </form>
            )
          ) : (
            <p className="text-sm text-muted">
              <Link className="link" to="/login">Sign in</Link> to reply.
            </p>
          )}
        </div>
      </article>

      <aside className="space-y-4">
        <div className="card p-4 text-xs">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Details</h2>
          <dl className="space-y-1">
            <div className="flex justify-between"><dt className="text-muted">Category</dt><dd>{discussion.category}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Replies</dt><dd>{discussion.commentCount}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Views</dt><dd>{discussion.views}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Updated</dt><dd>{relativeTime(discussion.updatedAt)}</dd></div>
          </dl>
          {discussion.tags.length ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {discussion.tags.map((tag) => (
                <span key={tag} className="chip">{tag}</span>
              ))}
            </div>
          ) : null}
        </div>

        {isModerator ? (
          <div className="card p-4 text-xs">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Moderation</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn text-xs" onClick={() => moderate({ status: discussion.status === 'answered' ? 'open' : 'answered' })}>
                mark {discussion.status === 'answered' ? 'open' : 'answered'}
              </button>
              <button type="button" className="btn text-xs" onClick={() => moderate({ pinned: !discussion.pinned })}>
                {discussion.pinned ? 'unpin' : 'pin'}
              </button>
              <button type="button" className="btn text-xs" onClick={() => moderate({ locked: !discussion.locked })}>
                {discussion.locked ? 'unlock' : 'lock'}
              </button>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function CommentView({ comment, discussionId, onChanged }: { comment: CommentNode; discussionId: string; onChanged: () => void }) {
  const { user } = useAuth();
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');

  if (comment.deleted) {
    return (
      <div className="card p-4 text-sm italic text-muted">
        This comment was removed.
        {comment.replies.map((child) => (
          <div key={child.id} className="mt-3 pl-4">
            <CommentView comment={child} discussionId={discussionId} onChanged={onChanged} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 text-xs text-muted">
        <Avatar name={comment.author?.username ?? '?'} url={comment.author?.avatarUrl} size={22} />
        <Link to={`/u/${comment.author?.username}`} className="font-medium text-fg hover:underline">
          {comment.author?.username}
        </Link>
        <span>· {relativeTime(comment.createdAt)}</span>
        {comment.author?.role && comment.author.role !== 'user' ? <Badge tone="primary">{comment.author.role}</Badge> : null}
      </div>
      <div className="mt-2 text-[14px]">
        <Markdown html={comment.bodyHtml ?? ''} />
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          className="text-muted hover:text-fg"
          disabled={!user}
          onClick={() => api.react('comment', comment.id, 'like').then(onChanged).catch(() => undefined)}
        >
          like {comment.reactions.like ?? 0}
        </button>
        {user ? (
          <button type="button" className="text-muted hover:text-fg" onClick={() => setReplying((value) => !value)}>
            reply
          </button>
        ) : null}
        <ReportButton targetType="comment" targetId={comment.id} />
      </div>
      {replying ? (
        <form
          className="mt-3"
          onSubmit={async (event) => {
            event.preventDefault();
            await api.createComment(discussionId, text);
            setText('');
            setReplying(false);
            onChanged();
          }}
        >
          <textarea className="input h-20 text-[13px]" value={text} onChange={(event) => setText(event.target.value)} required minLength={2} />
          <button type="submit" className="btn btn-primary mt-1 text-xs">Reply</button>
        </form>
      ) : null}
      {comment.replies.length ? (
        <div className="mt-3 space-y-3 border-l border-border pl-4">
          {comment.replies.map((child) => (
            <CommentView key={child.id} comment={child} discussionId={discussionId} onChanged={onChanged} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ReportButton({ targetType, targetId }: { targetType: string; targetId: string }) {
  const [done, setDone] = useState(false);
  if (done) return <span className="text-success">reported</span>;
  return (
    <button
      type="button"
      className="text-muted hover:text-danger"
      onClick={() => {
        const reason = window.prompt('Why are you reporting this?');
        if (!reason) return;
        api.report({ targetType, targetId, reason }).then(() => setDone(true)).catch(() => undefined);
      }}
    >
      report
    </button>
  );
}
