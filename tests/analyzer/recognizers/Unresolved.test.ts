import { describe, expect, test } from 'bun:test';
import { UnresolvedRecognizer } from '../../../src/analyzer/recognizers/Unresolved.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('UnresolvedRecognizer', () => {
  const recognizer = new UnresolvedRecognizer();

  test('extracts source accesses from opaque expression as opaque edges', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { data: string; }
      function map(source: Source) {
        const val = someUnknownFn(source.data, 42, 'hello');
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const varDecl = fn.getBody()!.getDescendantsOfKind(261)[0];
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'output', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].confidence).toBe('opaque');
    expect(result![0].source.fullPath).toBe('Source.data');
  });

  test('returns null when no source accesses at all', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = Math.random();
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
