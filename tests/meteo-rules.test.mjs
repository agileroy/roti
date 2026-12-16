// Branche meteo de database.rules.json (météo du sprint, dépôt meteo-sprint) : contraintes du fichier
// et parcours rejoués sur le serveur en mémoire soumis aux règles par le simulateur de tests/rules-sim.mjs.
// Ce dépôt est le seul à publier les règles du projet roti-vleroy (changement partager-projet-meteo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMemoryServer } from '../site/js/memory-db.js';
import { createRulesChecker } from './rules-sim.mjs';

const rulesJson = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const meteo = rulesJson.rules.meteo;
const checker = createRulesChecker(rulesJson);
const DAY = 24 * 3600 * 1000;
const TEAM = 'phenix000001';
const KEY = 'abcdefghij0123456789';
const WEATHERS = ['soleil', 'eclaircies', 'nuageux', 'pluie', 'orage'];

function setup() {
  let clock = 1_800_000_000_000;
  const server = createMemoryServer({ now: () => clock, rules: checker });
  return { server, db: (uid) => server.client(uid), tick: (ms) => { clock += ms; }, now: () => clock };
}

const rejects = (promise) => assert.rejects(promise, /PERMISSION_DENIED/);
const team = (id = TEAM) => `meteo/teams/${id}`;
const session = (code) => `meteo/sessions/${code}`;

async function createTeam(db, { id = TEAM, key = KEY, name = 'Phénix' } = {}) {
  await db.update('', {
    [`${team(id)}/meta`]: { name, createdAt: db.TIMESTAMP },
    [`${team(id)}/secret`]: key,
    [`${team(id)}/owners/${db.uid}`]: key,
  });
}

async function createSession(db, code, { teamId = TEAM, label = 'Sprint 42' } = {}) {
  await db.set(`meteo/expiry/${code}`, { createdAt: db.TIMESTAMP, hostUid: db.uid });
  const createdAt = await db.get(`meteo/expiry/${code}/createdAt`);
  await db.set(`${session(code)}/meta`, { teamId, hostUid: db.uid, createdAt, label, status: 'open' });
  return createdAt;
}

function entry(counts, { label = 'Sprint 42', date = 1 } = {}) {
  const full = Object.fromEntries(WEATHERS.map((w) => [w, counts[w] ?? 0]));
  return { label, date, counts: full, total: Object.values(full).reduce((a, b) => a + b, 0) };
}

test('fichier : clé d\'animation sans lecture, historique en totaux, votes de 1 à 5, purge à 30 jours', () => {
  const t = meteo.teams.$teamId;
  assert.equal(t.secret['.read'], undefined, 'la clé ne se lit jamais');
  assert.equal(t['.read'], undefined, 'pas de lecture globale de l\'équipe');
  assert.deepEqual(Object.keys(t.history.$sid.counts).filter((k) => !k.startsWith('.') && !k.startsWith('$')), WEATHERS);
  const vote = meteo.sessions.$code.votes.$uid['.validate'];
  for (const n of [1, 2, 3, 4, 5]) assert.ok(vote.includes(`newData.val() === ${n}`));
  assert.ok(!vote.includes('=== 0') && !vote.includes('=== 6'));
  assert.match(meteo.sessions.$code['.write'], /now - 2592000000/);
  assert.match(meteo.expiry.$code['.write'], /now - 2592000000/);
  assert.equal(meteo.expiry['.read'], undefined, 'la liste des codes réservés ne se lit pas');
  assert.equal(meteo.expiry.$code['.read'], 'auth != null', 'une réservation se lit par son code');
  assert.equal(meteo.sessions.$code['.read'], undefined, 'pas de lecture globale de la salle');
  assert.deepEqual(meteo.$other, { '.validate': false });
});

