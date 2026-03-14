import type { MappingGraph, MappingMetadata } from '../types/index.js';

export function formatMetadata(graph: MappingGraph): MappingMetadata {
  const fields: Record<string, { references: { sourceClass: string; sourceProperty: string; confidence: import('../types/index.js').ConfidenceLevel }[] }> = {};

  for (const edge of graph.edges) {
    const targetField = edge.target.path;
    if (!fields[targetField]) {
      fields[targetField] = { references: [] };
    }
    fields[targetField].references.push({
      sourceClass: edge.source.className,
      sourceProperty: edge.source.path,
      confidence: edge.confidence,
    });
  }

  return {
    targetClass: graph.edges[0]?.target.className ?? '',
    fields,
  };
}
