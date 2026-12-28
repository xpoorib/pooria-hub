---
title: Web framework
slug: framework
group: Platform
order: 12
summary: Web routing, middleware and static files — the HTTP server written in POORIA.
---

## A server in 12 lines

```pooria no-run
use Web.

let app be Web.app().

Web.get(app, "/hello/:name", function(req as Request) as Map[Any, Any]
  return Web.json(200, {"hello": req.params["name"]}).
end).

# Serving binds a socket and blocks, so this page's samples are compile-checked
# rather than executed by `npm run verify:content`.
# Web.serve(app, "127.0.0.1", 8080).
```

`Web.serve` blocks; the port is printed when you pass `0`.

## Requests

`req.method`, `req.path`, `req.query` (`Map[Text, Text]`), `req.params`
(`:name` captures), `req.headers` (lower-cased keys) and `req.body`.

## Responses

| helper | result |
|---|---|
| `Web.text(s)` | `text/plain; charset=utf-8` |
| `Web.html(s)` | `text/html` |
| `Web.json(status, value)` | `application/json` |
| `Web.redirect(location)` | 302 with `Location` |
| `Web.response(status, body)` | low-level constructor |
| `Web.add_header(resp, name, value)` | copy with an extra header |
| `Web.not_found()` / `Web.bad_request(msg)` / `Web.internal_error(msg)` | error helpers |

## Middleware

```pooria no-run
use Web.
use Conversion.

let app be Web.app().

Web.get(app, "/", function(req as Request) as Map[Any, Any]
  return Web.text("hello").
end).

Web.middleware(app, function(req as Request, next as Func) as Map[Any, Any]
  let resp be Conversion.expect_map(next(req)).
  return Web.add_header(resp, "x-powered-by", "POORIA").
end).
```

Middleware runs outermost-first; call `next(req)` to continue.

## Routing rules

Registration order wins: an earlier route shadows a later one. An exact method
match beats a path-only match, and a path match with the wrong method returns
`405` with an `Allow` header. Unknown paths fall through to `Web.mount_static`
(if mounted) and then a plain 404.

## Honest scope

No TLS, no HTTP/2, no keep-alive tuning, no authentication layer, single-threaded
accept loop. It is a development-grade server — which is why POORIA Hub's own API
is a documented TypeScript compatibility layer instead of a `Web.pooria` service.
