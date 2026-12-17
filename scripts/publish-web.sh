#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  site) project=nitka-protocol; dependencies=shared ;;
  tracker) project=nitka-tracker; dependencies=sync ;;
  *) echo "Usage: $0 site|tracker" >&2; exit 1 ;;
esac
(cd "$dependencies" && bun install --frozen-lockfile)
if [ "$1" = tracker ]; then
  (cd sync && bun run build)
else
  (cd shared && bun run generate)
fi
(cd "$1" && bun install --frozen-lockfile && bun run build)
output=$(mktemp -d)
trap 'rm -rf "$output"' EXIT
cp -R "$1/dist/." "$output/"
cp "$1/vercel.json" "$output/"
cd "$output"
vercel link --yes --project "$project"
vercel deploy --prod --yes
