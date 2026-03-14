# ts-mapper-tracer — Design Specification

## Overview

A generic, framework-agnostic TypeScript library that statically analyzes mapper code to trace field-level transformations between classes. Given a source class (e.g., `Project`) and a target class (e.g., `SubsidyCalculationRequestDTO`), the library discovers how individual fields are mapped through one or more mapper methods, producing a detailed mapping graph with confidence levels.

### Problem Statement

In codebases with complex domain models and external DTOs, mapper classes transform data between representations. Understanding which source fields contribute to which target fields requires reading through multiple mapper files, following method delegation chains, and accounting for conditional logic, enum conversions, and computed values. This knowledge is currently maintained manually via decorators (`@ViDocsParamRef`) that can drift from actual mapper implementations.

### Solution

`ts-mapper-tracer` uses `ts-morph` (TypeScript Compiler API wrapper) to parse mapper source files at bootstrap time, walk their ASTs with pattern recognizers, and produce a mapping graph. The library only produces data — it does not register metadata, create decorators, or integrate with any framework. Consumers use the output however they need.

## API Surface

### Main Entry Points

```typescript
// Single-use call
async function traceMapping(config: TraceMappingConfig): Promise<MappingGraph>

// Session-based (shared TS program instance across multiple traces)
function createTracingSession(options: SessionOptions): TracingSession

interface TracingSession {
  trace(config: Omit<TraceMappingConfig, 'tsconfig'>): Promise<MappingGraph>
  dispose(): void
}

interface SessionOptions {
  tsconfig: string
  cache?: { directory: string }  // optional filesystem cache
}
```

### Configuration

```typescript
interface TraceMappingConfig {
  // Required
  tsconfig: string                            // path to tsconfig.json
  from: string | { name: string, file?: string } // source class name or name+file for disambiguation
  to: string | { name: string, file?: string }   // target class name or name+file for disambiguation

  // Discovery
  discovery?: 'crawl' | { include: string[] } // default: 'crawl'
                                               // 'crawl': follow imports from from/to class files,
                                               //          only local files (not node_modules)
                                               // { include: [...] }: explicit glob patterns

  // Analysis
  maxDepth?: number                           // sub-mapper recursion depth (default: Infinity)
  confidenceThreshold?: ConfidenceThreshold    // minimum confidence to include (default: 'all')
  customRecognizers?: Recognizer[]            // consumer-provided recognizers (run before built-in ones)

  // Output
  output?: OutputFormat[]                     // what to produce (default: ['graph'])
}

// Ordered from highest to lowest: direct > computed > conditional > opaque
// A threshold of 'computed' includes edges with confidence 'direct' or 'computed'.
type ConfidenceLevel = 'direct' | 'computed' | 'conditional' | 'opaque'
type ConfidenceThreshold = ConfidenceLevel | 'all'
type OutputFormat = 'graph' | 'documentation' | 'metadata'
```

### Result Types

```typescript
interface MappingGraph {
  edges: MappingEdge[]                        // all discovered field mappings
  unmappedSourceFields: FieldPath[]           // source fields with no mapping found
  unmappedTargetFields: FieldPath[]           // target fields with no source found
  diagnostics: Diagnostic[]                   // warnings, errors, info from analysis
  documentation?: MappingDocumentation        // if 'documentation' output requested
  metadata?: MappingMetadata                  // if 'metadata' output requested
}

interface Diagnostic {
  level: 'error' | 'warning' | 'info'
  code: string                                // e.g. "CLASS_NOT_FOUND", "NO_MAPPER_FOUND", "OPAQUE_CALL"
  message: string
  location?: MapperReference                  // source location if applicable
}

interface MappingEdge {
  source: FieldPath                           // e.g. "Project.building.buildingConstructionYear"
  target: FieldPath                           // e.g. "SubsidyCalculationRequestDTO.buildingDateInput"
  confidence: ConfidenceLevel
  transformation?: TransformationType         // 'direct' | 'enum' | 'computed' | 'conditional' | 'format'
  through: MapperReference[]                  // chain of mappers/methods traversed
  assignmentLocation: MapperReference         // exact source line of the assignment
  sourceFields?: FieldPath[]                  // for computed: all contributing source fields
  branches?: ConditionalBranch[]              // for conditional: the different possible paths
}

interface FieldPath {
  className: string                           // "Project", "Building", etc.
  path: string                                // "building.buildingConstructionYear"
  fullPath: string                            // "Project.building.buildingConstructionYear"
  type: string                                // resolved TS type, e.g. "number", "BuildingType"
  isLeaf: boolean                             // true if primitive/enum, false if class/object
  collectionKind?: 'array' | 'map'            // present only if field is a collection
}

interface MapperReference {
  className: string
  methodName: string
  filePath: string
  line: number
}

interface ConditionalBranch {
  condition: string                           // human-readable condition description
  source: FieldPath
}

type TransformationType = 'direct' | 'enum' | 'computed' | 'conditional' | 'format'
```

