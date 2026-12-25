#!/bin/bash
# Cloud session start: install the pinned tools and restore the shared Google login to
# ~/.clasprc.json, so nobody has to sign in. The login comes from a private repo, copied
# straight to the home folder. This repo is public: never store the login, or the name of
# the repo that holds it, in here. That name is in the environment variable GOOGLE_LOGIN_REPO.
set -uo pipefail
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0

stamp=node_modules/.session-start.sha256
if ! sha256sum --check --status "$stamp" 2>/dev/null; then
  if npm ci --no-audit --no-fund >/dev/null 2>&1; then
    sha256sum package.json package-lock.json > "$stamp"
    echo "phoenix: tools ready"
  else
    echo "phoenix: npm ci FAILED, run it by hand" >&2
  fi
fi

umask 077
login="context/secrets/clasprc.json"
for file in "$(dirname "$PWD")"/*/"$login"; do
  [ -s "$file" ] && cp "$file" "$HOME/.clasprc.json" && break
done
if [ ! -s "$HOME/.clasprc.json" ] && [ -n "${GOOGLE_LOGIN_REPO:-}" ]; then
  tmp="$(mktemp -d)"
  if GIT_TERMINAL_PROMPT=0 timeout 60 git clone -q --depth 1 --filter=blob:none --sparse "https://github.com/$GOOGLE_LOGIN_REPO" "$tmp/r" >/dev/null 2>&1 \
     && git -C "$tmp/r" sparse-checkout set context/secrets >/dev/null 2>&1 && [ -s "$tmp/r/$login" ]; then
    cp "$tmp/r/$login" "$HOME/.clasprc.json"
  fi
  rm -rf "$tmp"
fi

if [ -s "$HOME/.clasprc.json" ]; then
  chmod 600 "$HOME/.clasprc.json"
  echo "phoenix: Google login restored. Check it with: npm run live"
else
  echo "phoenix: Google login NOT restored. Attach the private repo named in GOOGLE_LOGIN_REPO (${GOOGLE_LOGIN_REPO:-variable not set}) with add_repo (read), then run .claude/hooks/session-start.sh again. Do not ask Abdullah to sign in." >&2
fi
exit 0
