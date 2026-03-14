import { describe, expect, test } from 'bun:test';
import { MappingGraphBuilder } from '../../src/graph/MappingGraphBuilder.js';
import type { MappingEdge, FieldPath } from '../../src/types/index.js';

function makeEdge(overrides: Partial<MappingEdge> & { sourceFullPath: string; targetFullPath: string }): MappingEdge {
  const { sourceFullPath, targetFullPath, ...rest } = overrides;
  const [sCls, ...sParts] = sourceFullPath.split('.');
  const [tCls, ...tParts] = targetFullPath.split('.');
  return {
    source: { className: sCls, path: sParts.join('.'), fullPath: sourceFullPath, type: 'string', isLeaf: true },
    target: { className: tCls, path: tParts.join('.'), fullPath: targetFullPath, type: 'string', isLeaf: true },
    confidence: 'direct',
    through: [],
    assignmentLocation: { className: 'M', methodName: 'm', filePath: 'f.ts', line: 1 },
    ...rest,
  };
}

function makeFieldPath(fullPath: string): FieldPath {
  const [cls, ...parts] = fullPath.split('.');
  return { className: cls, path: parts.join('.'), fullPath, type: 'string', isLeaf: true };
}

describe('MappingGraphBuilder', () => {
  test('deduplicates edges by source+target, keeping lowest confidence', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.y', confidence: 'direct' }),
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.y', confidence: 'computed' }),
    ]);

    const graph = builder.build('all', [], []);
    expect(graph.edges).toHaveLength(1);
    // "lowest" = most cautious = higher index in CONFIDENCE_ORDER = 'computed'
    expect(graph.edges[0].confidence).toBe('computed');
  });

  test('merges through arrays during deduplication', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({
        sourceFullPath: 'A.x', targetFullPath: 'B.y',
        through: [{ className: 'M1', methodName: 'm1', filePath: 'f1.ts', line: 1 }],
      }),
      makeEdge({
        sourceFullPath: 'A.x', targetFullPath: 'B.y',
        through: [{ className: 'M2', methodName: 'm2', filePath: 'f2.ts', line: 2 }],
      }),
    ]);

    const graph = builder.build('all', [], []);
    expect(graph.edges[0].through).toHaveLength(2);
  });

  test('applies confidence threshold filter', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.x', confidence: 'direct' }),
      makeEdge({ sourceFullPath: 'A.y', targetFullPath: 'B.y', confidence: 'computed' }),
      makeEdge({ sourceFullPath: 'A.z', targetFullPath: 'B.z', confidence: 'conditional' }),
      makeEdge({ sourceFullPath: 'A.w', targetFullPath: 'B.w', confidence: 'opaque' }),
    ]);

    const graphDirect = builder.build('direct', [], []);
    expect(graphDirect.edges).toHaveLength(1);

    const graphComputed = builder.build('computed', [], []);
    expect(graphComputed.edges).toHaveLength(2);

    const graphAll = builder.build('all', [], []);
    expect(graphAll.edges).toHaveLength(4);
  });

  test('computes unmapped source fields', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.x' }),
    ]);

    const sourceLeafs = [makeFieldPath('A.x'), makeFieldPath('A.y'), makeFieldPath('A.z')];
    const targetLeafs = [makeFieldPath('B.x')];

    const graph = builder.build('all', sourceLeafs, targetLeafs);
    expect(graph.unmappedSourceFields).toHaveLength(2);
    expect(graph.unmappedSourceFields.map(f => f.fullPath)).toContain('A.y');
    expect(graph.unmappedSourceFields.map(f => f.fullPath)).toContain('A.z');
  });

  test('computes unmapped target fields', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.x' }),
    ]);

    const sourceLeafs = [makeFieldPath('A.x')];
    const targetLeafs = [makeFieldPath('B.x'), makeFieldPath('B.y')];

    const graph = builder.build('all', sourceLeafs, targetLeafs);
    expect(graph.unmappedTargetFields).toHaveLength(1);
    expect(graph.unmappedTargetFields[0].fullPath).toBe('B.y');
  });

  test('aggregates diagnostics', () => {
    const builder = new MappingGraphBuilder();
    builder.addDiagnostics([
      { level: 'warning', code: 'TEST', message: 'test warning' },
    ]);

    const graph = builder.build('all', [], []);
    expect(graph.diagnostics).toHaveLength(1);
    expect(graph.diagnostics[0].code).toBe('TEST');
  });
});
