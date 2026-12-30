#!/bin/sh
set -eu
. "$(dirname "$0")/lib/common.sh"
# It was gitlab-review: its config and what you had seen or written move to the new name.
old="$dest/mods/gitlab-review" new="$dest/mods/review"
if [ -d "$old" ] && [ ! -d "$new" ]; then
  mkdir -p "$new"
  for f in config.json .cache; do [ ! -e "$old/$f" ] || cp -Rp "$old/$f" "$new/$f"; done
fi
drop_keys global "cmd-shift-g mod.open:gitlab-review-open" "ctrl-alt-g mod.open:gitlab-review-open" "cmd-g mod.open:gitlab-review-current" "ctrl-shift-g mod.open:gitlab-review-current"
drop_keys mod:gitlab-review "alt-enter gitlab-review.ask" "cmd-r gitlab-review.refresh" "ctrl-r gitlab-review.refresh"
rm -f "$dest/herdr-mods/keys/gitlab-review.json" "$dest/herdr-mods/keys/gitlab-review.linux.json"
install_group review "review review-open review-current" "$@"
# The patched status bar opens it by name, and so does the patch the patcher puts back after a Herdr update.
for f in "$dest/mods/my-workspace-status/main.js" "$dest/mods/patcher/patches/statusbar.patch" "$dest"/mods/patcher/patches/*/statusbar.patch; do
  if [ -f "$f" ] && grep -q '"gitlab-review"' "$f"; then
    sed 's/"gitlab-review"/"review"/g' "$f" > "$f.new" && cat "$f.new" > "$f" && rm "$f.new"
    echo "  $(basename "$(dirname "$f")")/$(basename "$f"): opens review"
  fi
done
for m in gitlab-review gitlab-review-open gitlab-review-current; do
  if [ -d "$dest/mods/$m" ]; then rm -rf "$dest/mods/$m"; echo "  mod $m removed (now review)"; fi
done
# The code mod (Herdr's editor, which needed the Herdr fork) is gone: VS Code or Zed open the files now.
drop_keys global "cmd-e mod.open:code-pane" "ctrl-alt-c mod.open:code-pane" "cmd-shift-e mod.open:code-open" "ctrl-alt-shift-c mod.open:code-open"
drop_keys terminal "cmd-shift-e mod.open:code-open" "ctrl-alt-shift-c mod.open:code-open"
for m in code code-open code-pane; do
  if [ -d "$dest/mods/$m" ]; then rm -rf "$dest/mods/$m"; echo "  mod $m removed"; fi
done
rm -f "$dest/herdr-mods/keys/code.json" "$dest/herdr-mods/keys/code.linux.json"
