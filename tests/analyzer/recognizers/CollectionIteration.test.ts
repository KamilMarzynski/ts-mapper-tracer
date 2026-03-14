import { describe, expect, test } from 'bun:test';
import { CollectionIterationRecognizer } from '../../../src/analyzer/recognizers/CollectionIteration.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('CollectionIterationRecognizer', () => {
  const recognizer = new CollectionIterationRecognizer();

  test('matches source.items.map(...) pattern', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { items: { name: string }[]; }
      function map(source: Source) {
        const val = source.items.map(i => i.name);
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const calls = fn.getBody()!.getDescendantsOfKind(214)[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'names', expression: calls, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].source.fullPath).toBe('Source.items');
    expect(result![0].source.collectionKind).toBe('array');
  });

  test('returns null for non-iteration methods', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = source.items.push(1);
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
