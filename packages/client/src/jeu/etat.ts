import {
  CHAMPS_MARCHE,
  type ClientMessage,
  type EtatJoueur,
  type FluxNegociants,
  type Intention,
  type MondePublic,
  type ReglesJeu,
  type ServerMessage,
  type SocietePublique,
  type VehiculePublic,
  type VehiculeVisible,
} from '@magnatte/shared';
import type { ConnectionState } from '../connection.js';
import { notifier } from './notifications.js';

export interface MarcheLocal {
  prix: number;
  stock: number;
  cible: number;
  prixHier: number;
}

export interface VehiculeAvecSociete extends VehiculePublic {
  societe: number;
}

/** Tout ce que le client sait du jeu : rempli par les messages du serveur, jamais modifié par le joueur. */
export interface EtatJeu {
  connexion: ConnectionState;
  /** Vrai un court instant après une reconnexion réussie. */
  retablie: boolean;
  monde: MondePublic | null;
  regles: ReglesJeu | null;
  marches: number[] | null;
  joueur: EtatJoueur | null;
  /** Instant local de réception de `joueur` (pour animer les véhicules entre deux ticks). */
  joueurRecuLe: number;
  /** Lieu affiché dans la fiche de ville. */
  lieu: number | null;
  /** Véhicules en mouvement de tous les joueurs (tronçon en cours) et transporteurs simulés en route. */
  vehiculesVisibles: VehiculeVisible[];
  fluxNegociants: FluxNegociants;
  /** Notifications non lues. */
  nonLues: number;
  /** Courants à surligner sur la carte (depuis les analyses). */
  surimpression: { libelle: string; liaisons: { liaison: number; quantite: number }[] } | null;
}

