import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  const p = JSON.parse(fs.readFileSync(f)); const by = new Map(p.nodes.map((n) => [n.id, n])); const self = new Map();
  p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + p.timeDeltas[i] / 1000));
  const name = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.replace(/.*(node_modules|spicydash)\//, '')}:${n.callFrame.lineNumber + 1}`;
  const selfBy = {}, incl = {};
  const walk = (n, seen) => { const k = name(n); const first = !seen.has(k); const s2 = first ? new Set(seen).add(k) : seen; let t = self.get(n.id) ?? 0; selfBy[k] = (selfBy[k] ?? 0) + t; for (const c of n.children ?? []) t += walk(by.get(c), s2); if (first) incl[k] = (incl[k] ?? 0) + t; return t; };
  const total = walk(p.nodes[0], new Set());
  const top = (o, n, filter = () => true) => Object.entries(o).filter(([k]) => filter(k)).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `  ${Math.round(v)}ms ${(v / total * 100).toFixed(1)}% ${k}`).join('\n');
  console.log(`== ${f} total ${Math.round(total)}ms\nSELF\n${top(selfBy, 30)}\nINCLUSIVE (src)\n${top(incl, 40, (k) => / src\/| server\.ts/.test(k))}`);
}
