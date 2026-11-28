// Bundle gate for the web apps (07 §9 check:bundle, 11 §4).
//   node ../../scripts/check-bundle.mjs --dist dist --budget-kb 200 --forbid whatsapp,DemoScale
// 1. Sums the gzip size of the entry chunk plus its static imports and CSS (from the Vite
//    manifest) and fails above the budget.
// 2. Fails if any emitted JS contains a forbidden string (case-insensitive), e.g. WhatsApp code
//    (out of scope) or POS hardware fakes in a production build.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

const { values } = parseArgs({
  options: {
    dist: { type: 'string', default: 'dist' },
    'budget-kb': { type: 'string' },
    forbid: { type: 'string', default: '' },
  },
});
const dist = path.resolve(values.dist);
const budgetKb = Number(values['budget-kb']);
if (!Number.isFinite(budgetKb)) throw new Error('--budget-kb is required');

const manifest = JSON.parse(readFileSync(path.join(dist, '.vite', 'manifest.json'), 'utf8'));
const entries = Object.values(manifest).filter((c) => c.isEntry);
if (entries.length === 0) throw new Error('No entry chunk in the Vite manifest');

const files = new Set();
const visit = (chunk) => {
  if (!chunk || files.has(chunk.file)) return;
  files.add(chunk.file);
  for (const css of chunk.css ?? []) files.add(css);
  for (const key of chunk.imports ?? []) visit(manifest[key]);
};
entries.forEach(visit);

let total = 0;
for (const file of files) total += gzipSync(readFileSync(path.join(dist, file))).length;
const totalKb = total / 1024;
console.log(
  `initial graph: ${files.size} files, ${totalKb.toFixed(1)} KB gzip (budget ${budgetKb} KB)`,
);

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
const forbidden = values.forbid
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const hits = [];
for (const file of walk(dist).filter(
  (f) => f.endsWith('.js') && !f.endsWith('mockServiceWorker.js'),
)) {
  const text = readFileSync(file, 'utf8').toLowerCase();
  for (const word of forbidden)
    if (text.includes(word.toLowerCase())) hits.push(`${word} in ${path.relative(dist, file)}`);
}

let failed = false;
if (totalKb > budgetKb) {
  console.error(`✖ over budget by ${(totalKb - budgetKb).toFixed(1)} KB`);
  failed = true;
}
for (const hit of hits) {
  console.error(`✖ forbidden string: ${hit}`);
  failed = true;
}
if (failed) process.exit(1);
console.log('✔ bundle checks passed');
