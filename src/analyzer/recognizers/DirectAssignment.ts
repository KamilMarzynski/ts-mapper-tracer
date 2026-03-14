import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class DirectAssignmentRecognizer implements Recognizer {
  public name = 'DirectAssignment';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);

    // Match: target.x = source.y (property access chain)
    if (!Node.isPropertyAccessExpression(expr) && !Node.isIdentifier(expr)) {
      return null;
    }

    const sourcePath = resolveExpressionToSourcePath(
      expr,
      context.bindings as BindingTrackerImpl,
      context.sourceTypes as Set<string>
    );

    if (!sourcePath) return null;

    const edge = createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '', // filled by analyzer
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'direct',
      transformation: 'direct',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: writeSite.expression.getSourceFile().getFilePath(),
        line: writeSite.expression.getStartLineNumber(),
      },
    });

    return [edge];
  }
}
