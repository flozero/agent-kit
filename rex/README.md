# Rex

## Canvas

The Excalidraw MCP of the [Herdr mod](../herdr/mods/excalidraw/README.md), in a Rex pane: the agent draws, you see it live, and your comments on a shape go to the agent.

```sh
claude mcp add -s user excalidraw -- node "$PWD/herdr/mods/excalidraw/mcp/server.mjs"
```

Run it from the root of this repository: the copy that Herdr installs doesn't have the pane. The same server opens the Herdr canvas in Herdr.

Click a shape, or press `Tab` to go through them, type, and press `Enter`. `Esc` goes back to the whole drawing, and `Ctrl+C` closes the pane. You can't draw in it.

It needs `node`, `rsvg-convert` (librsvg) and a terminal with Kitty images.
