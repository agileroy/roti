// Branche quizz de database.rules.json (quiz des rétros, dépôt quizz) : parcours rejoués sur le serveur en mémoire
// soumis aux règles par le simulateur de tests/rules-sim.mjs. Les parcours complets, avec le code du quiz, sont
// testés dans le dépôt quizz sous une copie de ce fichier (tests/database.rules.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMemoryServer } from '../site/js/memory-db.js';
import { createRulesChecker } from './rules-sim.mjs';

const rulesJson = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const checker = createRulesChecker(rulesJson);
const DAY = 24 * 3600 * 1000;
const CODE = 'ABCD';
const game = `quizz/games/${CODE}`;

function setup() {
  let clock = 1_800_000_000_000;
  const server = createMemoryServer({ now: () => clock, rules: checker });
  return { server, db: (uid, token) => server.client(uid, token), tick: (ms) => { clock += ms; } };
}

const rejects = (promise) => assert.rejects(promise, /PERMISSION_DENIED/);
const QUESTION = { q: 'Capitale du Canada ?', a: ['Toronto', 'Ottawa', 'Montréal', 'Vancouver'], t: 10 };

async function createGame(host) {
  assert.ok(await host.claim(`quizz/expiry/${CODE}`, { createdAt: host.TIMESTAMP, hostUid: host.uid }));
  await host.update(game, {
    meta: { hostUid: host.uid, createdAt: 1, themeId: 'test', title: 'Test', total: 1, status: 'lobby' },
    questions: [QUESTION],
    secret: [{ c: 1, x: 'Ottawa est la capitale fédérale.' }],
  });
}

test('thème : toute personne connectée l\'écrit, la base refuse une question mal formée', async () => {
  const { db } = setup();
  const alice = db('alice');
  const theme = { meta: { title: 'Test', count: 1, updatedAt: alice.TIMESTAMP, owner: 'alice' }, questions: [{ ...QUESTION, c: 1 }] };
  await alice.set('quizz/themes/test', theme);
  await alice.set('quizz/themes/test', theme);
  await rejects(alice.set('quizz/themes/test', { ...theme, questions: [{ ...QUESTION, c: 4 }] }));
  await rejects(alice.set('quizz/themes/Mauvais_Id', theme));
  await rejects(alice.set('quizz/themes/test2', { ...theme, meta: { ...theme.meta, owner: 'bob' } }));
  await rejects(alice.set('quizz/themes/test3', { ...theme, meta: { title: 'Test', count: 1, updatedAt: alice.TIMESTAMP } }));
  await rejects(db(null).set('quizz/themes/test2', theme));
});

test('thème : son auteur le remplace, seul l\'administrateur le supprime ou remplace celui d\'un autre', async () => {
  const { db } = setup();
  const alice = db('alice');
  const bob = db('bob');
  const theme = (owner) => ({ meta: { title: 'Test', count: 1, updatedAt: alice.TIMESTAMP, owner }, questions: [{ ...QUESTION, c: 1 }] });
  await alice.set('quizz/themes/test', theme('alice'));
  await rejects(bob.set('quizz/themes/test', theme('bob')));
  await rejects(bob.remove('quizz/themes/test'));
  await rejects(alice.remove('quizz/themes/test'));
  const usurper = db('mallory', { email: 'vinchou59@gmail.com', email_verified: false });
  await rejects(usurper.remove('quizz/themes/test'));
  await rejects(db('carol', { email: 'carol@example.com', email_verified: true }).remove('quizz/themes/test'));
  const admin = db('vincent', { email: 'vinchou59@gmail.com', email_verified: true });
  await admin.set('quizz/themes/test', theme('vincent'));
  await rejects(alice.set('quizz/themes/test', theme('alice')));
  await admin.remove('quizz/themes/test');
  assert.equal(await alice.get('quizz/themes/test'), null);
});

