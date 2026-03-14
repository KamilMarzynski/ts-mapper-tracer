import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class SubMapperCallRecognizer implements Recognizer {
  public name = 'SubMapperCall';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const callExpr = expr.getExpression();
    if (!Node.isPropertyAccessExpression(callExpr)) return null;

    // Match: this.someMapper.method(source.sub) or someMapper.method(source.sub)
    const obj = callExpr.getExpression();
    if (!Node.isPropertyAccessExpression(obj)) return null;

    // Resolve the mapper class name
    const mapperType = obj.getType();
    const mapperClassName = mapperType.getSymbol()?.getName();

    if (!mapperClassName || !context.discoveredMappers.has(mapperClassName)) {
      return null;
    }

    // Extract source argument from the call
    const args = expr.getArguments();
    const bindings = context.bindings as BindingTrackerImpl;

    const sourceArgs: string[] = [];
    for (const arg of args) {
      const sourcePath = resolveExpressionToSourcePath(arg, bindings, context.sourceTypes);
      if (sourcePath) sourceArgs.push(sourcePath);
    }

    if (sourceArgs.length === 0) return null;

    const methodName = callExpr.getName();

    // Create an opaque edge that signals the analyzer to recurse
    return [createEdge({
      sourcePath: sourceArgs[0],
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: args[0]?.getType().getText() ?? 'unknown',
      targetType: expr.getType().getText(),
      confidence: 'computed',
      transformation: 'computed',
      through: [{
        className: mapperClassName,
        methodName,
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      }],
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
