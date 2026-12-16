import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summaryText } from '../site/js/roti-core.js';

test("synthèse : moyenne, répartition de 5 à 1, commentaires", () => {
  const text = summaryText(
    { title: 'Rétro sprint 42', createdAt: Date.UTC(2026, 11, 15, 10) },
    { votes: { a: 4, b: 5, c: 3, d: 4 }, comments: { k2: 'Trop long', k1: 'Bonne énergie', k3: '  ' } },
  );
  const lines = text.split('\n');
  assert.match(lines[0], /^ROTI · Rétro sprint 42 · .*2026/);
  assert.match(lines[1], /^Moyenne : 4,0 \/ 5 \(.+\), 4 votes$/);
  assert.equal(lines[2], '5 : 1 · 4 : 2 · 3 : 1 · 2 : 0 · 1 : 0');
  assert.deepEqual(lines.slice(3), ['', 'Commentaires :', '- Bonne énergie', '- Trop long']);
});

test('synthèse sans vote ni titre', () => {
  assert.equal(summaryText({}, {}), 'ROTI · sans titre\nAucun vote.');
});
