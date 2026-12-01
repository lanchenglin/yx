// SPDX-License-Identifier: Apache-2.0
// Fog Locks: three coupled shutters. Inject the platform, not the game engine.
export function openLocks(platform, soundSource, render) {
  const sound = platform.createSound(soundSource);
  let lamps = 2,
    turns = 0,
    muted = platform.read("muted") === "1";
  let visible = true,
    closed = false;
  const draw = () => render({ lamps, turns, won: lamps === 7, muted, visible });
  sound.setMuted(muted);
  const off = platform.onVisibility((next) => {
    visible = next;
    draw();
  });
  draw();
  return {
    turn(index) {
      if (closed || !visible || lamps === 7 || ![0, 1, 2].includes(index))
        return;
      lamps ^= [3, 7, 6][index]; // Flip this shutter and its immediate neighbours.
      turns++;
      // Called directly in the input handler. Sound never gates a move or a win.
      void sound.playFromGesture();
      draw();
    },
    toggleMute() {
      if (closed || !visible) return;
      muted = !muted;
      sound.setMuted(muted);
      platform.write("muted", muted ? "1" : "0");
      draw();
    },
    reset() {
      if (closed || !visible) return;
      lamps = 2;
      turns = 0;
      draw();
    },
    dispose() {
      if (closed) return;
      closed = true;
      off();
      sound.dispose();
    },
  };
}
