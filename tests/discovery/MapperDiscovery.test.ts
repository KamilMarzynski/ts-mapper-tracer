import { describe, expect, test } from 'bun:test';
import { MapperDiscovery } from '../../src/discovery/MapperDiscovery.js';
import { ProgramLoader } from '../../src/loader/ProgramLoader.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/simple-mapper');

describe('MapperDiscovery', () => {
  const loader = new ProgramLoader();
  const loadResult = loader.load({
    tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
    fromName: 'Source',
    toName: 'Target',
    discovery: 'crawl',
  });

  test('discovers SimpleMapper.mapSourceToTarget', () => {
    const discovery = new MapperDiscovery();
    const result = discovery.discover(
      loadResult.sourceFiles,
      loadResult.fromClass,
      loadResult.toClass
    );

    expect(result.mappers).toHaveLength(1);
    expect(result.mappers[0].className).toBe('SimpleMapper');
    expect(result.mappers[0].methodName).toBe('mapSourceToTarget');
    expect(result.diagnostics).toHaveLength(0);
  });

  test('builds type graphs for both from and to classes', () => {
    const discovery = new MapperDiscovery();
    const result = discovery.discover(
      loadResult.sourceFiles,
      loadResult.fromClass,
      loadResult.toClass
    );

    expect(result.fromTypeGraph.has('Source')).toBe(true);
    expect(result.fromTypeGraph.has('Address')).toBe(true);
    expect(result.toTypeGraph.has('Target')).toBe(true);
  });

  test('populates mapperClassNames', () => {
    const discovery = new MapperDiscovery();
    const result = discovery.discover(
      loadResult.sourceFiles,
      loadResult.fromClass,
      loadResult.toClass
    );

    expect(result.mapperClassNames.has('SimpleMapper')).toBe(true);
  });

  test('reports warning when no mappers found', () => {
    const discovery = new MapperDiscovery();
    // Pass empty source files
    const result = discovery.discover([], loadResult.fromClass, loadResult.toClass);

    expect(result.mappers).toHaveLength(0);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0].code).toBe('NO_MAPPER_FOUND');
  });
});
