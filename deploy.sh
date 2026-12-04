#!/usr/bin/env bash
# Publishes the built site (app/dist, including the data tiles) to GitHub Pages.
# The tiles are generated, not committed to this repo, so the gh-pages branch
# is rebuilt from scratch each time rather than tracked as history.
#
#   ./deploy.sh https://github.com/<user>/<repo>.git
set -euo pipefail
remote="${1:?usage: ./deploy.sh <git remote url>}"

(cd app && npm run build)
cd app/dist
touch .nojekyll
echo "* -text" > .gitattributes   # tiles are binary; never let git rewrite line endings
rm -rf .git
git init -q -b gh-pages
git config core.autocrlf false
git add -A
git commit -q -m "Deploy Pinpoint"
git push -f "$remote" gh-pages
rm -rf .git
