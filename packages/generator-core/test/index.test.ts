import { describe, expect, it } from 'vitest';
import { CORE_API_VERSION } from '../src/index';

describe('generator-core', () => {
  it('exports API version', () => {
    expect(CORE_API_VERSION).toBe(1);
  });
});
