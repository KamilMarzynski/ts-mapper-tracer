import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class OptionalChainingRecognizer implements Recognizer {
  public name = 'OptionalChaining';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);

    // Only match expressions that are optional property access chains (AST-based, not text)
    if (!this.hasOptionalChaining(expr)) return null;

    const bindings = context.bindings as BindingTrackerImpl;
    const sourcePath = resolveExpressionToSourcePath(expr, bindings, context.sourceTypes);
    if (!sourcePath) return null;

    return [createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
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
    })];
  }

  /** Recursively check if any node in the property access chain uses ?. */
  private hasOptionalChaining(node: Node): boolean {
    if (Node.isPropertyAccessExpression(node)) {
      return node.hasQuestionDotToken() || this.hasOptionalChaining(node.getExpression());
    }
    return false;
  }
}
