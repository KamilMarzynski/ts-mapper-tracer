import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait, extractPropertyAccessChain } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class OptionalChainingRecognizer implements Recognizer {
  public name = 'OptionalChaining';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);

    // Only match expressions that are optional property access chains (AST-based, not text)
    if (!this.hasOptionalChaining(expr)) return null;

    // Extract the property access chain, stripping optional markers
    const chain = this.extractOptionalChain(expr);
    if (!chain) return null;

    const bindings = context.bindings as BindingTrackerImpl;
    const resolved = bindings.resolvePropertyAccess(chain);

    const rootClass = resolved.split('.')[0];
    if (!context.sourceTypes.has(rootClass)) return null;

    return [createEdge({
      sourcePath: resolved,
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

  /** Extract dotted path from optional chain, treating ?. the same as . */
  private extractOptionalChain(node: Node): string | null {
    if (Node.isPropertyAccessExpression(node)) {
      const obj = this.extractOptionalChain(node.getExpression());
      const prop = node.getName();
      return obj ? `${obj}.${prop}` : prop;
    }
    if (Node.isIdentifier(node)) {
      return node.getText();
    }
    return null;
  }
}
