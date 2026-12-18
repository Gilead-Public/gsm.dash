import { describe, it, expect } from 'vitest';
import { flagSeverity } from '../src/scales/flags.js';

describe('flag scale', () => {
  it('maps flags to severities with NA for null', () => {
    expect([2, -2, 1, -1, 0, null].map(flagSeverity)).toEqual(['red', 'red', 'amber', 'amber', 'green', 'na']);
  });
});
