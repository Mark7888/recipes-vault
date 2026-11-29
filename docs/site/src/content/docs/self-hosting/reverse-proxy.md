---
title: Behind a reverse proxy
description: TLS, the real client IP for rate limits, and the public address for link previews.
---

RecipeVault speaks plain HTTP on port 3000 and expects a reverse proxy in front of it for TLS.
Two things need the proxy's help.

## The real client IP

The API is rate limited per client IP: 300 requests a minute overall, and 10 failed sign-in,
registration or password-reset attempts per 15 minutes. Behind a proxy every request seems to come
from the proxy, so one person's typos would lock out everyone. Tell the app to trust the proxy and
read the real IP from `X-Forwarded-For`:

```sh
TRUST_PROXY=1
```

`1` trusts one hop — a single nginx or Caddy in front of the container. Use a larger number for a
chain (e.g. Cloudflare in front of nginx is `2`), or a comma-separated list of proxy IPs or subnets.
Leave it unset when nothing sits in front of the app: trusting a proxy that isn't there lets
clients fake their IP.

## The public address

[Link previews](/recipes-vault/guides/sharing/#link-previews) need absolute URLs, so the app has to
know its own address. It reads it from the `Host` and `X-Forwarded-Proto` headers. If your proxy
doesn't send them, pin it:

```sh
PUBLIC_BASE_URL=https://recipes.example.com
```

## Examples

**Caddy** sends the headers by itself:

```
recipes.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

**nginx**:

```nginx
server {
    listen 443 ssl;
    server_name recipes.example.com;
    # ssl_certificate …

    client_max_body_size 12m;   # photos up to 8 MB, JSON up to 10 MB

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 90s;     # AI replies can take up to AI_TIMEOUT_MS
    }
}
```

If you put a CDN such as Cloudflare in front, keep it from caching `sw.js`, `index.html` and
`manifest.webmanifest` — the app sends `Cache-Control: no-cache` for them so updates reach installed
apps.
