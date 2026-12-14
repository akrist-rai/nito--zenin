// Keep published research pages in sync with the canonical, reviewed documents.
import fs from 'node:fs';
import path from 'node:path';
const research = path.resolve('../../research/2026-12-14');
for (const slug of ['system-design', 'synthesis', 'experiment-plan', 'review-method', 'search-log']) {
  const target = path.join('content', `${slug}.md`);
  const existing = fs.readFileSync(target, 'utf8');
  const front = existing.match(/^---\n[\s\S]*?\n---\n/);
  if (!front) throw new Error(`Missing frontmatter: ${target}`);
  const source = fs.readFileSync(path.join(research, `${slug}.md`), 'utf8');
  fs.writeFileSync(target, front[0] + '\n' + source.slice(source.indexOf('\n') + 1).trim() + '\n');
}
const catalog = JSON.parse(fs.readFileSync(path.join(research, 'catalog.json'), 'utf8'));
fs.writeFileSync('src/lib/research-catalog.json', JSON.stringify(catalog) + '\n');
console.log(`Synced five research pages and ${catalog.length} paper records.`);
