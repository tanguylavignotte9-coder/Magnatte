/** Version du schéma de l'état du monde (sera migrée à chaque changement de schéma). */
export const SIMULATION_SCHEMA_VERSION = 1;

/** Le moteur de simulation arrive au prompt 2 : ce paquet ne contient aucune logique de jeu. */
export function simulationInfo(): { schemaVersion: number } {
  return { schemaVersion: SIMULATION_SCHEMA_VERSION };
}
