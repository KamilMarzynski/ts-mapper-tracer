import { describe, expect, test } from 'bun:test';
import { traceMapping } from '../../src/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(import.meta.dir, '../fixtures/nested-mapper');

describe('nested mapper integration', () => {
  test('discovers nested Building→FlatDTO edges through BuildingMapper delegation', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Project',
      to: 'FlatDTO',
    });

    expect(result.diagnostics.filter(d => d.level === 'error')).toHaveLength(0);

    // BuildingMapper.mapBuildingToFlat is discovered because Building is part of
    // the Project type graph and it returns FlatDTO
    // Expect at least 4 edges: buildingName, city, zip, yearBuilt via BuildingMapper
    expect(result.edges.length).toBeGreaterThanOrEqual(4);

    // city edge is produced by BuildingMapper traversing building.address.city
    const cityEdge = result.edges.find(e => e.target.path === 'city');
    expect(cityEdge).toBeDefined();
    expect(cityEdge!.source.fullPath).toBe('Building.address.city');

    // yearBuilt edge is also produced via BuildingMapper delegation
    const yearEdge = result.edges.find(e => e.target.path === 'yearBuilt');
    expect(yearEdge).toBeDefined();
    expect(yearEdge!.source.fullPath).toBe('Building.yearBuilt');

    // All discovered edges go through BuildingMapper
    const throughClasses = result.edges.flatMap(e => e.through?.map(t => t.className) ?? []);
    expect(throughClasses.some(c => c === 'BuildingMapper')).toBe(true);
  });
});
