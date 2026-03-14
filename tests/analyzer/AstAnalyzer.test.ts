import { describe, expect, test } from 'bun:test';
import { AstAnalyzer } from '../../src/analyzer/AstAnalyzer.js';
import { ProgramLoader } from '../../src/loader/ProgramLoader.js';
import { MapperDiscovery } from '../../src/discovery/MapperDiscovery.js';
import { getBuiltinRecognizers } from '../../src/analyzer/recognizers/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(import.meta.dir, '../fixtures/simple-mapper');

describe('AstAnalyzer', () => {
  const loader = new ProgramLoader();
  const loadResult = loader.load({
    tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
    fromName: 'Source',
    toName: 'Target',
    discovery: 'crawl',
  });

  const discovery = new MapperDiscovery();
  const discoveryResult = discovery.discover(
    loadResult.sourceFiles,
    loadResult.fromClass,
    loadResult.toClass
  );

  test('analyzes SimpleMapper.mapSourceToTarget producing 3 direct edges', () => {
    const sourceTypes = new Set(discoveryResult.fromTypeGraph.keys());
    const targetTypes = new Set(discoveryResult.toTypeGraph.keys());

    const analyzer = new AstAnalyzer(
      getBuiltinRecognizers(),
      discoveryResult.mapperClassNames,
      sourceTypes,
      targetTypes,
      Infinity
    );

    const mapper = discoveryResult.mappers[0];
    const edges = analyzer.analyzeMethod(mapper.method);

    expect(edges.length).toBeGreaterThanOrEqual(3);

    const fullNameEdge = edges.find(e => e.target.path === 'fullName');
    expect(fullNameEdge).toBeDefined();
    expect(fullNameEdge!.source.fullPath).toBe('Source.name');
    expect(fullNameEdge!.confidence).toBe('direct');

    const ageEdge = edges.find(e => e.target.path === 'userAge');
    expect(ageEdge).toBeDefined();
    expect(ageEdge!.source.fullPath).toBe('Source.age');
    expect(ageEdge!.confidence).toBe('direct');

    const cityEdge = edges.find(e => e.target.path === 'city');
    expect(cityEdge).toBeDefined();
    expect(cityEdge!.source.fullPath).toBe('Source.address.city');
    expect(cityEdge!.confidence).toBe('direct');
  });

  test('all edges include through chain with mapper reference', () => {
    const sourceTypes = new Set(discoveryResult.fromTypeGraph.keys());
    const targetTypes = new Set(discoveryResult.toTypeGraph.keys());

    const analyzer = new AstAnalyzer(
      getBuiltinRecognizers(),
      discoveryResult.mapperClassNames,
      sourceTypes,
      targetTypes,
      Infinity
    );

    const mapper = discoveryResult.mappers[0];
    const edges = analyzer.analyzeMethod(mapper.method);

    for (const edge of edges) {
      expect(edge.through.length).toBeGreaterThanOrEqual(1);
      expect(edge.through[0].className).toBe('SimpleMapper');
      expect(edge.through[0].methodName).toBe('mapSourceToTarget');
    }
  });

  test('respects maxDepth limit', () => {
    const sourceTypes = new Set(discoveryResult.fromTypeGraph.keys());
    const targetTypes = new Set(discoveryResult.toTypeGraph.keys());

    const analyzer = new AstAnalyzer(
      getBuiltinRecognizers(),
      discoveryResult.mapperClassNames,
      sourceTypes,
      targetTypes,
      0 // depth 0 = don't recurse
    );

    // Depth 0 should still analyze the top-level method
    const mapper = discoveryResult.mappers[0];
    const edges = analyzer.analyzeMethod(mapper.method, 0);
    expect(edges.length).toBeGreaterThanOrEqual(3);

    // Depth 1 with maxDepth 0 should return empty
    const noEdges = analyzer.analyzeMethod(mapper.method, 1);
    expect(noEdges).toHaveLength(0);
  });
});