test('partie : bonne réponse cachée, une réponse modifiable par joueur pendant le compte à rebours, scores par l\'animateur', async () => {
  const { server, db, tick } = setup();
  const host = db('host');
  await createGame(host);
  const alice = db('alice');
  await rejects(alice.get(`${game}/secret`));
  await rejects(alice.set(`${game}/meta/status`, 'end'));
  await alice.update(`${game}/players/alice`, { pseudo: 'Alice', avatar: '🦊', joinedAt: alice.TIMESTAMP });
  await rejects(alice.set(`${game}/answers/0/alice`, { choice: 1, at: alice.TIMESTAMP }));
  await host.update(`${game}/meta`, { status: 'question', current: '0', startedAt: host.TIMESTAMP, duration: 10 });
  await rejects(db('eve').set(`${game}/answers/0/eve`, { choice: 1, at: alice.TIMESTAMP }));
  await alice.set(`${game}/answers/0/alice`, { choice: 1, at: alice.TIMESTAMP });
  // Changement d'avis permis pendant la question ; recliquer la même réponse ne change rien (son heure reste).
  await rejects(alice.set(`${game}/answers/0/alice`, { choice: 1, at: alice.TIMESTAMP }));
  await alice.set(`${game}/answers/0/alice`, { choice: 2, at: alice.TIMESTAMP });
  await rejects(alice.remove(`${game}/answers/0/alice`));
  await alice.set(`${game}/answers/0/alice`, { choice: 1, at: alice.TIMESTAMP });
  await rejects(alice.get(`${game}/answers/0`));
  const bob = db('bob');
  await bob.update(`${game}/players/bob`, { pseudo: 'Bob', avatar: '🐼', joinedAt: bob.TIMESTAMP });
  tick(12_500);
  await rejects(bob.set(`${game}/answers/0/bob`, { choice: 1, at: bob.TIMESTAMP }));
  await rejects(alice.set(`${game}/scores/alice`, { total: 9999, last: 1000, correct: true, answered: true, streak: 1 }));
  await host.update(game, {
    'reveals/0': { c: 1, counts: [0, 1, 0, 0] },
    'scores/alice': { total: 1000, last: 1000, correct: true, answered: true, streak: 1 },
    'meta/status': 'reveal',
  });
  assert.equal(server.read(`${game}/scores/alice/total`), 1000);
});

test('purge : une partie de plus de 24 heures se supprime par n\'importe qui', async () => {
  const { server, db, tick } = setup();
  await createGame(db('host'));
  const other = db('other');
  await rejects(other.update('quizz', { [`games/${CODE}`]: null, [`expiry/${CODE}`]: null }));
  tick(DAY + 1000);
  await other.update('quizz', { [`games/${CODE}`]: null, [`expiry/${CODE}`]: null });
  assert.equal(server.read(game), null);
});

test('battle royale : vies, duels et résultats écrits par l\'animateur seul', async () => {
  const { server, db } = setup();
  const host = db('host');
  await createGame(host);
  await host.update(`${game}/meta`, { mode: 'battle', lives: 3 });
  const alice = db('alice');
  await rejects(alice.set(`${game}/battle/lives/alice`, 5));
  await rejects(host.set(`${game}/meta/lives`, 6));
  await host.update(game, {
    'battle/lives/alice': 3, 'battle/lives/bob': 2,
    'battle/duels/0': [['alice', 'bob']],
    'battle/results/0/bob': { lost: true, reason: 'slower', lives: 2 },
    'battle/out/carol': 0, 'battle/sudden/alice': true, 'battle/winners/alice': true,
  });
  await rejects(host.set(`${game}/battle/results/0/alice`, { lost: false, reason: 'cheat', lives: 3 }));
  assert.equal(server.read(`${game}/battle/lives/bob`), 2);
});

test('quizz : la liste des codes réservés n\'est lisible par personne, une réservation se lit par son code', async () => {
  const { db } = setup();
  const host = db('host');
  await createGame(host);
  const other = db('other');
  await rejects(other.get('quizz/expiry'));
  assert.equal(typeof await other.get(`quizz/expiry/${CODE}/createdAt`), 'number');
});

