import { ProgramLoader } from './loader/ProgramLoader.js';
import { MapperDiscovery } from './discovery/MapperDiscovery.js';
import { AstAnalyzer } from './analyzer/AstAnalyzer.js';
import { TypeGraphBuilder } from './graph/TypeGraphBuilder.js';
import { MappingGraphBuilder } from './graph/MappingGraphBuilder.js';
import { getBuiltinRecognizers } from './analyzer/recognizers/index.js';
import { formatDocumentation } from './formatters/DocumentationFormatter.js';
import { formatMetadata } from './formatters/MetadataFormatter.js';
import { resolveConfig } from './config/defaults.js';
import type {
  TraceMappingConfig, MappingGraph, SessionOptions, TracingSession
} from './types/index.js';

// Re-export all public types
export * from './types/index.js';

const defaultLoader = new ProgramLoader();

function buildCacheKey(config: TraceMappingConfig): string | null {
  if (config.customRecognizers?.length) return null;
  const { customRecognizers, ...rest } = config;
  return JSON.stringify(rest);
}

const resultCache = new Map<string, MappingGraph>();

/** Clears the in-memory result cache. Useful in tests or long-running processes. */
export function clearResultCache(): void {
  resultCache.clear();
}

export async function traceMapping(
  config: TraceMappingConfig,
  loader?: ProgramLoader
): Promise<MappingGraph> {
  const cacheKey = buildCacheKey(config);
  if (cacheKey) {
    const cached = resultCache.get(cacheKey);
    if (cached) return cached;
  }

  const resolved = resolveConfig(config);
  const activeLoader = loader ?? defaultLoader;

  // Layer 1: Load
  const loadResult = activeLoader.load({
    tsconfig: resolved.tsconfig,
    fromName: resolved.fromName,
    fromFile: resolved.fromFile,
    toName: resolved.toName,
    toFile: resolved.toFile,
    discovery: resolved.discovery,
  });

  if (loadResult.diagnostics.some(d => d.level === 'error')) {
    return {
      edges: [],
      unmappedSourceFields: [],
      unmappedTargetFields: [],
      diagnostics: loadResult.diagnostics,
    };
  }

  // Layer 2: Discover
  const discovery = new MapperDiscovery();
  const discoveryResult = discovery.discover(
    loadResult.sourceFiles,
    loadResult.fromClass,
    loadResult.toClass
  );

  // Layer 3: Analyze
  const recognizers = [
    ...(resolved.customRecognizers ?? []),
    ...getBuiltinRecognizers(),
  ];

  const fromTypeGraph = discoveryResult.fromTypeGraph;
  const toTypeGraph = discoveryResult.toTypeGraph;
  const sourceTypes = new Set(fromTypeGraph.keys());
  const targetTypes = new Set(toTypeGraph.keys());

  const analyzer = new AstAnalyzer(
    recognizers,
    discoveryResult.mapperClassNames,
    sourceTypes,
    targetTypes,
    resolved.maxDepth
  );

  const graphBuilder = new MappingGraphBuilder();
  graphBuilder.addDiagnostics([...loadResult.diagnostics, ...discoveryResult.diagnostics]);

  for (const mapper of discoveryResult.mappers) {
    const edges = analyzer.analyzeMethod(mapper.method);
    graphBuilder.addEdges(edges);
  }

  // Build graph
  const typeGraphBuilderInstance = new TypeGraphBuilder();
  const sourceLeafPaths = typeGraphBuilderInstance.getLeafPaths(fromTypeGraph, resolved.fromName);
  const targetLeafPaths = typeGraphBuilderInstance.getLeafPaths(toTypeGraph, resolved.toName);

  const graph = graphBuilder.build(
    resolved.confidenceThreshold,
    sourceLeafPaths,
    targetLeafPaths
  );

  // Layer 4: Format
  if (resolved.output.includes('documentation')) {
    graph.documentation = formatDocumentation(graph);
  }
  if (resolved.output.includes('metadata')) {
    graph.metadata = formatMetadata(graph);
  }

  if (cacheKey) {
    resultCache.set(cacheKey, graph);
  }
  return graph;
}

export function createTracingSession(options: SessionOptions): TracingSession {
  const sessionLoader = new ProgramLoader();
  sessionLoader.preloadProject(options.tsconfig);

  return {
    async trace(config) {
      return traceMapping({ ...config, tsconfig: options.tsconfig }, sessionLoader);
    },
    dispose() {
      sessionLoader.dispose(options.tsconfig);
    },
  };
}
