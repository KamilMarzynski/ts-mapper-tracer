import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class StringLiteralPropertyAccessRecognizer implements Recognizer {
  public name = 'StringLiteralPropertyAccess';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const args = expr.getArguments();
    if (args.length < 2) return null;

    // Second arg must be a string literal (the property name)
    const propNameArg = args[1];
    if (!Node.isStringLiteral(propNameArg)) return null;
    const propName = propNameArg.getLiteralText();

    // First arg must resolve to a source type
    const firstArg = args[0];
    const bindings = context.bindings as BindingTrackerImpl;
    const basePath = resolveExpressionToSourcePath(firstArg, bindings, context.sourceTypes);
    if (!basePath) return null;

    const fullSourcePath = `${basePath}.${propName}`;

    return [createEdge({
      sourcePath: fullSourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'direct',
      transformation: 'direct',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
