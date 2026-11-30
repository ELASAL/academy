// Syntax-checks every JavaScript file in the project (root modules, src/, scripts/, tests/).
// Replaces the previously hardcoded `node --check` list in package.json, which went stale
// whenever a module was added or renamed.
import {spawnSync} from 'node:child_process';
import {readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join, relative} from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const DIRS = ['.', 'src', 'scripts', 'tests'];
const files = [];

async function walk(dir) {
  for (const entry of await readdir(dir, {withFileTypes: true}).catch(() => [])) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (/\.(js|mjs|cjs)$/.test(entry.name)) files.push(full);
  }
}

for (const dir of DIRS) await walk(join(root, dir));
files.sort();

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], {encoding: 'utf8'});
  if (result.status !== 0) {
    failed++;
    console.error(`✗ ${relative(root, file)}\n${result.stderr || result.stdout}`);
  }
}

if (failed) {
  console.error(`\n${failed} file(s) failed the syntax check.`);
  process.exit(1);
}
console.log(`✓ ${files.length} JavaScript file(s) passed the syntax check.`);
