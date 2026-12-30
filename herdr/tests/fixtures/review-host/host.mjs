// Stand-ins for the modules Herdr gives a mod, so the review runs in node: every element method returns the element, its
// callbacks run, and the texts it shows are kept in `host.texts`. `host.exec` answers gh, glab and git.
import { execFile } from "node:child_process";

export const host = (globalThis.__reviewHost ??= { texts: [], exec: null, home: null, props: {} });

function element() {
  const el = new Proxy(function () {}, {
    get: (_t, key) => {
      if (key === "then" || typeof key === "symbol") return undefined;
      return (...args) => {
        if (key === "when") { if (args[0]) args[1](el); }
        else if (key === "child" || key === "tooltip") { if (typeof args[0] === "string") host.texts.push(args[0]); else if (args[0] === undefined) throw new Error("child(undefined)"); }
        else if (key === "hover") args[0](el);
        return el;
      };
    },
  });
  return el;
}

export class View {}
export const div = element, svg = element, image = element, h_flex = element, v_flex = element;
export const Input = { new: element }, Textarea = { new: element }, Popup = { new: element };
export const TextView = { markdown: (_key, text) => { host.texts.push(text); return element(); } };

class State {
  text = "";
  value() { return this.text; }
  set_value(text) { this.text = text; }
  on() {}
  set_auto_grow() {}
  focus() {}
}
export const InputState = { new: () => new State() }, TextareaState = { new: () => new State() };

export const theme = () => ({}), settings = () => ({ zoom: 1 }), props = () => host.props;
export const window = () => ({ platform: "linux" }), home = () => host.home, appHome = () => host.home;
export const focused = () => null, panes = () => [], spaces = () => [], terminals = () => [], knownAgents = async () => [], shared = () => ({});
export const run = () => {}, closeOverlay = () => {}, setShared = () => {}, notify = () => {};
export const nextCommand = async () => null, hc = async () => ({ code: 1, stdout: "", stderr: "" });

const real = (command, args, cwd) => new Promise((resolve) => execFile(command, args, { cwd }, (error, stdout, stderr) => resolve({ code: error ? 1 : 0, stdout, stderr })));
export const exec = async (command, args = [], { cwd } = {}) => (["sh", "mv", "rm"].includes(command) ? real(command, args, cwd) : host.exec(command, args));
