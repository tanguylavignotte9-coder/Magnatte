/**
 * Constantes graphiques de la carte : purement visuelles, sans effet sur les règles du jeu. Elles règlent
 * la forme des côtes et du relief, un champ de bruit fractal seedé qui est seuillé puis contouré.
 */
export const GEO = {
  /** Pas de la grille d'échantillonnage du champ (unités de carte) et marge autour des lieux. */
  pas: 5,
  marge: 190,
  /** Seuil de la côte : le champ de terre doit dépasser cette valeur pour être de la terre. */
  seuil: 0.64,
  /** Bruit fractal : longueur d'onde de base, nombre d'octaves, amplitude, persistance. */
  bruit: { onde: 130, octaves: 4, amplitude: 0.46, persistance: 0.5 },
  /** Lieux : étendue du relief autour d'un lieu, et d'une route (écart type d'une gaussienne). */
  rayonLieu: { min: 54, variation: 22 },
  rayonRoute: 34,
  poidsRoute: 0.55,
  pasRoute: 26,
  /** Remplissage de chaque masse (bosses larges qui donnent baies et caps) : nombre, rayon, dispersion. */
  remplissage: { nombre: 9, rayon: { min: 50, variation: 40 }, dispersion: 0.6, poids: 0.3 },
  /** Renfort de terre sous chaque lieu pour qu'il reste toujours sur la terre. */
  renfort: { poids: 0.9, rayon: 16 },
  /** Largeur d'un détroit : un quart de l'écart entre les deux masses de chaque côté, au moins ceci. */
  margeDetroit: 18,
  /** Ondulation de la frontière du détroit, en part de sa largeur. */
  ondulationDetroit: 0.35,
  /** Estuaire d'un port : largeur, longueur de chenal en plus, distance entre le port et le chenal. */
  chenal: { largeur: 6, force: 2.2, essais: 24, extra: 24, depart: 11, rayonMesure: 4, pas: 8 },
  /** Lacs : nombre par masse, rayon, essais pour en placer un à l'écart des lieux et des routes. */
  lacs: { nombre: 2, rayon: { min: 14, variation: 12 }, essais: 40, degagement: 22 },
  /** Niveaux de contour : plateau continental, plaine haute (relief), forêts. */
  niveaux: { plateau: 0.14, haut: 0.62, foret: 0.1 },
  /** Forêts : bruit propre (longueur d'onde), distance minimale à la côte (niveau du champ). */
  forets: { onde: 70, seuil: 0.3, abri: 0.2 },
  collines: { nombre: 26 },
  /** Lissage des côtes : itérations de Chaikin. */
  lissage: 2,
} as const;
