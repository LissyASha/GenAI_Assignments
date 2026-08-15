/**
 * Property 5: Configuration toggle correctness
 * Feature: visual-qa-automation, Property 5: Configuration toggle correctness
 *
 * Validates: Requirements 2.4, 2.5, 2.7
 *
 * For any combination of boolean toggle values, the system's reported available
 * workflows match exactly the set of toggles that are true (with the regression caveat).
 *
 * - currentSprint available ↔ currentSprintEnabled === true
 * - regression available ↔ regressionEnabled === true AND at least one mode is enabled
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { getWorkflowAvailability } from '../../src/utils/workflow-availability';
import type { MenuConfig } from '../../src/types';

// Arbitrary for generating random MenuConfig objects
const menuConfigArb = fc.record({
  currentSprintEnabled: fc.boolean(),
  regressionEnabled: fc.boolean(),
  modes: fc.record({
    pixelEnabled: fc.boolean(),
    textEnabled: fc.boolean(),
    hybridEnabled: fc.boolean(),
  }),
});

describe('Feature: visual-qa-automation, Property 5: Configuration toggle correctness', () => {
  it('currentSprint is available if and only if currentSprintEnabled is true', () => {
    /**
     * Validates: Requirements 2.4
     */
    fc.assert(
      fc.property(menuConfigArb, (config: MenuConfig) => {
        const availability = getWorkflowAvailability(config);
        expect(availability.currentSprintAvailable).toBe(config.currentSprintEnabled);
      }),
      { numRuns: 100 }
    );
  });

  it('regression is available if and only if regressionEnabled is true AND at least one mode is enabled', () => {
    /**
     * Validates: Requirements 2.5, 2.7
     */
    fc.assert(
      fc.property(menuConfigArb, (config: MenuConfig) => {
        const availability = getWorkflowAvailability(config);

        const atLeastOneModeEnabled =
          config.modes.pixelEnabled ||
          config.modes.textEnabled ||
          config.modes.hybridEnabled;

        const expectedRegressionAvailable =
          config.regressionEnabled && atLeastOneModeEnabled;

        expect(availability.regressionAvailable).toBe(expectedRegressionAvailable);
      }),
      { numRuns: 100 }
    );
  });

  it('when regressionEnabled is true but all mode toggles are false, regression is NOT available', () => {
    /**
     * Validates: Requirements 2.7
     */
    fc.assert(
      fc.property(
        fc.boolean(), // currentSprintEnabled (can be anything)
        (currentSprintEnabled) => {
          const config: MenuConfig = {
            currentSprintEnabled,
            regressionEnabled: true,
            modes: {
              pixelEnabled: false,
              textEnabled: false,
              hybridEnabled: false,
            },
          };

          const availability = getWorkflowAvailability(config);
          expect(availability.regressionAvailable).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('the set of available workflows exactly matches the set of true toggles (with regression caveat)', () => {
    /**
     * Validates: Requirements 2.4, 2.5, 2.7
     */
    fc.assert(
      fc.property(menuConfigArb, (config: MenuConfig) => {
        const availability = getWorkflowAvailability(config);

        // Build the expected set of available workflows
        const expectedAvailable: string[] = [];
        if (config.currentSprintEnabled) {
          expectedAvailable.push('current-sprint');
        }
        if (config.regressionEnabled && (config.modes.pixelEnabled || config.modes.textEnabled || config.modes.hybridEnabled)) {
          expectedAvailable.push('regression');
        }

        // Build the actual set from availability result
        const actualAvailable: string[] = [];
        if (availability.currentSprintAvailable) {
          actualAvailable.push('current-sprint');
        }
        if (availability.regressionAvailable) {
          actualAvailable.push('regression');
        }

        expect(actualAvailable).toEqual(expectedAvailable);
      }),
      { numRuns: 100 }
    );
  });
});