### Output Format Types

```typescript
// Documentation output
interface MappingDocumentation {
  summary: {
    sourceClass: string
    targetClass: string
    totalEdges: number
    byConfidence: Record<ConfidenceLevel, number>
    unmappedSourceCount: number
    unmappedTargetCount: number
  }
  mappings: DocumentedMapping[]
  mapperChain: MapperReference[]
}

interface DocumentedMapping {
  targetField: string
  targetType: string
  sources: {
    path: string
    type: string
    confidence: ConfidenceLevel
    transformation: string                    // human-readable, e.g. "string template formatting"
  }[]
  mapperMethod: string
}

// Metadata output (compatible with decorator-style systems)
interface MappingMetadata {
  targetClass: string
  fields: Record<string, MetadataFieldMapping>
}

interface MetadataFieldMapping {
  references: {
    sourceClass: string                       // e.g. "Building"
    sourceProperty: string                    // e.g. "buildingConstructionYear"
    confidence: ConfidenceLevel
  }[]
}
```

## Architecture

### Internal Layers

```
+-------------------------------------+
|  1. Program Loader                  |  Load TS program, resolve source files
+-------------------------------------+
|  2. Mapper Discovery                |  Find mapper methods connecting from -> to
+-------------------------------------+
|  3. AST Analyzer (Pattern Engine)   |  Walk mapper bodies, extract field mappings
+-------------------------------------+
|  4. Output Formatters               |  Transform raw graph into requested formats
+-------------------------------------+
```

### Layer 1: Program Loader

Responsibilities:
- Load a `ts-morph` `Project` from the provided `tsconfig.json`
- Resolve the `from` and `to` classes by name within the program
- Apply discovery strategy to determine which source files to analyze:
  - `'crawl'` (default): start from `from`/`to` class source files, follow imports transitively. Only follows imports resolving to local project files (not `node_modules`). Stops crawling when no new source files are discovered.
  - `{ include: [...] }`: use provided glob patterns to filter source files
- Return filtered set of `SourceFile` objects

Caching:
- When used via `TracingSession`, the `ts-morph` `Project` is created once and shared across multiple `trace()` calls
- When used via standalone `traceMapping()`, calls with the same `tsconfig` path reuse the same program instance (in-memory cache keyed by config hash)

### Layer 2: Mapper Discovery

Responsibilities:
- Build a **type graph** from the `from` class by recursively extracting all nested types (properties that are classes, their properties, etc.)
- Same for the `to` class
- Handle collection types: arrays produce element type, `Map<K,V>` produces value type `V`
- Scan filtered source files for methods whose parameter/return types connect the source and target type sets. Discovery is **bidirectional**: a method with parameter type from the `from` set and return type from the `to` set is a match, and vice versa. This handles mapper chains where intermediate DTO types (e.g., `BuildingDTO`) are not nested within either `from` or `to` — both type graphs are checked.
- Build a **mapper call graph**: directed graph of mapper methods where edges represent delegation (method A calls method B for a sub-object)
- Handle transitive chains: if `ProjectsMapper.map()` calls `BuildingMapper.map()` calls `RoomMapper.map()`, all three are discovered
- Handle multi-parameter methods: parameters like `(project: Project, planning: Planning, product: Product)` are recognized when `Planning` and `Product` are nested types within the `from` type graph
- **DI-injected mapper resolution**: when a method body calls `this.someMapper.someMethod(...)`, determine whether `someMapper` is a mapper (its class is in the discovered mapper set) or an opaque service. If the injected dependency's class contains methods already identified as mapper methods, treat the call as a sub-mapper delegation and follow into it. Otherwise, treat as `opaque`.

