import { existsSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const FILE = 'public/data/cities.json';
const FORMAT_VERSION = 2;

function upToDate() {
  if (!existsSync(FILE)) return false;
  // The version field sits at the start of the file: no need to parse the whole JSON.
  return readFileSync(FILE, 'utf8').slice(0, 64).includes(`"version":${FORMAT_VERSION}`);
}

if (!upToDate()) execSync('npm run data', { stdio: 'inherit' });
