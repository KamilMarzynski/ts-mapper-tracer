# ts-mapper-tracer

Static analysis library that traces field-level mappings between TypeScript types. Point it at two classes and a `tsconfig`, and it tells you exactly which source fields map to which target fields, through which mapper methods, and with what confidence.

## The Problem

In large TypeScript codebases, object mapping is typically spread across many mapper classes, sub-mappers, and helper methods. Answering questions like:

- *"Which source field ends up in `OrderDto.customerName`?"*
- *"Are there any fields we added to `Order` but forgot to map?"*
- *"What's the full chain of mappers between `PaymentEntity` and `PaymentResponse`?"*

...requires manually chasing through multiple files. `ts-mapper-tracer` does that statically and returns a structured graph you can query, render, or log.

## Features

- Discovers mapper classes automatically by crawling your TypeScript program
- Recognizes common mapping patterns: direct assignments, computed values, conditionals, enum mappings, collection iteration, sub-mapper delegation, optional chaining
- Reports confidence per edge (`direct` → `computed` → `conditional` → `opaque`)
- Identifies unmapped source and target fields
- Traces chains of sub-mappers
- Extensible via custom `Recognizer` plugins
- Optional output formats: human-readable documentation and field-level metadata
- Session API for batch tracing over a shared TypeScript program (avoids re-parsing)

## Installation

Not published to npm. Install directly from GitHub:

```bash
# bun
bun add github:KamilMarzynski/ts-mapper-tracer

# npm
npm install github:KamilMarzynski/ts-mapper-tracer

# yarn
yarn add github:KamilMarzynski/ts-mapper-tracer
```

TypeScript 5.0+ is required as a peer dependency.

## Quick Start

```ts
import { traceMapping } from 'ts-mapper-tracer';

const graph = await traceMapping({
  tsconfig: './tsconfig.json',
  from: 'Order',
  to: 'OrderDto',
});

console.log(`Mapped ${graph.edges.length} fields`);
console.log('Unmapped source fields:', graph.unmappedSourceFields.map(f => f.path));
console.log('Unmapped target fields:', graph.unmappedTargetFields.map(f => f.path));

for (const edge of graph.edges) {
  console.log(`${edge.source.fullPath} → ${edge.target.fullPath} [${edge.confidence}]`);
}
```

If your types live in specific files (useful when class names are ambiguous):

```ts
const graph = await traceMapping({
  tsconfig: './tsconfig.json',
  from: { name: 'Order', file: 'src/domain/Order.ts' },
  to:   { name: 'OrderDto', file: 'src/dto/OrderDto.ts' },
});
```

## Configuration

```ts
interface TraceMappingConfig {
  /** Path to your tsconfig.json */
  tsconfig: string;

  /** Source type — class name or { name, file } for disambiguation */
  from: string | { name: string; file?: string };

  /** Target type — class name or { name, file } for disambiguation */
  to: string | { name: string; file?: string };

  /**
   * How to discover mapper classes.
   * 'crawl' (default) — walks the whole program.
   * { include: string[] } — restrict to specific file globs.
   */
  discovery?: 'crawl' | { include: string[] };

  /** Max nesting depth when expanding nested types. Default: Infinity */
  maxDepth?: number;

  /**
   * Only include edges at or above this confidence level.
   * Order: direct > computed > conditional > opaque
   * Default: 'all'
   */
  confidenceThreshold?: 'direct' | 'computed' | 'conditional' | 'opaque' | 'all';

  /** Additional recognizers to run before the built-ins */
  customRecognizers?: Recognizer[];

  /**
   * Which output formats to include in the result.
   * 'graph' is always populated. Add 'documentation' or 'metadata' as needed.
   * Default: ['graph']
   */
  output?: ('graph' | 'documentation' | 'metadata')[];
}
```

## Result Shape

```ts
interface MappingGraph {
  /** All discovered field-to-field mapping edges */
  edges: MappingEdge[];

  /** Source fields with no corresponding target edge */
  unmappedSourceFields: FieldPath[];

  /** Target fields with no corresponding source edge */
  unmappedTargetFields: FieldPath[];

  /** Warnings and errors encountered during analysis */
  diagnostics: Diagnostic[];

  /** Populated when 'documentation' is in output */
  documentation?: MappingDocumentation;

  /** Populated when 'metadata' is in output */
  metadata?: MappingMetadata;
}

interface MappingEdge {
  source: FieldPath;
  target: FieldPath;

  /** How confidently the mapping was resolved */
  confidence: 'direct' | 'computed' | 'conditional' | 'opaque';

  /** What kind of transformation was applied, if any */
  transformation?: 'direct' | 'enum' | 'computed' | 'conditional' | 'format';

  /** The mapper methods this edge passes through */
  through: MapperReference[];

  /** The exact assignment location in source code */
  assignmentLocation: MapperReference;
}
```

### Confidence Levels

| Level | Meaning |
|---|---|
| `direct` | `target.field = source.field` — unambiguous |
| `computed` | Value is transformed but source is identifiable |
| `conditional` | Source depends on a branch condition |
| `opaque` | Source cannot be statically resolved |

## Output Formats

### Documentation

```ts
const graph = await traceMapping({
  tsconfig: './tsconfig.json',
  from: 'Order',
  to: 'OrderDto',
  output: ['graph', 'documentation'],
});

console.log(graph.documentation?.summary);
// {
//   sourceClass: 'Order',
//   targetClass: 'OrderDto',
//   totalEdges: 12,
//   byConfidence: { direct: 9, computed: 2, conditional: 1, opaque: 0 },
//   unmappedSourceCount: 0,
//   unmappedTargetCount: 1,
// }
```

### Metadata

Produces a field-keyed index of what maps into each target property — useful for runtime auditing or generating documentation pages:

```ts
const graph = await traceMapping({
  tsconfig: './tsconfig.json',
  from: 'Order',
  to: 'OrderDto',
  output: ['graph', 'metadata'],
});

console.log(graph.metadata?.fields['customerName']);
// {
//   references: [
//     { sourceClass: 'Order', sourceProperty: 'customer.fullName', confidence: 'computed' }
//   ]
// }
```

## Session API

When tracing many pairs in one process, use a session to share the parsed TypeScript program and avoid redundant I/O:

```ts
import { createTracingSession } from 'ts-mapper-tracer';

const session = createTracingSession({ tsconfig: './tsconfig.json' });

const [orderGraph, paymentGraph] = await Promise.all([
  session.trace({ from: 'Order', to: 'OrderDto' }),
  session.trace({ from: 'Payment', to: 'PaymentDto' }),
]);

session.dispose(); // release memory
```

## Custom Recognizers

Plug in your own pattern matchers to handle mapping conventions specific to your codebase:

```ts
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from 'ts-mapper-tracer';

const myRecognizer: Recognizer = {
  name: 'my-pattern',
  tryMatch(site: WriteSite, ctx: AnalysisContext): MappingEdge[] | null {
    // Return an array of edges if this site matches your pattern,
    // or null to let the next recognizer try.
    return null;
  },
};

const graph = await traceMapping({
  tsconfig: './tsconfig.json',
  from: 'Order',
  to: 'OrderDto',
  customRecognizers: [myRecognizer], // runs before built-ins
});
```

## Requirements

- Bun ≥ 1.0 or Node.js ≥ 18
- TypeScript ≥ 5.0 (peer dependency)

## License

MIT
