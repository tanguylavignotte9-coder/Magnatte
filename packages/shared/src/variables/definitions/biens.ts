import { BIENS, type BienData } from '../../data/index.js';
import type { VariableDefinition } from '../types.js';
import { variable as v } from './aide.js';

const arrondi = (x: number): number => Math.round(x * 10000) / 10000;

/** Génère les variables d'un bien à partir de son fichier de données. */
function variablesDuBien(b: BienData): VariableDefinition[] {
  const nom = `« ${b.nom} »`;
  const out: VariableDefinition[] = [
    v(
      'Économie',
      `economie.prix_base.${b.id}`,
      `Prix de base : ${b.nom}`,
      'montant',
      '',
      arrondi(b.prixBase / 10),
      arrondi(b.prixBase * 10),
      b.prixBase,
      `Prix autour duquel le prix local du bien ${nom} fluctue quand le stock couvre la demande.`,
    ),
    v(
      'Économie',
      `economie.elasticite.${b.id}`,
      `Élasticité de la demande : ${b.nom}`,
      'nombre',
      '',
      0,
      5,
      b.elasticite,
      `Sensibilité de la demande des ménages au prix pour le bien ${nom} (0 = insensible).`,
    ),
    v(
      'Population',
      `population.panier.${b.id}`,
      `Panier : ${b.nom}`,
      'nombre',
      'unités/jour/1000 hab.',
      0,
      Math.max(10, b.panier * 20),
      b.panier,
      `Quantité de ${nom} consommée chaque jour par 1 000 habitants.`,
    ),
    v(
      'Transport',
      `transport.volume.${b.id}`,
      `Volume : ${b.nom}`,
      'nombre',
      'unités de charge',
      0.01,
      100,
      b.volume,
      `Encombrement d’une unité de ${nom} dans un véhicule.`,
    ),
  ];
  if (b.recette !== undefined) {
    out.push(
      v(
        'Production',
        `production.rendement.${b.id}`,
        `Rendement : ${b.nom}`,
        'nombre',
        '× capacité',
        0.1,
        100,
        b.recette.rendement,
        `Production de ${nom} par unité de capacité et par jour.`,
      ),
    );
    for (const [intrant, qte] of Object.entries(b.recette.intrants)) {
      const nomIntrant = BIENS.find((x) => x.id === intrant)?.nom ?? intrant;
      out.push(
        v(
          'Production',
          `production.intrant.${b.id}.${intrant}`,
          `Recette ${b.nom} : ${nomIntrant}`,
          'nombre',
          'unités',
          0,
          50,
          qte,
          `Quantité de « ${nomIntrant} » nécessaire pour produire 1 unité de ${nom}.`,
        ),
      );
    }
  } else {
    out.push(
      v(
        'Production',
        `production.rendement.${b.id}`,
        `Rendement : ${b.nom}`,
        'nombre',
        '× capacité',
        0.1,
        100,
        1,
        `Production de ${nom} par unité de capacité et par jour sur un site de ressources.`,
      ),
    );
  }
  return out;
}

export const VARIABLES_BIENS: readonly VariableDefinition[] = BIENS.flatMap(variablesDuBien);
