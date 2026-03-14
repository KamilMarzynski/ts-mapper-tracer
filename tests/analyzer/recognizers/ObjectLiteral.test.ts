import { describe, expect, test } from 'bun:test';
import { ObjectLiteralRecognizer } from '../../../src/analyzer/recognizers/ObjectLiteral.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project, SyntaxKind } from 'ts-morph';

describe('ObjectLiteralRecognizer', () => {
  const recognizer = new ObjectLiteralRecognizer();

  test('matches ToolsService.init(Class, { field: source.prop })', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { name: string; age: number; }
      class Target { label: string; years: number; }
      function init(cls: any, data: any) { return data; }
      function map(source: Source) {
        const target = init(Target, { label: source.name, years: source.age });
      }
    `);

    const fn = sf.getFunctionOrThrow('map');
    const calls = fn.getBody()!.getDescendantsOfKind(SyntaxKind.CallExpression);
    const initCall = calls[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'target', expression: initCall, targetVariable: 'target' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(['Target']), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result!.length).toBe(2);
    expect(result!.find(e => e.target.path === 'label')!.source.fullPath).toBe('Source.name');
    expect(result!.find(e => e.target.path === 'years')!.source.fullPath).toBe('Source.age');
  });

  test('returns null for non-object-literal expressions', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = someFunction(1, 2);
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'target' },
      { bindings, sourceTypes: new Set(), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
