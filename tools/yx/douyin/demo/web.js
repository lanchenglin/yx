// SPDX-License-Identifier: Apache-2.0
import { createGamePlatform } from "../platform.js";
import { latchWav } from "./click.js";
import { openLocks } from "./locks.js";

const platform = createGamePlatform("fog-locks.v1");
const source = {
  webData: "data:audio/wav;base64," + btoa(String.fromCharCode(...latchWav())),
  packagePath: "demo/click.wav",
};
const lights = [...document.querySelectorAll(".locks button")];
const mute = document.querySelector("#mute");
const reset = document.querySelector("#reset");
const signal = document.querySelector("#signal");
function mount() {
  return openLocks(
    platform,
    source,
    ({ lamps, turns, won, muted, visible }) => {
      lights.forEach((button, i) => {
        const lit = Boolean(lamps & (1 << i));
        button.setAttribute("aria-pressed", String(lit));
        button.firstElementChild.textContent = lit ? "Lit" : "Off";
        button.disabled = won || !visible;
      });
      signal.textContent = `${won ? "Ferry docked" : "Awaiting signal"} · Turns: ${turns}`;
      mute.setAttribute("aria-pressed", String(muted));
      mute.textContent = muted ? "Unmute" : "Mute";
      reset.disabled = mute.disabled = !visible;
    },
  );
}
let scene = mount();
lights.forEach((button, i) =>
  button.addEventListener("click", () => scene?.turn(i)),
);
mute.addEventListener("click", () => scene?.toggleMute());
reset.addEventListener("click", () => scene?.reset());
window.addEventListener("pagehide", () => {
  scene?.dispose();
  scene = null;
});
window.addEventListener("pageshow", () => {
  scene ??= mount();
});
