import { SCHEMAS } from './schemas.js';
import { usagesDe, validerCatalogue } from './validation.js';
import {
  ENTITES,
  ENTITES_LISTE,
  ErreurCatalogue,
  estEntite,
  estEntiteListe,
  type Catalogue,
  type Entite,
  type EntiteListe,
} from './types.js';

const copie = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function verifier(c: Catalogue): Catalogue {
  const problemes = validerCatalogue(c);
  if (problemes.length > 0)
    throw new ErreurCatalogue(`Catalogue invalide : ${problemes[0] ?? ''}`, problemes);
  return c;
}

/** Crée ou remplace une entrée d'une entité en liste (l'identifiant d'une entrée existante ne change pas). */
export function enregistrerEntree(
  c: Catalogue,
  entite: EntiteListe,
  valeur: unknown,
  creation: boolean,
): Catalogue {
  const id = (valeur as { id?: unknown } | null)?.id;
  if (typeof id !== 'string') throw new ErreurCatalogue('Identifiant manquant.');
  const suivant = copie(c);
  const liste = suivant[entite] as { id: string }[];
  const index = liste.findIndex((x) => x.id === id);
  if (creation && index >= 0)
    throw new ErreurCatalogue(
      `L’identifiant « ${id} » existe déjà (${SCHEMAS[entite].libelleSingulier}).`,
    );
  if (!creation && index < 0)
    throw new ErreurCatalogue(
      `Entrée « ${id} » introuvable (${SCHEMAS[entite].libelleSingulier}).`,
    );
  if (index >= 0) liste[index] = copie(valeur) as { id: string };
  else liste.push(copie(valeur) as { id: string });
  return verifier(suivant);
}

/** Remplace une entité unique (population, détaillants, PNJ initiaux). */
export function enregistrerUnique(
  c: Catalogue,
  entite: 'population' | 'detaillants' | 'pnj',
  valeur: unknown,
): Catalogue {
  const suivant = copie(c);
  (suivant as unknown as Record<string, unknown>)[entite] = copie(valeur);
  return verifier(suivant);
}

/** Supprime une entrée ; refusée tant qu'elle est utilisée ailleurs. */
export function supprimerEntree(c: Catalogue, entite: EntiteListe, id: string): Catalogue {
  const liste = c[entite] as { id: string }[];
  if (!liste.some((x) => x.id === id)) throw new ErreurCatalogue(`Entrée « ${id} » introuvable.`);
  const usages = usagesDe(c, entite, id);
  if (usages.length > 0)
    throw new ErreurCatalogue(
      `« ${id} » est utilisé et ne peut pas être supprimé : ${usages.join(' ; ')}.`,
      usages,
    );
  const suivant = copie(c);
  (suivant[entite] as { id: string }[]) = (suivant[entite] as { id: string }[]).filter(
    (x) => x.id !== id,
  );
  return verifier(suivant);
}

/** Export JSON : le catalogue entier, ou une seule entité. */
export function exporterCatalogue(c: Catalogue, entite?: Entite): unknown {
  return entite === undefined ? copie(c) : { [entite]: copie(c[entite]) };
}

/** Import : un catalogue complet, ou une ou plusieurs entités (qui remplacent celles du catalogue courant). */
export function importerCatalogue(c: Catalogue, donnees: unknown): Catalogue {
  if (typeof donnees !== 'object' || donnees === null || Array.isArray(donnees))
    throw new ErreurCatalogue('Import : objet JSON attendu.');
  const suivant = copie(c) as unknown as Record<string, unknown>;
  const cles = Object.keys(donnees);
  if (cles.length === 0) throw new ErreurCatalogue('Import : aucune entité.');
  for (const k of cles) {
    if (!estEntite(k)) throw new ErreurCatalogue(`Import : entité inconnue « ${k} ».`);
    suivant[k] = (donnees as Record<string, unknown>)[k];
  }
  return verifier(suivant as unknown as Catalogue);
}

/** Texte lisible d'une entrée (pour l'historique et la comparaison). */
export const empreinteEntree = (v: unknown): string => JSON.stringify(v);

export interface DifferenceCatalogue {
  entite: Entite;
  id: string;
  etat: 'ajoutee' | 'supprimee' | 'modifiee';
}

/** Différences entre deux catalogues, entrée par entrée. */
export function comparerCatalogues(a: Catalogue, b: Catalogue): DifferenceCatalogue[] {
  const out: DifferenceCatalogue[] = [];
  for (const e of ENTITES_LISTE) {
    const la = new Map((a[e] as { id: string }[]).map((x) => [x.id, x]));
    const lb = new Map((b[e] as { id: string }[]).map((x) => [x.id, x]));
    for (const [id, x] of la) {
      const y = lb.get(id);
      if (y === undefined) out.push({ entite: e, id, etat: 'supprimee' });
      else if (empreinteEntree(x) !== empreinteEntree(y))
        out.push({ entite: e, id, etat: 'modifiee' });
    }
    for (const id of lb.keys()) if (!la.has(id)) out.push({ entite: e, id, etat: 'ajoutee' });
  }
  for (const e of ENTITES) {
    if (estEntiteListe(e)) continue;
    if (empreinteEntree(a[e]) !== empreinteEntree(b[e]))
      out.push({ entite: e, id: e, etat: 'modifiee' });
  }
  return out;
}
