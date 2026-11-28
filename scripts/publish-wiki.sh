#!/usr/bin/env bash
# Publishes docs/wiki/ (plus the screenshots it uses) to the GitHub wiki.
#
# One-time setup: on GitHub, open the repository's Wiki tab and create any
# first page (GitHub only creates the wiki's git repository after that).
# Then run from the repository root, signed in to GitHub with git:
#   scripts/publish-wiki.sh            # publish
#   scripts/publish-wiki.sh --dry-run  # show what would change, push nothing
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
origin="$(git -C "$root" remote get-url origin)"
wiki_url="${WIKI_URL:-${origin%.git}.wiki.git}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

echo "Cloning the wiki (${wiki_url%%://*}://…/$(basename "$wiki_url"))"
git clone --quiet "$wiki_url" "$work/wiki"

# Replace the wiki's pages with docs/wiki (pages removed there are removed here too).
find "$work/wiki" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp "$root"/docs/wiki/*.md "$work/wiki/"
mkdir -p "$work/wiki/images"
cp "$root"/docs/assets/screenshots/*.png "$work/wiki/images/"

cd "$work/wiki"
git add -A
if git diff --cached --quiet; then
  echo "The wiki is already up to date."
  exit 0
fi
git diff --cached --stat
if [[ "${1:-}" == "--dry-run" ]]; then
  echo "(dry run: nothing pushed)"
  exit 0
fi
git commit --quiet -m "Update wiki from docs/wiki ($(git -C "$root" rev-parse --short HEAD))"
git push --quiet
echo "Published: ${origin%.git}/wiki"
