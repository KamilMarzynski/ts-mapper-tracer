import { describe, expect, test } from 'bun:test';
import { traceMapping } from '../../src/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(import.meta.dir, '../fixtures/simple-mapper');

describe('traceMapping integration', () => {
  test('traces simple Source → Target mapping', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
    });

    expect(result.diagnostics.filter(d => d.level === 'error')).toHaveLength(0);
    expect(result.edges.length).toBeGreaterThanOrEqual(3);

    const fullNameEdge = result.edges.find(e => e.target.path === 'fullName');
    expect(fullNameEdge).toBeDefined();
    expect(fullNameEdge!.source.fullPath).toBe('Source.name');
    expect(fullNameEdge!.confidence).toBe('direct');

    const ageEdge = result.edges.find(e => e.target.path === 'userAge');
    expect(ageEdge).toBeDefined();
    expect(ageEdge!.source.fullPath).toBe('Source.age');

    const cityEdge = result.edges.find(e => e.target.path === 'city');
    expect(cityEdge).toBeDefined();
    expect(cityEdge!.source.fullPath).toBe('Source.address.city');
  });

  test('returns error diagnostic for missing class', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'NonExistent',
      to: 'Target',
    });

    expect(result.edges).toHaveLength(0);
    expect(result.diagnostics.some(d => d.code === 'CLASS_NOT_FOUND')).toBe(true);
  });

  test('produces documentation output when requested', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
      output: ['graph', 'documentation'],
    });

    expect(result.documentation).toBeDefined();
    expect(result.documentation!.summary.totalEdges).toBeGreaterThanOrEqual(3);
    expect(result.documentation!.mappings.length).toBeGreaterThanOrEqual(3);
  });

  test('produces metadata output when requested', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
      output: ['graph', 'metadata'],
    });

    expect(result.metadata).toBeDefined();
    expect(result.metadata!.fields['fullName']).toBeDefined();
    expect(result.metadata!.fields['fullName'].references[0].sourceClass).toBe('Source');
    expect(result.metadata!.fields['fullName'].references[0].sourceProperty).toBe('name');
  });

  test('respects confidence threshold', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
      confidenceThreshold: 'direct',
    });

    // All simple-mapper edges should be direct
    for (const edge of result.edges) {
      expect(edge.confidence).toBe('direct');
    }
  });
});
