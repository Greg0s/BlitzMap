import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

if (!existsSync('public/data/cities.json')) {
  execSync('npm run data', { stdio: 'inherit' });
}
