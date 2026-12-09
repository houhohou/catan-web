#!/usr/bin/env bash
set -Eeuo pipefail

APP=/opt/catan-web
APP_USER=ec2-user
SERVICE=catan
DEPLOY_KEY=/home/ec2-user/.ssh/catan_deploy
GITHUB_REMOTE=git@github.com:houhohou/catan-web.git
UPDATED=0
OLD_COMMIT=

as_app() {
  runuser -u "$APP_USER" -- "$@"
}

rollback() {
  code=$?
  if [[ "$UPDATED" == 1 && -n "$OLD_COMMIT" ]]; then
    echo "Deployment failed. Rolling back to $OLD_COMMIT"
    as_app git -C "$APP" reset --hard "$OLD_COMMIT"
    systemctl restart "$SERVICE"
  fi
  exit "$code"
}
trap rollback ERR

[[ -d "$APP/.git" ]] || { echo "Missing repository: $APP" >&2; exit 1; }
[[ -f "$DEPLOY_KEY" ]] || { echo "Missing GitHub deploy key: $DEPLOY_KEY" >&2; exit 1; }
[[ "$(as_app git -C "$APP" branch --show-current)" == main ]] || {
  echo "The EC2 checkout must remain on main." >&2
  exit 1
}
[[ -z "$(as_app git -C "$APP" status --porcelain)" ]] || {
  echo "The EC2 checkout has local changes. Deployment stopped." >&2
  exit 1
}

OLD_COMMIT="$(as_app git -C "$APP" rev-parse HEAD)"
as_app git -C "$APP" config core.sshCommand "ssh -i $DEPLOY_KEY -o IdentitiesOnly=yes"
as_app git -C "$APP" remote set-url origin "$GITHUB_REMOTE"
as_app git -C "$APP" fetch --prune origin main
as_app git -C "$APP" merge --ff-only origin/main
UPDATED=1

as_app sh -c "cd '$APP' && /usr/bin/npm-24 test"
systemctl restart "$SERVICE"

for _ in {1..20}; do
  if curl --fail --silent --show-error --head http://127.0.0.1:3000/ >/dev/null; then
    NEW_COMMIT="$(as_app git -C "$APP" rev-parse HEAD)"
    echo "Deployment succeeded: $OLD_COMMIT -> $NEW_COMMIT"
    UPDATED=0
    trap - ERR
    exit 0
  fi
  sleep 1
done

echo "Health check failed." >&2
exit 1
