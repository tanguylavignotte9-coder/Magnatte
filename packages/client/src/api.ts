export class ErreurApi extends Error {
  override name = 'ErreurApi';
  constructor(
    message: string,
    readonly statut: number,
  ) {
    super(message);
  }
}

/** Appel JSON au serveur. Les erreurs portent le message français du serveur. */
export async function appeler<T>(
  methode: 'GET' | 'POST',
  chemin: string,
  corps?: Record<string, unknown>,
): Promise<T> {
  let reponse: Response;
  try {
    reponse = await fetch(chemin, {
      method: methode,
      credentials: 'same-origin',
      ...(corps === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }),
    });
  } catch {
    throw new ErreurApi('Le serveur ne répond pas.', 0);
  }
  let donnees: unknown = null;
  try {
    donnees = await reponse.json();
  } catch {
    /* corps vide ou illisible */
  }
  if (!reponse.ok) {
    const message =
      typeof donnees === 'object' && donnees !== null && 'erreur' in donnees
        ? String(donnees.erreur)
        : 'Une erreur est survenue.';
    throw new ErreurApi(message, reponse.status);
  }
  return donnees as T;
}

export const lire = <T>(chemin: string): Promise<T> => appeler<T>('GET', chemin);
export const envoyer = <T>(chemin: string, corps: Record<string, unknown> = {}): Promise<T> =>
  appeler<T>('POST', chemin, corps);

export const messageErreur = (erreur: unknown): string =>
  erreur instanceof Error ? erreur.message : 'Une erreur est survenue.';
