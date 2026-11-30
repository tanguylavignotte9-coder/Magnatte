/** Erreur attendue (entrée invalide, droits insuffisants…) : son message, en français, est montré à l'utilisateur. */
export class ErreurMetier extends Error {
  override name = 'ErreurMetier';
  constructor(
    message: string,
    readonly statut: number = 400,
  ) {
    super(message);
  }
}
