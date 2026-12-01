// Runs once, without networking. Never log credentials; failure is fatal.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

for (const name of ['daemon', 'password']) {
  const file = `/run/yx-access/${name}`;
  try {
    writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: name === 'daemon' ? 0o440 : 0o400 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if (!/^[a-f0-9]{64}$/.test(readFileSync(file, 'utf8'))) throw new Error(`Invalid ${name} credential`);
}
