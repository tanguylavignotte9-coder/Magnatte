import { describe, expect, it } from 'vitest';
import { SIMULATION_SCHEMA_VERSION, simulationInfo } from './index.js';

describe('simulation', () => {
  it('expose la version du schéma', () => {
    expect(simulationInfo()).toEqual({ schemaVersion: SIMULATION_SCHEMA_VERSION });
  });
});
