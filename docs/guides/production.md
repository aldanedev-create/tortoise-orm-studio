---
title: Production checklist
description: Everything to verify before exposing Studio beyond localhost — HTTPS, auth, read_only, rate limiting, reverse proxies and SSH tunnels.
---

# Production checklist

Studio's defaults assume a trusted developer on localhost: it is read-only and refuses remote requests. Exposing it is an explicit choice. This page covers the two safe ways to reach it from elsewhere, then a checklist for each.

## Two safe ways to reach Studio remotely

**Option 1 — keep it on localhost and use an SSH tunnel.** This is the simplest and safest option. Studio stays bound to `127.0.0.1`, needs no `auth`, and is never reachable from the public internet. From your own machine:

```bash
ssh -L 8000:127.0.0.1:8000 user@your-server
# then on your machine open http://127.0.0.1:8000/studio/
```

The SSH client forwards your local port 8000 to the server's loopback port 8000. Studio sees the connection coming from `127.0.0.1` on the server, so the localhost rule is satisfied, and SSH adds no `x-forwarded-for` or `forwarded` header. If Studio runs inside a container, the tunnel target must be an address the SSH server can reach (for example, publish the container port to the host's loopback and forward to that). Keep `read_only=True` unless you specifically need writes.

**Option 2 — expose it through an authenticated HTTPS reverse proxy.** Use this when a team needs browser access without an SSH client. Configure `auth=` and TLS at the proxy, and keep Studio itself on loopback behind it. Do not use `allow_remote=True` as a substitute for auth — it disables the localhost rule for everyone who can reach the port.

## Behind a reverse proxy: the 403 you will hit

This is the single most common deployment surprise, so read it before wiring nginx, Caddy, Traefik or a load balancer.

> Without `auth`, any request carrying an `x-forwarded-for` or `forwarded` header is refused with **403 `forbidden`** — even if the socket address is loopback.

The reason: these headers are spoofable. When there is no auth to identify the caller, Studio treats their presence as proof the request came through a proxy and refuses it rather than trust a client-supplied address. A typical nginx `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` therefore turns a working local setup into a 403 the moment you put it behind the proxy. The fix is to configure `auth=`; Studio then authenticates the request and the localhost rule no longer applies. `allow_remote=True` also removes the check but leaves the port open to anyone who can reach it — only use it if another layer enforces access.

Two more proxy requirements:

- Adapters must pass the **real socket address** as `StudioRequest.client`, not a header value. A wrong or missing `client` can lock you out or let a spoofed header through. See [Wrapping Studio for other frameworks](other-frameworks.md).
- Preserve response headers verbatim. They carry the CSP, `nosniff` and `no-store` headers.

## Checklist

### Network and transport

- [ ] **Choose a remote-access path:** SSH tunnel (preferred for a single admin) or an authenticated HTTPS proxy. Never expose the raw port to the internet.
- [ ] **HTTPS terminates at your proxy** (or at whatever fronts Studio); the browser talks TLS end to end. Use HSTS and a valid certificate. Studio itself serves plain HTTP on loopback — fine because the tunnel or proxy provides confidentiality.
- [ ] **`auth=` is configured** if a proxy or any non-loopback client can reach Studio. Do not rely on localhost-only in that case.
- [ ] **Reverse-proxy headers are handled:** with `auth` set, `x-forwarded-for`/`forwarded` no longer cause a 403; adapters still pass the real `client` and forward headers unmodified.
- [ ] **`allow_remote=True` is not used** unless another layer enforces access and you accept the risk.

### Access control

- [ ] **Start `read_only=True`.** Enable writes only when needed, with field-level permissions for sensitive columns.
- [ ] **`cursor_secret` is unique and private.** The default `tortoise-orm-studio` is public; set a random value so signed pagination cursors cannot be forged.
- [ ] **A rate limiter is set.** `rate_limiter` defaults to `None` (no limit). For a single-process deploy, the in-repo helper works:

      ```python
      from tortoise_orm_studio import Studio
      from tortoise_orm_studio.core.ratelimit import InMemoryRateLimiter

      studio = Studio(auth=..., rate_limiter=InMemoryRateLimiter(limit=120, window=60))
      ```

      `InMemoryRateLimiter` lives in `core/ratelimit.py` and is **not** part of the frozen public API (see [Stability policy](../reference/stability.md)); import it from that submodule at your own risk, or pass any object with `check(key) -> None` that raises a 429 `StudioError`. It is per-process and in-memory, so it does not share state across workers and resets on restart. For multi-worker deploys, supply a limiter backed by shared storage.
- [ ] **Sensitive fields are excluded** from models (`exclude=["password_hash"]`) and/or hidden by `permissions`.
- [ ] **Row scope is set** if users should see only their own data.

### Operational limits and observability

- [ ] **Limits are reviewed** — `max_page_size`, `max_bulk`, `max_batch`, `max_export_rows`. Note that the list route runs an exact `COUNT` on every page.
- [ ] **Audit hook** enabled if you need a change trail; set `state["user"]` in your auth hook for actor names (the built-in `basic_auth` and `bearer_token` do not set it).
- [ ] **Plugins are trusted code.** A plugin route bypasses `read_only` if it declares a write method.
- [ ] **AI hook** (if enabled) receives no row data and holds no secrets in its prompt.

See [Security model](../reference/security.md) for the threat model and [Troubleshooting](../project/troubleshooting.md) for the exact error codes.
