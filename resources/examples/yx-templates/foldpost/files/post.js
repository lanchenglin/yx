// Foldpost 1.0.0 — a five-letter shift. Coordinates are paper units, not screen pixels.
const sheet = document.querySelector("#sheet");
const seal = document.querySelector("#seal");
const stamp = document.querySelector("#stamp");
const echo = document.querySelector("#echo");
const letter = document.querySelector("#letter");
const ink = document.querySelector("#score");
const feedback = document.querySelector("#feedback");
const letters = [
  [297, 79],
  [227, 158],
  [310, 185],
  [265, 106],
  [216, 62],
];
const centerX = 180;
const bounds = { left: 32, right: 150, top: 50, bottom: 188 };
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
let printed, score, x, y, pointer;

function render() {
  const target = letters[Math.min(printed, letters.length - 1)];
  seal.setAttribute("transform", `translate(${target.join(" ")})`);
  stamp.setAttribute("transform", `translate(${x} ${y})`);
  echo.setAttribute("transform", `translate(${2 * centerX - x} ${y})`);
  ink.textContent = score;
  letter.textContent = `${Math.min(printed + 1, letters.length)} / ${letters.length}`;
}

function park() {
  x = 90;
  y = 122;
}
function release() {
  const id = pointer;
  pointer = undefined;
  if (id !== undefined && sheet.hasPointerCapture(id))
    sheet.releasePointerCapture(id);
}
function reset() {
  release();
  printed = 0;
  score = 0;
  park();
  render();
  feedback.textContent =
    "Five letters to send. The closer the fit, the more ink you earn.";
}
function printLetter() {
  const [tx, ty] = letters[printed];
  const error = Math.hypot(2 * centerX - x - tx, y - ty);
  const points = error <= 8 ? 2 : error <= 19 ? 1 : 0;
  const note = ["Off register +0", "In register +1", "Pinpoint +2"][points];
  score += points;
  printed++;
  if (printed < letters.length) park();
  feedback.textContent =
    printed === letters.length
      ? `${note}. Shift complete: ${score} / ${letters.length * 2} ink. Start a new shift to replay.`
      : `${note}. Next letter is on the desk.`;
  render();
}
function point(event) {
  // The same inverse transform works for scaled SVG, zoom and a rotated phone.
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(
    sheet.getScreenCTM().inverse(),
  );
}
function aim(p) {
  x = clamp(p.x, bounds.left, bounds.right);
  y = clamp(p.y, bounds.top, bounds.bottom);
  render();
}
sheet.addEventListener("pointerdown", (event) => {
  if (
    printed === letters.length ||
    pointer !== undefined ||
    !event.isPrimary ||
    event.button !== 0
  )
    return;
  const p = point(event);
  if (p.x < 10 || p.x >= centerX || p.y < 13 || p.y > 228) return;
  pointer = event.pointerId;
  sheet.setPointerCapture(pointer);
  aim(p);
});
sheet.addEventListener("pointermove", (event) => {
  if (pointer === event.pointerId) aim(point(event));
});
sheet.addEventListener("pointerup", (event) => {
  if (pointer !== event.pointerId) return;
  aim(point(event));
  release();
  printLetter();
});
for (const name of ["pointercancel", "lostpointercapture"]) {
  sheet.addEventListener(name, (event) => {
    if (pointer === event.pointerId) {
      release();
      park();
      render();
    }
  });
}
sheet.addEventListener("keydown", (event) => {
  if (pointer !== undefined || printed === letters.length) return;
  const step = 4;
  const moves = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  if (Object.hasOwn(moves, event.key)) {
    event.preventDefault();
    const [dx, dy] = moves[event.key];
    aim({ x: x + dx, y: y + dy });
  } else if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    if (!event.repeat) printLetter();
  }
});
document.querySelector("#reset").addEventListener("click", reset);
reset();
