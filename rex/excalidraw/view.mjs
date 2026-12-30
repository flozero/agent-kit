#!/usr/bin/env node
// Shows an Excalidraw drawing in a terminal, live, and sends comments on its shapes to an agent.
//   view.mjs <file.excalidraw> --to <the agent's Rex block>
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { summarize } from "../../herdr/mods/excalidraw/mcp/scene.mjs";
import { toSvg } from "../../herdr/mods/excalidraw/mcp/svg.mjs";
import { send } from "../../skills/build/session.mjs";

const BOTTOM = 2;
const MAX_SCALE = 2;
const NEAR_LINE = 12;
const CHUNK = 4096;

/** The part of the drawing that fills `area` (pixels), its own box `box` centered in it. */
export function fit(box, area) {
  const scale = Math.min(area.width / box.width, area.height / box.height, MAX_SCALE);
  const width = area.width / scale, height = area.height / scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height, scale };
}

function distance([px, py], [ax, ay], [bx, by]) {
  const length = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = length ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length)) : 0;
  return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
}

/** The shape at a point: the smallest box around it, else the nearest arrow. */
export function shapeAt(elements, x, y) {
  const live = elements.filter((e) => !e.isDeleted && !e.containerId);
  const boxes = live.filter((e) => !e.points && x >= e.x && x <= e.x + e.width && y >= e.y && y <= e.y + e.height);
  if (boxes.length) return boxes.sort((a, b) => a.width * a.height - b.width * b.height)[0].id;
  const lines = live.filter((e) => e.points).map((e) => {
    const points = e.points.map(([px, py]) => [e.x + px, e.y + py]);
    return { id: e.id, away: Math.min(...points.slice(1).map((p, i) => distance([x, y], points[i], p))) };
  });
  return lines.filter((l) => l.away <= NEAR_LINE).sort((a, b) => a.away - b.away)[0]?.id ?? null;
}

export function comment(file, shape, text) {
  const about = shape ? `the ${shape.type} ${JSON.stringify(shape.id)}${shape.text ? ` (${JSON.stringify(shape.text)})` : ""}` : "the whole drawing";
  return `[canvas] ${file}\nMy comment on ${about}: ${text}`;
}

