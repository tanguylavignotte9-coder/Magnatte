// Petit test de charge : 20 clients WebSocket simulés pendant quelques dizaines de secondes.
// Il démarre un serveur jetable, crée 20 comptes, les fait louer des véhicules, acheter et se déplacer,
// avance le monde de quelques ticks, puis mesure la taille des messages reçus. Ce n'est pas une session de simulation.
// Usage : npm run charge
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { CONFIRMATION_NOUVELLE_PARTIE, WS_PATH, parseServerMessage } from '@magnatte/shared';
import { startGameServer } from '../packages/server/src/app.js';
import { silencieux } from '../packages/server/src/journalisation.js';

const CLIENTS = 20;
const NEGOCIANTS = process.argv.includes('--negociants');
// Avec les négociants, il faut plus de ticks (les premiers trajets partent après quelques dizaines de minutes de jeu).
const TICKS = NEGOCIANTS ? 600 : 30;
const ATTENTE_MS = NEGOCIANTS ? 25 : 200;

const dir = await mkdtemp(join(tmpdir(), 'magnatte-charge-'));
const t0 = Date.now();
const serveur = await startGameServer({
  clientDir: join(dir, 'client'),
  dataDir: dir,
  presetsDir: join(import.meta.dirname, '..', 'presets'),
  port: 0,
  host: '127.0.0.1',
  log: silencieux,
  boucle: false,
  afficherCode: () => undefined,
});
const base = `http://127.0.0.1:${serveur.port}`;
const entetes = { 'Content-Type': 'application/json', Origin: base };

async function post(
  chemin: string,
  corps: unknown,
  cookie = '',
): Promise<{ cookie: string; ok: boolean }> {
  const r = await fetch(base + chemin, {
    method: 'POST',
    headers: { ...entetes, ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(corps),
  });
  return { ok: r.ok, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] ?? cookie };
}

const admin = await post('/api/initialisation', {
  code: serveur.codeInit.courant,
  nom: 'admin',
  motDePasse: 'motdepasse-admin',
});
// Option : `npm run charge -- --negociants` mesure aussi le trafic avec les négociants-transporteurs actifs.
if (NEGOCIANTS) {
  await post(
    '/api/admin/variables/modifier',
    { id: 'transport.negociants_actifs', valeur: 1 },
    admin.cookie,
  );
  await post(
    '/api/admin/nouvelle-partie',
    { confirmation: CONFIRMATION_NOUVELLE_PARTIE },
    admin.cookie,
  );
}
const stats = new Map<string, { n: number; octets: number; max: number }>();
const sockets: WebSocket[] = [];
let accuses = 0;
let erreurs = 0;

for (let i = 0; i < CLIENTS; i++) {
  const nom = `joueur${i}`;
  await post(
    '/api/admin/comptes/creer',
    { nom, motDePasse: 'motdepasse-joueur', role: 'joueur' },
    admin.cookie,
  );
  const session = await post('/api/connexion', { nom, motDePasse: 'motdepasse-joueur' });
  const ws = new WebSocket(`ws://127.0.0.1:${serveur.port}${WS_PATH}`, {
    headers: { Cookie: session.cookie, Origin: base },
  });
  ws.on('message', (donnees) => {
    const texte = (donnees as Buffer).toString();
    const m = parseServerMessage(texte);
    if (m === null) return;
    if (m.type === 'accuse') {
      accuses++;
      if (!m.ok) erreurs++;
    }
    const s = stats.get(m.type) ?? { n: 0, octets: 0, max: 0 };
    s.n++;
    s.octets += texte.length;
    s.max = Math.max(s.max, texte.length);
    stats.set(m.type, s);
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  sockets.push(ws);
}

const lieu = serveur.moteur.etat.carte.lieux.findIndex((l) => l.type === 'ville');
for (const [i, ws] of sockets.entries()) {
  const societe = serveur.moteur.etat.societes.filter((x) => x.genre === 'joueur')[i + 1]?.id ?? 0;
  ws.send(
    JSON.stringify({
      type: 'intention',
      id: 1,
      intention: { action: 'louer_vehicule', societe, lieu, mode: 'route' },
    }),
  );
}
await new Promise((r) => setTimeout(r, 500));
for (let tick = 0; tick < TICKS; tick++) {
  serveur.moteur.tick();
  await new Promise((r) => setTimeout(r, ATTENTE_MS));
}
const total = [...stats.values()].reduce((t, s) => t + s.octets, 0);
console.log(
  `Charge : ${CLIENTS} clients, ${TICKS} ticks, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${accuses} accusés (${erreurs} refus).`,
);
for (const [type, s] of [...stats].sort((a, b) => b[1].octets - a[1].octets))
  console.log(
    `  ${type.padEnd(14)} ${String(s.n).padStart(6)} messages, ${(s.octets / 1024).toFixed(0).padStart(6)} Ko, plus gros ${s.max} o`,
  );
console.log(
  `Total reçu : ${(total / 1024).toFixed(0)} Ko, soit ${(total / 1024 / CLIENTS / TICKS).toFixed(1)} Ko par client et par tick.`,
);
console.log(
  `Invariants du monde : ${serveur.moteur.invariants().length === 0 ? 'respectés' : 'VIOLÉS'}.`,
);
for (const ws of sockets) ws.close();
await serveur.close();
await rm(dir, { recursive: true, force: true });
