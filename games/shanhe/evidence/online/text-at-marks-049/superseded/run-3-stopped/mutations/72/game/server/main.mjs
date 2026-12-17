import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createGameServer } from './game-server.mjs';
export { createGameServer } from './game-server.mjs';

export async function main(args = process.argv.slice(2)) {
  const options = { dataFile: resolve('shanhe-server-data.json'), host: '127.0.0.1', port: 43146 };
  const names = { '--data': 'dataFile', '--web-root': 'webRoot', '--host': 'host', '--port': 'port' };
  for (let index = 0; index < args.length; index += 2) {
    const name = names[args[index]], value = args[index + 1];
    if (!name || !value) throw new Error('Usage: node server/main.mjs --host 127.0.0.1 --port 43146 --data /private/data.json --web-root /readonly/cocos-build');
    options[name] = name === 'port' ? Number(value) : value;
  }
  const app = await createGameServer(options);
  const address = await app.listen();
  console.log(`Anonymous localhost demo authority listening on ${address.address}:${address.port}; not a production account service.`);
  let stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await app.close(); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  return app;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => { console.error('Server could not start. Check arguments, readable rules/web root, and valid private data store. Existing data was not reset.'); process.exitCode = 1; });
}
