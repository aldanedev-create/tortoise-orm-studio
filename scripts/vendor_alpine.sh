#!/usr/bin/env sh
# Re-vendor the Alpine.js CSP build (no CDN at runtime). Usage: scripts/vendor_alpine.sh 3.17.5
set -e
VER="${1:-3.17.5}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
cd "$TMP"
npm pack "@alpinejs/csp@$VER" >/dev/null
tar xzf "alpinejs-csp-$VER.tgz"
cp package/dist/cdn.min.js "$ROOT/src/tortoise_orm_studio/static/alpine.min.js"
echo "Vendored Alpine CSP $VER ($(wc -c < "$ROOT/src/tortoise_orm_studio/static/alpine.min.js") bytes)"
