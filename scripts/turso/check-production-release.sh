#!/usr/bin/env bash
set -euo pipefail

main_sha=$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq '.object.sha')
if [[ -z "$main_sha" || "$GITHUB_SHA" != "$main_sha" ]]; then
  echo "::error::This release is no longer at the tip of main. Start a new Production release run from main."
  exit 1
fi
