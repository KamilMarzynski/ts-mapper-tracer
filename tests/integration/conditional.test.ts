import { describe, expect, test } from 'bun:test';
import { traceMapping } from '../../src/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(import.meta.dir, '../fixtures/conditional-mapper');

describe('conditional mapper integration', () => {
  test('detects conditional mapping to dateInput with conditional confidence', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
    });

    expect(result.diagnostics.filter(d => d.level === 'error')).toHaveLength(0);

    const dateEdges = result.edges.filter(e => e.target.path === 'dateInput');
    expect(dateEdges.length).toBeGreaterThanOrEqual(1);

    // Both if/else branches should be detected as conditional confidence
    expect(dateEdges.some(e => e.confidence === 'conditional')).toBe(true);

    // Should detect source fields from both branches
    const sourceFullPaths = dateEdges.flatMap(e =>
      e.sourceFields?.map(sf => sf.fullPath) ?? [e.source.fullPath]
    );
    expect(sourceFullPaths.some(p => p.includes('buildingYear'))).toBe(true);
    expect(sourceFullPaths.some(p => p.includes('createdDate'))).toBe(true);
  });
});
