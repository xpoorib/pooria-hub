/**
 * OpenAPI 3.1 description of the public API (v1).
 * Kept in code so it ships with the server and cannot drift from the build.
 */
export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'POORIA Hub API',
    version: '1.0.0',
    description:
      'Developer platform API for the POORIA programming language: registry, playground, community, projects and learning. ' +
      'Session cookies plus a double-submit CSRF header are used for browser clients; bearer sessions are supported for scripts.',
    license: { name: 'MIT' },
  },
  servers: [{ url: '/api/v1' }],
  tags: [
    { name: 'meta' }, { name: 'auth' }, { name: 'packages' }, { name: 'registry' },
    { name: 'playground' }, { name: 'community' }, { name: 'projects' }, { name: 'learn' },
    { name: 'docs' }, { name: 'search' }, { name: 'admin' },
  ],
  components: {
    securitySchemes: {
      cookie: { type: 'apiKey', in: 'cookie', name: 'ph_session' },
      bearer: { type: 'http', scheme: 'bearer' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: {},
            },
          },
          requestId: { type: 'string' },
        },
      },
      Pagination: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          perPage: { type: 'integer' },
          total: { type: 'integer' },
          totalPages: { type: 'integer' },
        },
      },
      PackageSummary: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          latest: { type: ['string', 'null'] },
          versionCount: { type: 'integer' },
          downloads: { type: 'integer' },
          keywords: { type: 'array', items: { type: 'string' } },
          categories: { type: 'array', items: { type: 'string' } },
          repository: { type: ['string', 'null'] },
          deprecated: { type: 'boolean' },
          owner: { type: 'string' },
        },
      },
      RunResult: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['succeeded', 'failed', 'timeout', 'error', 'blocked'] },
          stdout: { type: 'string' },
          stderr: { type: 'string' },
          exitCode: { type: ['integer', 'null'] },
          durationMs: { type: 'integer' },
          timedOut: { type: 'boolean' },
          truncated: { type: 'boolean' },
          isolation: { type: 'string' },
          diagnostics: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                line: { type: ['integer', 'null'] },
                column: { type: ['integer', 'null'] },
                severity: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
          jobId: { type: 'string' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: { tags: ['meta'], summary: 'Liveness and dependency checks', responses: { '200': { description: 'Health report' } } },
    },
    '/home': {
      get: { tags: ['meta'], summary: 'Homepage payload (real counts, featured packages, latest release)', responses: { '200': { description: 'Home data' } } },
    },
    '/ecosystem': {
      get: { tags: ['meta'], summary: 'Component directory with verified availability status', responses: { '200': { description: 'Ecosystem directory' } } },
    },
    '/releases': {
      get: { tags: ['meta'], summary: 'Language releases from GitHub (explicitly unavailable when the API is unreachable)', responses: { '200': { description: 'Releases' } } },
    },
    '/version': {
      get: { tags: ['meta'], summary: 'Hub, API and POORIA runtime versions', responses: { '200': { description: 'Versions' } } },
    },
    '/me': {
      get: { tags: ['auth'], summary: 'Current account', responses: { '200': { description: 'Profile' }, '401': { description: 'Not signed in' } } },
      patch: { tags: ['auth'], summary: 'Update the current profile', responses: { '200': { description: 'Updated profile' } } },
    },
    '/me/password': {
      post: { tags: ['auth'], summary: 'Change password and revoke other sessions', responses: { '200': { description: 'Changed' } } },
    },
    '/me/packages': {
      get: { tags: ['registry'], summary: 'Packages owned by the current account', responses: { '200': { description: 'Packages' } } },
    },
    '/me/packages/{name}/dashboard': {
      get: {
        tags: ['registry'],
        summary: 'Ownership dashboard: versions, downloads, reports',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Dashboard' }, '404': { description: 'Not found' } },
      },
    },
    '/me/snippets': {
      get: { tags: ['playground'], summary: 'Snippets created by the current account', responses: { '200': { description: 'Snippets' } } },
    },
    '/auth/password/reset-request': {
      post: {
        tags: ['auth'],
        summary: 'Request a password reset token (response is identical for unknown emails)',
        responses: { '200': { description: 'Accepted' }, '429': { description: 'Rate limited' } },
      },
    },
    '/auth/password/reset': {
      post: {
        tags: ['auth'],
        summary: 'Consume a reset token and set a new password',
        responses: { '200': { description: 'Changed' }, '422': { description: 'Invalid or expired token' } },
      },
    },
    '/auth/sessions': {
      get: { tags: ['auth'], summary: 'Active sessions for the current account', responses: { '200': { description: 'Sessions' } } },
    },
    '/auth/sessions/{id}': {
      delete: {
        tags: ['auth'],
        summary: 'Revoke one session',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Revoked' }, '404': { description: 'Not found' } },
      },
    },
    '/auth/github': {
      get: { tags: ['auth'], summary: 'Start GitHub OAuth (when configured)', responses: { '302': { description: 'Redirect' }, '501': { description: 'Not configured' } } },
    },
    '/auth/github/callback': {
      get: { tags: ['auth'], summary: 'GitHub OAuth callback', responses: { '302': { description: 'Redirect' }, '400': { description: 'Invalid state' } } },
    },
    '/notifications': {
      get: { tags: ['community'], summary: 'Notifications for the current account', responses: { '200': { description: 'Notifications' } } },
    },
    '/notifications/read': {
      post: { tags: ['community'], summary: 'Mark one notification — or all of them — as read', responses: { '200': { description: 'Marked' } } },
    },
    '/packages/categories': {
      get: { tags: ['registry'], summary: 'Categories with real package counts', responses: { '200': { description: 'Categories' } } },
    },
    '/packages/{name}/stats': {
      get: {
        tags: ['registry'],
        summary: 'Download statistics for a package',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Stats' } },
      },
    },
    '/packages/{name}/verify': {
      post: {
        tags: ['registry'],
        summary: 'Re-hash a stored archive and mark the package verified',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Verified' }, '409': { description: 'Checksum mismatch' } },
      },
    },
    '/packages/{name}/owners': {
      post: {
        tags: ['registry'],
        summary: 'Add an owner or maintainer',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Added' }, '403': { description: 'Not an owner' } },
      },
    },
    '/packages/{name}/owners/{username}': {
      delete: {
        tags: ['registry'],
        summary: 'Remove an owner or maintainer',
        parameters: [
          { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'username', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Removed' }, '403': { description: 'Not an owner' } },
      },
    },
    '/packages/{name}/download': {
      get: {
        tags: ['registry'],
        summary: 'Download the latest installable version',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Archive bytes' }, '404': { description: 'Not found' } },
      },
    },
    '/packages/{name}/versions/{version}': {
      get: {
        tags: ['registry'],
        summary: 'One version with its manifest and checksum',
        parameters: [
          { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'version', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Version' }, '404': { description: 'Not found' } },
      },
    },
    '/packages/{name}/versions/{version}/unyank': {
      post: {
        tags: ['registry'],
        summary: 'Restore a yanked version',
        parameters: [
          { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'version', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Restored' } },
      },
    },
    '/packages/{name}/package.json': {
      get: {
        tags: ['registry'],
        summary: 'Manifest document in POORIA client format',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Manifest' }, '404': { description: 'Not found' } },
      },
    },
    '/packages/{name}/versions.json': {
      get: {
        tags: ['registry'],
        summary: 'Version list document in POORIA client format',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Versions document' } },
      },
    },
    '/registry': {
      get: { tags: ['registry'], summary: 'Registry discovery document (version and document paths)', responses: { '200': { description: 'Discovery' } } },
    },
    '/registry/packages/{name}/package.json': {
      get: {
        tags: ['registry'],
        summary: 'Registry manifest document for one package',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Manifest' }, '404': { description: 'Not found' } },
      },
    },
    '/registry/index.json': {
      get: { tags: ['registry'], summary: 'Registry index consumed by `por install --registry`', responses: { '200': { description: 'Index' } } },
    },
    '/registry/packages/{name}/versions.json': {
      get: {
        tags: ['registry'],
        summary: 'Registry version document for one package',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Versions document' }, '404': { description: 'Not found' } },
      },
    },
    '/registry/releases/{name}/{file}': {
      get: {
        tags: ['registry'],
        summary: 'Release archive bytes for the POORIA client',
        parameters: [
          { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'file', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Archive bytes' }, '404': { description: 'Not found' } },
      },
    },
    '/discussions/categories': {
      get: { tags: ['community'], summary: 'Discussion categories', responses: { '200': { description: 'Categories' } } },
    },
    '/discussions/{id}/comments': {
      post: {
        tags: ['community'],
        summary: 'Reply to a discussion',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Created' }, '403': { description: 'Locked' } },
      },
    },
    '/comments/{id}': {
      delete: {
        tags: ['community'],
        summary: 'Delete a comment (author or moderator)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Deleted' }, '403': { description: 'Forbidden' } },
      },
    },
    '/projects/{slug}': {
      get: {
        tags: ['projects'],
        summary: 'Project detail',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Project' }, '404': { description: 'Not found' } },
      },
      patch: {
        tags: ['projects'],
        summary: 'Update your project',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated' }, '403': { description: 'Forbidden' } },
      },
      delete: {
        tags: ['projects'],
        summary: 'Delete your project',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Deleted' }, '403': { description: 'Forbidden' } },
      },
    },
    '/playground/examples/{slug}': {
      get: {
        tags: ['playground'],
        summary: 'One verified example program',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Example' }, '404': { description: 'Not found' } },
      },
    },
    '/playground/status': {
      get: { tags: ['playground'], summary: 'Sandbox availability, isolation mode and limits', responses: { '200': { description: 'Status' } } },
    },
    '/snippets/{slug}': {
      get: {
        tags: ['playground'],
        summary: 'Read a shared snippet',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Snippet' }, '404': { description: 'Not found or expired' } },
      },
    },
    '/docs/reload': {
      post: { tags: ['docs'], summary: 'Reload documentation from disk (admin)', responses: { '200': { description: 'Reloaded' }, '403': { description: 'Forbidden' } } },
    },
    '/learn/progress': {
      get: { tags: ['learn'], summary: 'Per-track progress and lesson completion', responses: { '200': { description: 'Progress' } } },
    },
    '/admin/stats': {
      get: { tags: ['admin'], summary: 'Platform counters', responses: { '200': { description: 'Counters' }, '403': { description: 'Forbidden' } } },
    },
    '/admin/users': {
      get: { tags: ['admin'], summary: 'User list with roles and status', responses: { '200': { description: 'Users' }, '403': { description: 'Forbidden' } } },
    },
    '/admin/users/{id}/status': {
      post: {
        tags: ['admin'],
        summary: 'Suspend or reinstate an account',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated' }, '403': { description: 'Forbidden' } },
      },
    },
    '/admin/reports/{id}/resolve': {
      post: {
        tags: ['admin'],
        summary: 'Resolve or dismiss a report',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Resolved' }, '404': { description: 'Not found' } },
      },
    },
    '/admin/audit': {
      get: { tags: ['admin'], summary: 'Audit log of privileged actions', responses: { '200': { description: 'Entries' } } },
    },
    '/admin/packages/{name}/feature': {
      post: {
        tags: ['admin'],
        summary: 'Feature or unfeature a package',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated' }, '403': { description: 'Forbidden' } },
      },
    },
    '/admin/projects/{slug}/status': {
      post: {
        tags: ['admin'],
        summary: 'Set a project showcase status',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated' }, '403': { description: 'Forbidden' } },
      },
    },
    '/stats': {
      get: { tags: ['meta'], summary: 'Platform counters', responses: { '200': { description: 'Counters' } } },
    },
    '/openapi.json': {
      get: { tags: ['meta'], summary: 'This document', responses: { '200': { description: 'OpenAPI document' } } },
    },
    '/auth/session': {
      get: { tags: ['auth'], summary: 'Current session, CSRF token and instance capabilities', responses: { '200': { description: 'Session' } } },
    },
    '/auth/register': {
      post: {
        tags: ['auth'],
        summary: 'Create an account',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'email', 'password'],
                properties: {
                  username: { type: 'string' },
                  email: { type: 'string' },
                  password: { type: 'string', minLength: 10 },
                  displayName: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Session created' }, '409': { description: 'Username or email taken' }, '422': { description: 'Validation failed' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['auth'],
        summary: 'Log in',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['password'],
                properties: {
                  identifier: { type: 'string' },
                  username: { type: 'string' },
                  email: { type: 'string' },
                  password: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Session created' }, '401': { description: 'Invalid credentials' }, '429': { description: 'Rate limited' } },
      },
    },
    '/auth/logout': { post: { tags: ['auth'], summary: 'Revoke the current session', responses: { '200': { description: 'Logged out' } } } },
    '/packages': {
      get: {
        tags: ['packages'],
        summary: 'List and search packages',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'keyword', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['recent', 'downloads', 'name', 'relevance'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'perPage', in: 'query', schema: { type: 'integer', default: 20, maximum: 100 } },
        ],
        responses: {
          '200': {
            description: 'Paginated packages',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: { type: 'array', items: { $ref: '#/components/schemas/PackageSummary' } },
                    pagination: { $ref: '#/components/schemas/Pagination' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/packages/{name}': {
      get: {
        tags: ['packages'],
        summary: 'Package detail with versions, README and owners',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Package detail' }, '404': { description: 'Not found' } },
      },
    },
    '/packages/{name}/versions': {
      get: {
        tags: ['packages'],
        summary: 'Version history',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Versions' } },
      },
    },
    '/packages/{name}/{version}/download': {
      get: {
        tags: ['packages'],
        summary: 'Download a .ppkg archive (integrity-checked; sha256 in x-checksum-sha256)',
        parameters: [
          { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'version', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'ZIP archive' }, '404': { description: 'Version not found' } },
      },
    },
    '/packages/publish': {
      post: {
        tags: ['packages'],
        summary: 'Publish a .ppkg archive (multipart field "archive", or application/octet-stream body)',
        security: [{ cookie: [] }, { bearer: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: { archive: { type: 'string', format: 'binary' } },
                required: ['archive'],
              },
            },
            'application/octet-stream': { schema: { type: 'string', format: 'binary' } },
          },
        },
        responses: {
          '201': { description: 'Published' },
          '400': { description: 'Invalid archive or manifest' },
          '401': { description: 'Authentication required' },
          '403': { description: 'Package owned by another account' },
          '409': { description: 'Version already published' },
          '413': { description: 'Archive too large' },
        },
      },
    },
    '/packages/{name}/versions/{version}/yank': {
      post: {
        tags: ['packages'],
        summary: 'Yank a version',
        security: [{ cookie: [] }, { bearer: [] }],
        parameters: [
          { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'version', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Yanked' }, '403': { description: 'Not a maintainer' } },
      },
    },
    '/packages/{name}/deprecate': {
      post: {
        tags: ['packages'],
        summary: 'Deprecate or un-deprecate a package',
        security: [{ cookie: [] }, { bearer: [] }],
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated' } },
      },
    },
    '/playground/run': {
      post: {
        tags: ['playground'],
        summary: 'Execute a POORIA program in the isolated sandbox',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['source'],
                properties: { source: { type: 'string', maxLength: 65536 } },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Execution result',
            content: { 'application/json': { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/RunResult' } } } } },
          },
          '429': { description: 'Rate limited' },
          '503': { description: 'Execution disabled or sandbox unavailable' },
        },
      },
    },
    '/playground/jobs/{id}': {
      get: {
        tags: ['playground'],
        summary: 'Fetch a recorded run',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Job' }, '404': { description: 'Not found' } },
      },
    },
    '/playground/examples': {
      get: { tags: ['playground'], summary: 'Example programs verified against the runtime', responses: { '200': { description: 'Examples' } } },
    },
    '/snippets': {
      get: {
        tags: ['playground'],
        summary: 'Public, unexpired playground snippets',
        responses: { '200': { description: 'Snippets' } },
      },
      post: {
        tags: ['playground'],
        summary: 'Create a shareable snippet',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['source'],
                properties: { title: { type: 'string' }, source: { type: 'string' } },
              },
            },
          },
        },
        responses: { '201': { description: 'Snippet created' } },
      },
    },
    '/discussions': {
      get: {
        tags: ['community'],
        summary: 'List discussions',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'tag', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['recent', 'active', 'unanswered', 'top'] } },
        ],
        responses: { '200': { description: 'Discussions' } },
      },
      post: {
        tags: ['community'],
        summary: 'Create a discussion',
        security: [{ cookie: [] }, { bearer: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title', 'body'],
                properties: {
                  title: { type: 'string' },
                  body: { type: 'string' },
                  category: { type: 'string' },
                  tags: { type: 'array', items: { type: 'string' } },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Created' }, '401': { description: 'Authentication required' } },
      },
    },
    '/discussions/{id}': {
      get: {
        tags: ['community'],
        summary: 'Discussion with comment tree',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Discussion' }, '404': { description: 'Not found' } },
      },
    },
    '/reactions': {
      post: {
        tags: ['community'],
        summary: 'Toggle a reaction',
        security: [{ cookie: [] }, { bearer: [] }],
        responses: { '200': { description: 'New reaction state' } },
      },
    },
    '/reports': {
      post: {
        tags: ['community'],
        summary: 'Report content (rate limited, works signed-out)',
        responses: { '201': { description: 'Report filed' } },
      },
    },
    '/projects': {
      get: { tags: ['projects'], summary: 'List projects', responses: { '200': { description: 'Projects' } } },
      post: {
        tags: ['projects'],
        summary: 'Publish a project',
        security: [{ cookie: [] }, { bearer: [] }],
        responses: { '201': { description: 'Created' } },
      },
    },
    '/learn/lessons': {
      get: { tags: ['learn'], summary: 'Learning paths and lessons with progress', responses: { '200': { description: 'Lessons' } } },
    },
    '/learn/lessons/{slug}': {
      get: {
        tags: ['learn'],
        summary: 'Lesson content, quiz and progress (solutions unlock after passing)',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Lesson' }, '404': { description: 'Not found' } },
      },
    },
    '/learn/lessons/{slug}/run': {
      post: {
        tags: ['learn'],
        summary: 'Run an exercise and receive pass/fail feedback',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Exercise feedback' } },
      },
    },
    '/learn/lessons/{slug}/quiz': {
      post: {
        tags: ['learn'],
        summary: 'Grade a lesson quiz and return explanations',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['answers'],
                properties: { answers: { type: 'array', items: { type: 'integer' } } },
              },
            },
          },
        },
        responses: { '200': { description: 'Score and explanations' }, '422': { description: 'Invalid answers' } },
      },
    },
    '/docs': {
      get: {
        tags: ['docs'],
        summary: 'Documentation navigation with the published version list',
        responses: { '200': { description: 'Pages' } },
      },
    },
    '/docs/{slug}': {
      get: {
        tags: ['docs'],
        summary: 'Rendered documentation page for a specific published version',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'version', in: 'query', required: false, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Page' }, '404': { description: 'Not found' } },
      },
    },
    '/search': {
      get: {
        tags: ['search'],
        summary: 'Global search across packages, discussions, projects, docs and lessons',
        parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string', minLength: 2 } }],
        responses: { '200': { description: 'Results' }, '422': { description: 'Query too short' } },
      },
    },
    '/users/{username}': {
      get: {
        tags: ['community'],
        summary: 'Public developer profile',
        parameters: [{ name: 'username', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Profile' }, '404': { description: 'Not found' } },
      },
    },
    '/admin/reports': {
      get: {
        tags: ['admin'],
        summary: 'Moderation queue',
        security: [{ cookie: [] }],
        responses: { '200': { description: 'Reports' }, '403': { description: 'Moderator role required' } },
      },
    },
  },
} as const;
