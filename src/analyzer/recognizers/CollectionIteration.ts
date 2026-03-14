import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class CollectionIterationRecognizer implements Recognizer {
  public name = 'CollectionIteration';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);

    // Match: source.items.map(item => item.field)
    // or source.items.map(item => ({ key: item.val }))
    if (!Node.isCallExpression(expr)) return null;

    const callExpr = expr.getExpression();
    if (!Node.isPropertyAccessExpression(callExpr)) return null;

    const iterMethod = callExpr.getName();
    if (!['map', 'filter', 'reduce', 'forEach', 'flatMap'].includes(iterMethod)) return null;

    // The object being iterated should resolve to a source path
    const iterTarget = callExpr.getExpression();
    const bindings = context.bindings as BindingTrackerImpl;
    const sourcePath = resolveExpressionToSourcePath(iterTarget, bindings, context.sourceTypes);

    if (!sourcePath) return null;

    return [createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: iterTarget.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'computed',
      transformation: 'computed',
      collectionKind: 'array',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
