#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
[ "$#" -eq 1 ] || { echo "Usage: $0 site|tracker" >&2; exit 1; }
case "$1" in
  site) project=nitka-protocol ;;
  tracker) project=nitka-tracker ;;
  *) echo "Unknown web target: $1" >&2; exit 1 ;;
esac
bun install --frozen-lockfile
bun run --cwd shared generate
bun run --cwd "$1" build
output=$(mktemp -d)
trap 'rm -rf "$output"' EXIT
cp -R "$1/dist/." "$output/"
cp "$1/vercel.json" "$output/"
cd "$output"
vercel link --yes --project "$project"
vercel deploy --prod --yes
