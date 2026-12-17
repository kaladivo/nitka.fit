#!/usr/bin/env bash
set -euo pipefail

host=${1:?Usage: ops/deploy.sh root@host}
revision=$(git rev-parse --verify HEAD)
git cat-file -e "$revision:mcp/server.ts"
echo "Deploying $revision to $host"

git archive --format=tar.gz "$revision" -- mcp/ sync/ shared/ protocol/v1/schemas/ |
  ssh "$host" '
    set -eu
    cd /opt/nitka
    exec 9>deploy.lock
    flock -n 9 || { echo "Deployment already running" >&2; exit 1; }

    release=$(mktemp -d releases/build.XXXXXXXX)
    trap "rm -rf -- $release" EXIT
    tar -xzf - -C "$release"
    for package in shared sync mcp; do
      (cd "$release/$package" && bun install --frozen-lockfile --production --ignore-scripts)
    done
    chmod 755 "$release"

    activate() {
      ln -sfn "$1" next || return 1
      mv -Tf next current || return 1
      systemctl restart nitka-mcp || return 1
      curl -fs --retry 10 --retry-connrefused --retry-delay 1 \
        --max-time 3 -o /dev/null http://127.0.0.1:8787/health
    }

    previous=$(readlink current || true)
    trap - EXIT
    if activate "$release"; then
      systemctl enable nitka-mcp
      for dir in releases/build.*; do
        if [ "$dir" != "$release" ] && [ "$dir" != "$previous" ]; then
          rm -rf -- "$dir"
        fi
      done
    else
      echo "Startup failed, restoring previous release" >&2
      if [ -n "$previous" ]; then
        activate "$previous"
      else
        systemctl stop nitka-mcp
        rm current
      fi
      rm -rf -- "$release"
      exit 1
    fi
  '

curl -fsS --max-time 10 -o /dev/null https://mcp.nitka.fit/health
echo "MCP is online"
