import { describe, expect, test } from 'bun:test';
import { resolveConfig } from '../../src/config/defaults.js';

describe('resolveConfig', () => {
  test('applies defaults for minimal config', () => {
    const result = resolveConfig({
      tsconfig: './tsconfig.json',
      from: 'Project',
      to: 'SubsidyDTO',
    });

    expect(result.fromName).toBe('Project');
    expect(result.fromFile).toBeUndefined();
    expect(result.toName).toBe('SubsidyDTO');
    expect(result.toFile).toBeUndefined();
    expect(result.discovery).toBe('crawl');
    expect(result.maxDepth).toBe(Infinity);
    expect(result.confidenceThreshold).toBe('all');
    expect(result.output).toEqual(['graph']);
    expect(result.customRecognizers).toBeUndefined();
  });

  test('resolves object-form from/to', () => {
    const result = resolveConfig({
      tsconfig: './tsconfig.json',
      from: { name: 'Project', file: 'src/models/Project.ts' },
      to: { name: 'DTO', file: 'src/dto/DTO.ts' },
    });

    expect(result.fromName).toBe('Project');
    expect(result.fromFile).toBe('src/models/Project.ts');
    expect(result.toName).toBe('DTO');
    expect(result.toFile).toBe('src/dto/DTO.ts');
  });

  test('preserves user-provided values', () => {
    const result = resolveConfig({
      tsconfig: './tsconfig.json',
      from: 'A',
      to: 'B',
      maxDepth: 3,
      confidenceThreshold: 'computed',
      output: ['graph', 'metadata'],
      discovery: { include: ['src/**/*.ts'] },
    });

    expect(result.maxDepth).toBe(3);
    expect(result.confidenceThreshold).toBe('computed');
    expect(result.output).toEqual(['graph', 'metadata']);
    expect(result.discovery).toEqual({ include: ['src/**/*.ts'] });
  });
});
