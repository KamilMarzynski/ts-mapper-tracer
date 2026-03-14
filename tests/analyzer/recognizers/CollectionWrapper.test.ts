import { describe, expect, test } from 'bun:test';
import { CollectionWrapperRecognizer } from '../../../src/analyzer/recognizers/CollectionWrapper.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('CollectionWrapperRecognizer', () => {
  const recognizer = new CollectionWrapperRecognizer();

  test('matches mapArray call with source collection', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { items: string[]; }
      function mapArray(arr: any[], fn: Function) { return arr.map(fn); }
      function map(source: Source) {
        const val = mapArray(source.items, (i: string) => i.toUpperCase());
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const calls = fn.getBody()!.getDescendantsOfKind(214)[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'mappedItems', expression: calls, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].source.collectionKind).toBe('array');
    expect(result![0].source.fullPath).toBe('Source.items');
  });

  test('returns null for non-collection method calls', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = someOther(arg);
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
