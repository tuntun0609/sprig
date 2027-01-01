#!/bin/sh
set -eu

sample() {
  cat <<'MARKDOWN'
---
title: 上线说明
---

# 让搜索更快

首批邀请 20 人。

* Mac 版
* Windows 版

详见[指南][doc]。

[doc]: https://example.org/guide "手册"

<!-- 待法务核对 -->

上线时间待定。
MARKDOWN
}

if [ "$#" -eq 0 ]; then
  folder=$(mktemp -d "${TMPDIR:-/tmp}/sprig-XXXXXX")
  sample > "$folder/编辑.md"
  sample > "$folder/源码.md"
  printf '%s\n' "$folder"
  exit 0
fi

expected=$(mktemp "${TMPDIR:-/tmp}/sprig-expected-XXXXXX")
trap 'rm -f "$expected"' EXIT
sample | sed 's/^# 让搜索更快$/# 再让搜索更快/' > "$expected"
result=0
for file in "$@"; do
  if diff -u "$expected" "$file"; then
    printf '通过  %s\n' "$file"
  else
    result=1
  fi
done
exit "$result"
