/** Refus d'une règle de jeu : le message est en français et destiné au joueur. */
export class ErreurJeu extends Error {
  override name = 'ErreurJeu';
}

/** Lève une `ErreurJeu` si la condition est fausse. */
export function exiger(condition: boolean, message: string): asserts condition {
  if (!condition) throw new ErreurJeu(message);
}
