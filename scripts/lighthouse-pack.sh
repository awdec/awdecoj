#!/usr/bin/env bash
# 仅本地构建，禁止把当前工作树中的凭据带入构建上下文。
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
rev=${1:-v1.0.6}
[[ $# -le 1 && ($rev == v1.1.0 || $rev == v1.0.6 || $rev =~ ^[[:xdigit:]]{7,40}$) ]] ||
  { echo '用法: bash scripts/lighthouse-pack.sh [v1.1.0 或 v1.0.6 系列提交]' >&2; exit 2; }
commit=$(git rev-parse --verify "$rev^{commit}")
git merge-base --is-ancestor v1.0.6 "$commit"
if [[ $rev == v1.1.0 ]]; then
  [[ $commit == c6b3635c28225e864f33c4967ebc79d698ab198f ]] || exit 1
else
  git diff --quiet v1.0.6 "$commit" -- infra db/migrations internal/version go.mod apps/web/package.json ||
  { echo '此脚本只适用于 v1.0.6 同版本构建' >&2; exit 1; }
fi
engine=(docker)
if ! docker info >/dev/null 2>&1; then
  engine=(sudo -n docker)
  "${engine[@]}" info >/dev/null || { echo '请在管理电脑先运行 sudo -v，再重试' >&2; exit 1; }
fi
"${engine[@]}" buildx version
echo "REVISION=$commit"
cache=${XDG_CACHE_HOME:-$HOME/.cache}/myoj/lighthouse
mkdir -p "$cache"
work=$(mktemp -d "$cache/.building.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
src=$work/src
dest=$work/bundle
mkdir "$src" "$dest"
git archive "$commit" | tar -xf - -C "$src"
printf '%s\n' "$commit" > "$dest/REVISION"
runtime=(criyle/go-judge:v1.14.1 postgres:18-alpine redis:7-alpine)
for image in "${runtime[@]}"; do
  if [[ $("${engine[@]}" image inspect --format '{{.Os}}/{{.Architecture}}' "$image" 2>/dev/null || true) == linux/amd64 ]]; then
    echo "CACHED $image"
    continue
  fi
  echo "PULL $image"
  if ! timeout -k 5s 240s "${engine[@]}" pull --platform linux/amd64 "$image"; then
    echo "PULL_FAILED $image（请检查 Docker 引擎的代理与网络）" >&2
    exit 1
  fi
done
echo RUNTIME_IMAGES_OK
build() {
  local name=$1 file=$2 context=$3
  shift 3
  local tags=(-t "$name")
  for tag in "$@"; do tags+=(-t "$tag"); done
  echo "BUILD $name"
  "${engine[@]}" buildx build --platform linux/amd64 --load --progress=plain \
    --label "org.opencontainers.image.revision=$commit" "${tags[@]}" -f "$src/$file" "$context" ||
    { echo "BUILD_FAILED $name" >&2; return 1; }
}
suffix=${commit:0:12}
api=myoj-api:$suffix
web=myoj-web:$suffix
worker=myoj-worker:$suffix
rootfs=myoj-rootfs:$suffix
build "$api" infra/Dockerfile.api "$src"
build "$worker" infra/Dockerfile.worker "$src"
build "$web" infra/Dockerfile.web "$src"
build "$rootfs" infra/judge/Dockerfile.judge-rootfs "$src/infra/judge"
cd "$dest"
# 显式指定版本化本地标签，迁移与 API 共用同一镜像。
printf 'services:\n  api:\n    image: %s\n  migrate:\n    image: %s\n  web:\n    image: %s\n' "$api" "$api" "$web" > app.images.yaml
printf 'services:\n  judge-worker:\n    image: %s\n  judge-rootfs-init:\n    image: %s\n' "$worker" "$rootfs" > judge.images.yaml
"${engine[@]}" image save "$api" "$web" postgres:18-alpine redis:7-alpine | gzip -1 > app.tar.gz
"${engine[@]}" image save "$worker" "$rootfs" criyle/go-judge:v1.14.1 | gzip -1 > judge.tar.gz
tar -C "$src" -czf infra.tar.gz infra
sha256sum REVISION *.tar.gz *.images.yaml > SHA256SUMS
sha256sum -c SHA256SUMS
out=$cache/$suffix-${work##*.}
mv -T "$dest" "$out"
echo "PACK_OK $out"