### Layer 3: AST Analyzer (Pattern Engine)

The core of the library. For each discovered mapper method:

**Step 1: Identify target variable.**
Three patterns:
- Target created inside method: `const dto = new TargetClass()`
- Object literal via factory: `ToolsService.init(TargetClass, { ... })` or similar
- Target passed as parameter

**Step 2: Collect write sites.**
Find all assignments to target properties (`target.field = ...`), including within object literals passed to factory calls like `ToolsService.init(TargetClass, { ... })`. For nested `init()` calls within object literals, recursively analyze the inner object literal's value expressions.

**Note on async/await:** All `AwaitExpression` nodes are transparently unwrapped to reach the underlying call expression. Since mapper methods are commonly `async`, every method call resolution step implicitly handles `await this.someMapper.method(...)` the same as `this.someMapper.method(...)`.

**Step 3: For each write site, trace the value expression.**
Apply pattern recognizers in specificity order. First match wins at the top-level expression. **Recognizers are applied recursively to sub-expressions**: when a recognizer matches the outer expression (e.g., `EnumMapping` matches `mapEnum(A, B, getSafeValue(source, 'field', patch))`), the inner arguments are resolved by applying recognizers again (e.g., `StringLiteralPropertyAccess` resolves the `getSafeValue` sub-expression to obtain the source field path). This recursive resolution also applies to collection wrappers whose callbacks contain further recognizable patterns. Extra parameters beyond source/callback (such as `patch: boolean` in `mapDictionary`) are ignored for tracing purposes.

**Step 4: Variable/binding tracking.**
Maintain a binding map throughout the method body:
- `const x = source.building` → `x` aliases `source.building`
- `const { household } = source.building` → `household` aliases `source.building.household`
- Callback parameters: `(room, id) => ...` where `room` is the Map value type
- Method parameters mapped to their caller-side expressions

**Step 5: Method call resolution.**
- Sub-mapper call (including DI-injected mappers via `this.otherMapper.method()`) → recurse (depth-limited by `maxDepth`)
- Private helper on same class → follow into helper, trace return expressions
- Known utility pattern (enum mapping, sum, etc.) → use specific recognizer
- `.bind(this)` calls → unwrap to the underlying method reference
- Base class collection wrappers (`mapOptionalModel`, `mapArray`, `mapOptionalArray`, `mapMap`, `mapOptionalMap`, `mapDictionary`) → follow into the callback argument to trace the actual field mapping, binding callback parameters to the collection's element/value type
- Unknown → mark as `opaque`, extract source field accesses from arguments

**Step 6: Conditional handling.**
For if/else, switch, ternary assigning to same target field: produce single edge with `confidence: 'conditional'`, list all possible source fields in `sourceFields`, describe branches.

#### Pattern Recognizers

Each recognizer implements:
```typescript
interface Recognizer {
  name: string
  tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null
}

// Represents a single assignment to a target property
interface WriteSite {
  targetField: string                         // the target property name being assigned
  expression: Node                            // ts-morph AST node of the value expression
  targetVariable: string                      // variable name of the target object
}

// Shared context available to all recognizers
interface AnalysisContext {
  bindings: BindingTracker                    // variable alias resolution
  sourceTypes: Set<string>                    // all types in the source type graph
  targetTypes: Set<string>                    // all types in the target type graph
  resolveSubExpression(node: Node): FieldPath | null  // recursive sub-expression resolution
  discoveredMappers: Set<string>              // class names identified as mappers (for DI resolution)
}
```

