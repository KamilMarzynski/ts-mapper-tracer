import { describe, expect, test } from 'bun:test';
import { formatDocumentation } from '../../src/formatters/DocumentationFormatter.js';
import { formatMetadata } from '../../src/formatters/MetadataFormatter.js';
import type { MappingGraph, MappingEdge } from '../../src/types/index.js';

function makeTestGraph(): MappingGraph {
  const edges: MappingEdge[] = [
    {
      source: { className: 'Source', path: 'name', fullPath: 'Source.name', type: 'string', isLeaf: true },
      target: { className: 'Target', path: 'fullName', fullPath: 'Target.fullName', type: 'string', isLeaf: true },
      confidence: 'direct',
      transformation: 'direct',
      through: [{ className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 10 }],
      assignmentLocation: { className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 12 },
    },
    {
      source: { className: 'Source', path: 'age', fullPath: 'Source.age', type: 'number', isLeaf: true },
      target: { className: 'Target', path: 'userAge', fullPath: 'Target.userAge', type: 'number', isLeaf: true },
      confidence: 'computed',
      transformation: 'computed',
      through: [{ className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 10 }],
      assignmentLocation: { className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 13 },
    },
  ];

  return {
    edges,
    unmappedSourceFields: [{ className: 'Source', path: 'extra', fullPath: 'Source.extra', type: 'string', isLeaf: true }],
    unmappedTargetFields: [],
    diagnostics: [],
  };
}

describe('DocumentationFormatter', () => {
  test('produces correct summary', () => {
    const graph = makeTestGraph();
    const doc = formatDocumentation(graph);

    expect(doc.summary.sourceClass).toBe('Source');
    expect(doc.summary.targetClass).toBe('Target');
    expect(doc.summary.totalEdges).toBe(2);
    expect(doc.summary.byConfidence.direct).toBe(1);
    expect(doc.summary.byConfidence.computed).toBe(1);
    expect(doc.summary.unmappedSourceCount).toBe(1);
    expect(doc.summary.unmappedTargetCount).toBe(0);
  });

  test('produces mappings grouped by target field', () => {
    const graph = makeTestGraph();
    const doc = formatDocumentation(graph);

    expect(doc.mappings).toHaveLength(2);
    const fullNameMapping = doc.mappings.find(m => m.targetField === 'fullName');
    expect(fullNameMapping).toBeDefined();
    expect(fullNameMapping!.sources[0].path).toBe('Source.name');
  });

  test('collects unique mapper chain', () => {
    const graph = makeTestGraph();
    const doc = formatDocumentation(graph);

    expect(doc.mapperChain).toHaveLength(1);
    expect(doc.mapperChain[0].className).toBe('Mapper');
  });
});

describe('MetadataFormatter', () => {
  test('produces field-keyed metadata', () => {
    const graph = makeTestGraph();
    const meta = formatMetadata(graph);

    expect(meta.targetClass).toBe('Target');
    expect(meta.fields['fullName']).toBeDefined();
    expect(meta.fields['fullName'].references).toHaveLength(1);
    expect(meta.fields['fullName'].references[0].sourceClass).toBe('Source');
    expect(meta.fields['fullName'].references[0].sourceProperty).toBe('name');
    expect(meta.fields['fullName'].references[0].confidence).toBe('direct');
  });

  test('handles multiple edges to same target field', () => {
    const graph = makeTestGraph();
    // Add second edge to fullName
    graph.edges.push({
      source: { className: 'Source', path: 'lastName', fullPath: 'Source.lastName', type: 'string', isLeaf: true },
      target: { className: 'Target', path: 'fullName', fullPath: 'Target.fullName', type: 'string', isLeaf: true },
      confidence: 'conditional',
      through: [],
      assignmentLocation: { className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 14 },
    });

    const meta = formatMetadata(graph);
    expect(meta.fields['fullName'].references).toHaveLength(2);
  });
});
