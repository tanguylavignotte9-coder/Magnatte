/** Favoris du joueur : biens et villes épinglés, gardés dans le navigateur (préférence personnelle). */
export interface Favoris {
  biens: string[];
  lieux: number[];
}

const CLE = 'magnatte.favoris';
const abonnes = new Set<() => void>();

export function lireFavoris(): Favoris {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) ?? 'null') as Partial<Favoris> | null;
    return {
      biens: Array.isArray(brut?.biens) ? brut.biens.filter((x) => typeof x === 'string') : [],
      lieux: Array.isArray(brut?.lieux) ? brut.lieux.filter((x) => typeof x === 'number') : [],
    };
  } catch {
    return { biens: [], lieux: [] };
  }
}

function ecrire(f: Favoris): void {
  try {
    localStorage.setItem(CLE, JSON.stringify(f));
  } catch {
    /* stockage indisponible : les favoris durent le temps de la page */
    memoire = f;
  }
  for (const a of abonnes) a();
}
let memoire: Favoris | null = null;

export const favoris = (): Favoris => memoire ?? lireFavoris();

export function basculerBien(id: string): void {
  const f = favoris();
  ecrire({
    ...f,
    biens: f.biens.includes(id) ? f.biens.filter((x) => x !== id) : [...f.biens, id],
  });
}

export function basculerLieu(id: number): void {
  const f = favoris();
  ecrire({
    ...f,
    lieux: f.lieux.includes(id) ? f.lieux.filter((x) => x !== id) : [...f.lieux, id],
  });
}

export function abonnerFavoris(rappel: () => void): () => void {
  abonnes.add(rappel);
  return () => abonnes.delete(rappel);
}
