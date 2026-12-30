import test from "node:test";
import assert from "node:assert/strict";
import { draw } from "../../herdr/mods/excalidraw/mcp/scene.mjs";
import { boundsOf, comment, fit, readInput, shapeAt } from "../excalidraw/view.mjs";

const { elements } = draw([], [
  { type: "rectangle", id: "zone", x: 0, y: 0, width: 600, height: 300 },
  { type: "rectangle", id: "api", x: 40, y: 40, width: 160, height: 80, text: "API" },
  { type: "rectangle", id: "db", x: 700, y: 40, width: 160, height: 80 },
  { type: "arrow", id: "link", from: "zone", to: "db" },
]);

test("the drawing is centered and fills the pane, up to twice its size", () => {
  assert.deepEqual(fit({ x: 0, y: 0, width: 400, height: 100 }, { width: 200, height: 200 }), { x: 0, y: -150, width: 400, height: 400, scale: 0.5 });
  assert.equal(fit({ x: 0, y: 0, width: 10, height: 10 }, { width: 200, height: 200 }).scale, 2);
});

test("a click takes the innermost shape, an arrow when it is near, or nothing", () => {
  assert.equal(shapeAt(elements, 100, 80), "api");
  assert.equal(shapeAt(elements, 400, 200), "zone");
  const arrow = elements.find((e) => e.id === "link");
  assert.equal(shapeAt(elements, arrow.x + arrow.points[1][0] / 2, arrow.y + arrow.points[1][1] / 2 + 5), "link");
  assert.equal(shapeAt(elements, 650, 290), null);
});

test("the box of an arrow that goes left and up is where the arrow is", () => {
  assert.deepEqual(boundsOf({ x: 300, y: 200, width: 100, height: 80, points: [[0, 0], [-100, -80]] }), { x: 200, y: 120, width: 100, height: 80 });
  assert.deepEqual(boundsOf({ x: 10, y: 20, width: 30, height: 40 }), { x: 10, y: 20, width: 30, height: 40 });
});

test("a comment names the shape", () => {
  assert.equal(comment("/d/a.excalidraw", { id: "api", type: "rectangle", text: "API" }, "split it"), '[canvas] /d/a.excalidraw\nMy comment on the rectangle "api" ("API"): split it');
  assert.match(comment("/d/a.excalidraw", undefined, "ok"), /on the whole drawing: ok/);
});

test("input is read as clicks, keys and text, across pieces", () => {
  assert.deepEqual(readInput("\x1b[<0;5;7Mé\r").events, [{ click: [4, 6] }, { text: "é" }, { key: "enter" }]);
  assert.deepEqual(readInput("\x1b[<0;5;7m\x1b[<64;5;7M\x1b[A").events, []);
  assert.deepEqual(readInput("\x1b[6;17;8t").events, [{ cell: { height: 17, width: 8 } }]);
  assert.deepEqual(readInput("a\x1b[<0;5"), { events: [{ text: "a" }], rest: "\x1b[<0;5" });
  assert.deepEqual(readInput("\x1b").events, [{ key: "escape" }]);
});
