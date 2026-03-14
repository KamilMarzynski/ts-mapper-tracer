import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge, FieldPath } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, parseFullPath, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class UnresolvedRecognizer implements Recognizer {
  public name = 'Unresolved';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    const bindings = context.bindings as BindingTrackerImpl;

    // Last-resort: scan for any source property accesses in the expression tree
    const sourceAccesses: string[] = [];
    const visited = new Set<string>();

    // Include expr itself (in case it's a top-level PAE like `source.prop`) plus all PAE descendants.
    // resolveExpressionToSourcePath handles non-PAE nodes gracefully (returns null).
    for (const node of [expr, ...expr.getDescendantsOfKind(212 /* PropertyAccessExpression */)]) {
      const sourcePath = resolveExpressionToSourcePath(node, bindings, context.sourceTypes);
      if (sourcePath && !visited.has(sourcePath)) {
        visited.add(sourcePath);
        sourceAccesses.push(sourcePath);
      }
    }

    if (sourceAccesses.length === 0) return null;

    return sourceAccesses.map(sourcePath => createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: 'unknown',
      targetType: expr.getType().getText(),
      confidence: 'opaque',
      transformation: 'computed',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    }));
  }
}
