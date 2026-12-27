// Branche personalmap de database.rules.json (personal maps, dépôt personal-map). Les parcours complets, avec le code
// de l'outil et le chiffrement, sont testés dans ce dépôt sous une copie de ce fichier (tests/database.rules.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMemoryServer } from '../site/js/memory-db.js';
import { createRulesChecker } from './rules-sim.mjs';

const rulesJson = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const branch = rulesJson.rules.personalmap;
const checker = createRulesChecker(rulesJson);
const R = 'personalmap';
const id = (c) => c.repeat(32);
const [HOST, MEMBER, OTHER, TEAM, INVITE] = ['a', 'b', 'c', 'd', 'e'].map(id);
const rejects = (promise, message) => assert.rejects(promise, /PERMISSION_DENIED/, message);

async function setup() {
  let clock = 1_800_000_000_000;
  const server = createMemoryServer({ now: () => clock, rules: checker });
  const person = async (uid, pid) => {
    const db = server.client(uid);
    await db.set(`${R}/persons/${pid}/secret`, id('f'));
    await db.set(`${R}/devices/${uid}`, { person: pid, secret: id('f') });
    return db;
  };
  const host = await person('u1', HOST);
  const member = await person('u2', MEMBER);
  const other = await person('u3', OTHER);
  await host.set(`${R}/teams/${TEAM}/meta`, { host: HOST, createdAt: host.TIMESTAMP, approval: false, name: 'x' });
  await host.set(`${R}/teams/${TEAM}/members/${HOST}`, { status: 'active', name: 'x' });
  await host.set(`${R}/expiry/teams/${TEAM}`, { seen: host.TIMESTAMP });
  await host.set(`${R}/invites/${INVITE}`, { team: TEAM, wrap: 'x' });
  await member.set(`${R}/teams/${TEAM}/members/${MEMBER}`, { status: 'active', name: 'x', invite: INVITE });
  await member.set(`${R}/teams/${TEAM}/maps/${MEMBER}`, 'chiffré');
  return { server, host, member, other, tick: (ms) => { clock += ms; } };
}

test('aucune lecture globale ; la branche ne fait référence qu\'à elle-même', () => {
  for (const node of [branch, branch.devices, branch.persons, branch.invites, branch.teams, branch.teams.$tid, branch.persons.$pid]) assert.equal(node['.read'], undefined);
  assert.equal(branch.persons.$pid.secret['.read'], undefined);
  const paths = JSON.stringify(branch).match(/root\.child\('[^']*/g) ?? [];
  assert.ok(paths.length > 0);
  for (const path of paths) assert.ok(path.startsWith("root.child('personalmap/"), path);
});

test('une équipe n\'est lisible que de ses membres actifs', async () => {
  const { member, other, server } = await setup();
  assert.ok(await member.get(`${R}/teams/${TEAM}/maps`));
  for (const node of ['meta', 'members', 'maps', 'photos', 'stage', 'code']) {
    await rejects(other.get(`${R}/teams/${TEAM}/${node}`), node);
    await rejects(server.client('sans-espace').get(`${R}/teams/${TEAM}/${node}`), node);
  }
  await rejects(other.set(`${R}/teams/${TEAM}/members/${OTHER}`, { status: 'active', name: 'x', invite: id('9') }), 'invitation inventée');
  await rejects(other.set(`${R}/devices/u3`, { person: MEMBER, secret: id('0') }), 'usurpation');
});

test('chacun n\'écrit que sa map ; l\'animateur peut l\'effacer, pas la modifier', async () => {
  const { host, member } = await setup();
  await rejects(host.set(`${R}/teams/${TEAM}/maps/${MEMBER}`, 'faux'));
  await rejects(member.set(`${R}/teams/${TEAM}/maps/${HOST}`, 'faux'));
  await rejects(member.set(`${R}/teams/${TEAM}/photos/${MEMBER}/6`, 'x'), 'six photos au plus');
  await rejects(member.set(`${R}/teams/${TEAM}/photos/${MEMBER}/0`, 'x'.repeat(140001)), 'photo trop lourde');
  await host.remove(`${R}/teams/${TEAM}/maps/${MEMBER}`);
});

test('purge : possible pour tous après 12 mois, pas avant', async () => {
  const { server, other, tick } = await setup();
  const wipe = { [`teams/${TEAM}`]: null, [`expiry/teams/${TEAM}`]: null };
  tick(364 * 24 * 3600 * 1000);
  await rejects(other.update(R, wipe));
  tick(2 * 24 * 3600 * 1000);
  await other.update(R, wipe);
  assert.equal(server.read(`${R}/teams`), null);
});
