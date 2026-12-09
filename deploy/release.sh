#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
root=$PWD
action=${1:-status}
version=${2:-}
host=${PV_SSH_HOST:-Huawei-Cloud}
target=${PV_TARGET_IP:-110.41.4.56}
key=${PV_SSH_KEY:-"$HOME/.ssh/projectvista_huawei_publish"}
[[ $host =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || exit 2
[[ $(ssh -G "$host" 2>/dev/null | awk '$1=="hostname"{print $2}') == "$target" ]] || { echo "Unexpected SSH destination" >&2; exit 2; }
remote() {
  ssh -S none -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes \
    -o ConnectTimeout=8 -i "$key" -l projectvista-publish "$host" "$@"
}
case $action in
  status|verify) [[ $# -le 1 ]]; remote "$action"; exit;;
  stage|activate|rollback) [[ $# == 2 && $version =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$ ]] || exit 2;;
  *) echo 'Usage: deploy/release.sh status|verify|stage VERSION|activate VERSION|rollback VERSION' >&2; exit 2;;
esac
remote status
if [[ $action == stage ]]; then
  source ./dev-env.sh
  pnpm --dir frontend typecheck
  PROJECTVISTA_DATA_MODE=real pnpm --dir frontend build
  MAVEN_USER_HOME="$root/.tools/maven-wrapper" backend/mvnw -B -f backend/pom.xml \
    -Dmaven.repo.local="$root/.tools/maven-repository" package
  jar=backend/target/projectvista-0.3.0.jar
  unzip -tq "$jar" >/dev/null
  mkdir -p .tools/deploy
  tmp=$(mktemp -d "$root/.tools/deploy/.stage.XXXXXX")
  trap 'rm -rf -- "$tmp"' EXIT
  mkdir "$tmp/backend" "$tmp/web"
  cp "$jar" "$tmp/backend/projectvista.jar"
  cp -R frontend/dist/. "$tmp/web/"
  archive="$root/.tools/deploy/$version-full.tar.gz"
  [[ ! -e $archive ]] || { echo "Artifact already exists: $archive" >&2; exit 1; }
  COPYFILE_DISABLE=1 tar --format ustar -czf "$tmp/bundle.tar.gz" -C "$tmp" backend web
  mv "$tmp/bundle.tar.gz" "$archive"
  digest=$(shasum -a 256 "$archive" | awk '{print $1}')
  printf 'SHA-256 %s\n' "$digest"
  remote upload "$version" "$digest" < "$archive"
  remote stage full "$version" "$digest"
else
  remote "$action" full "$version"
  remote verify
fi
