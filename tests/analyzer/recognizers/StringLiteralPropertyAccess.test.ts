import { describe, expect, test } from 'bun:test';
import { StringLiteralPropertyAccessRecognizer } from '../../../src/analyzer/recognizers/StringLiteralPropertyAccess.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('StringLiteralPropertyAccessRecognizer', () => {
  const recognizer = new StringLiteralPropertyAccessRecognizer();

  test('matches getSafeValue(source, "propName", ...)', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      function getSafeValue(obj: any, prop: string, def: any) { return obj[prop] ?? def; }
      class Source { city: string; }
      function map(source: Source) {
        const val = getSafeValue(source, 'city', '');
      }
    `);

    const fn = sf.getFunctionOrThrow('map');
    const calls = fn.getBody()!.getDescendantsOfKind(214 /* CallExpression */);
    const getSafeCall = calls[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'targetCity', expression: getSafeCall, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].source.fullPath).toBe('Source.city');
    expect(result![0].confidence).toBe('direct');
  });

  test('returns null when second arg is not a string literal', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = someCall(source, variable);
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