test('images : adresse https ou fichier fourni avec le quiz (themes/img/), dans le thème comme dans la partie', async () => {
  const { db } = setup();
  const alice = db('alice');
  const theme = (img) => ({ meta: { title: 'Test', count: 1, updatedAt: alice.TIMESTAMP, owner: 'alice' }, questions: [{ ...QUESTION, c: 1, img }] });
  await alice.set('quizz/themes/test', theme('https://exemple.org/drapeau.png'));
  await alice.set('quizz/themes/test', theme('themes/img/drapeau-japon.svg'));
  for (const bad of ['http://exemple.org/x.png', 'javascript:alert(1)', 'themes/img/../x.svg', 'themes/img/x.exe', '', 'https://' + 'a'.repeat(500)]) {
    await rejects(alice.set('quizz/themes/test', theme(bad)));
  }
  const host = db('host');
  assert.ok(await host.claim(`quizz/expiry/${CODE}`, { createdAt: host.TIMESTAMP, hostUid: host.uid }));
  const meta = { hostUid: host.uid, createdAt: 1, themeId: 'test', title: 'Test', total: 1, status: 'lobby' };
  await rejects(host.update(game, { meta, questions: [{ ...QUESTION, img: 'javascript:alert(1)' }], secret: [{ c: 1 }] }));
  await host.update(game, { meta, questions: [{ ...QUESTION, img: 'themes/img/drapeau-japon.svg' }], secret: [{ c: 1 }] });
});

test('revanche : seul l\'animateur la propose et donne le nouveau code ; chaque joueur ne donne que sa propre réponse', async () => {
  const { db } = setup();
  const host = db('host');
  assert.ok(await host.claim(`quizz/expiry/${CODE}`, { createdAt: host.TIMESTAMP, hostUid: host.uid }));
  const meta = { hostUid: host.uid, createdAt: 1, themeId: 'test', title: 'Test', total: 1, status: 'end' };
  await host.update(game, { meta, questions: [QUESTION], secret: [{ c: 1 }] });
  const alice = db('alice');
  const bob = db('bob');
  await alice.set(`${game}/players/alice`, { pseudo: 'Alice', avatar: '🦊', joinedAt: alice.TIMESTAMP });
  await bob.set(`${game}/players/bob`, { pseudo: 'Bob', avatar: '🐼', joinedAt: bob.TIMESTAMP });

  await rejects(alice.set(`${game}/meta/replay`, true));
  await host.set(`${game}/meta/replay`, true);
  await rejects(host.set(`${game}/meta/replay`, 'oui'));

  await alice.set(`${game}/players/alice/rematch`, true);
  await bob.set(`${game}/players/bob/rematch`, false);
  await rejects(alice.set(`${game}/players/bob/rematch`, true));
  await rejects(alice.set(`${game}/players/alice/rematch`, 1));

  await rejects(alice.set(`${game}/meta/next`, 'ABCD'));
  for (const bad of ['abcd', 'ABC', 'ABCDE', 'ABCI', 'AB1D']) await rejects(host.set(`${game}/meta/next`, bad));
  await host.set(`${game}/meta/next`, 'MJYY');
  await host.remove(`${game}/meta/replay`);
});

test('mode de jeu : classique, battle royale ou enfants, rien d\'autre', async () => {
  const { db } = setup();
  const host = db('host');
  assert.ok(await host.claim(`quizz/expiry/${CODE}`, { createdAt: host.TIMESTAMP, hostUid: host.uid }));
  const meta = { hostUid: host.uid, createdAt: 1, themeId: 'test', title: 'Test', total: 1, status: 'lobby' };
  await host.update(game, { meta, questions: [QUESTION], secret: [{ c: 1 }] });
  for (const mode of ['classic', 'battle', 'kids']) await host.set(`${game}/meta/mode`, mode);
  for (const bad of ['enfants', 'KIDS', '']) await rejects(host.set(`${game}/meta/mode`, bad));
});
