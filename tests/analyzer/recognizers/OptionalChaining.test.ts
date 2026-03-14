import { describe, expect, test } from 'bun:test';
import { OptionalChainingRecognizer } from '../../../src/analyzer/recognizers/OptionalChaining.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('OptionalChainingRecognizer', () => {
  const recognizer = new OptionalChainingRecognizer();

  test('matches optional chaining expression', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const value = source?.address?.city;
    `);

    const varDecl = sf.getVariableDeclarationOrThrow('value');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'city', expression: init, targetVariable: 'target' },
      {
        bindings,
        sourceTypes: new Set(['Source']),
        targetTypes: new Set(['Target']),
        resolveSubExpression: () => null,
        discoveredMappers: new Set<string>(),
      }
    );

    expect(result).not.toBeNull();
    expect(result![0].source.fullPath).toBe('Source.address.city');
    expect(result![0].confidence).toBe('direct');
  });

  test('returns null for expressions without optional chaining', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test2.ts', `
      const value = source.name;
    `);

    const varDecl = sf.getVariableDeclarationOrThrow('value');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'name', expression: init, targetVariable: 'target' },
      {
        bindings,
        sourceTypes: new Set(['Source']),
        targetTypes: new Set(['Target']),
        resolveSubExpression: () => null,
        discoveredMappers: new Set<string>(),
      }
    );

    expect(result).toBeNull();
  });
});
