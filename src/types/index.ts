import type { Node } from 'ts-morph';

// --- Confidence & Output ---

export type ConfidenceLevel = 'direct' | 'computed' | 'conditional' | 'opaque';
export const CONFIDENCE_ORDER: readonly ConfidenceLevel[] = ['direct', 'computed', 'conditional', 'opaque'] as const;
export type ConfidenceThreshold = ConfidenceLevel | 'all';
export type OutputFormat = 'graph' | 'documentation' | 'metadata';
export type TransformationType = 'direct' | 'enum' | 'computed' | 'conditional' | 'format';

// --- Configuration ---

export interface TraceMappingConfig {
  tsconfig: string;
  from: string | { name: string; file?: string };
  to: string | { name: string; file?: string };
  discovery?: 'crawl' | { include: string[] };
  maxDepth?: number;
  confidenceThreshold?: ConfidenceThreshold;
  customRecognizers?: Recognizer[];
  output?: OutputFormat[];
}

export interface SessionOptions {
  tsconfig: string;
  cache?: { directory: string };
}

// --- Results ---

export interface MappingGraph {
  edges: MappingEdge[];
  unmappedSourceFields: FieldPath[];
  unmappedTargetFields: FieldPath[];
  diagnostics: Diagnostic[];
  documentation?: MappingDocumentation;
  metadata?: MappingMetadata;
}

export interface Diagnostic {
  level: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  location?: MapperReference;
}

export interface MappingEdge {
  source: FieldPath;
  target: FieldPath;
  confidence: ConfidenceLevel;
  transformation?: TransformationType;
  through: MapperReference[];
  assignmentLocation: MapperReference;
  sourceFields?: FieldPath[];
  branches?: ConditionalBranch[];
}

export interface FieldPath {
  className: string;
  path: string;
  fullPath: string;
  type: string;
  isLeaf: boolean;
  collectionKind?: 'array' | 'map';
}

export interface MapperReference {
  className: string;
  methodName: string;
  filePath: string;
  line: number;
}

export interface ConditionalBranch {
  condition: string;
  source: FieldPath;
}

// --- Output Formats ---

export interface MappingDocumentation {
  summary: {
    sourceClass: string;
    targetClass: string;
    totalEdges: number;
    byConfidence: Record<ConfidenceLevel, number>;
    unmappedSourceCount: number;
    unmappedTargetCount: number;
  };
  mappings: DocumentedMapping[];
  mapperChain: MapperReference[];
}

export interface DocumentedMapping {
  targetField: string;
  targetType: string;
  sources: {
    path: string;
    type: string;
    confidence: ConfidenceLevel;
    /** Human-readable description (e.g. "string template formatting") — intentionally string, not TransformationType */
    transformation: string;
  }[];
  mapperMethod: string;
}

export interface MappingMetadata {
  targetClass: string;
  fields: Record<string, MetadataFieldMapping>;
}

export interface MetadataFieldMapping {
  references: {
    sourceClass: string;
    sourceProperty: string;
    confidence: ConfidenceLevel;
  }[];
}

// --- Session ---

export interface TracingSession {
  trace(config: Omit<TraceMappingConfig, 'tsconfig'>): Promise<MappingGraph>;
  dispose(): void;
}

// --- Recognizer Extension API ---

export interface WriteSite {
  targetField: string;
  expression: Node;
  targetVariable: string;
}

export interface AnalysisContext {
  bindings: BindingTracker;
  sourceTypes: ReadonlySet<string>;
  targetTypes: ReadonlySet<string>;
  resolveSubExpression(node: Node): FieldPath | null;
  discoveredMappers: ReadonlySet<string>;
}

/** Minimal interface for DI. Cast to BindingTrackerImpl to access resolvePropertyAccess/clone. */
export interface BindingTracker {
  resolve(identifier: string): string | null;
  addBinding(identifier: string, resolvedPath: string): void;
  addDestructuring(identifiers: Record<string, string>, basePath: string): void;
}

export interface Recognizer {
  name: string;
  tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null;
}
