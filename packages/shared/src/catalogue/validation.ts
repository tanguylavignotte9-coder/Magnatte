import { SCHEMAS, type Champ } from './schemas.js';
import {
  ENTITES_LISTE,
  TYPES_SITE,
  estEntiteListe,
  type Catalogue,
  type Entite,
  type EntiteListe,
} from './types.js';

type Objet = Record<string, unknown>;
const estObjet = (v: unknown): v is Objet =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Identifiants existants par entité, pour valider les références. */
export type Identifiants = Readonly<Record<EntiteListe, ReadonlySet<string>>>;

export function identifiantsDe(c: Catalogue): Identifiants {
  return {
    ressources: new Set(c.ressources.map((x) => x.id)),
    batiments: new Set(c.batiments.map((x) => x.id)),
    vehicules: new Set(c.vehicules.map((x) => x.id)),
    entreprises: new Set(c.entreprises.map((x) => x.id)),
  };
}

function validerChamp(champ: Champ, v: unknown, ids: Identifiants, chemin: string): string[] {
  const p = `${chemin}${champ.libelle}`;
  switch (champ.type) {
    case 'texte':
      if (typeof v !== 'string') return [`${p} : texte attendu.`];
      if (v.length > 2000) return [`${p} : texte trop long.`];
      if (champ.motif !== undefined && !champ.motif.test(v))
        return [`${p} : valeur « ${v} » invalide.`];
      if (champ.optionnel !== true && v.trim() === '') return [`${p} : obligatoire.`];
      return [];
    case 'nombre':
      if (typeof v !== 'number' || !Number.isFinite(v)) return [`${p} : nombre attendu.`];
      if (v < champ.min || v > champ.max)
        return [`${p} : ${v} hors bornes (de ${champ.min} à ${champ.max}).`];
      if (champ.entier === true && !Number.isInteger(v)) return [`${p} : entier attendu.`];
      return [];
    case 'booleen':
      return typeof v === 'boolean' ? [] : [`${p} : oui ou non attendu.`];
    case 'choix':
      return typeof v === 'string' && champ.options.some((o) => o.valeur === v)
        ? []
        : [`${p} : valeur « ${String(v)} » inconnue.`];
    case 'reference':
      return typeof v === 'string' && ids[champ.entite].has(v)
        ? []
        : [`${p} : référence « ${String(v)} » inexistante.`];
    case 'multi': {
      if (!Array.isArray(v)) return [`${p} : liste attendue.`];
      const erreurs: string[] = [];
      const vus = new Set<string>();
      for (const x of v) {
        if (typeof x !== 'string') erreurs.push(`${p} : texte attendu.`);
        else if (vus.has(x)) erreurs.push(`${p} : « ${x} » en double.`);
        else {
          vus.add(x);
          if (champ.entite !== undefined && !ids[champ.entite].has(x))
            erreurs.push(`${p} : référence « ${x} » inexistante.`);
          if (champ.options !== undefined && !champ.options.some((o) => o.valeur === x))
            erreurs.push(`${p} : valeur « ${x} » inconnue.`);
        }
      }
      return erreurs;
    }
    case 'liste': {
      if (!Array.isArray(v)) return [`${p} : liste attendue.`];
      if (champ.min !== undefined && v.length < champ.min) return [`${p} : au moins ${champ.min}.`];
      return v.flatMap((x, i) => validerObjet(champ.champs, x, ids, `${p} n° ${i + 1} : `));
    }
    case 'objet':
      return validerObjet(champ.champs, v, ids, `${p} : `);
    case 'dictionnaire': {
      if (!estObjet(v)) return [`${p} : table attendue.`];
      return Object.entries(v).flatMap(([k, x]) =>
        !/^\d+$/.test(k)
          ? [`${p} : clé « ${k} » invalide (identifiant de lieu attendu).`]
          : typeof x !== 'number' || !Number.isFinite(x) || x < champ.min || x > champ.max
            ? [`${p} (${k}) : valeur hors bornes (de ${champ.min} à ${champ.max}).`]
            : [],
      );
    }
  }
}

function validerObjet(champs: Champ[], v: unknown, ids: Identifiants, chemin: string): string[] {
  if (!estObjet(v)) return [`${chemin}objet attendu.`];
  const erreurs: string[] = [];
  const connus = new Set(champs.map((c) => c.cle));
  for (const k of Object.keys(v))
    if (!connus.has(k)) erreurs.push(`${chemin}champ inconnu « ${k} ».`);
  for (const champ of champs) {
    if (!(champ.cle in v)) {
      if (!(champ.type === 'texte' && champ.optionnel === true))
        erreurs.push(`${chemin}${champ.libelle} : manquant.`);
      continue;
    }
    erreurs.push(...validerChamp(champ, v[champ.cle], ids, chemin));
  }
  return erreurs;
}

/** Valide la forme (types, bornes, références) d'une entrée contre un ensemble d'identifiants. */
export function validerEntree(entite: Entite, valeur: unknown, ids: Identifiants): string[] {
  return validerObjet(SCHEMAS[entite].champs, valeur, ids, '');
}

