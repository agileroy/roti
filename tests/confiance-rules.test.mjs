// Branche confiance de database.rules.json (vote de confiance, dépôt vote-confiance) : contraintes du fichier
// et parcours rejoués sur le serveur en mémoire soumis aux règles par le simulateur de tests/rules-sim.mjs.
// Les parcours complets, avec le code de l'outil, sont testés dans le dépôt vote-confiance sous une copie de
// ce fichier (tests/database.rules.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMemoryServer } from '../site/js/memory-db.js';
import { createRulesChecker } from './rules-sim.mjs';

const rulesJson = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const branch = rulesJson.rules.confiance;
const checker = createRulesChecker(rulesJson);
const DAY = 24 * 3600 * 1000;
const CODE = 'ABCD';
const room = `confiance/rooms/${CODE}`;
const CID = 'abcdefghij0123456789';
const CID2 = 'zyxwvutsrq9876543210';

function setup() {
  let clock = 1_800_000_000_000;
  const server = createMemoryServer({ now: () => clock, rules: checker });
  return { server, db: (uid) => server.client(uid), tick: (ms) => { clock += ms; } };
}

const rejects = (promise) => assert.rejects(promise, /PERMISSION_DENIED/);

async function createRoom(host, { title = 'Objectifs du PI 4' } = {}) {
  assert.ok(await host.claim(`confiance/expiry/${CODE}`, { createdAt: host.TIMESTAMP, hostUid: host.uid }));
  const createdAt = await host.get(`confiance/expiry/${CODE}/createdAt`);
  await host.set(`${room}/meta`, { hostUid: host.uid, createdAt, title, status: 'open', round: '1' });
}

const reveal = (host) => host.set(`${room}/meta/status`, 'revealed');
const newRound = (host, round) => host.update(`${room}/meta`, { round, status: 'open' });

test('fichier : tours de 1 à 20 en chaîne, votes de 1 à 5, commentaires de 1 à 500, purge à 30 jours', () => {
  const r = branch.rooms.$code;
  assert.equal(r['.read'], undefined, 'pas de lecture globale de la salle');
  assert.equal(branch.expiry['.read'], undefined, 'la liste des codes réservés ne se lit pas');
  assert.match(r['.write'], /now - 2592000000/);
  assert.match(branch.expiry.$code['.write'], /now - 2592000000/);
  const vote = r.rounds.$n.votes.$uid['.validate'];
  for (const n of [1, 2, 3, 4, 5]) assert.ok(vote.includes(`newData.val() === ${n}`));
  assert.ok(!vote.includes('=== 0') && !vote.includes('=== 6'));
  assert.match(r.rounds.$n.comments.$cid['.validate'], /length <= 500/);
  assert.equal(r.rounds.$n.mine['.read'], undefined);
  for (const node of [branch, r, r.meta, r.rounds.$n, r.participants.$uid]) assert.deepEqual(node.$other, { '.validate': false });
});

test('création : tour 1 obligatoire, titre de 80 caractères au plus', async () => {
  const { db } = setup();
  const host = db('host');
  assert.ok(await host.claim(`confiance/expiry/${CODE}`, { createdAt: host.TIMESTAMP, hostUid: 'host' }));
  const createdAt = await host.get(`confiance/expiry/${CODE}/createdAt`);
  const meta = { hostUid: 'host', createdAt, title: '', status: 'open' };
  await rejects(host.set(`${room}/meta`, meta));
  await rejects(host.set(`${room}/meta`, { ...meta, round: '2' }));
  await rejects(host.set(`${room}/meta`, { ...meta, round: 1 }));
  await rejects(host.set(`${room}/meta`, { ...meta, round: '1', title: 'x'.repeat(81) }));
  await host.set(`${room}/meta`, { ...meta, round: '1' });
  await rejects(db('alice').set(`confiance/rooms/EFGH/meta`, { ...meta, hostUid: 'alice', round: '1' }));
});

test('vote : seulement le sien, dans le tour en cours et ouvert, caché avant la révélation', async () => {
  const { db } = setup();
  const host = db('host');
  await createRoom(host);
  const alice = db('alice');
  const bob = db('bob');
  await alice.set(`${room}/rounds/1/votes/alice`, 4);
  await bob.set(`${room}/rounds/1/votes/bob`, 1);
  await rejects(alice.set(`${room}/rounds/1/votes/bob`, 5));
  await rejects(alice.set(`${room}/rounds/1/votes/alice`, 6));
  await rejects(alice.set(`${room}/rounds/2/votes/alice`, 4), 'tour à venir');
  await rejects(alice.set(`${room}/rounds/0/votes/alice`, 4));
  assert.equal(await alice.get(`${room}/rounds/1/votes/alice`), 4);
  await rejects(alice.get(`${room}/rounds/1/votes`));
  assert.deepEqual(await host.get(`${room}/rounds/1/votes`), { alice: 4, bob: 1 });

  await reveal(host);
  assert.deepEqual(await alice.get(`${room}/rounds/1/votes`), { alice: 4, bob: 1 });
  await rejects(alice.set(`${room}/rounds/1/votes/alice`, 5), 'figé après la révélation');
});

