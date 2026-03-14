import { describe, expect, test } from 'bun:test';
import { DirectAssignmentRecognizer } from '../../../src/analyzer/recognizers/DirectAssignment.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('DirectAssignmentRecognizer', () => {
  const recognizer = new DirectAssignmentRecognizer();

  test('matches direct property access assignment', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile('test.ts', `
      class Source { name: string; }
      class Target { fullName: string; }
      function map(source: Source): Target {
        const target = new Target();
        target.fullName = source.name;
        return target;
      }
    `);

    const fn = sourceFile.getFunctionOrThrow('map');
    const statements = fn.getBody()!.getStatements();
    // target.fullName = source.name  (index 1)
    const assignment = statements[1];
    const expr = assignment.getChildAtIndex(0); // BinaryExpression
    const rhs = expr.getChildAtIndex(2); // source.name

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const context = {
      bindings,
      sourceTypes: new Set(['Source']),
      targetTypes: new Set(['Target']),
      resolveSubExpression: () => null,
      discoveredMappers: new Set<string>(),
    };

    const result = recognizer.tryMatch(
      { targetField: 'fullName', expression: rhs, targetVariable: 'target' },
      context
    );

    expect(result).not.toBeNull();
    expect(result).toHaveLength(1);
    expect(result![0].source.fullPath).toBe('Source.name');
    expect(result![0].confidence).toBe('direct');
  });

  test('returns null for non-property-access expressions', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile('test2.ts', `
      const x = 1 + 2;
    `);

    const varDecl = sourceFile.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const context = {
      bindings,
      sourceTypes: new Set(['Source']),
      targetTypes: new Set(['Target']),
      resolveSubExpression: () => null,
      discoveredMappers: new Set<string>(),
    };

    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'target' },
      context
    );

    expect(result).toBeNull();
  });
});
