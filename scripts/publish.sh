#!/usr/bin/env bash
# 把文件加到 GitHub Release；已经发布过的同名文件不覆盖。用法：publish.sh v1.2.3 文件...
set -euo pipefail
tag="$1"; shift
if ! gh release view "$tag" >/dev/null 2>&1; then
  gh release create "$tag" --target "$GITHUB_SHA" --title "横道图 ${tag#v}" --notes-file .github/release-notes.md "$@"
  exit 0
fi
have="$(gh release view "$tag" --json assets --jq '.assets[].name')"
for f in "$@"; do
  if grep -Fxq "$(basename "$f")" <<<"$have"; then echo "已有，不覆盖：$(basename "$f")"; else gh release upload "$tag" "$f"; fi
done
