import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const webDist = path.join(rootDir, 'apps', 'web', 'dist');

if (!fs.existsSync(webDist)) {
  console.error('ERROR: apps/web/dist does not exist. Run `pnpm --filter @co-up/web build` first.');
  process.exit(1);
}

const targets = [
  path.join(rootDir, 'apps', 'backend', 'public'),
  path.join(rootDir, 'apps', 'apple', 'Shared', 'WebAssets'),
  path.join(rootDir, 'apps', 'android', 'app', 'src', 'main', 'assets', 'www'),
];

for (const target of targets) {
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(webDist, target, { recursive: true });
  console.log(`Synced web dist -> ${path.relative(rootDir, target)}`);
}
