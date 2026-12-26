// Branche delegation de database.rules.json (delegation poker, dépôt delegation-poker). Les parcours complets,
// avec le code de l'outil, sont testés dans ce dépôt sous une copie de ce fichier (tests/database.rules.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMemoryServer } from '../site/js/memory-db.js';
import { createRulesChecker } from './rules-sim.mjs';

const rulesJson = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const branch = rulesJson.rules.delegation;
const checker = createRulesChecker(rulesJson);
const DAY = 24 * 3600 * 1000;
const room = 'delegation/rooms/ABCD';
const expiry = 'delegation/expiry/ABCD';
const DID = 'abcd1234';
const rejects = (promise, message) => assert.rejects(promise, /PERMISSION_DENIED/, message);

async function setup() {
  let clock = 1_800_000_000_000;
  const server = createMemoryServer({ now: () => clock, rules: checker });
  const db = (uid) => server.client(uid);
  const host = db('host');
  assert.ok(await host.claim(expiry, { createdAt: host.TIMESTAMP, hostUid: 'host' }));
  const createdAt = await host.get(`${expiry}/createdAt`);
  await host.set(`${room}/meta`, { hostUid: 'host', createdAt, title: 'Équipe', status: 'idle', round: '0' });
  await host.set(`${room}/decisions/${DID}`, { title: 'Congés', order: 1 });
  const alice = db('alice');
  await alice.set(`${room}/people/alice`, { name: 'Alice', manager: false });
  return { server, db, host, alice, tick: (ms) => { clock += ms; } };
}
const open = (host, round, decision = DID) => host.update(`${room}/meta`, { round, status: 'open', decision });

test('fichier : pas de lecture globale, purge à 180 jours, aucun champ imprévu', () => {
  const r = branch.rooms.$code;
  assert.equal(r['.read'], undefined);
  assert.equal(branch.expiry['.read'], undefined);
  assert.match(r['.write'], /now - 15552000000/);
  assert.match(branch.expiry.$code['.write'], /now - 15552000000/);
  for (const node of [branch, r, r.meta, r.decisions.$did, r.people.$uid, r.rounds.$n, r.participants.$uid]) assert.deepEqual(node.$other, { '.validate': false });
  assert.ok(!/confiance/.test(JSON.stringify(branch)));
});

test('tours : ouverts par l\'animateur seul, sur une décision existante, jamais pendant un vote', async () => {
  const { host, alice } = await setup();
  await rejects(host.set(`${room}/meta/status`, 'open'), 'pas de vote au tour 0');
  await rejects(open(host, '1', 'inconnue'), 'décision inconnue');
  await rejects(open(alice, '1'));
  await rejects(open(host, '100'));
  await open(host, '1');
  await alice.set(`${room}/rounds/1/votes/alice`, 4);
  await rejects(open(host, '2'), 'vote ouvert');
  await host.set(`${room}/meta/status`, 'revealed');
  await rejects(host.update(`${room}/meta`, { round: '2', status: 'revealed' }));
  await open(host, '2');
  await host.set(`${room}/meta/status`, 'revealed');
  await rejects(open(host, '1'), 'tour déjà utilisé');
});

test('votes : de 1 à 7, le sien, inscrit, tour ouvert ; cachés avant la révélation', async () => {
  const { host, alice, db } = await setup();
  await rejects(alice.set(`${room}/rounds/1/votes/alice`, 4), 'pas encore ouvert');
  await open(host, '1');
  for (const bad of [0, 8, 2.5, '4']) await rejects(alice.set(`${room}/rounds/1/votes/alice`, bad));
  await alice.set(`${room}/rounds/1/votes/alice`, 7);
  await rejects(alice.set(`${room}/rounds/1/votes/bob`, 1));
  await rejects(db('bob').set(`${room}/rounds/1/votes/bob`, 1), 'non inscrit');
  await rejects(alice.get(`${room}/rounds/1/votes`));
  await rejects(host.set(`${room}/rounds/1/votes`, { alice: 1 }), 'l\'animateur ne vote pas pour les autres');
  await rejects(alice.remove(`${room}/rounds/1/votes`));
  await host.set(`${room}/meta/status`, 'revealed');
  assert.deepEqual(await alice.get(`${room}/rounds/1/votes`), { alice: 7 });
  await rejects(alice.set(`${room}/rounds/1/votes/alice`, 1));
});

test('décisions et participants : champs contrôlés, écriture réservée', async () => {
  const { host, alice } = await setup();
  const at = `${room}/decisions/${DID}`;
  await host.update(at, { level: 5, manager: 3, team: 5.7, round: '1' });
  for (const bad of [{ level: 8 }, { level: 1.5 }, { team: 9 }, { title: '' }, { title: 'x'.repeat(101) }, { note: 'x' }]) await rejects(host.update(at, bad));
  await rejects(alice.update(at, { level: 7 }));
  await rejects(alice.set(`${room}/people/bob`, { name: 'Bob', manager: false }));
  await rejects(alice.set(`${room}/people/alice`, { name: 'x'.repeat(21), manager: false }));
  await rejects(alice.set(`${room}/people/alice`, { name: 'Alice' }));
});

test('suppression par l\'animateur, purge par tous après 180 jours', async () => {
  const { server, alice, tick } = await setup();
  const wipe = { 'rooms/ABCD': null, 'expiry/ABCD': null };
  tick(179 * DAY);
  await rejects(alice.update('delegation', wipe));
  tick(2 * DAY);
  await alice.update('delegation', wipe);
  assert.equal(server.read(room), null);
});
