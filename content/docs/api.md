---
title: REST API layer
slug: api
group: Platform
order: 14
summary: JSON envelopes, validation helpers and error mapping from the API module.
---

## Envelopes

```pooria
use API.
use Web.

let app be Web.app().

Web.get(app, "/health", function(req as Request) as Map[Any, Any]
  return API.ok({"status": "ok"}).
end).

Web.post(app, "/items", function(req as Request) as Map[Any, Any]
  let body be API.body_object(req).
  let missing be API.missing_fields(body, ["name"]).
  if len(missing) > 0 then
    return API.bad_request("name is required").
  end
  return API.created(body).
end).
```

| helper | status |
|---|---|
| `API.ok(value)` | 200 |
| `API.created(value)` | 201 |
| `API.no_content()` | 204 |
| `API.bad_request(msg)` | 400 |
| `API.unauthorized(msg)` | 401 |
| `API.forbidden(msg)` | 403 |
| `API.not_found(msg)` | 404 |
| `API.conflict(msg)` | 409 |
| `API.server_error(msg)` | 500 |

Request helpers: `body_json(req)`, `body_object(req)`, `body_array(req)`,
`path_param(req, name)`, `query_int(req, name, fallback)`, `missing_fields(obj,
fields)`, `API.require(cond, msg)`.

## This hub's API

The platform API is versioned at `/api/v1`, documented with OpenAPI at
`/api/v1/openapi.json`, and returns `{ "data": ... }` on success and
`{ "error": { "code", "message" } , "requestId" }` on failure. See the
[REST reference](/docs/hub-api).