test('équipe : créée en une écriture, la clé reste illisible, nom de 1 à 50 caractères', async () => {
  const { server, db } = setup();
  const anim = db('anim');
  await createTeam(anim);
  assert.equal(server.read(`${team()}/meta/name`), 'Phénix');
  await rejects(anim.get(`${team()}/secret`));
  await rejects(anim.get(team()));
  assert.equal(await anim.get(`${team()}/owners/anim`), KEY);
  assert.equal((await db('curieux').get(`${team()}/meta`)).name, 'Phénix');

  await rejects(createTeam(db('x'), { id: 'autre0000001', name: '' }));
  await rejects(createTeam(db('x'), { id: 'autre0000002', name: 'n'.repeat(51) }));
  await rejects(createTeam(db('x'), { id: 'COURT' }));
  // Création sans clé cohérente, ou d'une équipe qui existe déjà : refusées.
  await rejects(db('x').update('', { [`${team('autre0000003')}/meta`]: { name: 'X', createdAt: anim.TIMESTAMP } }));
  await rejects(createTeam(db('pirate'), { key: 'zzzzzzzzzzzzzzzzzzzz', name: 'Volée' }));
  assert.equal(server.read(`${team()}/meta/name`), 'Phénix');
});

test('lien d\'animation : la bonne clé fait un animateur, une clé inventée est refusée', async () => {
  const { server, db } = setup();
  await createTeam(db('anim'));
  const portable = db('portable');
  await rejects(portable.set(`${team()}/owners/portable`, 'zzzzzzzzzzzzzzzzzzzz'));
  await rejects(portable.set(`${team()}/owners/autre`, KEY));
  await portable.set(`${team()}/owners/portable`, KEY);
  await portable.set(`${team()}/meta/name`, 'Phénix 2');
  assert.equal(server.read(`${team()}/meta/name`), 'Phénix 2');
  await rejects(portable.set(`${team()}/secret`, 'yyyyyyyyyyyyyyyyyyyy'));
  await rejects(db('curieux').set(`${team()}/meta/name`, 'Piraté'));
});

test('historique : écrit par un animateur seulement, total cohérent, lisible par le lien public', async () => {
  const { server, db } = setup();
  const anim = db('anim');
  await createTeam(anim);
  const sid = '1800000000000-KRTW';
  await anim.set(`${team()}/history/${sid}`, entry({ soleil: 2, eclaircies: 3, nuageux: 1, pluie: 1 }));
  assert.equal(server.read(`${team()}/history/${sid}/total`), 7);
  assert.equal((await db('membre').get(`${team()}/history`))[sid].counts.eclaircies, 3);

  await rejects(db('membre').set(`${team()}/history/1800000000001-ABCD`, entry({ soleil: 1 })));
  await rejects(anim.set(`${team()}/history/1800000000002-ABCD`, { ...entry({ soleil: 3 }), total: 20 }));
  await rejects(anim.set(`${team()}/history/1800000000003-ABCD`, entry({ soleil: -1, orage: 2 })));
  await rejects(anim.set(`${team()}/history/1800000000004-ABCD`, entry({ soleil: 1.5, orage: 0.5 })));
  await rejects(anim.set(`${team()}/history/1800000000005-ABCD`, { ...entry({ soleil: 1 }), uid: 'alice' }));
  await rejects(anim.set(`${team()}/history/pas-un-sid`, entry({ soleil: 1 })));
  await rejects(anim.set(`${team()}/history/1800000000006-ABCD`, entry({})));
  // Retirer une entrée : animateur seulement.
  await rejects(db('membre').remove(`${team()}/history/${sid}`));
  await anim.remove(`${team()}/history/${sid}`);
  assert.equal(server.read(`${team()}/history`), null);
});

