import { Node, MethodDeclaration } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class HelperMethodRecognizer implements Recognizer {
  public name = 'HelperMethod';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const callExpr = expr.getExpression();
    // Match: this.someMethod(...) where someMethod is a private/protected method on the same class
    if (!Node.isPropertyAccessExpression(callExpr)) return null;

    const obj = callExpr.getExpression();
    if (!Node.isThisExpression(obj)) return null;

    const methodName = callExpr.getName();
    // Skip known recognizer-handled methods
    if (['mapEnum', 'mapOptionalEnum', 'getSafeValue', 'mapArray',
         'mapOptionalModel', 'mapDictionary'].includes(methodName)) {
      return null;
    }

    // Check if it's a method on the same class (not a DI-injected mapper)
    const containingClass = callExpr.getFirstAncestorByKind(264 /* SyntaxKind.ClassDeclaration */);
    if (!containingClass) return null;

    const helperMethod = containingClass.getMethod(methodName);
    if (!helperMethod) return null;

    const className = containingClass.getName() ?? '';

    // Analyze return statements of the helper to trace source paths
    const bindings = context.bindings as BindingTrackerImpl;
    const args = expr.getArguments();

    // Bind helper parameters to the call arguments
    const helperBindings = bindings.clone();
    const params = helperMethod.getParameters();
    for (let i = 0; i < params.length && i < args.length; i++) {
      const paramName = params[i].getName();
      const argPath = resolveExpressionToSourcePath(args[i], bindings, context.sourceTypes);
      if (argPath) {
        helperBindings.addBinding(paramName, argPath);
      }
    }

    // Find return expressions and resolve them
    const returnStatements = helperMethod.getDescendantsOfKind(254 /* SyntaxKind.ReturnStatement */);
    const edges: MappingEdge[] = [];

    for (const ret of returnStatements) {
      const retExpr = ret.getExpression();
      if (!retExpr) continue;

      const sourcePath = resolveExpressionToSourcePath(retExpr, helperBindings, context.sourceTypes);
      if (sourcePath) {
        edges.push(createEdge({
          sourcePath,
          targetField: writeSite.targetField,
          targetClassName: '',
          sourceType: retExpr.getType().getText(),
          targetType: expr.getType().getText(),
          confidence: 'computed',
          transformation: 'computed',
          through: [{
            className,
            methodName,
            filePath: helperMethod.getSourceFile().getFilePath(),
            line: helperMethod.getStartLineNumber(),
          }],
          assignmentLocation: {
            className: '',
            methodName: '',
            filePath: expr.getSourceFile().getFilePath(),
            line: expr.getStartLineNumber(),
          },
        }));
      }
    }

    return edges.length > 0 ? edges : null;
  }
}
