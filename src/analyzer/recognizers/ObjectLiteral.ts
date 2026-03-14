import { Node, ObjectLiteralExpression } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class ObjectLiteralRecognizer implements Recognizer {
  public name = 'ObjectLiteral';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);

    // Match standalone object literal: { field: value, ... }
    // Also match: SomeFactory.init(TargetClass, { field: value, ... })
    let objectLiteral: ObjectLiteralExpression | null = null;

    if (Node.isObjectLiteralExpression(expr)) {
      objectLiteral = expr;
    } else if (Node.isCallExpression(expr)) {
      const args = expr.getArguments();
      const objectArg = args.find(arg => Node.isObjectLiteralExpression(arg));
      if (objectArg && Node.isObjectLiteralExpression(objectArg)) {
        objectLiteral = objectArg;
      }
    }

    if (!objectLiteral) return null;

    return this.extractFromObjectLiteral(objectLiteral, writeSite, context);
  }

  private extractFromObjectLiteral(
    objLiteral: ObjectLiteralExpression,
    parentWriteSite: WriteSite,
    context: AnalysisContext
  ): MappingEdge[] | null {
    const edges: MappingEdge[] = [];
    const bindings = context.bindings as BindingTrackerImpl;

    for (const prop of objLiteral.getProperties()) {
      if (!Node.isPropertyAssignment(prop)) continue;

      const fieldName = prop.getName();
      const initializer = prop.getInitializerOrThrow();

      // Try resolving initializer as a source path directly
      const sourcePath = resolveExpressionToSourcePath(
        initializer, bindings, context.sourceTypes
      );

      if (sourcePath) {
        edges.push(createEdge({
          sourcePath,
          targetField: fieldName,
          targetClassName: '',
          sourceType: initializer.getType().getText(),
          targetType: initializer.getType().getText(),
          confidence: 'direct',
          transformation: 'direct',
          assignmentLocation: {
            className: '',
            methodName: '',
            filePath: prop.getSourceFile().getFilePath(),
            line: prop.getStartLineNumber(),
          },
        }));
      }
      // If not a direct source access, the AstAnalyzer will handle this
      // property's value through its own recognizer pipeline via sub-write-sites
    }

    return edges.length > 0 ? edges : null;
  }
}
