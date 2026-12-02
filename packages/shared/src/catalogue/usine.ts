import batiments from './usine/batiments.json' with { type: 'json' };
import detaillants from './usine/detaillants.json' with { type: 'json' };
import entreprises from './usine/entreprises.json' with { type: 'json' };
import pnj from './usine/pnj.json' with { type: 'json' };
import population from './usine/population.json' with { type: 'json' };
import ressources from './usine/ressources.json' with { type: 'json' };
import vehicules from './usine/vehicules.json' with { type: 'json' };
import type { Catalogue } from './types.js';
import { validerCatalogue } from './validation.js';

/** Jeu de données d'usine (valeurs plausibles, non équilibrées : l'utilisateur règle depuis l'admin). */
export const CATALOGUE_USINE: Catalogue = {
  ressources,
  batiments,
  vehicules,
  entreprises,
  population,
  detaillants,
  pnj,
} as unknown as Catalogue;

const problemes = validerCatalogue(CATALOGUE_USINE);
if (problemes.length > 0)
  throw new Error(`Jeu de données d’usine invalide : ${problemes.join(' ; ')}`);
