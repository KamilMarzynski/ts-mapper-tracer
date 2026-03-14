import { describe, expect, test } from 'bun:test';
import { ConditionalMappingRecognizer } from '../../../src/analyzer/recognizers/ConditionalMapping.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('ConditionalMappingRecognizer', () => {
  const recognizer = new ConditionalMappingRecognizer();

  test('matches ternary with source fields in both branches', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { firstName: string; lastName: string; flag: boolean; }
      function map(source: Source) {
        const val = source.flag ? source.firstName : source.lastName;
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const varDecl = fn.getBody()!.getDescendantsOfKind(261)[0];
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'name', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].confidence).toBe('conditional');
    expect(result![0].branches).toHaveLength(2);
    expect(result![0].branches![0].source.fullPath).toBe('Source.firstName');
    expect(result![0].branches![1].source.fullPath).toBe('Source.lastName');
  });

  test('returns null for non-ternary expressions', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = source.name;
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
