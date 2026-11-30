/**
 * Constantes graphiques de la carte : purement visuelles, sans effet sur les règles du jeu. Elles règlent
 * la forme des côtes et du relief générés à partir de la graine du monde.
 */
export const GEO = {
  /** Rayon des disques de terre autour d'un lieu (minimum, variation). */
  rayonLieu: { min: 62, variation: 28 },
  /** Distance maximale entre deux disques le long d'une route. */
  pasRoute: 34,
  rayonRoute: { min: 30, variation: 16 },
  /** Disques de remplissage par masse (relief des côtes) : nombre, rayon, dispersion autour du centre. */
  remplissage: { nombre: 10, rayon: { min: 44, variation: 40 }, dispersion: 0.55 },
  /** Largeur d'un détroit : un quart de l'écart entre les deux masses de chaque côté, au moins ceci. */
  margeDetroit: 18,
  /** Rayon minimal d'un disque de terre, quand le détroit le limite. */
  rayonMin: 26,
  /** Estuaire d'un port : rayon du chenal, dégagement de sécurité autour des lieux, pas entre deux disques. */
  chenal: { rayon: 13, degagement: 6, pas: 14, essais: 24, extra: 20 },
  /** Forêts : nombre par masse, rayon. Collines : nombre par masse. */
  forets: { nombre: 7, rayon: { min: 16, variation: 22 } },
  collines: { nombre: 26 },
  /** Largeur du plateau continental (eaux peu profondes) autour de la terre. */
  plateau: 20,
} as const;
