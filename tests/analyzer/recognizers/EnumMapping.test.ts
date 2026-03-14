import { describe, expect, test } from 'bun:test';
import { EnumMappingRecognizer } from '../../../src/analyzer/recognizers/EnumMapping.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project, SyntaxKind } from 'ts-morph';

describe('EnumMappingRecognizer', () => {
  const recognizer = new EnumMappingRecognizer();

  test('matches mapEnum call with source field as last arg', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      enum SourceEnum { A = 'A' }
      enum TargetEnum { X = 'X' }
      class Source { status: SourceEnum; }
      class Mapper {
        mapEnum(a: any, b: any, val: any) { return val; }
        map(source: Source) {
          const result = this.mapEnum(SourceEnum, TargetEnum, source.status);
        }
      }
    `);

    const cls = sf.getClassOrThrow('Mapper');
    const method = cls.getMethodOrThrow('map');

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const context = {
      bindings,
      sourceTypes: new Set(['Source']),
      targetTypes: new Set(['Target']),
      resolveSubExpression: () => null,
      discoveredMappers: new Set<string>(),
    };

    // Find the mapEnum call expression
    const calls = method.getBody()!.getDescendantsOfKind(SyntaxKind.CallExpression);
    const mapEnumCall = calls.find(c => c.getExpression().getText().endsWith('mapEnum'));

    const result = recognizer.tryMatch(
      { targetField: 'targetStatus', expression: mapEnumCall!, targetVariable: 'dto' },
      context
    );

    expect(result).not.toBeNull();
    expect(result![0].source.fullPath).toBe('Source.status');
    expect(result![0].transformation).toBe('enum');
    expect(result![0].confidence).toBe('direct');
  });

  test('returns null for non-mapEnum calls', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = someOtherFunction(a, b, c);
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