test('commentaire : dissocié du vote, un par tour, illisible pour l\'animateur par auteur', async () => {
  const { db } = setup();
  const host = db('host');
  await createRoom(host);
  const alice = db('alice');
  const bob = db('bob');
  await alice.update(`${room}/rounds/1`, { 'mine/alice': CID, [`claimed/${CID}`]: true, [`comments/${CID}`]: 'Capacité floue' });
  await rejects(bob.update(`${room}/rounds/1`, { 'mine/bob': CID, [`claimed/${CID}`]: true, [`comments/${CID}`]: 'Volé' }));
  await rejects(bob.set(`${room}/rounds/1/comments/${CID}`, 'Volé'));
  await rejects(alice.update(`${room}/rounds/1`, { 'mine/alice': CID2, [`claimed/${CID2}`]: true, [`comments/${CID2}`]: 'Deuxième' }));
  await alice.set(`${room}/rounds/1/comments/${CID}`, 'Capacité floue, dépendances');
  await rejects(alice.get(`${room}/rounds/1/comments`));
  assert.equal(await alice.get(`${room}/rounds/1/comments/${CID}`), 'Capacité floue, dépendances');
  assert.deepEqual(await host.get(`${room}/rounds/1/comments`), { [CID]: 'Capacité floue, dépendances' });
  await rejects(host.get(`${room}/rounds/1/mine`));
  await rejects(host.get(`${room}/rounds/1/mine/alice`));
  await reveal(host);
  await rejects(alice.set(`${room}/rounds/1/comments/${CID}`, 'Trop tard'));
});

test('nouveau tour : animateur seul, après révélation, vers un tour vierge, jusqu\'à 20', async () => {
  const { db, server } = setup();
  const host = db('host');
  await createRoom(host);
  const alice = db('alice');
  await alice.set(`${room}/rounds/1/votes/alice`, 2);

  await rejects(newRound(host, '2'), 'pas avant la révélation');
  await reveal(host);
  await rejects(alice.update(`${room}/meta`, { round: '2', status: 'open' }), 'pas un participant');
  await rejects(newRound(host, '21'));
  await rejects(host.update(`${room}/meta`, { round: '2', status: 'revealed' }), 'un nouveau tour s\'ouvre aux votes');
  await newRound(host, '2');

  // Tour 1 terminé : lisible par tous, plus modifiable ; tour 2 caché et ouvert.
  assert.deepEqual(await alice.get(`${room}/rounds/1/votes`), { alice: 2 });
  await rejects(alice.set(`${room}/rounds/1/votes/alice`, 5));
  await rejects(alice.get(`${room}/rounds/2/votes`));
  await alice.set(`${room}/rounds/2/votes/alice`, 4);
  await alice.update(`${room}/rounds/2`, { 'mine/alice': CID2, [`claimed/${CID2}`]: true, [`comments/${CID2}`]: 'Mieux' });

  // Rouvrir garde le tour ; revenir à un tour déjà utilisé est refusé.
  await reveal(host);
  await rejects(newRound(host, '1'), 'pas un tour déjà utilisé');
  await host.set(`${room}/meta/status`, 'open');
  assert.equal(server.read(`${room}/meta/round`), '2');

  // Plafond de 20 tours.
  server.seed(`${room}/meta`, { ...server.read(`${room}/meta`), round: '20', status: 'revealed' });
  await rejects(newRound(host, '21'));
});

test('présence, suppression par l\'animateur et purge à 30 jours', async () => {
  const { db, tick, server } = setup();
  const host = db('host');
  await createRoom(host);
  const alice = db('alice');
  alice.presence(`${room}/participants/alice/connections`);
  await rejects(alice.get(`${room}/participants`));
  assert.equal(Object.keys(await host.get(`${room}/participants`)).length, 1);
  await rejects(alice.update('confiance', { [`rooms/${CODE}`]: null, [`expiry/${CODE}`]: null }));
  tick(31 * DAY);
  await alice.update('confiance', { [`rooms/${CODE}`]: null, [`expiry/${CODE}`]: null });
  assert.equal(server.read(room), null);
  await rejects(alice.get('confiance/expiry'));
});
