#!/bin/sh
# The Excalidraw canvas in a Rex pane: its MCP server, for Claude Code. The same server opens the Herdr canvas in Herdr.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
command -v rex >/dev/null 2>&1 || { echo "Rex is not installed: https://www.superlogical.com/rex" >&2; exit 1; }
command -v claude >/dev/null 2>&1 || { echo "Claude Code is not installed: https://claude.com/claude-code" >&2; exit 1; }
claude mcp remove -s user excalidraw >/dev/null 2>&1 || true
claude mcp add -s user excalidraw -- node "$here/excalidraw/server.mjs" >/dev/null
echo "  mcp excalidraw -> $here/excalidraw/server.mjs"
