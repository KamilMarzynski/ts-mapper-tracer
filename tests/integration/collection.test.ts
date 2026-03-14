import { describe, expect, test } from 'bun:test';
import { traceMapping } from '../../src/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(import.meta.dir, '../fixtures/collection-mapper');

describe('collection mapper integration', () => {
  test('detects collection mapping from source.items to target.mappedItems', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
    });

    expect(result.diagnostics.filter(d => d.level === 'error')).toHaveLength(0);

    const itemsEdge = result.edges.find(e => e.target.path === 'mappedItems');
    expect(itemsEdge).toBeDefined();
    expect(itemsEdge!.source.fullPath).toContain('items');
  });
});