function lireSocieteChoisie(): number | null {
  try {
    const v = Number(localStorage.getItem('magnatte.societe'));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export type DebugMessage = Extract<ServerMessage, { type: 'debug' }>;

export type ReponseServeur = { ok: true; message: string } | { ok: false; erreur: string };

const DELAI_REPONSE_MS = 10_000;

/** Magasin d'état minimal : les vues s'abonnent et se redessinent à chaque changement. */
export class Jeu {
  etat: EtatJeu = {
    connexion: 'connexion',
    retablie: false,
    monde: null,
    regles: null,
    marches: null,
    joueur: null,
    joueurRecuLe: 0,
    lieu: null,
    vehiculesVisibles: [],
    fluxNegociants: [],
    nonLues: 0,
    surimpression: null,
  };
  /** Société active (choisie par le joueur, gardée dans le navigateur). */
  private societeChoisie: number | null = lireSocieteChoisie();
  private readonly abonnes = new Set<() => void>();
  private readonly attentes = new Map<number, (r: ReponseServeur) => void>();
  private prochainId = 1;
  private aEteConnecte = false;
  private minuteurRetablie: number | undefined;
  envoyerMessage: (message: ClientMessage) => boolean = () => false;
  /** Écouteurs du flux de trace (menu Debug) : ils ne déclenchent aucun redessin général. */
  private readonly ecouteursDebug = new Set<(message: DebugMessage) => void>();

  /** S'abonne au flux de trace ; l'abonnement est renvoyé à chaque reconnexion. Retourne la fonction de désabonnement. */
  abonnerDebug(rappel: (message: DebugMessage) => void): () => void {
    this.ecouteursDebug.add(rappel);
    this.envoyerMessage({ type: 'debug', abonne: true });
    return () => {
      this.ecouteursDebug.delete(rappel);
      if (this.ecouteursDebug.size === 0) this.envoyerMessage({ type: 'debug', abonne: false });
    };
  }

  abonner(rappel: () => void): () => void {
    this.abonnes.add(rappel);
    return () => this.abonnes.delete(rappel);
  }

  notifier(): void {
    for (const rappel of [...this.abonnes]) rappel();
  }

  surEtatConnexion(connexion: ConnectionState): void {
    window.clearTimeout(this.minuteurRetablie);
    if (connexion === 'connecte' && this.aEteConnecte) {
      this.etat.retablie = true;
      this.minuteurRetablie = window.setTimeout(() => {
        this.etat.retablie = false;
        this.notifier();
      }, 4000);
    }
    if (connexion === 'connecte') this.aEteConnecte = true;
    if (connexion === 'connecte' && this.ecouteursDebug.size > 0)
      this.envoyerMessage({ type: 'debug', abonne: true });
    if (connexion !== 'connecte')
      this.refuserEnAttente('Connexion perdue : l’action n’a pas été envoyée.');
    this.etat.connexion = connexion;
    this.notifier();
  }

  surMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'monde':
        this.etat.monde = message.monde;
        break;
      case 'regles':
        this.etat.regles = message.regles;
        break;
      case 'marches':
        this.etat.marches = message.valeurs;
        break;
      case 'marche': {
        const g = message.valeurs.length / CHAMPS_MARCHE;
        if (this.etat.marches !== null) {
          this.etat.marches.splice(
            message.lieu * g * CHAMPS_MARCHE,
            message.valeurs.length,
            ...message.valeurs,
          );
        }
        break;
      }
      case 'joueur':
        this.etat.joueur = message.joueur;
        this.etat.joueurRecuLe = Date.now();
        break;
      case 'vehicules':
        this.etat.vehiculesVisibles = message.vehicules;
        break;
      case 'notifications':
        this.etat.nonLues = message.nonLues;
        if (message.derniere !== null) notifier(message.derniere);
        break;
      case 'flux':
        this.etat.fluxNegociants = message.liaisons;
        break;
      case 'debug':
        for (const rappel of [...this.ecouteursDebug]) rappel(message);
        return;
      case 'accuse': {
        const attente = this.attentes.get(message.id);
        this.attentes.delete(message.id);
        attente?.(
          message.ok
            ? { ok: true, message: message.message }
            : { ok: false, erreur: message.erreur },
        );
        return;
      }
      default:
        return;
    }
    this.notifier();
  }

  private refuserEnAttente(erreur: string): void {
    for (const attente of this.attentes.values()) attente({ ok: false, erreur });
    this.attentes.clear();
  }

  /** Envoie une intention ; la réponse arrive dans l'accusé du serveur (ou une erreur de connexion). */
  agir(intention: Intention): Promise<ReponseServeur> {
    const id = this.prochainId++;
    return new Promise((resolve) => {
      this.attentes.set(id, resolve);
      if (!this.envoyerMessage({ type: 'intention', id, intention })) {
        this.attentes.delete(id);
        resolve({ ok: false, erreur: 'Connexion perdue : l’action n’a pas été envoyée.' });
        return;
      }
      window.setTimeout(() => {
        if (this.attentes.delete(id))
          resolve({
            ok: false,
            erreur: 'Le serveur n’a pas répondu. Vérifiez votre état avant de recommencer.',
          });
      }, DELAI_REPONSE_MS);
    });
  }

  // ---------- Lecture ----------

  /** Nombre de biens (déduit de la taille du tableau des marchés). */
  get nbBiens(): number {
    const monde = this.etat.monde;
    return monde === null || this.etat.marches === null
      ? 0
      : this.etat.marches.length / CHAMPS_MARCHE / monde.lieux.length;
  }

  marche(lieu: number, bien: number): MarcheLocal | null {
    const m = this.etat.marches;
    const g = this.nbBiens;
    if (m === null || g === 0) return null;
    const i = (lieu * g + bien) * CHAMPS_MARCHE;
    return { prix: m[i] ?? 0, stock: m[i + 1] ?? 0, cible: m[i + 2] ?? 0, prixHier: m[i + 3] ?? 0 };
  }

  /** Société active : celle que le joueur a choisie, sinon la première. */
  societe(): SocietePublique | undefined {
    const societes = this.etat.joueur?.societes ?? [];
    return societes.find((x) => x.id === this.societeChoisie) ?? societes[0];
  }

  choisirSociete(id: number): void {
    this.societeChoisie = id;
    try {
      localStorage.setItem('magnatte.societe', String(id));
    } catch {
      /* stockage indisponible : le choix vaut pour la session */
    }
    this.notifier();
  }

  vehicules(): VehiculeAvecSociete[] {
    return (this.etat.joueur?.societes ?? []).flatMap((s) =>
      s.vehicules.map((v) => ({ ...v, societe: s.id })),
    );
  }

  /** Tick de jeu estimé maintenant : le dernier tick reçu plus le temps écoulé depuis. */
  tickEstime(): number {
    const j = this.etat.joueur;
    return j === null ? 0 : j.tick + (Date.now() - this.etat.joueurRecuLe) / 60_000;
  }

  /** Instant de jeu estimé maintenant. */
  instantEstime(): number {
    const j = this.etat.joueur;
    return j === null ? Date.now() : j.instantMs + (Date.now() - this.etat.joueurRecuLe);
  }

  prete(): boolean {
    return (
      this.etat.monde !== null &&
      this.etat.regles !== null &&
      this.etat.marches !== null &&
      this.etat.joueur !== null
    );
  }
}
