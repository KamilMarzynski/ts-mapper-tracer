import type {
  MappingGraph, MappingEdge, FieldPath, Diagnostic,
  ConfidenceThreshold, ConfidenceLevel
} from '../types/index.js';
import { CONFIDENCE_ORDER } from '../types/index.js';

export class MappingGraphBuilder {
  private edges: MappingEdge[] = [];
  private diagnostics: Diagnostic[] = [];

  public addEdges(edges: MappingEdge[]): void {
    this.edges.push(...edges);
  }

  public addDiagnostics(diagnostics: Diagnostic[]): void {
    this.diagnostics.push(...diagnostics);
  }

  public build(
    threshold: ConfidenceThreshold,
    sourceLeafPaths: FieldPath[],
    targetLeafPaths: FieldPath[]
  ): MappingGraph {
    const deduped = this.deduplicate(this.edges);
    const filtered = this.applyThreshold(deduped, threshold);

    const mappedSourcePaths = new Set(filtered.map(e => e.source.fullPath));
    const mappedTargetPaths = new Set(filtered.map(e => e.target.fullPath));

    return {
      edges: filtered,
      unmappedSourceFields: sourceLeafPaths.filter(f => !mappedSourcePaths.has(f.fullPath)),
      unmappedTargetFields: targetLeafPaths.filter(f => !mappedTargetPaths.has(f.fullPath)),
      diagnostics: this.diagnostics,
    };
  }

  private deduplicate(edges: MappingEdge[]): MappingEdge[] {
    const map = new Map<string, MappingEdge>();

    for (const edge of edges) {
      const key = `${edge.source.fullPath}::${edge.target.fullPath}`;
      const existing = map.get(key);

      if (!existing) {
        map.set(key, { ...edge });
        continue;
      }

      // Keep lowest (most cautious) confidence
      if (this.confidenceIndex(edge.confidence) > this.confidenceIndex(existing.confidence)) {
        existing.confidence = edge.confidence;
      }

      // Merge through arrays
      existing.through = [...existing.through, ...edge.through];

      // Merge sourceFields
      if (edge.sourceFields) {
        existing.sourceFields = [...(existing.sourceFields ?? []), ...edge.sourceFields];
      }

      // Merge branches
      if (edge.branches) {
        existing.branches = [...(existing.branches ?? []), ...edge.branches];
      }
    }

    return Array.from(map.values());
  }

  private applyThreshold(edges: MappingEdge[], threshold: ConfidenceThreshold): MappingEdge[] {
    if (threshold === 'all') return edges;
    const maxIndex = this.confidenceIndex(threshold);
    return edges.filter(e => this.confidenceIndex(e.confidence) <= maxIndex);
  }

  private confidenceIndex(level: ConfidenceLevel): number {
    return CONFIDENCE_ORDER.indexOf(level);
  }
}