/** Terminal input as events: clicks, keys and text. An unfinished sequence comes back as `rest`. */
export function readInput(input) {
  const events = [];
  let rest = input;
  while (rest) {
    const mouse = rest.match(/^\x1b\[<(\d+);(\d+);(\d+)([Mm])/);
    const cell = rest.match(/^\x1b\[6;(\d+);(\d+)t/);
    const other = rest.match(/^\x1b(?:\[[\d;<?]*[A-Za-z~]|O[A-Za-z])/);
    if (mouse) {
      if (mouse[1] === "0" && mouse[4] === "M") events.push({ click: [Number(mouse[2]) - 1, Number(mouse[3]) - 1] });
    } else if (cell) events.push({ cell: { height: Number(cell[1]), width: Number(cell[2]) } });
    else if (!other && /^\x1b[[O]/.test(rest)) return { events, rest };
    else if (!other) {
      const char = [...rest][0];
      const key = { "\x03": "quit", "\x1b": "escape", "\r": "enter", "\n": "enter", "\t": "tab", "\x7f": "backspace", "\b": "backspace" }[char];
      if (key) events.push({ key });
      else if (char >= " ") events.push({ text: char });
      rest = rest.slice(char.length);
      continue;
    }
    rest = rest.slice((mouse ?? cell ?? other)[0].length);
  }
  return { events, rest: "" };
}

function boxOf(svg) {
  const [x, y, width, height] = svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
  return { x, y, width, height };
}

/** The box around a shape. An arrow can go left or up from its x and y: only its points say where it is. */
export function boundsOf({ x, y, width, height, points = [[0, 0], [width, height]] }) {
  const xs = points.map((p) => x + p[0]), ys = points.map((p) => y + p[1]);
  const left = Math.min(...xs), top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

function outline(shape) {
  const pad = 6;
  const { x, y, width, height } = boundsOf(shape);
  return `<rect x="${x - pad}" y="${y - pad}" width="${width + pad * 2}" height="${height + pad * 2}" rx="8" fill="none" stroke="#6965db" stroke-width="3" stroke-dasharray="8 5"/>`;
}

function toPng(svg) {
  return new Promise((resolve, reject) => {
    const child = execFile("rsvg-convert", ["--format", "png"], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => (error ? reject(new Error(String(stderr) || error.message)) : resolve(stdout)));
    child.stdin.on("error", () => {});
    child.stdin.end(svg);
  });
}

function kitty(png, id, columns, rows) {
  const data = png.toString("base64");
  let out = "";
  for (let i = 0; i < data.length; i += CHUNK) {
    const head = i ? "" : `a=T,f=100,t=d,q=2,C=1,i=${id},p=1,c=${columns},r=${rows},`;
    out += `\x1b_G${head}m=${i + CHUNK < data.length ? 1 : 0};${data.slice(i, i + CHUNK)}\x1b\\`;
  }
  return out;
}

class Viewer {
  constructor(file, block) {
    Object.assign(this, { file, block, elements: [], selected: null, typed: "", said: "", cell: { width: 8, height: 17 }, image: 1, pending: "" });
  }

  start() {
    process.stdin.setRawMode(true);
    process.stdin.setEncoding("utf8");
    process.stdout.write("\x1b[?1049h\x1b[?1000h\x1b[?1006h\x1b[2J\x1b[16t");
    process.on("exit", () => process.stdout.write("\x1b_Ga=d,d=A,q=2\x1b\\\x1b[?1006l\x1b[?1000l\x1b[?1049l"));
    for (const signal of ["SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(0));
    process.stdin.on("data", (data) => this.input(data));
    process.stdout.on("resize", () => { process.stdout.write("\x1b[2J\x1b[16t"); this.draw(); });
    fs.watch(path.dirname(this.file), (_, name) => { if (!name || name === path.basename(this.file)) this.draw(); });
    this.draw();
  }

  input(data) {
    const { events, rest } = readInput(this.pending + data);
    this.pending = rest;
    for (const event of events) this.on(event);
    this.prompt();
  }

  on({ click, cell, key, text }) {
    if (cell) { this.cell = cell; this.draw(); }
    if (click) this.click(click);
    if (text) this.typed += text;
    if (key === "quit") process.exit(0);
    if (key === "backspace") this.typed = [...this.typed].slice(0, -1).join("");
    if (key === "escape") this.select(null);
    if (key === "enter") this.submit();
    if (key === "tab") {
      const ids = this.shapes().map((s) => s.id);
      this.select(ids[(ids.indexOf(this.selected) + 1) % ids.length] ?? null);
    }
  }

  click([column, row]) {
    if (!this.view || row >= process.stdout.rows - BOTTOM) return;
    const at = (cells, size, start) => start + ((cells + 0.5) * size) / this.view.scale;
    this.select(shapeAt(this.elements, at(column, this.cell.width, this.view.x), at(row, this.cell.height, this.view.y)));
  }

  select(id) {
    this.selected = id;
    this.said = "";
    this.draw();
  }

  shapes() { return summarize(this.elements); }

  async submit() {
    const text = this.typed.trim();
    if (!text) return;
    const shape = this.shapes().find((s) => s.id === this.selected);
    try {
      await send(this.block, comment(this.file, shape, text));
      this.typed = "";
      this.said = "Envoyé à Claude";
    } catch (e) { this.said = `Pas envoyé : ${e.message}`; }
    this.prompt();
  }

  // One drawing at a time; what changes meanwhile is drawn once at the end.
  async draw() {
    this.stale = true;
    if (this.drawing) return;
    this.drawing = true;
    while (this.stale) {
      this.stale = false;
      try { await this.paint(); } catch (e) { this.said = e.message; }
      this.prompt();
    }
    this.drawing = false;
  }

  async paint() {
    const doc = JSON.parse(fs.readFileSync(this.file, "utf8"));
    this.elements = doc.elements ?? [];
    const { columns, rows } = process.stdout;
    const height = rows - BOTTOM;
    const area = { width: columns * this.cell.width, height: height * this.cell.height };
    const svg = toSvg(doc);
    this.view = fit(boxOf(svg), area);
    const { x, y, width, height: tall } = this.view;
    const shape = this.elements.find((e) => e.id === this.selected && !e.isDeleted);
    const full = svg
      .replace(/<svg [^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" width="${area.width}" height="${area.height}" viewBox="${x} ${y} ${width} ${tall}"><rect x="${x}" y="${y}" width="${width}" height="${tall}" fill="#ffffff"/>`)
      .replace(/<\/svg>\s*$/, `${shape ? outline(shape) : ""}</svg>`);
    const png = await toPng(full);
    const before = this.image;
    this.image = before === 1 ? 2 : 1;
    process.stdout.write(`\x1b[H${kitty(png, this.image, columns, height)}\x1b_Ga=d,d=I,i=${before},q=2\x1b\\`);
  }

  prompt() {
    const { columns, rows } = process.stdout;
    const shape = this.shapes().find((s) => s.id === this.selected);
    const about = shape ? `${shape.text ?? shape.type}` : "tout le dessin";
    const hint = this.said || "clic ou Tab : choisir une forme · Entrée : envoyer · Échap : tout le dessin · Ctrl+C : fermer";
    const line = (row, text) => `\x1b[${row};1H\x1b[2K${[...text.replace(/[\x00-\x1f]/g, " ")].slice(0, columns - 1).join("")}`;
    const typed = [...this.typed].slice(-Math.max(10, columns - about.length - 8)).join("");
    process.stdout.write(`\x1b[2m${line(rows - 1, hint)}\x1b[0m${line(rows, `${about} > ${typed}`)}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { to: { type: "string" } } });
  if (!positionals[0] || !values.to || !process.stdin.isTTY) {
    console.error("usage, in a terminal: view.mjs <file.excalidraw> --to <the agent's Rex block>");
    process.exit(2);
  }
  new Viewer(path.resolve(positionals[0]), values.to).start();
}
