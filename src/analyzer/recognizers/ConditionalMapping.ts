import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge, ConditionalBranch } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, parseFullPath, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class ConditionalMappingRecognizer implements Recognizer {
  public name = 'ConditionalMapping';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    const bindings = context.bindings as BindingTrackerImpl;

    // Match ternary: condition ? valueA : valueB
    if (!Node.isConditionalExpression(expr)) return null;

    const condition = expr.getCondition().getText();
    const whenTrue = expr.getWhenTrue();
    const whenFalse = expr.getWhenFalse();

    const branches: ConditionalBranch[] = [];
    const allSourcePaths: string[] = [];

    // Resolve true branch
    const truePath = resolveExpressionToSourcePath(whenTrue, bindings, context.sourceTypes);
    if (truePath) {
      const { className, path } = parseFullPath(truePath);
      branches.push({
        condition,
        source: { className, path, fullPath: truePath, type: whenTrue.getType().getText(), isLeaf: true },
      });
      allSourcePaths.push(truePath);
    }

    // Resolve false branch
    const falsePath = resolveExpressionToSourcePath(whenFalse, bindings, context.sourceTypes);
    if (falsePath) {
      const { className, path } = parseFullPath(falsePath);
      branches.push({
        condition: `!(${condition})`,
        source: { className, path, fullPath: falsePath, type: whenFalse.getType().getText(), isLeaf: true },
      });
      allSourcePaths.push(falsePath);
    }

    if (branches.length === 0) return null;

    // Use first branch as primary source
    return [createEdge({
      sourcePath: allSourcePaths[0],
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'conditional',
      transformation: 'conditional',
      branches,
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
