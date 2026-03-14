import { describe, expect, test } from 'bun:test';
import { ComputedValueRecognizer } from '../../../src/analyzer/recognizers/ComputedValue.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('ComputedValueRecognizer', () => {
  const recognizer = new ComputedValueRecognizer();

  test('matches template literal with source field', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { year: number; }
      function map(source: Source) {
        const val = \`\${source.year}.01.01\`;
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const varDecl = fn.getBody()!.getDescendantsOfKind(261 /* VariableDeclaration */)[0];
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'dateStr', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].confidence).toBe('computed');
    expect(result![0].sourceFields).toBeDefined();
    expect(result![0].sourceFields!.length).toBeGreaterThanOrEqual(1);
    expect(result![0].sourceFields![0].fullPath).toBe('Source.year');
  });

  test('matches utility call with multiple source fields', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { a: number; b: number; }
      function sum(vals: number[]) { return 0; }
      function map(source: Source) {
        const val = sum([source.a, source.b]);
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const varDecl = fn.getBody()!.getDescendantsOfKind(261)[0];
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'total', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].sourceFields!.length).toBe(2);
  });

  test('returns null when no source accesses found', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = 1 + 2;
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
