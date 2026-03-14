import { describe, expect, test } from 'bun:test';
import { SubMapperCallRecognizer } from '../../../src/analyzer/recognizers/SubMapperCall.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('SubMapperCallRecognizer', () => {
  const recognizer = new SubMapperCallRecognizer();

  test('matches call to discovered mapper method', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class SubMapper { mapSub(x: any) { return x; } }
      class Source { sub: any; }
      class MainMapper {
        private subMapper: SubMapper = new SubMapper();
        map(source: Source) {
          const val = this.subMapper.mapSub(source.sub);
        }
      }
    `);

    const cls = sf.getClassOrThrow('MainMapper');
    const method = cls.getMethodOrThrow('map');
    const calls = method.getBody()!.getDescendantsOfKind(214 /* CallExpression */);

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'mapped', expression: calls[0], targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set(['SubMapper']) }
    );

    expect(result).not.toBeNull();
    expect(result![0].through[0].className).toBe('SubMapper');
    expect(result![0].source.fullPath).toBe('Source.sub');
  });

  test('returns null for non-mapper calls', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class UtilService { format(x: any) { return x; } }
      class Source { val: string; }
      class Mapper {
        private util: UtilService = new UtilService();
        map(source: Source) {
          const val = this.util.format(source.val);
        }
      }
    `);

    const cls = sf.getClassOrThrow('Mapper');
    const method = cls.getMethodOrThrow('map');
    const calls = method.getBody()!.getDescendantsOfKind(214)[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'x', expression: calls, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set<string>() }
    );
    expect(result).toBeNull();
  });
});
