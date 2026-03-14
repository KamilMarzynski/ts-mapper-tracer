import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class EnumMappingRecognizer implements Recognizer {
  public name = 'EnumMapping';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const callText = expr.getExpression().getText();
    // Match: this.mapEnum(...), this.mapOptionalEnum(...), Mapper.mapEnum(...)
    if (!callText.endsWith('mapEnum') && !callText.endsWith('mapOptionalEnum')) return null;

    const args = expr.getArguments();
    // mapEnum(SourceEnum, TargetEnum, value) or mapEnum({SourceEnum}, {TargetEnum}, value)
    // The source value is always the last argument (typically 3rd)
    if (args.length < 3) return null;

    const sourceArg = args[args.length - 1];
    const bindings = context.bindings as BindingTrackerImpl;
    const sourcePath = resolveExpressionToSourcePath(sourceArg, bindings, context.sourceTypes);
    if (!sourcePath) return null;

    return [createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: sourceArg.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'direct',
      transformation: 'enum',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
