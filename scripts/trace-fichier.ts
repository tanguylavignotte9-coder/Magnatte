// Trace des événements de la simulation écrite dans un fichier JSON lignes (banc d'essai et laboratoire).
// Options : --trace <fichier> [--trace-niveau 1|2] [--trace-categories transport,monde] [--trace-texte t]
//   [--trace-acteur nom|n°] [--trace-bien nom] [--trace-lieu nom] [--trace-vehicule n°] [--trace-ticks min,max]
//   [--suivre-societe 12,13] [--suivre-vehicule 5] [--suivre-bien 0,3] [--trace-suivi-seul]
import { appendFileSync, writeFileSync } from 'node:fs';
import {
  CATEGORIES_TRACE,
  correspondTrace,
  type CategorieTrace,
  type EvenementTrace,
  type FiltreTrace,
  type NiveauTrace,
} from '@magnatte/shared';
import { configurerTrace } from '@magnatte/simulation';

const option = (nom: string): string | null => {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
};
const nombres = (v: string | null): number[] =>
  (v ?? '')
    .split(',')
    .filter((x) => x !== '')
    .map(Number)
    .filter(Number.isFinite);

/** Installe la trace dans un fichier si `--trace` est donné ; retourne la fonction qui vide le tampon et écrit la fin. */
export function installerTraceFichier(): () => void {
  const fichier = option('trace');
  if (fichier === null) return () => undefined;
  const niveau = Number(option('trace-niveau') ?? 1) as NiveauTrace;
  const [tickMin, tickMax] = nombres(option('trace-ticks'));
  const filtre: FiltreTrace = {
    categories: (option('trace-categories') ?? '')
      .split(',')
      .filter((c): c is CategorieTrace => (CATEGORIES_TRACE as readonly string[]).includes(c)),
    acteur: option('trace-acteur') ?? '',
    bien: option('trace-bien') ?? '',
    lieu: option('trace-lieu') ?? '',
    texte: option('trace-texte') ?? '',
    vehicule: option('trace-vehicule') === null ? null : Number(option('trace-vehicule')),
    tickMin: tickMin ?? null,
    tickMax: tickMax ?? null,
    suiviSeulement: process.argv.includes('--trace-suivi-seul'),
  };
  writeFileSync(fichier, '');
  let id = 0;
  let tampon: string[] = [];
  const vider = (): void => {
    if (tampon.length > 0) appendFileSync(fichier, tampon.join('\n') + '\n');
    tampon = [];
  };
  configurerTrace({
    niveau,
    suivi: {
      societes: nombres(option('suivre-societe')),
      vehicules: nombres(option('suivre-vehicule')),
      biens: nombres(option('suivre-bien')),
    },
    sortie: (e, suivi) => {
      const ev: EvenementTrace = { ...e, id: ++id, suivi };
      if (!correspondTrace(ev, filtre)) return;
      tampon.push(JSON.stringify(ev));
      if (tampon.length >= 5000) vider();
    },
  });
  console.log(`  trace (niveau ${niveau}) écrite dans ${fichier}`);
  return () => {
    vider();
    configurerTrace({ sortie: null, niveau: 0 });
    console.log(`  trace : ${id} événement(s) produits, fichier ${fichier}`);
  };
}
