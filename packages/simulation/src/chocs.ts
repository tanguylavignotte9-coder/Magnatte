import { notifier } from './evenements.js';
import type { Params } from './params.js';
import { next, nextInt } from './rng.js';
import type { Etat } from './types.js';

const REGIONS = ['de l’ouest', 'de l’est'] as const;

/** Une fois par jour : tire au sort un nouveau choc d'offre (récolte, panne ou grève), annoncé à tous les joueurs. */
export function tirerChocs(s: Etat, p: Params): void {
  s.chocs = s.chocs.filter((c) => c.fin > s.tick);
  if (p.chocs.frequence <= 0 || next(s) >= p.chocs.frequence) return;
  const masse = nextInt(s, 0, 1) as 0 | 1;
  const type = nextInt(s, 0, 2);
  const region = REGIONS[masse];
  const biens = p.biens.map((b, i) => ({ b, i }));
  let bien: number | null = null;
  let facteur = 1 - p.chocs.intensite;
  let message: string;
  if (type === 0) {
    const matieres = biens.filter((x) => x.b.niveau === 1);
    const choisi = matieres[nextInt(s, 0, matieres.length - 1)];
    bien = choisi?.i ?? 0;
    const bonne = next(s) < 0.5;
    facteur = bonne ? 1 + p.chocs.intensite : facteur;
    message = `${bonne ? 'Bonne' : 'Mauvaise'} récolte : production de ${choisi?.b.id ?? ''} ${bonne ? 'en hausse' : 'en baisse'} dans la région ${region}.`;
  } else if (type === 1) {
    const usines = biens.filter((x) => x.b.niveau > 1);
    const choisi = usines[nextInt(s, 0, usines.length - 1)];
    bien = choisi?.i ?? 0;
    message = `Panne d’usines : production de ${choisi?.b.id ?? ''} en baisse dans la région ${region}.`;
  } else {
    facteur = 1 - p.chocs.intensite / 2;
    message = `Grève : toute la production de la région ${region} tourne au ralenti.`;
  }
  s.chocs.push({
    id: s.prochainIdChoc++,
    debut: s.tick,
    fin: s.tick + p.chocs.duree,
    masse,
    bien,
    facteur,
  });
  notifier(s, null, 'evenement_regional', message);
}

/** Multiplicateur de production d'un bien dans une masse terrestre (produit des chocs en cours). */
export function facteurChoc(s: Etat, masse: 0 | 1, bien: number): number {
  let f = 1;
  for (const c of s.chocs)
    if (c.masse === masse && (c.bien === null || c.bien === bien) && c.fin > s.tick) f *= c.facteur;
  return f;
}
