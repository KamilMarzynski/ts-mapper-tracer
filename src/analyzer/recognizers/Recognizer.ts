import { Node } from 'ts-morph';
import type { FieldPath, MapperReference, MappingEdge, ConfidenceLevel, TransformationType, ConditionalBranch } from '../../types/index.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export function extractPropertyAccessChain(node: Node): string | null {
  if (Node.isPropertyAccessExpression(node)) {
    const obj = extractPropertyAccessChain(node.getExpression());
    const prop = node.getName();
    return obj ? `${obj}.${prop}` : prop;
  }
  if (Node.isIdentifier(node)) {
    return node.getText();
  }
  return null;
}

export function resolveExpressionToSourcePath(
  node: Node,
  bindings: BindingTrackerImpl,
  sourceTypes: ReadonlySet<string>
): string | null {
  const chain = extractPropertyAccessChain(node);
  if (!chain) return null;

  const resolved = bindings.resolvePropertyAccess(chain);
  // Check if the resolved path starts with a known source type
  const rootClass = resolved.split('.')[0];
  if (sourceTypes.has(rootClass)) {
    return resolved;
  }
  return null;
}

export function unwrapAwait(node: Node): Node {
  if (Node.isAwaitExpression(node)) {
    return unwrapAwait(node.getExpression());
  }
  if (Node.isParenthesizedExpression(node)) {
    return unwrapAwait(node.getExpression());
  }
  return node;
}

export function parseFullPath(fullPath: string): { className: string; path: string } {
  const dotIndex = fullPath.indexOf('.');
  if (dotIndex === -1) return { className: fullPath, path: '' };
  return {
    className: fullPath.substring(0, dotIndex),
    path: fullPath.substring(dotIndex + 1),
  };
}

export function createEdge(params: {
  sourcePath: string;
  targetField: string;
  targetClassName: string;
  sourceType: string;
  targetType: string;
  confidence: ConfidenceLevel;
  transformation?: TransformationType;
  assignmentLocation: MapperReference;
  through?: MapperReference[];
  sourceFields?: FieldPath[];
  branches?: ConditionalBranch[];
  collectionKind?: 'array' | 'map';
}): MappingEdge {
  const { className: sourceClassName, path: sourcePropPath } = parseFullPath(params.sourcePath);

  return {
    source: {
      className: sourceClassName,
      path: sourcePropPath,
      fullPath: params.sourcePath,
      type: params.sourceType,
      isLeaf: !params.collectionKind, // true for scalars; false for array/map (whole collection assigned)
      collectionKind: params.collectionKind,
    },
    target: {
      className: params.targetClassName,
      path: params.targetField,
      fullPath: params.targetClassName
        ? `${params.targetClassName}.${params.targetField}`
        : params.targetField,
      type: params.targetType,
      isLeaf: !params.collectionKind, // same semantics as source
      collectionKind: params.collectionKind,
    },
    confidence: params.confidence,
    transformation: params.transformation,
    through: params.through ?? [],
    assignmentLocation: params.assignmentLocation,
    sourceFields: params.sourceFields,
    branches: params.branches,
  };
}