| Recognizer | Pattern | Confidence |
|---|---|---|
| `DirectAssignment` | `target.x = source.y` | `direct` |
| `OptionalChaining` | `target.x = source.a?.b?.c` | `direct` |
| `ObjectLiteral` | `init(T, { x: source.y })` — recursively analyzes nested `init()` calls | `direct` |
| `EnumMapping` | `mapEnum(A, B, source.x)` or `mapOptionalEnum(A, B, source.x)` — handles both plain enum args and object-wrapped syntax `{EnumType}` | `direct` |
| `StringLiteralPropertyAccess` | `getSafeValue(source, 'propName', ...)` — resolves string literal arg as `source[propName]` | `direct` |
| `HelperMethod` | `target.x = this.helper(source.y)` — follows into private methods | `direct` or `computed` |
| `ComputedValue` | `target.x = sum([source.a, source.b])`, template literals | `computed` |
| `ConditionalMapping` | `if (cond) { target.x = a } else { target.x = b }` | `conditional` |
| `CollectionWrapper` | `mapOptionalModel(source, cb)`, `mapArray(source, cb)`, `mapDictionary(source, cb)` — follows into callback | inherits from inner |
| `CollectionIteration` | `for (const item of source.arr)`, `for (const [k,v] of source.map)` — handles imperative Map construction including split-map patterns (one source map → multiple target maps via conditional enum routing, producing `conditional` confidence edges) | inherits from inner |
| `SubMapperCall` | `this.otherMapper.map(source.sub)` — includes DI-injected mappers | recurse |
| `Unresolved` | anything else | `opaque` |

Recognizers are ordered by specificity. More specific patterns (DirectAssignment, OptionalChaining) are tried before general ones (ComputedValue, Unresolved). **Custom recognizers** provided via `config.customRecognizers` run before all built-in recognizers, allowing consumers to handle codebase-specific patterns.

#### Confidence Assignment Rules

| Scenario | Confidence |
|---|---|
| `target.x = source.y` (same or different name, with/without optional chaining) | `direct` |
| `target.x = mapEnum(A, B, source.y)` | `direct` |
| `target.x = format(source.y)` or template literal containing source access | `computed` |
| `target.x = sum([source.a, source.b])` — multiple sources | `computed` |
| `target.x = this.helper(source.y)` where helper has clear return-to-source mapping | `computed` |
| if/else/ternary assigning target.x from different sources | `conditional` |
| `target.x = this.someService.compute(source.y)` — injected service call | `opaque` |
| Unresolvable expression | `opaque` |

### Layer 4: Output Formatters

Three stateless formatter functions: `(graph: MappingGraph, config: TraceMappingConfig) => T` — formatters receive the full graph (edges, unmapped fields, diagnostics) to produce their output.

- **`graph`**: Always computed. Returns `MappingEdge[]` directly with deduplication applied.
- **`documentation`**: Structured report grouped by target field, with summary statistics.
- **`metadata`**: Decorator-compatible structure mapping target fields to source class/property references. Mirrors the shape of `ViDocsSchemaReference` for easy integration.

### Deduplication

When multiple mapper paths produce the same edge (same `source.fullPath` + `target.fullPath`):
- Use the **lowest** (most cautious) confidence level — if any path is `conditional`, the edge is `conditional` even if another path is `direct`, because the conditional path reveals the mapping is not universally stable
- Merge `through` arrays (preserve all mapper paths)
- Merge `sourceFields` for computed edges
- Merge `branches` for conditional edges

### Collection Handling

Path notation for collections:
- `field[]` — array traversal, analysis continues on element type
- `field{}` — map/dictionary traversal, analysis continues on value type
- `field` — plain object traversal

Type graph extraction follows into collection element/value types automatically. The analyzer recognizes iteration patterns (`for...of`, `forEach`, `map()`, callback-based helpers like `mapDictionary()`) and binds loop variables to the appropriate element/value type.

### Inheritance and Generics

The type graph builder and mapper discovery handle class inheritance:
- **Type graph**: when building the type graph for `Project`, if `Project extends ProjectBasic`, all properties from `ProjectBasic` are included in the type graph as `Project` properties.
- **Mapper methods**: generic methods like `projectBasicDtoToModel<T extends ProjectBasic>(dto, target: T): T` are resolved by looking at call sites to determine the concrete type `T`. If the concrete type cannot be resolved, the base type constraint (`ProjectBasic`) is used.
- **`super` calls**: if a mapper method calls `super.someMethod(...)`, the analyzer follows into the parent class method.

## Project Structure