/** Règles qui croisent plusieurs champs ou plusieurs entités. */
function validerCoherence(c: Catalogue): string[] {
  const erreurs: string[] = [];
  const ressources = new Map(c.ressources.map((r) => [r.id, r]));
  for (const b of c.batiments) {
    const dedans = new Set<string>();
    const ids = new Set<string>();
    for (const p of b.productions) {
      if (ids.has(p.id)) erreurs.push(`Bâtiment « ${b.nom} » : production « ${p.id} » en double.`);
      ids.add(p.id);
      if (p.sorties.length === 0)
        erreurs.push(`Bâtiment « ${b.nom} », production « ${p.nom} » : aucune sortie.`);
      for (const l of [...p.entrees, ...p.sorties]) dedans.add(l.ressource);
      if (p.entrees.length === 0) {
        for (const s of p.sorties) {
          const r = ressources.get(s.ressource);
          const fournisseurs = (r?.sitesExtraction ?? []).filter((t) => b.lieux.includes(t));
          if (fournisseurs.length === 0)
            erreurs.push(
              `Bâtiment « ${b.nom} », extraction « ${p.nom} » : aucun lieu autorisé ne fournit « ${r?.nom ?? s.ressource} ».`,
            );
        }
      }
    }
    for (const r of dedans)
      if (!b.stockage.ressources.includes(r))
        erreurs.push(
          `Bâtiment « ${b.nom} » : « ${ressources.get(r)?.nom ?? r} » n’est pas dans les ressources stockables.`,
        );
  }
  for (const r of c.ressources) {
    for (const t of r.sitesExtraction)
      if (!(TYPES_SITE as readonly string[]).includes(t))
        erreurs.push(`Ressource « ${r.nom} » : « ${t} » n’est pas un type de site.`);
  }
  for (const t of c.entreprises) {
    for (const k of ['batiments', 'vehicules'] as const) {
      const vus = new Set<string>();
      for (const a of t[k]) {
        if (vus.has(a.type))
          erreurs.push(`Type d’entreprise « ${t.nom} » : « ${a.type} » en double.`);
        vus.add(a.type);
      }
    }
  }
  const vusConso = new Set<string>();
  for (const l of c.population.consommation) {
    if (vusConso.has(l.ressource))
      erreurs.push(`Population : consommation de « ${l.ressource} » en double.`);
    vusConso.add(l.ressource);
  }
  return erreurs;
}

function doublons(c: Catalogue): string[] {
  const erreurs: string[] = [];
  for (const e of ENTITES_LISTE) {
    const vus = new Set<string>();
    for (const x of c[e] as { id: string }[]) {
      if (vus.has(x.id)) erreurs.push(`${SCHEMAS[e].libelle} : identifiant « ${x.id} » en double.`);
      vus.add(x.id);
    }
  }
  return erreurs;
}

/** Valide le catalogue entier ; retourne la liste des problèmes (vide si valide). */
export function validerCatalogue(c: Catalogue): string[] {
  const ids = identifiantsDe(c);
  const erreurs: string[] = [...doublons(c)];
  for (const e of ENTITES_LISTE) {
    for (const x of c[e] as unknown[]) {
      const nom = (x as { id: string }).id;
      erreurs.push(
        ...validerEntree(e, x, ids).map((m) => `${SCHEMAS[e].libelleSingulier} « ${nom} » : ${m}`),
      );
    }
  }
  for (const e of ['population', 'detaillants', 'pnj'] as const)
    erreurs.push(...validerEntree(e, c[e], ids).map((m) => `${SCHEMAS[e].libelle} : ${m}`));
  if (erreurs.length === 0) erreurs.push(...validerCoherence(c));
  return erreurs;
}

/** Références vers une entrée d'une entité en liste : liste de descriptions en français (vide : supprimable). */
export function usagesDe(c: Catalogue, entite: EntiteListe, id: string): string[] {
  const u: string[] = [];
  if (entite === 'ressources') {
    for (const b of c.batiments) {
      for (const p of b.productions)
        if ([...p.entrees, ...p.sorties].some((l) => l.ressource === id))
          u.push(`production « ${p.nom} » du bâtiment « ${b.nom} »`);
      if (b.stockage.ressources.includes(id)) u.push(`stockage du bâtiment « ${b.nom} »`);
    }
    for (const v of c.vehicules)
      if (v.carburant === id) u.push(`carburant du véhicule « ${v.nom} »`);
    if (c.population.consommation.some((l) => l.ressource === id))
      u.push('consommation de la population');
    if (c.detaillants.ressources.includes(id)) u.push('liste des détaillants');
  } else if (entite === 'batiments') {
    for (const t of c.entreprises)
      if (t.batiments.some((a) => a.type === id)) u.push(`type d’entreprise « ${t.nom} »`);
  } else if (entite === 'vehicules') {
    for (const t of c.entreprises)
      if (t.vehicules.some((a) => a.type === id)) u.push(`type d’entreprise « ${t.nom} »`);
  } else {
    if (c.pnj.lignes.some((l) => l.typeEntreprise === id)) u.push('PNJ initiaux');
  }
  return u;
}

export { estEntiteListe };
