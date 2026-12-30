# Rex

## Canvas

The Excalidraw MCP of the [Herdr mod](../herdr/mods/excalidraw/README.md), in a Rex pane: the agent draws, you see it live, and your comments on a shape go to the agent.

From the root of this repository:

```sh
./install-rex.sh
```

It adds the MCP server to Claude Code, from this folder: run it again if you move it. In Herdr, the same server opens the Herdr canvas.

Click a shape, or press `Tab` to go through them, type, and press `Enter`. `Esc` goes back to the whole drawing, and `Ctrl+C` closes the pane. You can't draw in it.

It needs `node`, `rsvg-convert` (librsvg) and a terminal with Kitty images.
