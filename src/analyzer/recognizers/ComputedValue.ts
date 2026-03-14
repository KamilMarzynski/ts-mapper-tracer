import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge, FieldPath } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, parseFullPath, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class ComputedValueRecognizer implements Recognizer {
  public name = 'ComputedValue';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    const bindings = context.bindings as BindingTrackerImpl;

    // Scan all descendants for source property accesses
    const sourceAccesses: { fullPath: string; type: string }[] = [];
    const visited = new Set<string>();

    for (const node of expr.getDescendantsOfKind(212 /* SyntaxKind.PropertyAccessExpression */)) {
      const sourcePath = resolveExpressionToSourcePath(node, bindings, context.sourceTypes);
      if (sourcePath && !visited.has(sourcePath)) {
        visited.add(sourcePath);
        sourceAccesses.push({ fullPath: sourcePath, type: node.getType().getText() });
      }
    }

    // Also check identifiers (single variables bound to source property paths, not just root bindings)
    for (const node of expr.getDescendantsOfKind(80 /* SyntaxKind.Identifier */)) {
      const resolved = bindings.resolve(node.getText());
      if (resolved) {
        const rootClass = resolved.split('.')[0];
        // Only include if resolved to a specific property path (has a dot), not just the root class
        if (context.sourceTypes.has(rootClass) && resolved.includes('.') && !visited.has(resolved)) {
          visited.add(resolved);
          sourceAccesses.push({ fullPath: resolved, type: node.getType().getText() });
        }
      }
    }

    if (sourceAccesses.length === 0) return null;

    // Build sourceFields from all discovered accesses
    const sourceFields: FieldPath[] = sourceAccesses.map(sa => {
      const { className, path } = parseFullPath(sa.fullPath);
      return {
        className,
        path,
        fullPath: sa.fullPath,
        type: sa.type,
        isLeaf: true,
      };
    });

    // Use first source access as the primary source
    const primarySource = sourceAccesses[0];

    return [createEdge({
      sourcePath: primarySource.fullPath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: primarySource.type,
      targetType: expr.getType().getText(),
      confidence: 'computed',
      transformation: 'computed',
      sourceFields,
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
