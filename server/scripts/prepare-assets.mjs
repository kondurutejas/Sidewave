import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const directory = new URL('../public/assets/', import.meta.url);
await mkdir(directory, { recursive: true });
await copyFile(require.resolve('livekit-client'), fileURLToPath(new URL('livekit.js', directory)));
