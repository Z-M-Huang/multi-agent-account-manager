#!/usr/bin/env bash
set -euo pipefail

[[ $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
case "$GITHUB_EVENT_NAME" in
  pull_request)
    source=${PR_HEAD:?Missing PR head}
    [[ "$source" == "$(git rev-parse HEAD^2)" ]] || {
      echo '::error::PR head differs from the event merge parent'
      exit 1
    }
    ;;
  workflow_dispatch)
    [[ "$GITHUB_REF" == refs/heads/main ]]
    source=${ADMITTED_SOURCE:-$GITHUB_SHA}
    [[ "$source" =~ ^[0-9a-f]{40}$ ]] && git rev-list --first-parent HEAD | grep -Fx "$source" >/dev/null || {
      echo '::error::Expected a verified first-parent commit on main'
      exit 1
    }
    ;;
  *) echo '::error::Unsupported build event'; exit 1 ;;
esac

git switch --detach "$source"
[[ $(git rev-parse HEAD) == "$source" ]]
echo "release event=$GITHUB_SHA source=$source workflow=$GITHUB_WORKFLOW_SHA run=$GITHUB_RUN_ID attempt=$GITHUB_RUN_ATTEMPT"
