import { describe, expect, test } from 'bun:test';
import { HelperMethodRecognizer } from '../../../src/analyzer/recognizers/HelperMethod.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('HelperMethodRecognizer', () => {
  const recognizer = new HelperMethodRecognizer();

  test('follows private helper and traces return value', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { energyType: string; }
      class Mapper {
        map(source: Source) {
          const val = this.getEnergy(source.energyType);
        }
        private getEnergy(type: string): string {
          return type;
        }
      }
    `);

    const cls = sf.getClassOrThrow('Mapper');
    const mapMethod = cls.getMethodOrThrow('map');
    const calls = mapMethod.getBody()!.getDescendantsOfKind(214 /* CallExpression */);
    const helperCall = calls[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'energy', expression: helperCall, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].confidence).toBe('computed');
    expect(result![0].through).toHaveLength(1);
    expect(result![0].through[0].methodName).toBe('getEnergy');
  });

  test('returns null for non-this calls', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      function externalFn() { return 1; }
      const x = externalFn();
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
