import { describe, expect, test } from 'bun:test';
import { ProgramLoader } from '../../src/loader/ProgramLoader.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/simple-mapper');

describe('ProgramLoader', () => {
  const loader = new ProgramLoader();

  test('loads project and finds from/to classes', () => {
    const result = loader.load({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      fromName: 'Source',
      toName: 'Target',
      discovery: 'crawl',
    });

    expect(result.diagnostics).toHaveLength(0);
    expect(result.fromClass).toBeDefined();
    expect(result.fromClass.getName()).toBe('Source');
    expect(result.toClass).toBeDefined();
    expect(result.toClass.getName()).toBe('Target');
  });

  test('crawl discovery finds all reachable files', () => {
    const result = loader.load({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      fromName: 'Source',
      toName: 'Target',
      discovery: 'crawl',
    });

    const filePaths = result.sourceFiles.map(sf => sf.getBaseName());
    expect(filePaths).toContain('Source.ts');
    expect(filePaths).toContain('Target.ts');
    expect(filePaths).toContain('SimpleMapper.ts');
  });

  test('reports error when class not found', () => {
    const result = loader.load({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      fromName: 'NonExistent',
      toName: 'Target',
      discovery: 'crawl',
    });

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0].code).toBe('CLASS_NOT_FOUND');
    expect(result.diagnostics[0].level).toBe('error');
  });

  test('caches project across multiple loads', () => {
    const tsconfig = path.join(FIXTURE_PATH, 'tsconfig.json');
    const result1 = loader.load({ tsconfig, fromName: 'Source', toName: 'Target', discovery: 'crawl' });
    const result2 = loader.load({ tsconfig, fromName: 'Source', toName: 'Target', discovery: 'crawl' });

    expect(result1.project).toBe(result2.project);
  });

  test('glob discovery filters files by pattern', () => {
    const result = loader.load({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      fromName: 'Source',
      toName: 'Target',
      discovery: { include: ['src/models/*.ts'] },
    });

    const filePaths = result.sourceFiles.map(sf => sf.getBaseName());
    expect(filePaths).toContain('Source.ts');
    expect(filePaths).toContain('Target.ts');
    expect(filePaths).not.toContain('SimpleMapper.ts');
  });
});
