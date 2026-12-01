import {
  CATEGORIES_TRACE,
  GRAVITES_TRACE,
  type FiltreTrace,
  SUIVI_VIDE,
  type CategorieTrace,
  type EtatTrace,
  type EvenementSimule,
  type EvenementTrace,
  type GraviteTrace,
  type NiveauTrace,
  type SuiviCible,
} from '@magnatte/shared';
import { configurerTrace } from '@magnatte/simulation';

export interface ReglagesTrace {
  niveau: () => NiveauTrace;
  taille: () => number;
}

export interface ChampsServeur {
  acteurId?: number | null;
  acteur?: string | null;
  gravite?: GraviteTrace;
  detail?: Record<string, unknown>;
}

/**
 * Tampon circulaire des événements du serveur et de la simulation (menu Debug). Tout est en mémoire : rien n'est
 * écrit sur disque. Le moteur y branche le collecteur de la simulation à chaque tick (niveau relu des variables) ;
 * le serveur y ajoute ses propres événements (joueurs, variables, connexions, persistance, erreurs).
 */
export class Trace {
  private tampon: (EvenementTrace | undefined)[] = [];
  private capacite = 0;
  private dernierId = 0;
  private suiviCourant: SuiviCible = SUIVI_VIDE;
  private tickCourant = 0;
  /** Nombre d'événements produits depuis le démarrage, par catégorie (au-delà du tampon). */
  readonly totaux: Record<CategorieTrace, number> = Object.fromEntries(
    CATEGORIES_TRACE.map((c) => [c, 0]),
  ) as Record<CategorieTrace, number>;
  readonly ecouteurs = new Set<() => void>();

  constructor(private readonly reglages: ReglagesTrace) {}

  get niveau(): NiveauTrace {
    return this.reglages.niveau();
  }

  get suivi(): SuiviCible {
    return this.suiviCourant;
  }

  definirSuivi(suivi: SuiviCible): void {
    this.suiviCourant = suivi;
  }

  /** Branche le collecteur sur la simulation (avant chaque tick). */
  installer(tick: number): void {
    this.tickCourant = tick;
    this.ajusterCapacite();
    configurerTrace({
      sortie: this.sortieSimulation,
      niveau: this.reglages.niveau(),
      suivi: this.suiviCourant,
    });
  }

  /** Débranche le collecteur (arrêt du moteur, tests). */
  retirer(): void {
    configurerTrace({ sortie: null, niveau: 0 });
  }

  private readonly sortieSimulation = (e: EvenementSimule, suivi: boolean): void => {
    this.ecrire({ ...e, id: 0, suivi });
  };

  /** Événement du serveur (niveau minimal « résumé » ; rien quand la trace est désactivée). */
  serveur(
    categorie: CategorieTrace,
    type: string,
    message: string,
    c: ChampsServeur = {},
    niveau: 1 | 2 = 1,
  ): void {
    if (this.reglages.niveau() < niveau) return;
    this.ecrire({
      id: 0,
      tick: this.tickCourant,
      categorie,
      type,
      gravite: c.gravite ?? 'info',
      niveau,
      acteurId: c.acteurId ?? null,
      acteur: c.acteur ?? null,
      bienId: null,
      bien: null,
      lieuId: null,
      lieu: null,
      vehicule: null,
      message,
      detail: c.detail ?? {},
      suivi: false,
    });
  }

  private ajusterCapacite(): void {
    const voulue = Math.max(1, Math.floor(this.reglages.taille()));
    if (voulue === this.capacite) return;
    const recents = this.depuis(this.dernierId - voulue, voulue);
    this.capacite = voulue;
    this.tampon = new Array<EvenementTrace | undefined>(voulue);
    for (const e of recents) this.tampon[(e.id - 1) % voulue] = e;
  }

  private ecrire(e: EvenementTrace): void {
    if (this.capacite === 0) this.ajusterCapacite();
    e.id = ++this.dernierId;
    this.tampon[(e.id - 1) % this.capacite] = e;
    this.totaux[e.categorie]++;
  }

  /** Événements d'identifiant supérieur à `apresId`, du plus ancien au plus récent (au plus `max`). */
  depuis(apresId: number, max = Number.POSITIVE_INFINITY): EvenementTrace[] {
    const debut = Math.max(apresId + 1, this.dernierId - this.capacite + 1, 1);
    const fin = Math.min(this.dernierId, debut + max - 1);
    const sortie: EvenementTrace[] = [];
    for (let id = debut; id <= fin; id++) {
      const e = this.tampon[(id - 1) % this.capacite];
      if (e !== undefined && e.id === id) sortie.push(e);
    }
    return sortie;
  }

  /** Les `n` derniers événements. */
  recents(n: number): EvenementTrace[] {
    return this.depuis(this.dernierId - n, n);
  }

  get dernier(): number {
    return this.dernierId;
  }

  etat(): EtatTrace {
    return {
      niveau: this.reglages.niveau(),
      tampon: this.capacite,
      nombre: Math.min(this.dernierId, this.capacite),
      dernierId: this.dernierId,
      suivi: this.suiviCourant,
    };
  }

  prevenir(): void {
    for (const f of this.ecouteurs) f();
  }
}

/** Filtre de trace depuis les paramètres d'une requête (listes séparées par des virgules, valeurs inconnues ignorées). */
export function filtreDepuisRequete(q: URLSearchParams): FiltreTrace {
  const liste = <T extends string>(nom: string, valides: readonly T[]): T[] =>
    (q.get(nom) ?? '').split(',').filter((x): x is T => (valides as readonly string[]).includes(x));
  const nombre = (nom: string): number | null => {
    const v = q.get(nom);
    return v !== null && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
  };
  return {
    categories: liste('categories', CATEGORIES_TRACE),
    gravites: liste('gravites', GRAVITES_TRACE),
    acteur: q.get('acteur') ?? '',
    bien: q.get('bien') ?? '',
    lieu: q.get('lieu') ?? '',
    vehicule: nombre('vehicule'),
    texte: q.get('texte') ?? '',
    tickMin: nombre('tickMin'),
    tickMax: nombre('tickMax'),
    suiviSeulement: q.get('suiviSeulement') === '1',
  };
}
