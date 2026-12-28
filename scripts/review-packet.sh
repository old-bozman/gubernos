#!/bin/bash
# What a blind reviewer gets (.claude/skills/blind-review): the change and the code before and after it, with no .git, so
# no commit messages, branch names or authors. Run once per repo when a change spans several; the task goes in OUT/task.md.
#   scripts/review-packet.sh OUT REPO_DIR BASE HEAD        e.g. /tmp/review . origin/dev HEAD
# BASE is the branch the change goes into: the diff starts where the change left it, like a pull request's.
set -euo pipefail
[[ $# == 4 ]] || { sed -n '4,5p' "$0" >&2; exit 1; }
repo="$(git -C "$2" rev-parse --show-toplevel)"
out="$1/$(basename "$repo")"
[[ ! -e "$out" ]] || { echo "error: $out exists: a new review gets a new folder" >&2; exit 1; }
head="$(git -C "$repo" rev-parse --verify "$4^{commit}")"
base="$(git -C "$repo" merge-base "$3" "$head")"
! git -C "$repo" diff --quiet "$base" "$head" || { echo "error: nothing to review between $3 and $4" >&2; exit 1; }
[[ "$4" != HEAD || -z "$(git -C "$repo" status --porcelain)" ]] || { echo "error: uncommitted changes in $repo: commit them first, the review is of a commit" >&2; exit 1; }
mkdir -p "$out/before" "$out/after"
git -C "$repo" archive "$base" | tar -x -C "$out/before"
git -C "$repo" archive "$head" | tar -x -C "$out/after"
git -C "$repo" diff --no-ext-diff --no-color -M "$base" "$head" > "$out/change.diff"
echo "$out: $(git -C "$repo" diff --shortstat "$base" "$head")"
echo "head $head"
