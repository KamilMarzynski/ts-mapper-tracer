import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

const COLLECTION_METHODS = new Set([
  'mapArray', 'mapOptionalModel', 'mapDictionary', 'mapNullableMap',
]);

export class CollectionWrapperRecognizer implements Recognizer {
  public name = 'CollectionWrapper';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const callExpr = expr.getExpression();
    let methodName = '';

    if (Node.isPropertyAccessExpression(callExpr)) {
      methodName = callExpr.getName();
    } else if (Node.isIdentifier(callExpr)) {
      methodName = callExpr.getText();
    }

    if (!COLLECTION_METHODS.has(methodName)) return null;

    const args = expr.getArguments();
    const bindings = context.bindings as BindingTrackerImpl;

    // Find the source collection argument (typically first or second arg)
    let sourceCollectionPath: string | null = null;
    for (const arg of args) {
      const path = resolveExpressionToSourcePath(arg, bindings, context.sourceTypes);
      if (path) {
        sourceCollectionPath = path;
        break;
      }
    }

    if (!sourceCollectionPath) return null;

    const collectionKind = methodName.includes('Dictionary') || methodName.includes('Map')
      ? 'map' as const
      : 'array' as const;

    return [createEdge({
      sourcePath: sourceCollectionPath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'computed',
      transformation: 'computed',
      collectionKind,
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
