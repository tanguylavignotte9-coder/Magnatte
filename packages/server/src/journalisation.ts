/** Sortie de journal du serveur (console par défaut, remplaçable dans les tests). */
export interface SortieLog {
  info: (message: string) => void;
  erreur: (message: string) => void;
}

export const consoleServeur: SortieLog = {
  info: (message) => console.log(message),
  erreur: (message) => console.error(message),
};

export const silencieux: SortieLog = { info: () => undefined, erreur: () => undefined };