```
ts-mapper-tracer/
+-- src/
|   +-- index.ts                          # public API: traceMapping(), createTracingSession(), types
|   +-- config/
|   |   +-- defaults.ts                   # default config values
|   +-- loader/
|   |   +-- ProgramLoader.ts              # tsconfig loading, file discovery, crawl/glob
|   +-- discovery/
|   |   +-- MapperDiscovery.ts            # type graph building, method scanning
|   +-- analyzer/
|   |   +-- AstAnalyzer.ts                # orchestrates recognizers per method
|   |   +-- BindingTracker.ts             # variable aliasing, destructuring tracking
|   |   +-- recognizers/
|   |       +-- Recognizer.ts             # base interface
|   |       +-- DirectAssignment.ts
|   |       +-- OptionalChaining.ts
|   |       +-- ObjectLiteral.ts
|   |       +-- EnumMapping.ts
|   |       +-- StringLiteralPropertyAccess.ts  # getSafeValue(obj, 'prop') pattern
|   |       +-- HelperMethod.ts
|   |       +-- ComputedValue.ts
|   |       +-- ConditionalMapping.ts
|   |       +-- CollectionWrapper.ts      # mapOptionalModel, mapArray, mapDictionary etc.
|   |       +-- CollectionIteration.ts    # for...of, forEach, map()
|   |       +-- SubMapperCall.ts
|   |       +-- Unresolved.ts
|   +-- graph/
|   |   +-- MappingGraph.ts               # graph building, deduplication
|   |   +-- TypeGraphBuilder.ts           # nested type extraction from classes
|   +-- formatters/
|   |   +-- GraphFormatter.ts
|   |   +-- DocumentationFormatter.ts
|   |   +-- MetadataFormatter.ts
|   +-- types/
|       +-- index.ts                      # all public interfaces
+-- tests/
|   +-- fixtures/                         # sample mapper files for testing
|   |   +-- simple-mapper/
|   |   +-- nested-mapper/
|   |   +-- conditional-mapper/
|   |   +-- collection-mapper/
|   |   +-- split-map-mapper/            # one source map split into two target maps by enum
|   +-- loader/
|   +-- discovery/
|   +-- analyzer/
|   +-- formatters/
|   +-- integration/
+-- package.json
+-- tsconfig.json
+-- bunfig.toml
```

## Tech Stack

| Concern | Tool |
|---|---|
| Runtime (dev) | Bun |
| Package manager | Bun |
| Test runner | `bun:test` |
| Bundler | `bun build` (outputs ESM + CJS) |
| Type declarations | `tsc --emitDeclarationOnly` |
| Sole runtime dep | `ts-morph` |
| Peer dep | `typescript` |

### Package Output

```json
{
  "main": "./dist/index.cjs",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "require": "./dist/index.cjs",
      "types": "./dist/index.d.ts"
    }
  }
}
```

## Caching Strategy

### Level 1: In-memory result cache
After the first `traceMapping()` call, the resulting graph is cached by config hash. Subsequent calls with the same config return instantly.

### Level 2: Shared program instance
The `ts-morph` `Project` (parsed TS program) is the most expensive object to create. When multiple `traceMapping()` calls share the same `tsconfig`, the program is created once and reused. Explicitly managed via `TracingSession` or automatically via standalone `traceMapping()`.

### Level 3: Filesystem cache (future, opt-in)
For large projects, optionally write type information to a cache file. On next bootstrap, if no source files changed (checked via mtime), the cache is reused. Not in initial implementation.

## Design Principles

1. **Pure data output.** The library produces mapping graphs. It does not register metadata, create decorators, or integrate with any framework. Consumers decide what to do with results.

2. **Confidence transparency.** Every edge carries a confidence level. Consumers filter by threshold. For truly opaque mappings, consumers supplement with manual annotations in their own systems.

3. **Progressive depth.** Recognizers handle common patterns first. New recognizers can be added without changing core analysis. The recognizer list is extensible.

4. **Framework agnostic.** No dependencies on Ts.ED, NestJS, or any framework. Pure TypeScript library with `ts-morph` as sole runtime dependency. Framework-specific adapters can be built as separate packages.

5. **Collection awareness.** Arrays and Maps/Dictionaries are first-class concepts in path notation and type graph traversal.