test('salle : lancée par un animateur de l\'équipe, votes cachés jusqu\'à la révélation', async () => {
  const { server, db } = setup();
  const anim = db('anim');
  await createTeam(anim);
  await createSession(anim, 'KRTW');
  // Quelqu'un qui n'anime pas l'équipe ne peut pas lancer de météo pour elle.
  await rejects(createSession(db('intrus'), 'ABCD'));

  const alice = db('alice');
  const bob = db('bob');
  await alice.set(`${session('KRTW')}/votes/alice`, 4);
  await alice.set(`${session('KRTW')}/votes/alice`, 2);
  await bob.set(`${session('KRTW')}/votes/bob`, 5);
  await rejects(alice.set(`${session('KRTW')}/votes/alice`, 6));
  await rejects(alice.set(`${session('KRTW')}/votes/bob`, 1));
  await rejects(alice.get(`${session('KRTW')}/votes`));
  await rejects(alice.get(session('KRTW')));
  assert.equal(await alice.get(`${session('KRTW')}/votes/alice`), 2);
  assert.deepEqual(await anim.get(`${session('KRTW')}/votes`), { alice: 2, bob: 5 });

  // Seul l'animateur de la salle révèle ; la révélation et l'historique partent ensemble.
  await rejects(alice.set(`${session('KRTW')}/meta/status`, 'revealed'));
  const createdAt = server.read(`${session('KRTW')}/meta/createdAt`);
  await anim.update('', {
    [`${session('KRTW')}/meta/status`]: 'revealed',
    [`${team()}/history/${createdAt}-KRTW`]: entry({ eclaircies: 0, pluie: 1, soleil: 1 }),
  });
  assert.deepEqual(await alice.get(`${session('KRTW')}/votes`), { alice: 2, bob: 5 });
  await rejects(alice.set(`${session('KRTW')}/votes/alice`, 3));

  // Rouvrir : les votes redeviennent cachés et modifiables.
  await anim.set(`${session('KRTW')}/meta/status`, 'open');
  await rejects(alice.get(`${session('KRTW')}/votes`));
  await alice.set(`${session('KRTW')}/votes/alice`, 3);
});

test('présence : chacun ses connexions, lue par l\'animateur seulement', async () => {
  const { db } = setup();
  const anim = db('anim');
  await createTeam(anim);
  await createSession(anim, 'KRTW');
  const alice = db('alice');
  await alice.set(`${session('KRTW')}/participants/alice/connections/c1`, true);
  await rejects(alice.set(`${session('KRTW')}/participants/bob/connections/c1`, true));
  await rejects(alice.get(`${session('KRTW')}/participants`));
  assert.deepEqual(await anim.get(`${session('KRTW')}/participants`), { alice: { connections: { c1: true } } });
  await rejects(alice.set(`${session('ZZZZ')}/participants/alice/connections/c1`, true));
});

test('purge : une salle expirée se supprime par n\'importe qui, sans toucher à l\'historique', async () => {
  const { server, db, tick } = setup();
  const anim = db('anim');
  await createTeam(anim);
  const createdAt = await createSession(anim, 'KRTW');
  await anim.set(`${team()}/history/${createdAt}-KRTW`, entry({ soleil: 1 }));
  const passant = db('passant');
  await rejects(passant.update('', { [session('KRTW')]: null, 'meteo/expiry/KRTW': null }));
  tick(31 * DAY);
  await passant.update('', { [session('KRTW')]: null, 'meteo/expiry/KRTW': null });
  assert.equal(server.read(session('KRTW')), null);
  assert.equal(server.read(`${team()}/history/${createdAt}-KRTW/total`), 1);
  // L'équipe, elle, ne se purge pas : seul un animateur la supprime.
  await rejects(passant.remove(team()));
  await anim.remove(team());
  assert.equal(server.read(team()), null);
});

test('meteo : la liste des codes réservés n\'est lisible par personne, une réservation se lit par son code', async () => {
  const { db } = setup();
  const anim = db('anim');
  await anim.set('meteo/expiry/KRTW', { createdAt: anim.TIMESTAMP, hostUid: 'anim' });
  const other = db('autre');
  await rejects(other.get('meteo/expiry'));
  assert.equal(typeof await other.get('meteo/expiry/KRTW/createdAt'), 'number');
});
