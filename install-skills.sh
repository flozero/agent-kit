#!/bin/sh
# The general part, for any terminal: the skills, the compaction hooks, the status line and florent.md, into ~/.claude.
# Skills of this repo that it no longer ships (sdlc-*, workflow-*) are moved to ~/.claude/skills-before; --undo brings
# them back and removes the current ones.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
command -v claude >/dev/null 2>&1 || { echo "Claude Code is not installed: https://claude.com/claude-code" >&2; exit 1; }
claude="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
skills="$claude/skills"
old="$claude/skills-before"
mark=.installed

sum() { (cd "$1" && find . -type f ! -name "$mark" -exec cksum {} + | sort | cksum); }
# Ours, and as we installed it.
untouched() { [ -f "$1/$mark" ] && [ "$(sum "$1")" = "$(cat "$1/$mark")" ]; }

install_skills() {
  mkdir -p "$skills"
  for src in "$here"/skills/*/; do
    name=$(basename "$src") dir="$skills/$(basename "$src")"
    if [ -e "$dir" ] && ! untouched "$dir"; then echo "  skill $name kept: $dir is yours, or you edited it"; continue; fi
    rm -rf "$dir"
    cp -R "$src" "$dir"
    sum "$dir" > "$dir/$mark"
    echo "  skill $name"
  done
}

# .herdr-mods is what this repo left in the skills it installed before.
put_old_away() {
  for dir in "$skills"/*/; do
    dir=${dir%/} name=$(basename "$dir")
    [ -f "$dir/.herdr-mods" ] && [ ! -L "$dir" ] || continue
    [ ! -e "$old/$name" ] || { echo "  skill $name left: $old/$name is already there"; continue; }
    mkdir -p "$old"
    mv "$dir" "$old/$name"
    echo "  skill $name -> $old"
  done
}

install_rest() {
  mkdir -p "$claude/hooks"
  cp "$here"/hooks/*.sh "$claude/hooks/"
  cp "$here/statusline/statusline.sh" "$claude/statusline.sh"
  # A link, so a Learned line lands in this repo.
  ln -sfn "$here/florent/florent.md" "$claude/florent.md"
  grep -qxF '@~/.claude/florent.md' "$claude/CLAUDE.md" 2>/dev/null || echo '@~/.claude/florent.md' >> "$claude/CLAUDE.md"
  echo "  hooks, statusline.sh, florent.md"
}

undo() {
  for src in "$here"/skills/*/; do
    dir="$skills/$(basename "$src")"
    if untouched "$dir"; then rm -rf "$dir"; elif [ -f "$dir/$mark" ]; then echo "  $dir kept: you edited it"; fi
  done
  for dir in "$old"/*/; do
    [ -d "$dir" ] || continue
    dir=${dir%/} name=$(basename "$dir")
    [ ! -e "$skills/$name" ] || { echo "  $name left in $old: there is one in $skills"; continue; }
    mv "$dir" "$skills/$name"
    echo "  skill $name is back"
  done
}

case "${1:-}" in
  "") put_old_away; install_skills; install_rest ;;
  --undo) undo ;;
  *) echo "usage: $0 [--undo]" >&2; exit 2 ;;
esac
