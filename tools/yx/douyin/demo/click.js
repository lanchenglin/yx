// SPDX-License-Identifier: Apache-2.0
// Original latch click, 8 kHz unsigned 8-bit mono PCM. No samples or fetches.
// The same bytes are shipped as click.wav for tt's package-local file reader.
export function latchWav() {
  const samples = 960;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  function text(at, str) {
    for (const char of str) bytes[at++] = char.charCodeAt(0);
  }
  text(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) {
    const triangle = Math.abs((i % 20) - 10) - 5;
    bytes[44 + i] =
      128 +
      Math.trunc(triangle * 8 * Math.min(i / 24, 1) * (1 - i / samples) ** 2);
  }
  return bytes;
}
