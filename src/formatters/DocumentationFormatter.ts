import type { MappingGraph, MappingDocumentation, DocumentedMapping, ConfidenceLevel } from '../types/index.js';

export function formatDocumentation(graph: MappingGraph): MappingDocumentation {
  const byConfidence: Record<ConfidenceLevel, number> = {
    direct: 0, computed: 0, conditional: 0, opaque: 0,
  };

  for (const edge of graph.edges) {
    byConfidence[edge.confidence]++;
  }

  // Group edges by target field
  const targetFieldMap = new Map<string, DocumentedMapping>();
  for (const edge of graph.edges) {
    const key = edge.target.fullPath;
    if (!targetFieldMap.has(key)) {
      targetFieldMap.set(key, {
        targetField: edge.target.path,
        targetType: edge.target.type,
        sources: [],
        mapperMethod: edge.through.length > 0
          ? `${edge.through[0].className}.${edge.through[0].methodName}`
          : 'unknown',
      });
    }
    targetFieldMap.get(key)!.sources.push({
      path: edge.source.fullPath,
      type: edge.source.type,
      confidence: edge.confidence,
      transformation: edge.transformation ?? 'direct',
    });
  }

  // Collect unique mapper references
  const mapperChainSet = new Map<string, typeof graph.edges[0]['through'][0]>();
  for (const edge of graph.edges) {
    for (const ref of edge.through) {
      const key = `${ref.className}.${ref.methodName}`;
      if (!mapperChainSet.has(key)) {
        mapperChainSet.set(key, ref);
      }
    }
  }

  return {
    summary: {
      sourceClass: graph.edges[0]?.source.className ?? '',
      targetClass: graph.edges[0]?.target.className ?? '',
      totalEdges: graph.edges.length,
      byConfidence,
      unmappedSourceCount: graph.unmappedSourceFields.length,
      unmappedTargetCount: graph.unmappedTargetFields.length,
    },
    mappings: Array.from(targetFieldMap.values()),
    mapperChain: Array.from(mapperChainSet.values()),
  };
}
