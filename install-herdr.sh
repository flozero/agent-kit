#!/bin/sh
# The mods for the Herdr app, and their keys. One group alone: ./herdr/install-<group>.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
command -v herdr-app >/dev/null 2>&1 || ls -d /Applications/Herdr*.app >/dev/null 2>&1 || {
  echo "Herdr is not installed: https://herdr.dev" >&2
  exit 1
}
for script in "$here"/herdr/install-*.sh; do "$script"; done
