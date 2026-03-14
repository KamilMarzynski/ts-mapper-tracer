# ts-mapper-tracer Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a generic TypeScript library that statically analyzes mapper code via ts-morph AST walking to trace field-level transformations between classes, producing a mapping graph with confidence levels.

**Architecture:** Four-layer pipeline: Program Loader (tsconfig + file discovery) → Mapper Discovery (type graphs + method scanning) → AST Analyzer (pattern recognizers extract field mappings) → Output Formatters (graph/documentation/metadata). Each layer is a standalone unit with well-defined input/output.

**Tech Stack:** Bun (runtime, test, build), ts-morph (AST analysis), TypeScript (peer dep)

**Spec:** `docs/superpowers/specs/2026-03-14-ts-mapper-tracer-design.md`

**IMPORTANT:** This library is created in a **new repository** — not inside the current monorepo. The implementing agent should create the project from scratch in a new directory.

---

## Chunk 1: Project Bootstrap, Types, and Program Loader

### Task 1: Project Initialization

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `bunfig.toml`
- Create: `.gitignore`

- [ ] **Step 1: Initialize Bun project**

```bash
mkdir ts-mapper-tracer && cd ts-mapper-tracer
bun init -y
```

- [ ] **Step 2: Install dependencies**

```bash
bun add ts-morph
bun add -d typescript @types/bun
```

- [ ] **Step 3: Configure tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "declaration": true,
    "declarationDir": "./dist",
    "emitDeclarationOnly": true,
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "./dist",
    "rootDir": "./src",
    "types": ["bun-types"]
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

- [ ] **Step 4: Configure package.json exports**

Update `package.json` with:
```json
{
  "name": "ts-mapper-tracer",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.cjs",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "require": "./dist/index.cjs",
      "types": "./dist/index.d.ts"
    }
  },
  "scripts": {
    "build": "bun run build:esm && bun run build:cjs && bun run build:types",
    "build:esm": "bun build ./src/index.ts --outdir ./dist --format esm --target node",
    "build:cjs": "bun build ./src/index.ts --outdir ./dist --format cjs --target node --outfile dist/index.cjs",
    "build:types": "tsc --emitDeclarationOnly",
    "test": "bun test",
    "clean": "rm -rf dist"
  },
  "peerDependencies": {
    "typescript": ">=5.0.0"
  },
  "files": ["dist", "README.md", "LICENSE"]
}
```

- [ ] **Step 5: Create .gitignore**

```
node_modules/
dist/
*.tsbuildinfo
.DS_Store
```

- [ ] **Step 6: Create bunfig.toml**

```toml
[test]
preload = []
```

- [ ] **Step 7: Init git and commit**

```bash
git init
git add -A
git commit -m "chore: initialize ts-mapper-tracer project with Bun"
```

---

### Task 2: Public Type Definitions

**Files:**
- Create: `src/types/index.ts`

- [ ] **Step 1: Write all public interfaces and types**

Create `src/types/index.ts` with all types from the spec:

```typescript
import type { Node } from 'ts-morph';

// --- Confidence & Output ---

export const CONFIDENCE_ORDER: readonly ConfidenceLevel[] = ['direct', 'computed', 'conditional', 'opaque'] as const;

export type ConfidenceLevel = 'direct' | 'computed' | 'conditional' | 'opaque';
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
  sourceTypes: Set<string>;
  targetTypes: Set<string>;
  resolveSubExpression(node: Node): FieldPath | null;
  discoveredMappers: Set<string>;
}

export interface BindingTracker {
  resolve(identifier: string): string | null;
  addBinding(identifier: string, resolvedPath: string): void;
  addDestructuring(identifiers: Record<string, string>, basePath: string): void;
}

export interface Recognizer {
  name: string;
  tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null;
}
```

- [ ] **Step 2: Verify types compile**

```bash
cd ts-mapper-tracer
bunx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/types/index.ts
git commit -m "feat: add all public type definitions"
```

---

### Task 3: Config Defaults

**Files:**
- Create: `src/config/defaults.ts`

- [ ] **Step 1: Write defaults**

```typescript
import type { TraceMappingConfig } from '../types/index.js';

export type ResolvedConfig = Required<Omit<TraceMappingConfig, 'customRecognizers'>> & {
  customRecognizers: TraceMappingConfig['customRecognizers'];
  fromName: string;
  fromFile?: string;
  toName: string;
  toFile?: string;
};

export function resolveConfig(config: TraceMappingConfig): ResolvedConfig {
  const from = typeof config.from === 'string' ? { name: config.from } : config.from;
  const to = typeof config.to === 'string' ? { name: config.to } : config.to;

  return {
    tsconfig: config.tsconfig,
    from: config.from,
    to: config.to,
    fromName: from.name,
    fromFile: from.file,
    toName: to.name,
    toFile: to.file,
    discovery: config.discovery ?? 'crawl',
    maxDepth: config.maxDepth ?? Infinity,
    confidenceThreshold: config.confidenceThreshold ?? 'all',
    customRecognizers: config.customRecognizers,
    output: config.output ?? ['graph'],
  };
}
```

- [ ] **Step 2: Write test**

Create `tests/config/defaults.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { resolveConfig } from '../../src/config/defaults.js';

describe('resolveConfig', () => {
  test('applies defaults for minimal config', () => {
    const result = resolveConfig({
      tsconfig: './tsconfig.json',
      from: 'Project',
      to: 'SubsidyDTO',
    });

    expect(result.fromName).toBe('Project');
    expect(result.toName).toBe('SubsidyDTO');
    expect(result.discovery).toBe('crawl');
    expect(result.maxDepth).toBe(Infinity);
    expect(result.confidenceThreshold).toBe('all');
    expect(result.output).toEqual(['graph']);
    expect(result.customRecognizers).toBeUndefined();
  });

  test('resolves object-form from/to', () => {
    const result = resolveConfig({
      tsconfig: './tsconfig.json',
      from: { name: 'Project', file: 'src/models/Project.ts' },
      to: { name: 'DTO', file: 'src/dto/DTO.ts' },
    });

    expect(result.fromName).toBe('Project');
    expect(result.fromFile).toBe('src/models/Project.ts');
    expect(result.toName).toBe('DTO');
    expect(result.toFile).toBe('src/dto/DTO.ts');
  });

  test('preserves user-provided values', () => {
    const result = resolveConfig({
      tsconfig: './tsconfig.json',
      from: 'A',
      to: 'B',
      maxDepth: 3,
      confidenceThreshold: 'computed',
      output: ['graph', 'metadata'],
      discovery: { include: ['src/**/*.ts'] },
    });

    expect(result.maxDepth).toBe(3);
    expect(result.confidenceThreshold).toBe('computed');
    expect(result.output).toEqual(['graph', 'metadata']);
    expect(result.discovery).toEqual({ include: ['src/**/*.ts'] });
  });
});
```

- [ ] **Step 3: Run test**

```bash
bun test tests/config/defaults.test.ts
```

Expected: 3 tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/config/ tests/config/
git commit -m "feat: add config resolution with defaults"
```

---

### Task 4: Program Loader

**Files:**
- Create: `src/loader/ProgramLoader.ts`
- Create: `tests/loader/ProgramLoader.test.ts`
- Create: `tests/fixtures/simple-mapper/tsconfig.json`
- Create: `tests/fixtures/simple-mapper/src/models/Source.ts`
- Create: `tests/fixtures/simple-mapper/src/models/Target.ts`
- Create: `tests/fixtures/simple-mapper/src/mappers/SimpleMapper.ts`

- [ ] **Step 1: Create the simple-mapper fixture**

`tests/fixtures/simple-mapper/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*.ts"]
}
```

`tests/fixtures/simple-mapper/src/models/Source.ts`:
```typescript
export class Address {
  public city: string;
  public street: string;
  public postalCode: string;
}

export class Source {
  public name: string;
  public age: number;
  public address: Address;
}
```

`tests/fixtures/simple-mapper/src/models/Target.ts`:
```typescript
export class Target {
  public fullName: string;
  public userAge: number;
  public city: string;
}
```

`tests/fixtures/simple-mapper/src/mappers/SimpleMapper.ts`:
```typescript
import { Source } from '../models/Source.js';
import { Target } from '../models/Target.js';

export class SimpleMapper {
  public mapSourceToTarget(source: Source): Target {
    const target = new Target();
    target.fullName = source.name;
    target.userAge = source.age;
    target.city = source.address.city;
    return target;
  }
}
```

- [ ] **Step 2: Write ProgramLoader**

`src/loader/ProgramLoader.ts`:
```typescript
import { Project, SourceFile, ClassDeclaration } from 'ts-morph';
import type { Diagnostic } from '../types/index.js';

export interface LoadResult {
  project: Project;
  sourceFiles: SourceFile[];
  fromClass: ClassDeclaration;
  toClass: ClassDeclaration;
  diagnostics: Diagnostic[];
}

export interface LoadOptions {
  tsconfig: string;
  fromName: string;
  fromFile?: string;
  toName: string;
  toFile?: string;
  discovery: 'crawl' | { include: string[] };
}

export class ProgramLoader {
  private projectCache = new Map<string, Project>();

  public load(options: LoadOptions): LoadResult {
    const diagnostics: Diagnostic[] = [];
    const project = this.getOrCreateProject(options.tsconfig);

    const fromClass = this.findClass(project, options.fromName, options.fromFile);
    if (!fromClass) {
      diagnostics.push({
        level: 'error',
        code: 'CLASS_NOT_FOUND',
        message: `Source class "${options.fromName}" not found${options.fromFile ? ` in ${options.fromFile}` : ''}`,
      });
      return { project, sourceFiles: [], fromClass: null!, toClass: null!, diagnostics };
    }

    const toClass = this.findClass(project, options.toName, options.toFile);
    if (!toClass) {
      diagnostics.push({
        level: 'error',
        code: 'CLASS_NOT_FOUND',
        message: `Target class "${options.toName}" not found${options.toFile ? ` in ${options.toFile}` : ''}`,
      });
      return { project, sourceFiles: [], fromClass, toClass: null!, diagnostics };
    }

    const sourceFiles = options.discovery === 'crawl'
      ? this.crawlFromEntryPoints(project, fromClass, toClass)
      : this.filterByGlobs(project, options.discovery.include);

    return { project, sourceFiles, fromClass, toClass, diagnostics };
  }

  /** Pre-load and cache a ts-morph Project without looking up any classes */
  public preloadProject(tsconfig: string): void {
    this.getOrCreateProject(tsconfig);
  }

  public dispose(tsconfig: string): void {
    this.projectCache.delete(tsconfig);
  }

  public disposeAll(): void {
    this.projectCache.clear();
  }

  private getOrCreateProject(tsconfig: string): Project {
    let project = this.projectCache.get(tsconfig);
    if (!project) {
      project = new Project({ tsConfigFilePath: tsconfig });
      this.projectCache.set(tsconfig, project);
    }
    return project;
  }

  private findClass(project: Project, name: string, file?: string): ClassDeclaration | undefined {
    if (file) {
      const sourceFile = project.getSourceFile(file);
      return sourceFile?.getClass(name);
    }

    for (const sourceFile of project.getSourceFiles()) {
      const cls = sourceFile.getClass(name);
      if (cls) return cls;
    }
    return undefined;
  }

  private crawlFromEntryPoints(
    project: Project,
    fromClass: ClassDeclaration,
    toClass: ClassDeclaration
  ): SourceFile[] {
    const visited = new Set<string>();
    const queue: SourceFile[] = [];

    const fromFile = fromClass.getSourceFile();
    const toFile = toClass.getSourceFile();

    queue.push(fromFile);
    if (fromFile !== toFile) {
      queue.push(toFile);
    }

    while (queue.length > 0) {
      const current = queue.shift()!;
      const filePath = current.getFilePath();

      if (visited.has(filePath)) continue;
      visited.add(filePath);

      for (const importDecl of current.getImportDeclarations()) {
        const moduleFile = importDecl.getModuleSpecifierSourceFile();
        if (!moduleFile) continue;

        const moduleFilePath = moduleFile.getFilePath();
        // Skip node_modules
        if (moduleFilePath.includes('node_modules')) continue;
        if (!visited.has(moduleFilePath)) {
          queue.push(moduleFile);
        }
      }
    }

    return project.getSourceFiles().filter(sf => visited.has(sf.getFilePath()));
  }

  private filterByGlobs(project: Project, patterns: string[]): SourceFile[] {
    return project.getSourceFiles().filter(sf => {
      const filePath = sf.getFilePath();
      return patterns.some(pattern => {
        // Simple glob matching — convert to regex
        const regex = new RegExp(
          '^' + pattern.replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*') + '$'
        );
        return regex.test(filePath);
      });
    });
  }
}
```

- [ ] **Step 3: Write ProgramLoader tests**

`tests/loader/ProgramLoader.test.ts`:
```typescript
import { describe, expect, test, beforeAll } from 'bun:test';
import { ProgramLoader } from '../../src/loader/ProgramLoader.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/simple-mapper');

describe('ProgramLoader', () => {
  const loader = new ProgramLoader();

  test('loads project and finds from/to classes', () => {
    const result = loader.load({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      fromName: 'Source',
      toName: 'Target',
      discovery: 'crawl',
    });

    expect(result.diagnostics).toHaveLength(0);
    expect(result.fromClass).toBeDefined();
    expect(result.fromClass.getName()).toBe('Source');
    expect(result.toClass).toBeDefined();
    expect(result.toClass.getName()).toBe('Target');
  });

  test('crawl discovery finds all reachable files', () => {
    const result = loader.load({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      fromName: 'Source',
      toName: 'Target',
      discovery: 'crawl',
    });

    const filePaths = result.sourceFiles.map(sf => sf.getBaseName());
    expect(filePaths).toContain('Source.ts');
    expect(filePaths).toContain('Target.ts');
    expect(filePaths).toContain('SimpleMapper.ts');
  });

  test('reports error when class not found', () => {
    const result = loader.load({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      fromName: 'NonExistent',
      toName: 'Target',
      discovery: 'crawl',
    });

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0].code).toBe('CLASS_NOT_FOUND');
    expect(result.diagnostics[0].level).toBe('error');
  });

  test('caches project across multiple loads', () => {
    const tsconfig = path.join(FIXTURE_PATH, 'tsconfig.json');
    const result1 = loader.load({ tsconfig, fromName: 'Source', toName: 'Target', discovery: 'crawl' });
    const result2 = loader.load({ tsconfig, fromName: 'Source', toName: 'Target', discovery: 'crawl' });

    expect(result1.project).toBe(result2.project);
  });
});
```

- [ ] **Step 4: Run tests**

```bash
bun test tests/loader/ProgramLoader.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/loader/ tests/loader/ tests/fixtures/simple-mapper/
git commit -m "feat: add ProgramLoader with crawl and glob discovery"
```

---

## Chunk 2: Type Graph Builder and Mapper Discovery

### Task 5: Type Graph Builder

**Files:**
- Create: `src/graph/TypeGraphBuilder.ts`
- Create: `tests/graph/TypeGraphBuilder.test.ts`

- [ ] **Step 1: Write TypeGraphBuilder**

`src/graph/TypeGraphBuilder.ts`:
```typescript
import { ClassDeclaration, Type, PropertyDeclaration, PropertySignature, Symbol as TsMorphSymbol } from 'ts-morph';
import type { FieldPath } from '../types/index.js';

export interface TypeNode {
  className: string;
  fields: Map<string, TypeNodeField>;
}

export interface TypeNodeField {
  name: string;
  type: string;
  isLeaf: boolean;
  collectionKind?: 'array' | 'map';
  elementClassName?: string;       // for collections and nested objects
  fieldPath: FieldPath;
}

export class TypeGraphBuilder {
  private visited = new Set<string>();

  public build(classDecl: ClassDeclaration): Map<string, TypeNode> {
    this.visited.clear();
    const graph = new Map<string, TypeNode>();
    this.extractTypeNode(classDecl, graph);
    return graph;
  }

  public getAllClassNames(graph: Map<string, TypeNode>): Set<string> {
    return new Set(graph.keys());
  }

  public getLeafPaths(graph: Map<string, TypeNode>, rootClassName: string): FieldPath[] {
    const result: FieldPath[] = [];
    this.collectLeafPaths(graph, rootClassName, '', rootClassName, result, new Set());
    return result;
  }

  private collectLeafPaths(
    graph: Map<string, TypeNode>,
    className: string,
    parentPath: string,
    rootClassName: string,
    result: FieldPath[],
    visited: Set<string>
  ): void {
    if (visited.has(className)) return;
    visited.add(className);

    const node = graph.get(className);
    if (!node) return;

    for (const [fieldName, field] of node.fields) {
      const currentPath = parentPath ? `${parentPath}.${fieldName}` : fieldName;
      const pathSuffix = field.collectionKind === 'array' ? '[]' : field.collectionKind === 'map' ? '{}' : '';
      const pathWithCollection = currentPath + pathSuffix;

      result.push(field.fieldPath);

      if (!field.isLeaf && field.elementClassName) {
        this.collectLeafPaths(graph, field.elementClassName, pathWithCollection, rootClassName, result, visited);
      }
    }
  }

  private extractTypeNode(classDecl: ClassDeclaration, graph: Map<string, TypeNode>): void {
    const className = classDecl.getName();
    if (!className || this.visited.has(className)) return;
    this.visited.add(className);

    const fields = new Map<string, TypeNodeField>();

    // Include inherited properties
    const allProperties = this.getAllProperties(classDecl);

    for (const prop of allProperties) {
      const name = prop.getName();
      const type = prop.getType();
      const field = this.analyzeField(name, type, className);
      fields.set(name, field);

      // Recursively extract nested class types
      if (field.elementClassName) {
        const nestedClass = this.findClassDeclarationForType(classDecl, field.elementClassName);
        if (nestedClass) {
          this.extractTypeNode(nestedClass, graph);
        }
      }
    }

    graph.set(className, { className, fields });
  }

  private getAllProperties(classDecl: ClassDeclaration): (PropertyDeclaration | PropertySignature)[] {
    const properties: (PropertyDeclaration | PropertySignature)[] = [];
    const seen = new Set<string>();

    // Own properties first
    for (const prop of classDecl.getProperties()) {
      const name = prop.getName();
      if (!seen.has(name)) {
        seen.add(name);
        properties.push(prop);
      }
    }

    // Walk up inheritance chain
    const baseClass = classDecl.getBaseClass();
    if (baseClass) {
      for (const prop of this.getAllProperties(baseClass)) {
        const name = prop.getName();
        if (!seen.has(name)) {
          seen.add(name);
          properties.push(prop);
        }
      }
    }

    return properties;
  }

  private analyzeField(name: string, type: Type, parentClassName: string): TypeNodeField {
    const isArray = type.isArray();
    const isMap = this.isMapType(type);
    const collectionKind = isArray ? 'array' as const : isMap ? 'map' as const : undefined;

    let elementType = type;
    if (isArray) {
      elementType = type.getArrayElementTypeOrThrow();
    } else if (isMap) {
      const typeArgs = type.getTypeArguments();
      elementType = typeArgs.length >= 2 ? typeArgs[1] : type;
    }

    const isLeaf = this.isLeafType(elementType);
    const elementClassName = !isLeaf ? this.getClassNameFromType(elementType) : undefined;
    const typeName = this.getTypeDisplayName(type);

    return {
      name,
      type: typeName,
      isLeaf,
      collectionKind,
      elementClassName,
      fieldPath: {
        className: parentClassName,
        path: name,
        fullPath: `${parentClassName}.${name}`,
        type: typeName,
        isLeaf,
        collectionKind,
      },
    };
  }

  private isLeafType(type: Type): boolean {
    if (type.isString() || type.isNumber() || type.isBoolean()) return true;
    if (type.isEnum() || type.isEnumLiteral()) return true;
    if (type.isUndefined() || type.isNull()) return true;
    if (type.isLiteral()) return true;

    // Date is a leaf
    const symbol = type.getSymbol();
    if (symbol?.getName() === 'Date') return true;

    // Union of leaf types is still a leaf (e.g., string | undefined)
    if (type.isUnion()) {
      return type.getUnionTypes().every(t => this.isLeafType(t));
    }

    return false;
  }

  private isMapType(type: Type): boolean {
    const symbol = type.getSymbol();
    return symbol?.getName() === 'Map';
  }

  private getClassNameFromType(type: Type): string | undefined {
    // Handle union types (take first non-null/undefined)
    if (type.isUnion()) {
      for (const unionType of type.getUnionTypes()) {
        if (!unionType.isNull() && !unionType.isUndefined()) {
          return this.getClassNameFromType(unionType);
        }
      }
      return undefined;
    }

    const symbol = type.getSymbol() ?? type.getAliasSymbol();
    return symbol?.getName();
  }

  private getTypeDisplayName(type: Type): string {
    return type.getText(undefined, 0); // compact form
  }

  private findClassDeclarationForType(
    contextClass: ClassDeclaration,
    className: string
  ): ClassDeclaration | undefined {
    const project = contextClass.getProject();
    for (const sf of project.getSourceFiles()) {
      const cls = sf.getClass(className);
      if (cls) return cls;
    }
    return undefined;
  }
}
```

- [ ] **Step 2: Write tests**

`tests/graph/TypeGraphBuilder.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { TypeGraphBuilder } from '../../src/graph/TypeGraphBuilder.js';
import { Project } from 'ts-morph';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/simple-mapper');

describe('TypeGraphBuilder', () => {
  const project = new Project({ tsConfigFilePath: path.join(FIXTURE_PATH, 'tsconfig.json') });

  test('extracts type graph from Source class', () => {
    const builder = new TypeGraphBuilder();
    const sourceClass = project.getSourceFileOrThrow('Source.ts').getClassOrThrow('Source');
    const graph = builder.build(sourceClass);

    expect(graph.has('Source')).toBe(true);
    expect(graph.has('Address')).toBe(true);

    const sourceNode = graph.get('Source')!;
    expect(sourceNode.fields.has('name')).toBe(true);
    expect(sourceNode.fields.has('age')).toBe(true);
    expect(sourceNode.fields.has('address')).toBe(true);

    const nameField = sourceNode.fields.get('name')!;
    expect(nameField.isLeaf).toBe(true);

    const addressField = sourceNode.fields.get('address')!;
    expect(addressField.isLeaf).toBe(false);
    expect(addressField.elementClassName).toBe('Address');
  });

  test('extracts flat type graph from Target class', () => {
    const builder = new TypeGraphBuilder();
    const targetClass = project.getSourceFileOrThrow('Target.ts').getClassOrThrow('Target');
    const graph = builder.build(targetClass);

    expect(graph.has('Target')).toBe(true);
    const targetNode = graph.get('Target')!;
    expect(targetNode.fields.get('fullName')!.isLeaf).toBe(true);
    expect(targetNode.fields.get('userAge')!.isLeaf).toBe(true);
    expect(targetNode.fields.get('city')!.isLeaf).toBe(true);
  });

  test('getAllClassNames returns all classes in graph', () => {
    const builder = new TypeGraphBuilder();
    const sourceClass = project.getSourceFileOrThrow('Source.ts').getClassOrThrow('Source');
    const graph = builder.build(sourceClass);

    const classNames = builder.getAllClassNames(graph);
    expect(classNames.has('Source')).toBe(true);
    expect(classNames.has('Address')).toBe(true);
  });
});
```

- [ ] **Step 3: Run tests**

```bash
bun test tests/graph/TypeGraphBuilder.test.ts
```

Expected: 3 tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/graph/TypeGraphBuilder.ts tests/graph/
git commit -m "feat: add TypeGraphBuilder for nested type extraction"
```

---

### Task 6: Mapper Discovery

**Files:**
- Create: `src/discovery/MapperDiscovery.ts`
- Create: `tests/discovery/MapperDiscovery.test.ts`

- [ ] **Step 1: Write MapperDiscovery**

`src/discovery/MapperDiscovery.ts`:
```typescript
import { SourceFile, ClassDeclaration, MethodDeclaration, Type } from 'ts-morph';
import { TypeGraphBuilder, type TypeNode } from '../graph/TypeGraphBuilder.js';
import type { Diagnostic } from '../types/index.js';

export interface DiscoveredMapper {
  className: string;
  methodName: string;
  method: MethodDeclaration;
  classDeclaration: ClassDeclaration;
  sourceFile: SourceFile;
  parameterTypeNames: string[];
  returnTypeName: string;
}

export interface DiscoveryResult {
  mappers: DiscoveredMapper[];
  fromTypeGraph: Map<string, TypeNode>;
  toTypeGraph: Map<string, TypeNode>;
  mapperClassNames: Set<string>;
  diagnostics: Diagnostic[];
}

export class MapperDiscovery {
  private typeGraphBuilder = new TypeGraphBuilder();

  public discover(
    sourceFiles: SourceFile[],
    fromClass: ClassDeclaration,
    toClass: ClassDeclaration
  ): DiscoveryResult {
    const diagnostics: Diagnostic[] = [];

    // Build type graphs for both from and to classes
    const fromTypeGraph = this.typeGraphBuilder.build(fromClass);
    const toTypeGraph = new TypeGraphBuilder().build(toClass);

    const fromTypes = new Set(fromTypeGraph.keys());
    const toTypes = new Set(toTypeGraph.keys());

    // Scan all methods in all source files
    const mappers: DiscoveredMapper[] = [];
    const mapperClassNames = new Set<string>();

    for (const sourceFile of sourceFiles) {
      for (const classDecl of sourceFile.getClasses()) {
        for (const method of classDecl.getMethods()) {
          if (this.isConnectingMethod(method, fromTypes, toTypes)) {
            const className = classDecl.getName() ?? 'Anonymous';
            mappers.push({
              className,
              methodName: method.getName(),
              method,
              classDeclaration: classDecl,
              sourceFile,
              parameterTypeNames: method.getParameters().map(p => this.getTypeClassName(p.getType())),
              returnTypeName: this.getReturnTypeName(method),
            });
            mapperClassNames.add(className);
          }
        }
      }
    }

    if (mappers.length === 0) {
      diagnostics.push({
        level: 'warning',
        code: 'NO_MAPPER_FOUND',
        message: `No mapper methods found connecting "${fromClass.getName()}" to "${toClass.getName()}"`,
      });
    }

    return { mappers, fromTypeGraph, toTypeGraph, mapperClassNames, diagnostics };
  }

  private isConnectingMethod(
    method: MethodDeclaration,
    fromTypes: Set<string>,
    toTypes: Set<string>
  ): boolean {
    const paramTypeNames = method.getParameters()
      .map(p => this.getTypeClassName(p.getType()))
      .filter(Boolean);
    const returnTypeName = this.getReturnTypeName(method);

    // Direction A: params from "from" set, return from "to" set
    const hasFromParam = paramTypeNames.some(name => fromTypes.has(name));
    const returnsToType = toTypes.has(returnTypeName);

    // Direction B: params from "to" set, return from "from" set
    const hasToParam = paramTypeNames.some(name => toTypes.has(name));
    const returnsFromType = fromTypes.has(returnTypeName);

    return (hasFromParam && returnsToType) || (hasToParam && returnsFromType);
  }

  private getReturnTypeName(method: MethodDeclaration): string {
    let returnType = method.getReturnType();

    // Unwrap Promise<T>
    const symbol = returnType.getSymbol();
    if (symbol?.getName() === 'Promise') {
      const typeArgs = returnType.getTypeArguments();
      if (typeArgs.length > 0) {
        returnType = typeArgs[0];
      }
    }

    return this.getTypeClassName(returnType);
  }

  private getTypeClassName(type: Type): string {
    // Handle union — take first non-null/undefined
    if (type.isUnion()) {
      for (const t of type.getUnionTypes()) {
        if (!t.isNull() && !t.isUndefined()) {
          return this.getTypeClassName(t);
        }
      }
    }

    // Handle array
    if (type.isArray()) {
      const elementType = type.getArrayElementTypeOrThrow();
      return this.getTypeClassName(elementType);
    }

    const symbol = type.getSymbol() ?? type.getAliasSymbol();
    return symbol?.getName() ?? type.getText();
  }
}
```

- [ ] **Step 2: Write tests**

`tests/discovery/MapperDiscovery.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { MapperDiscovery } from '../../src/discovery/MapperDiscovery.js';
import { ProgramLoader } from '../../src/loader/ProgramLoader.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/simple-mapper');

describe('MapperDiscovery', () => {
  const loader = new ProgramLoader();
  const loadResult = loader.load({
    tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
    fromName: 'Source',
    toName: 'Target',
    discovery: 'crawl',
  });

  test('discovers SimpleMapper.mapSourceToTarget', () => {
    const discovery = new MapperDiscovery();
    const result = discovery.discover(
      loadResult.sourceFiles,
      loadResult.fromClass,
      loadResult.toClass
    );

    expect(result.mappers).toHaveLength(1);
    expect(result.mappers[0].className).toBe('SimpleMapper');
    expect(result.mappers[0].methodName).toBe('mapSourceToTarget');
    expect(result.diagnostics).toHaveLength(0);
  });

  test('builds type graphs for both from and to classes', () => {
    const discovery = new MapperDiscovery();
    const result = discovery.discover(
      loadResult.sourceFiles,
      loadResult.fromClass,
      loadResult.toClass
    );

    expect(result.fromTypeGraph.has('Source')).toBe(true);
    expect(result.fromTypeGraph.has('Address')).toBe(true);
    expect(result.toTypeGraph.has('Target')).toBe(true);
  });

  test('populates mapperClassNames', () => {
    const discovery = new MapperDiscovery();
    const result = discovery.discover(
      loadResult.sourceFiles,
      loadResult.fromClass,
      loadResult.toClass
    );

    expect(result.mapperClassNames.has('SimpleMapper')).toBe(true);
  });

  test('reports warning when no mappers found', () => {
    const discovery = new MapperDiscovery();
    // Pass empty source files
    const result = discovery.discover([], loadResult.fromClass, loadResult.toClass);

    expect(result.mappers).toHaveLength(0);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0].code).toBe('NO_MAPPER_FOUND');
  });
});
```

- [ ] **Step 3: Run tests**

```bash
bun test tests/discovery/MapperDiscovery.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/discovery/ tests/discovery/
git commit -m "feat: add MapperDiscovery with bidirectional type matching"
```

---

### Task 7: Binding Tracker

**Files:**
- Create: `src/analyzer/BindingTracker.ts`
- Create: `tests/analyzer/BindingTracker.test.ts`

- [ ] **Step 1: Write BindingTracker implementation**

`src/analyzer/BindingTracker.ts`:
```typescript
import type { BindingTracker as IBindingTracker } from '../types/index.js';

export class BindingTrackerImpl implements IBindingTracker {
  private bindings = new Map<string, string>();

  public resolve(identifier: string): string | null {
    return this.bindings.get(identifier) ?? null;
  }

  public addBinding(identifier: string, resolvedPath: string): void {
    this.bindings.set(identifier, resolvedPath);
  }

  public addDestructuring(identifiers: Record<string, string>, basePath: string): void {
    for (const [localName, propertyName] of Object.entries(identifiers)) {
      this.bindings.set(localName, `${basePath}.${propertyName}`);
    }
  }

  public resolvePropertyAccess(expression: string): string {
    // e.g., "source.building.type" → check if "source" or "source.building" are bound
    const parts = expression.split('.');
    for (let i = parts.length - 1; i >= 1; i--) {
      const prefix = parts.slice(0, i).join('.');
      const resolved = this.bindings.get(prefix);
      if (resolved) {
        const remainder = parts.slice(i).join('.');
        return remainder ? `${resolved}.${remainder}` : resolved;
      }
    }

    // Check single identifier
    const first = parts[0];
    const resolved = this.bindings.get(first);
    if (resolved) {
      const remainder = parts.slice(1).join('.');
      return remainder ? `${resolved}.${remainder}` : resolved;
    }

    return expression;
  }

  public clone(): BindingTrackerImpl {
    const copy = new BindingTrackerImpl();
    for (const [key, value] of this.bindings) {
      copy.bindings.set(key, value);
    }
    return copy;
  }
}
```

- [ ] **Step 2: Write tests**

`tests/analyzer/BindingTracker.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { BindingTrackerImpl } from '../../src/analyzer/BindingTracker.js';

describe('BindingTrackerImpl', () => {
  test('resolves simple binding', () => {
    const tracker = new BindingTrackerImpl();
    tracker.addBinding('b', 'source.building');

    expect(tracker.resolve('b')).toBe('source.building');
    expect(tracker.resolve('unknown')).toBeNull();
  });

  test('resolves destructuring bindings', () => {
    const tracker = new BindingTrackerImpl();
    tracker.addDestructuring(
      { city: 'city', zip: 'postalCode' },
      'source.address'
    );

    expect(tracker.resolve('city')).toBe('source.address.city');
    expect(tracker.resolve('zip')).toBe('source.address.postalCode');
  });

  test('resolves property access chains', () => {
    const tracker = new BindingTrackerImpl();
    tracker.addBinding('b', 'source.building');

    expect(tracker.resolvePropertyAccess('b.type')).toBe('source.building.type');
    expect(tracker.resolvePropertyAccess('b.address.city')).toBe('source.building.address.city');
  });

  test('resolves longest prefix match', () => {
    const tracker = new BindingTrackerImpl();
    tracker.addBinding('source', 'Project');
    tracker.addBinding('source.building', 'Building');

    expect(tracker.resolvePropertyAccess('source.building.type')).toBe('Building.type');
  });

  test('returns original expression when no binding found', () => {
    const tracker = new BindingTrackerImpl();
    expect(tracker.resolvePropertyAccess('unknown.field')).toBe('unknown.field');
  });

  test('clone creates independent copy', () => {
    const original = new BindingTrackerImpl();
    original.addBinding('a', 'source.x');

    const cloned = original.clone();
    cloned.addBinding('b', 'source.y');

    expect(original.resolve('b')).toBeNull();
    expect(cloned.resolve('a')).toBe('source.x');
    expect(cloned.resolve('b')).toBe('source.y');
  });
});
```

- [ ] **Step 3: Run tests**

```bash
bun test tests/analyzer/BindingTracker.test.ts
```

Expected: 6 tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/analyzer/BindingTracker.ts tests/analyzer/BindingTracker.test.ts
git commit -m "feat: add BindingTracker for variable alias resolution"
```

---

## Chunk 3: Pattern Recognizers (Tasks 8-12)

### Task 8: Recognizer Interface and DirectAssignment

**Files:**
- Create: `src/analyzer/recognizers/Recognizer.ts`
- Create: `src/analyzer/recognizers/DirectAssignment.ts`
- Create: `tests/analyzer/recognizers/DirectAssignment.test.ts`

- [ ] **Step 1: Write Recognizer base utilities**

`src/analyzer/recognizers/Recognizer.ts`:
```typescript
import {
  Node, SyntaxKind, PropertyAccessExpression, ElementAccessExpression
} from 'ts-morph';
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
  sourceTypes: Set<string>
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
      isLeaf: !params.collectionKind, // non-leaf when it's a collection
      collectionKind: params.collectionKind,
    },
    target: {
      className: params.targetClassName,
      path: params.targetField,
      fullPath: params.targetClassName
        ? `${params.targetClassName}.${params.targetField}`
        : params.targetField,
      type: params.targetType,
      isLeaf: !params.collectionKind,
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
```

- [ ] **Step 2: Write DirectAssignment recognizer**

`src/analyzer/recognizers/DirectAssignment.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class DirectAssignmentRecognizer implements Recognizer {
  public name = 'DirectAssignment';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);

    // Match: target.x = source.y (property access chain)
    if (!Node.isPropertyAccessExpression(expr) && !Node.isIdentifier(expr)) {
      return null;
    }

    const sourcePath = resolveExpressionToSourcePath(
      expr,
      context.bindings as BindingTrackerImpl,
      context.sourceTypes
    );

    if (!sourcePath) return null;

    const edge = createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '', // filled by analyzer
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'direct',
      transformation: 'direct',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: writeSite.expression.getSourceFile().getFilePath(),
        line: writeSite.expression.getStartLineNumber(),
      },
    });

    return [edge];
  }
}
```

- [ ] **Step 3: Write test for DirectAssignment**

`tests/analyzer/recognizers/DirectAssignment.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { DirectAssignmentRecognizer } from '../../../src/analyzer/recognizers/DirectAssignment.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('DirectAssignmentRecognizer', () => {
  const recognizer = new DirectAssignmentRecognizer();

  test('matches direct property access assignment', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile('test.ts', `
      class Source { name: string; }
      class Target { fullName: string; }
      function map(source: Source): Target {
        const target = new Target();
        target.fullName = source.name;
        return target;
      }
    `);

    const fn = sourceFile.getFunctionOrThrow('map');
    const statements = fn.getBody()!.getStatements();
    // target.fullName = source.name  (index 1)
    const assignment = statements[1];
    const expr = assignment.getChildAtIndex(0); // BinaryExpression
    const rhs = expr.getChildAtIndex(2); // source.name

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const context = {
      bindings,
      sourceTypes: new Set(['Source']),
      targetTypes: new Set(['Target']),
      resolveSubExpression: () => null,
      discoveredMappers: new Set<string>(),
    };

    const result = recognizer.tryMatch(
      { targetField: 'fullName', expression: rhs, targetVariable: 'target' },
      context
    );

    expect(result).not.toBeNull();
    expect(result).toHaveLength(1);
    expect(result![0].source.fullPath).toBe('Source.name');
    expect(result![0].confidence).toBe('direct');
  });

  test('returns null for non-property-access expressions', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile('test2.ts', `
      const x = 1 + 2;
    `);

    const varDecl = sourceFile.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const context = {
      bindings,
      sourceTypes: new Set(['Source']),
      targetTypes: new Set(['Target']),
      resolveSubExpression: () => null,
      discoveredMappers: new Set<string>(),
    };

    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'target' },
      context
    );

    expect(result).toBeNull();
  });
});
```

- [ ] **Step 4: Run tests**

```bash
bun test tests/analyzer/recognizers/DirectAssignment.test.ts
```

Expected: 2 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/analyzer/recognizers/ tests/analyzer/recognizers/
git commit -m "feat: add Recognizer utilities and DirectAssignment recognizer"
```

---

### Task 9: OptionalChaining and ObjectLiteral Recognizers

**Files:**
- Create: `src/analyzer/recognizers/OptionalChaining.ts`
- Create: `src/analyzer/recognizers/ObjectLiteral.ts`
- Create: `tests/analyzer/recognizers/OptionalChaining.test.ts`
- Create: `tests/analyzer/recognizers/ObjectLiteral.test.ts`

- [ ] **Step 1: Write OptionalChaining recognizer**

`src/analyzer/recognizers/OptionalChaining.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait, extractPropertyAccessChain } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class OptionalChainingRecognizer implements Recognizer {
  public name = 'OptionalChaining';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);

    // Only match expressions that are optional property access chains (AST-based, not text)
    if (!this.hasOptionalChaining(expr)) return null;

    // Extract the property access chain, stripping optional markers
    const chain = this.extractOptionalChain(expr);
    if (!chain) return null;

    const bindings = context.bindings as BindingTrackerImpl;
    const resolved = bindings.resolvePropertyAccess(chain);

    const rootClass = resolved.split('.')[0];
    if (!context.sourceTypes.has(rootClass)) return null;

    return [createEdge({
      sourcePath: resolved,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'direct',
      transformation: 'direct',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: writeSite.expression.getSourceFile().getFilePath(),
        line: writeSite.expression.getStartLineNumber(),
      },
    })];
  }

  /** Recursively check if any node in the property access chain uses ?. */
  private hasOptionalChaining(node: Node): boolean {
    if (Node.isPropertyAccessExpression(node)) {
      return node.hasQuestionDotToken() || this.hasOptionalChaining(node.getExpression());
    }
    return false;
  }

  /** Extract dotted path from optional chain, treating ?. the same as . */
  private extractOptionalChain(node: Node): string | null {
    if (Node.isPropertyAccessExpression(node)) {
      const obj = this.extractOptionalChain(node.getExpression());
      const prop = node.getName();
      return obj ? `${obj}.${prop}` : prop;
    }
    if (Node.isIdentifier(node)) {
      return node.getText();
    }
    return null;
  }
}
```

- [ ] **Step 2: Write ObjectLiteral recognizer**

`src/analyzer/recognizers/ObjectLiteral.ts`:
```typescript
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
```

- [ ] **Step 3: Write tests**

`tests/analyzer/recognizers/OptionalChaining.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { OptionalChainingRecognizer } from '../../../src/analyzer/recognizers/OptionalChaining.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('OptionalChainingRecognizer', () => {
  const recognizer = new OptionalChainingRecognizer();

  test('matches optional chaining expression', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const value = source?.address?.city;
    `);

    const varDecl = sf.getVariableDeclarationOrThrow('value');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'city', expression: init, targetVariable: 'target' },
      {
        bindings,
        sourceTypes: new Set(['Source']),
        targetTypes: new Set(['Target']),
        resolveSubExpression: () => null,
        discoveredMappers: new Set<string>(),
      }
    );

    expect(result).not.toBeNull();
    expect(result![0].source.fullPath).toBe('Source.address.city');
    expect(result![0].confidence).toBe('direct');
  });

  test('returns null for expressions without optional chaining', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test2.ts', `
      const value = source.name;
    `);

    const varDecl = sf.getVariableDeclarationOrThrow('value');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'name', expression: init, targetVariable: 'target' },
      {
        bindings,
        sourceTypes: new Set(['Source']),
        targetTypes: new Set(['Target']),
        resolveSubExpression: () => null,
        discoveredMappers: new Set<string>(),
      }
    );

    expect(result).toBeNull();
  });
});
```

- [ ] **Step 4: Write ObjectLiteral test**

`tests/analyzer/recognizers/ObjectLiteral.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { ObjectLiteralRecognizer } from '../../../src/analyzer/recognizers/ObjectLiteral.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project, SyntaxKind } from 'ts-morph';

describe('ObjectLiteralRecognizer', () => {
  const recognizer = new ObjectLiteralRecognizer();

  test('matches ToolsService.init(Class, { field: source.prop })', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { name: string; age: number; }
      class Target { label: string; years: number; }
      function init(cls: any, data: any) { return data; }
      function map(source: Source) {
        const target = init(Target, { label: source.name, years: source.age });
      }
    `);

    const fn = sf.getFunctionOrThrow('map');
    const calls = fn.getBody()!.getDescendantsOfKind(SyntaxKind.CallExpression);
    const initCall = calls[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'target', expression: initCall, targetVariable: 'target' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(['Target']), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result!.length).toBe(2);
    expect(result!.find(e => e.target.path === 'label')!.source.fullPath).toBe('Source.name');
    expect(result!.find(e => e.target.path === 'years')!.source.fullPath).toBe('Source.age');
  });

  test('returns null for non-object-literal expressions', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = someFunction(1, 2);
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'target' },
      { bindings, sourceTypes: new Set(), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 5: Run tests**

```bash
bun test tests/analyzer/recognizers/OptionalChaining.test.ts tests/analyzer/recognizers/ObjectLiteral.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/analyzer/recognizers/OptionalChaining.ts src/analyzer/recognizers/ObjectLiteral.ts tests/analyzer/recognizers/
git commit -m "feat: add OptionalChaining and ObjectLiteral recognizers"
```

---

### Task 10: EnumMapping, StringLiteralPropertyAccess, and ComputedValue Recognizers

**Files:**
- Create: `src/analyzer/recognizers/EnumMapping.ts`
- Create: `src/analyzer/recognizers/StringLiteralPropertyAccess.ts`
- Create: `src/analyzer/recognizers/ComputedValue.ts`
- Create: `tests/analyzer/recognizers/EnumMapping.test.ts`
- Create: `tests/analyzer/recognizers/StringLiteralPropertyAccess.test.ts`
- Create: `tests/analyzer/recognizers/ComputedValue.test.ts`

- [ ] **Step 1: Write EnumMapping recognizer**

`src/analyzer/recognizers/EnumMapping.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class EnumMappingRecognizer implements Recognizer {
  public name = 'EnumMapping';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const callText = expr.getExpression().getText();
    // Match: this.mapEnum(...), this.mapOptionalEnum(...), Mapper.mapEnum(...)
    if (!callText.endsWith('mapEnum') && !callText.endsWith('mapOptionalEnum')) return null;

    const args = expr.getArguments();
    // mapEnum(SourceEnum, TargetEnum, value) or mapEnum({SourceEnum}, {TargetEnum}, value)
    // The source value is always the last argument (typically 3rd)
    if (args.length < 3) return null;

    const sourceArg = args[args.length - 1];
    const bindings = context.bindings as BindingTrackerImpl;
    const sourcePath = resolveExpressionToSourcePath(sourceArg, bindings, context.sourceTypes);
    if (!sourcePath) return null;

    return [createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: sourceArg.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'direct',
      transformation: 'enum',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
```

- [ ] **Step 2: Write EnumMapping test**

`tests/analyzer/recognizers/EnumMapping.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { EnumMappingRecognizer } from '../../../src/analyzer/recognizers/EnumMapping.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project, SyntaxKind } from 'ts-morph';

describe('EnumMappingRecognizer', () => {
  const recognizer = new EnumMappingRecognizer();

  test('matches mapEnum call with source field as last arg', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      enum SourceEnum { A = 'A' }
      enum TargetEnum { X = 'X' }
      class Source { status: SourceEnum; }
      class Mapper {
        mapEnum(a: any, b: any, val: any) { return val; }
        map(source: Source) {
          const result = this.mapEnum(SourceEnum, TargetEnum, source.status);
        }
      }
    `);

    const cls = sf.getClassOrThrow('Mapper');
    const method = cls.getMethodOrThrow('map');

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const context = {
      bindings,
      sourceTypes: new Set(['Source']),
      targetTypes: new Set(['Target']),
      resolveSubExpression: () => null,
      discoveredMappers: new Set<string>(),
    };

    // Find the mapEnum call expression
    const calls = method.getBody()!.getDescendantsOfKind(SyntaxKind.CallExpression);
    const mapEnumCall = calls.find(c => c.getExpression().getText().endsWith('mapEnum'));

    const result = recognizer.tryMatch(
      { targetField: 'targetStatus', expression: mapEnumCall!, targetVariable: 'dto' },
      context
    );

    expect(result).not.toBeNull();
    expect(result![0].source.fullPath).toBe('Source.status');
    expect(result![0].transformation).toBe('enum');
    expect(result![0].confidence).toBe('direct');
  });

  test('returns null for non-mapEnum calls', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = someOtherFunction(a, b, c);
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 3: Write StringLiteralPropertyAccess recognizer**

`src/analyzer/recognizers/StringLiteralPropertyAccess.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class StringLiteralPropertyAccessRecognizer implements Recognizer {
  public name = 'StringLiteralPropertyAccess';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const args = expr.getArguments();
    if (args.length < 2) return null;

    // Second arg must be a string literal (the property name)
    const propNameArg = args[1];
    if (!Node.isStringLiteral(propNameArg)) return null;
    const propName = propNameArg.getLiteralText();

    // First arg must resolve to a source type
    const firstArg = args[0];
    const bindings = context.bindings as BindingTrackerImpl;
    const basePath = resolveExpressionToSourcePath(firstArg, bindings, context.sourceTypes);
    if (!basePath) return null;

    const fullSourcePath = `${basePath}.${propName}`;

    return [createEdge({
      sourcePath: fullSourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'direct',
      transformation: 'direct',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
```

- [ ] **Step 4: Write StringLiteralPropertyAccess test**

`tests/analyzer/recognizers/StringLiteralPropertyAccess.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { StringLiteralPropertyAccessRecognizer } from '../../../src/analyzer/recognizers/StringLiteralPropertyAccess.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('StringLiteralPropertyAccessRecognizer', () => {
  const recognizer = new StringLiteralPropertyAccessRecognizer();

  test('matches getSafeValue(source, "propName", ...)', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      function getSafeValue(obj: any, prop: string, def: any) { return obj[prop] ?? def; }
      class Source { city: string; }
      function map(source: Source) {
        const val = getSafeValue(source, 'city', '');
      }
    `);

    const fn = sf.getFunctionOrThrow('map');
    const calls = fn.getBody()!.getDescendantsOfKind(213 /* CallExpression */);
    const getSafeCall = calls[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'targetCity', expression: getSafeCall, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].source.fullPath).toBe('Source.city');
    expect(result![0].confidence).toBe('direct');
  });

  test('returns null when second arg is not a string literal', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = someCall(source, variable);
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 5: Write ComputedValue recognizer**

`src/analyzer/recognizers/ComputedValue.ts`:
```typescript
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

    for (const node of expr.getDescendantsOfKind(211 /* SyntaxKind.PropertyAccessExpression */)) {
      const sourcePath = resolveExpressionToSourcePath(node, bindings, context.sourceTypes);
      if (sourcePath && !visited.has(sourcePath)) {
        visited.add(sourcePath);
        sourceAccesses.push({ fullPath: sourcePath, type: node.getType().getText() });
      }
    }

    // Also check identifiers (single variables bound to source paths)
    for (const node of expr.getDescendantsOfKind(80 /* SyntaxKind.Identifier */)) {
      const resolved = bindings.resolve(node.getText());
      if (resolved) {
        const rootClass = resolved.split('.')[0];
        if (context.sourceTypes.has(rootClass) && !visited.has(resolved)) {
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
```

- [ ] **Step 6: Write ComputedValue test**

`tests/analyzer/recognizers/ComputedValue.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { ComputedValueRecognizer } from '../../../src/analyzer/recognizers/ComputedValue.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('ComputedValueRecognizer', () => {
  const recognizer = new ComputedValueRecognizer();

  test('matches template literal with source field', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { year: number; }
      function map(source: Source) {
        const val = \`\${source.year}.01.01\`;
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const varDecl = fn.getBody()!.getDescendantsOfKind(260 /* VariableDeclaration */)[0];
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'dateStr', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].confidence).toBe('computed');
    expect(result![0].sourceFields).toBeDefined();
    expect(result![0].sourceFields!.length).toBeGreaterThanOrEqual(1);
    expect(result![0].sourceFields![0].fullPath).toBe('Source.year');
  });

  test('matches utility call with multiple source fields', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { a: number; b: number; }
      function sum(vals: number[]) { return 0; }
      function map(source: Source) {
        const val = sum([source.a, source.b]);
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const varDecl = fn.getBody()!.getDescendantsOfKind(260)[0];
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'total', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].sourceFields!.length).toBe(2);
  });

  test('returns null when no source accesses found', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = 1 + 2;
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 7: Run tests**

```bash
bun test tests/analyzer/recognizers/EnumMapping.test.ts tests/analyzer/recognizers/StringLiteralPropertyAccess.test.ts tests/analyzer/recognizers/ComputedValue.test.ts
```

Expected: 7 tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/analyzer/recognizers/EnumMapping.ts src/analyzer/recognizers/StringLiteralPropertyAccess.ts src/analyzer/recognizers/ComputedValue.ts tests/analyzer/recognizers/
git commit -m "feat: add EnumMapping, StringLiteralPropertyAccess, and ComputedValue recognizers"
```

---

### Task 11: ConditionalMapping, HelperMethod, SubMapperCall, and Unresolved Recognizers

**Files:**
- Create: `src/analyzer/recognizers/ConditionalMapping.ts`
- Create: `src/analyzer/recognizers/HelperMethod.ts`
- Create: `src/analyzer/recognizers/SubMapperCall.ts`
- Create: `src/analyzer/recognizers/Unresolved.ts`
- Create: `tests/analyzer/recognizers/ConditionalMapping.test.ts`
- Create: `tests/analyzer/recognizers/HelperMethod.test.ts`
- Create: `tests/analyzer/recognizers/SubMapperCall.test.ts`
- Create: `tests/analyzer/recognizers/Unresolved.test.ts`

- [ ] **Step 1: Write ConditionalMapping recognizer**

`src/analyzer/recognizers/ConditionalMapping.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge, ConditionalBranch } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, parseFullPath, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class ConditionalMappingRecognizer implements Recognizer {
  public name = 'ConditionalMapping';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    const bindings = context.bindings as BindingTrackerImpl;

    // Match ternary: condition ? valueA : valueB
    if (!Node.isConditionalExpression(expr)) return null;

    const condition = expr.getCondition().getText();
    const whenTrue = expr.getWhenTrue();
    const whenFalse = expr.getWhenFalse();

    const branches: ConditionalBranch[] = [];
    const allSourcePaths: string[] = [];

    // Resolve true branch
    const truePath = resolveExpressionToSourcePath(whenTrue, bindings, context.sourceTypes);
    if (truePath) {
      const { className, path } = parseFullPath(truePath);
      branches.push({
        condition,
        source: { className, path, fullPath: truePath, type: whenTrue.getType().getText(), isLeaf: true },
      });
      allSourcePaths.push(truePath);
    }

    // Resolve false branch
    const falsePath = resolveExpressionToSourcePath(whenFalse, bindings, context.sourceTypes);
    if (falsePath) {
      const { className, path } = parseFullPath(falsePath);
      branches.push({
        condition: `!(${condition})`,
        source: { className, path, fullPath: falsePath, type: whenFalse.getType().getText(), isLeaf: true },
      });
      allSourcePaths.push(falsePath);
    }

    if (branches.length === 0) return null;

    // Use first branch as primary source
    return [createEdge({
      sourcePath: allSourcePaths[0],
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'conditional',
      transformation: 'conditional',
      branches,
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
```

- [ ] **Step 2: Write ConditionalMapping test**

`tests/analyzer/recognizers/ConditionalMapping.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { ConditionalMappingRecognizer } from '../../../src/analyzer/recognizers/ConditionalMapping.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('ConditionalMappingRecognizer', () => {
  const recognizer = new ConditionalMappingRecognizer();

  test('matches ternary with source fields in both branches', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { firstName: string; lastName: string; flag: boolean; }
      function map(source: Source) {
        const val = source.flag ? source.firstName : source.lastName;
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const varDecl = fn.getBody()!.getDescendantsOfKind(260)[0];
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'name', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].confidence).toBe('conditional');
    expect(result![0].branches).toHaveLength(2);
    expect(result![0].branches![0].source.fullPath).toBe('Source.firstName');
    expect(result![0].branches![1].source.fullPath).toBe('Source.lastName');
  });

  test('returns null for non-ternary expressions', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = source.name;
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 3: Write HelperMethod recognizer**

`src/analyzer/recognizers/HelperMethod.ts`:
```typescript
import { Node, MethodDeclaration } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class HelperMethodRecognizer implements Recognizer {
  public name = 'HelperMethod';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const callExpr = expr.getExpression();
    // Match: this.someMethod(...) where someMethod is a private/protected method on the same class
    if (!Node.isPropertyAccessExpression(callExpr)) return null;

    const obj = callExpr.getExpression();
    if (!Node.isThisExpression(obj)) return null;

    const methodName = callExpr.getName();
    // Skip known recognizer-handled methods
    if (['mapEnum', 'mapOptionalEnum', 'getSafeValue', 'mapArray',
         'mapOptionalModel', 'mapDictionary'].includes(methodName)) {
      return null;
    }

    // Check if it's a method on the same class (not a DI-injected mapper)
    const containingClass = callExpr.getFirstAncestorByKind(263 /* SyntaxKind.ClassDeclaration */);
    if (!containingClass) return null;

    const helperMethod = containingClass.getMethod(methodName);
    if (!helperMethod) return null;

    const className = containingClass.getName() ?? '';

    // Analyze return statements of the helper to trace source paths
    const bindings = context.bindings as BindingTrackerImpl;
    const args = expr.getArguments();

    // Bind helper parameters to the call arguments
    const helperBindings = bindings.clone();
    const params = helperMethod.getParameters();
    for (let i = 0; i < params.length && i < args.length; i++) {
      const paramName = params[i].getName();
      const argPath = resolveExpressionToSourcePath(args[i], bindings, context.sourceTypes);
      if (argPath) {
        helperBindings.addBinding(paramName, argPath);
      }
    }

    // Find return expressions and resolve them
    const returnStatements = helperMethod.getDescendantsOfKind(253 /* SyntaxKind.ReturnStatement */);
    const edges: MappingEdge[] = [];

    for (const ret of returnStatements) {
      const retExpr = ret.getExpression();
      if (!retExpr) continue;

      const sourcePath = resolveExpressionToSourcePath(retExpr, helperBindings, context.sourceTypes);
      if (sourcePath) {
        edges.push(createEdge({
          sourcePath,
          targetField: writeSite.targetField,
          targetClassName: '',
          sourceType: retExpr.getType().getText(),
          targetType: expr.getType().getText(),
          confidence: 'computed',
          transformation: 'computed',
          through: [{
            className,
            methodName,
            filePath: helperMethod.getSourceFile().getFilePath(),
            line: helperMethod.getStartLineNumber(),
          }],
          assignmentLocation: {
            className: '',
            methodName: '',
            filePath: expr.getSourceFile().getFilePath(),
            line: expr.getStartLineNumber(),
          },
        }));
      }
    }

    return edges.length > 0 ? edges : null;
  }
}
```

- [ ] **Step 4: Write HelperMethod test**

`tests/analyzer/recognizers/HelperMethod.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { HelperMethodRecognizer } from '../../../src/analyzer/recognizers/HelperMethod.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('HelperMethodRecognizer', () => {
  const recognizer = new HelperMethodRecognizer();

  test('follows private helper and traces return value', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { energyType: string; }
      class Mapper {
        map(source: Source) {
          const val = this.getEnergy(source.energyType);
        }
        private getEnergy(type: string): string {
          return type;
        }
      }
    `);

    const cls = sf.getClassOrThrow('Mapper');
    const mapMethod = cls.getMethodOrThrow('map');
    const calls = mapMethod.getBody()!.getDescendantsOfKind(213 /* CallExpression */);
    const helperCall = calls[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'energy', expression: helperCall, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].confidence).toBe('computed');
    expect(result![0].through).toHaveLength(1);
    expect(result![0].through[0].methodName).toBe('getEnergy');
  });

  test('returns null for non-this calls', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      function externalFn() { return 1; }
      const x = externalFn();
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 5: Write SubMapperCall recognizer**

`src/analyzer/recognizers/SubMapperCall.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class SubMapperCallRecognizer implements Recognizer {
  public name = 'SubMapperCall';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const callExpr = expr.getExpression();
    if (!Node.isPropertyAccessExpression(callExpr)) return null;

    // Match: this.someMapper.method(source.sub) or someMapper.method(source.sub)
    const obj = callExpr.getExpression();
    if (!Node.isPropertyAccessExpression(obj)) return null;

    // Resolve the mapper class name
    const mapperType = obj.getType();
    const mapperClassName = mapperType.getSymbol()?.getName();

    if (!mapperClassName || !context.discoveredMappers.has(mapperClassName)) {
      return null;
    }

    // Extract source argument from the call
    const args = expr.getArguments();
    const bindings = context.bindings as BindingTrackerImpl;

    const sourceArgs: string[] = [];
    for (const arg of args) {
      const sourcePath = resolveExpressionToSourcePath(arg, bindings, context.sourceTypes);
      if (sourcePath) sourceArgs.push(sourcePath);
    }

    if (sourceArgs.length === 0) return null;

    const methodName = callExpr.getName();

    // Create an opaque edge that signals the analyzer to recurse
    return [createEdge({
      sourcePath: sourceArgs[0],
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: args[0]?.getType().getText() ?? 'unknown',
      targetType: expr.getType().getText(),
      confidence: 'computed',
      transformation: 'computed',
      through: [{
        className: mapperClassName,
        methodName,
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      }],
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
```

- [ ] **Step 6: Write Unresolved recognizer (catch-all)**

`src/analyzer/recognizers/Unresolved.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge, FieldPath } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, parseFullPath, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class UnresolvedRecognizer implements Recognizer {
  public name = 'Unresolved';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    const bindings = context.bindings as BindingTrackerImpl;

    // Last-resort: scan for any source property accesses in the expression tree
    const sourceAccesses: string[] = [];
    const visited = new Set<string>();

    for (const node of [expr, ...expr.getDescendantsOfKind(211 /* PropertyAccessExpression */)]) {
      const sourcePath = resolveExpressionToSourcePath(node, bindings, context.sourceTypes);
      if (sourcePath && !visited.has(sourcePath)) {
        visited.add(sourcePath);
        sourceAccesses.push(sourcePath);
      }
    }

    if (sourceAccesses.length === 0) return null;

    return sourceAccesses.map(sourcePath => createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: 'unknown',
      targetType: expr.getType().getText(),
      confidence: 'opaque',
      transformation: 'computed',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    }));
  }
}
```

- [ ] **Step 7: Write SubMapperCall and Unresolved tests**

`tests/analyzer/recognizers/SubMapperCall.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { SubMapperCallRecognizer } from '../../../src/analyzer/recognizers/SubMapperCall.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('SubMapperCallRecognizer', () => {
  const recognizer = new SubMapperCallRecognizer();

  test('matches call to discovered mapper method', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class SubMapper { mapSub(x: any) { return x; } }
      class Source { sub: any; }
      class MainMapper {
        private subMapper: SubMapper = new SubMapper();
        map(source: Source) {
          const val = this.subMapper.mapSub(source.sub);
        }
      }
    `);

    const cls = sf.getClassOrThrow('MainMapper');
    const method = cls.getMethodOrThrow('map');
    const calls = method.getBody()!.getDescendantsOfKind(213 /* CallExpression */);

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'mapped', expression: calls[0], targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set(['SubMapper']) }
    );

    expect(result).not.toBeNull();
    expect(result![0].through[0].className).toBe('SubMapper');
    expect(result![0].source.fullPath).toBe('Source.sub');
  });

  test('returns null for non-mapper calls', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class UtilService { format(x: any) { return x; } }
      class Source { val: string; }
      class Mapper {
        private util: UtilService = new UtilService();
        map(source: Source) {
          const val = this.util.format(source.val);
        }
      }
    `);

    const cls = sf.getClassOrThrow('Mapper');
    const method = cls.getMethodOrThrow('map');
    const calls = method.getBody()!.getDescendantsOfKind(213)[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'x', expression: calls, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set<string>() }
    );
    expect(result).toBeNull();
  });
});
```

`tests/analyzer/recognizers/Unresolved.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { UnresolvedRecognizer } from '../../../src/analyzer/recognizers/Unresolved.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('UnresolvedRecognizer', () => {
  const recognizer = new UnresolvedRecognizer();

  test('extracts source accesses from opaque expression as opaque edges', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { data: string; }
      function map(source: Source) {
        const val = someUnknownFn(source.data, 42, 'hello');
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const varDecl = fn.getBody()!.getDescendantsOfKind(260)[0];
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'output', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].confidence).toBe('opaque');
    expect(result![0].source.fullPath).toBe('Source.data');
  });

  test('returns null when no source accesses at all', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = Math.random();
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 8: Run tests**

```bash
bun test tests/analyzer/recognizers/
```

Expected: all recognizer tests pass.

- [ ] **Step 9: Commit**

```bash
git add src/analyzer/recognizers/ tests/analyzer/recognizers/
git commit -m "feat: add ConditionalMapping, HelperMethod, SubMapperCall, and Unresolved recognizers"
```

---

### Task 12: CollectionWrapper, CollectionIteration Recognizers and Barrel Export

**Files:**
- Create: `src/analyzer/recognizers/CollectionWrapper.ts`
- Create: `src/analyzer/recognizers/CollectionIteration.ts`
- Create: `src/analyzer/recognizers/index.ts`
- Create: `tests/analyzer/recognizers/CollectionWrapper.test.ts`
- Create: `tests/analyzer/recognizers/CollectionIteration.test.ts`

- [ ] **Step 1: Write CollectionWrapper recognizer**

`src/analyzer/recognizers/CollectionWrapper.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

const COLLECTION_METHODS = new Set([
  'mapArray', 'mapOptionalModel', 'mapDictionary', 'mapNullableMap',
]);

export class CollectionWrapperRecognizer implements Recognizer {
  public name = 'CollectionWrapper';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);
    if (!Node.isCallExpression(expr)) return null;

    const callExpr = expr.getExpression();
    let methodName = '';

    if (Node.isPropertyAccessExpression(callExpr)) {
      methodName = callExpr.getName();
    } else if (Node.isIdentifier(callExpr)) {
      methodName = callExpr.getText();
    }

    if (!COLLECTION_METHODS.has(methodName)) return null;

    const args = expr.getArguments();
    const bindings = context.bindings as BindingTrackerImpl;

    // Find the source collection argument (typically first or second arg)
    let sourceCollectionPath: string | null = null;
    for (const arg of args) {
      const path = resolveExpressionToSourcePath(arg, bindings, context.sourceTypes);
      if (path) {
        sourceCollectionPath = path;
        break;
      }
    }

    if (!sourceCollectionPath) return null;

    const collectionKind = methodName.includes('Dictionary') || methodName.includes('Map')
      ? 'map' as const
      : 'array' as const;

    return [createEdge({
      sourcePath: sourceCollectionPath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: expr.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'computed',
      transformation: 'computed',
      collectionKind,
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
```

- [ ] **Step 2: Write CollectionIteration recognizer**

`src/analyzer/recognizers/CollectionIteration.ts`:
```typescript
import { Node } from 'ts-morph';
import type { Recognizer, WriteSite, AnalysisContext, MappingEdge } from '../../types/index.js';
import { resolveExpressionToSourcePath, createEdge, unwrapAwait } from './Recognizer.js';
import type { BindingTrackerImpl } from '../BindingTracker.js';

export class CollectionIterationRecognizer implements Recognizer {
  public name = 'CollectionIteration';

  public tryMatch(writeSite: WriteSite, context: AnalysisContext): MappingEdge[] | null {
    const expr = unwrapAwait(writeSite.expression);

    // Match: source.items.map(item => item.field)
    // or source.items.map(item => ({ key: item.val }))
    if (!Node.isCallExpression(expr)) return null;

    const callExpr = expr.getExpression();
    if (!Node.isPropertyAccessExpression(callExpr)) return null;

    const iterMethod = callExpr.getName();
    if (!['map', 'filter', 'reduce', 'forEach', 'flatMap'].includes(iterMethod)) return null;

    // The object being iterated should resolve to a source path
    const iterTarget = callExpr.getExpression();
    const bindings = context.bindings as BindingTrackerImpl;
    const sourcePath = resolveExpressionToSourcePath(iterTarget, bindings, context.sourceTypes);

    if (!sourcePath) return null;

    return [createEdge({
      sourcePath,
      targetField: writeSite.targetField,
      targetClassName: '',
      sourceType: iterTarget.getType().getText(),
      targetType: expr.getType().getText(),
      confidence: 'computed',
      transformation: 'computed',
      collectionKind: 'array',
      assignmentLocation: {
        className: '',
        methodName: '',
        filePath: expr.getSourceFile().getFilePath(),
        line: expr.getStartLineNumber(),
      },
    })];
  }
}
```

- [ ] **Step 3: Write CollectionWrapper and CollectionIteration tests**

`tests/analyzer/recognizers/CollectionWrapper.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { CollectionWrapperRecognizer } from '../../../src/analyzer/recognizers/CollectionWrapper.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('CollectionWrapperRecognizer', () => {
  const recognizer = new CollectionWrapperRecognizer();

  test('matches mapArray call with source collection', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { items: string[]; }
      function mapArray(arr: any[], fn: Function) { return arr.map(fn); }
      function map(source: Source) {
        const val = mapArray(source.items, (i: string) => i.toUpperCase());
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const calls = fn.getBody()!.getDescendantsOfKind(213)[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'mappedItems', expression: calls, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].source.collectionKind).toBe('array');
    expect(result![0].source.fullPath).toBe('Source.items');
  });

  test('returns null for non-collection method calls', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = someOther(arg);
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

`tests/analyzer/recognizers/CollectionIteration.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { CollectionIterationRecognizer } from '../../../src/analyzer/recognizers/CollectionIteration.js';
import { BindingTrackerImpl } from '../../../src/analyzer/BindingTracker.js';
import { Project } from 'ts-morph';

describe('CollectionIterationRecognizer', () => {
  const recognizer = new CollectionIterationRecognizer();

  test('matches source.items.map(...) pattern', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      class Source { items: { name: string }[]; }
      function map(source: Source) {
        const val = source.items.map(i => i.name);
      }
    `);
    const fn = sf.getFunctionOrThrow('map');
    const calls = fn.getBody()!.getDescendantsOfKind(213)[0];

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'names', expression: calls, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );

    expect(result).not.toBeNull();
    expect(result![0].source.fullPath).toBe('Source.items');
    expect(result![0].source.collectionKind).toBe('array');
  });

  test('returns null for non-iteration methods', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sf = project.createSourceFile('test.ts', `
      const x = source.items.push(1);
    `);
    const varDecl = sf.getVariableDeclarationOrThrow('x');
    const init = varDecl.getInitializerOrThrow();

    const bindings = new BindingTrackerImpl();
    bindings.addBinding('source', 'Source');

    const result = recognizer.tryMatch(
      { targetField: 'x', expression: init, targetVariable: 'dto' },
      { bindings, sourceTypes: new Set(['Source']), targetTypes: new Set(), resolveSubExpression: () => null, discoveredMappers: new Set() }
    );
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 4: Write recognizer barrel export**

`src/analyzer/recognizers/index.ts`:
```typescript
import { DirectAssignmentRecognizer } from './DirectAssignment.js';
import { OptionalChainingRecognizer } from './OptionalChaining.js';
import { EnumMappingRecognizer } from './EnumMapping.js';
import { StringLiteralPropertyAccessRecognizer } from './StringLiteralPropertyAccess.js';
import { HelperMethodRecognizer } from './HelperMethod.js';
import { ComputedValueRecognizer } from './ComputedValue.js';
import { ConditionalMappingRecognizer } from './ConditionalMapping.js';
import { CollectionWrapperRecognizer } from './CollectionWrapper.js';
import { CollectionIterationRecognizer } from './CollectionIteration.js';
import { SubMapperCallRecognizer } from './SubMapperCall.js';
import { ObjectLiteralRecognizer } from './ObjectLiteral.js';
import { UnresolvedRecognizer } from './Unresolved.js';
import type { Recognizer } from '../../types/index.js';

/**
 * Returns built-in recognizers in priority order.
 * Order matters: more specific recognizers run first, Unresolved is always last.
 */
export function getBuiltinRecognizers(): Recognizer[] {
  return [
    // Specific patterns first (most precise matches)
    new DirectAssignmentRecognizer(),
    new OptionalChainingRecognizer(),
    new EnumMappingRecognizer(),
    new StringLiteralPropertyAccessRecognizer(),
    // Structural patterns
    new ObjectLiteralRecognizer(),
    new ConditionalMappingRecognizer(),
    new CollectionWrapperRecognizer(),
    new CollectionIterationRecognizer(),
    // Delegation patterns
    new SubMapperCallRecognizer(),
    new HelperMethodRecognizer(),
    // Broad patterns
    new ComputedValueRecognizer(),
    // Catch-all (always last)
    new UnresolvedRecognizer(),
  ];
}

export * from './DirectAssignment.js';
export * from './OptionalChaining.js';
export * from './EnumMapping.js';
export * from './StringLiteralPropertyAccess.js';
export * from './HelperMethod.js';
export * from './ComputedValue.js';
export * from './ConditionalMapping.js';
export * from './CollectionWrapper.js';
export * from './CollectionIteration.js';
export * from './SubMapperCall.js';
export * from './ObjectLiteral.js';
export * from './Unresolved.js';
```

- [ ] **Step 5: Run all recognizer tests**

```bash
bun test tests/analyzer/recognizers/
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/analyzer/recognizers/ tests/analyzer/recognizers/
git commit -m "feat: add CollectionWrapper, CollectionIteration recognizers and barrel export"
```

---

## Chunk 4: AST Analyzer, Graph Building, Formatters, Public API, and Integration Tests

> **Note:** Task numbering continues from Chunk 3 (Tasks 10-12). Old Tasks 11-16 have been renumbered to Tasks 13-18.

### Task 13: AST Analyzer

**Files:**
- Create: `src/analyzer/AstAnalyzer.ts`
- Create: `tests/analyzer/AstAnalyzer.test.ts`

- [ ] **Step 1: Write AstAnalyzer**

`src/analyzer/AstAnalyzer.ts`:
```typescript
import {
  Node, MethodDeclaration, SyntaxKind, VariableDeclarationKind,
  PropertyAccessExpression
} from 'ts-morph';
import type {
  Recognizer, WriteSite, AnalysisContext, MappingEdge, FieldPath
} from '../types/index.js';
import { BindingTrackerImpl } from './BindingTracker.js';
import {
  extractPropertyAccessChain, resolveExpressionToSourcePath, unwrapAwait
} from './recognizers/Recognizer.js';

export class AstAnalyzer {
  constructor(
    private recognizers: Recognizer[],
    private discoveredMappers: Set<string>,
    private sourceTypes: Set<string>,
    private targetTypes: Set<string>,
    private maxDepth: number
  ) {}

  public analyzeMethod(method: MethodDeclaration, depth: number = 0): MappingEdge[] {
    if (depth > this.maxDepth) return [];

    const bindings = new BindingTrackerImpl();
    const edges: MappingEdge[] = [];

    // Step 1: Bind method parameters to source/target type names
    this.bindParameters(method, bindings);

    // Step 2: Scan method body for variable declarations and destructuring
    const body = method.getBody();
    if (!body) return [];

    this.scanBindings(body, bindings);

    // Step 3: Find the target variable (new TargetClass(), ToolsService.init(), or parameter)
    const targetVariable = this.findTargetVariable(method, bindings);

    // Step 4: Collect write sites
    const writeSites = this.collectWriteSites(body, targetVariable, bindings);

    // Step 5: For each write site, run recognizers
    const context = this.createContext(bindings);

    for (const writeSite of writeSites) {
      const matched = this.matchWriteSite(writeSite, context, method);
      edges.push(...matched);
    }

    // Step 6: Detect if/else conditional writes — when the same target field
    // appears in multiple write sites from different if/else branches,
    // downgrade their confidence to 'conditional'
    this.markConditionalEdges(edges, writeSites, body);

    // Fill in method/class info on edges
    const className = method.getParent()?.getName?.() ?? '';
    const methodName = method.getName();
    const filePath = method.getSourceFile().getFilePath();
    const line = method.getStartLineNumber();

    for (const edge of edges) {
      if (!edge.assignmentLocation.className) {
        edge.assignmentLocation.className = className;
        edge.assignmentLocation.methodName = methodName;
      }
      // Add this method to the through chain if not already there
      if (!edge.through.some(t => t.className === className && t.methodName === methodName)) {
        edge.through.unshift({ className, methodName, filePath, line });
      }
    }

    return edges;
  }

  private bindParameters(method: MethodDeclaration, bindings: BindingTrackerImpl): void {
    for (const param of method.getParameters()) {
      const paramName = param.getName();
      const paramType = param.getType();
      const typeName = paramType.getSymbol()?.getName()
        ?? paramType.getAliasSymbol()?.getName()
        ?? '';

      // Bind destructured parameters
      if (param.getNameNode().getKind() === SyntaxKind.ObjectBindingPattern) {
        const bindingPattern = param.getNameNode();
        const elements = bindingPattern.getDescendantsOfKind(SyntaxKind.BindingElement);
        const identifiers: Record<string, string> = {};
        for (const el of elements) {
          const propName = el.getPropertyNameNode()?.getText() ?? el.getName();
          identifiers[el.getName()] = propName;
        }
        if (typeName && this.sourceTypes.has(typeName)) {
          bindings.addDestructuring(identifiers, typeName);
        }
      } else if (this.sourceTypes.has(typeName)) {
        bindings.addBinding(paramName, typeName);
      }
    }
  }

  private scanBindings(body: Node, bindings: BindingTrackerImpl): void {
    // Scan variable declarations for aliases and destructuring
    for (const varDecl of body.getDescendantsOfKind(SyntaxKind.VariableDeclaration)) {
      const init = varDecl.getInitializer();
      if (!init) continue;

      const nameNode = varDecl.getNameNode();

      // Simple variable: const b = source.building
      if (Node.isIdentifier(nameNode)) {
        const chain = extractPropertyAccessChain(init);
        if (chain) {
          const resolved = bindings.resolvePropertyAccess(chain);
          bindings.addBinding(nameNode.getText(), resolved);
        }
      }

      // Destructuring: const { x, y } = source.building
      if (nameNode.getKind() === SyntaxKind.ObjectBindingPattern) {
        const chain = extractPropertyAccessChain(init);
        if (chain) {
          const resolved = bindings.resolvePropertyAccess(chain);
          const elements = nameNode.getDescendantsOfKind(SyntaxKind.BindingElement);
          const identifiers: Record<string, string> = {};
          for (const el of elements) {
            const propName = el.getPropertyNameNode()?.getText() ?? el.getName();
            identifiers[el.getName()] = propName;
          }
          bindings.addDestructuring(identifiers, resolved);
        }
      }
    }
  }

  private findTargetVariable(method: MethodDeclaration, bindings: BindingTrackerImpl): string | null {
    const body = method.getBody();
    if (!body) return null;

    for (const varDecl of body.getDescendantsOfKind(SyntaxKind.VariableDeclaration)) {
      const init = varDecl.getInitializer();
      if (!init) continue;

      const unwrapped = unwrapAwait(init);

      // Match: new TargetClass()
      if (Node.isNewExpression(unwrapped)) {
        const className = unwrapped.getExpression().getText();
        if (this.targetTypes.has(className)) {
          return varDecl.getName();
        }
      }

      // Match: ToolsService.init(TargetClass, { ... })
      if (Node.isCallExpression(unwrapped)) {
        const callText = unwrapped.getExpression().getText();
        if (callText.endsWith('.init') || callText === 'init') {
          const args = unwrapped.getArguments();
          if (args.length >= 1) {
            const firstArg = args[0].getText();
            if (this.targetTypes.has(firstArg)) {
              return varDecl.getName();
            }
          }
        }
      }
    }

    return null;
  }

  private collectWriteSites(
    body: Node,
    targetVariable: string | null,
    bindings: BindingTrackerImpl
  ): WriteSite[] {
    const sites: WriteSite[] = [];

    // Find assignments: target.field = expression
    for (const expr of body.getDescendantsOfKind(SyntaxKind.BinaryExpression)) {
      const left = expr.getLeft();
      const operator = expr.getOperatorToken().getText();
      if (operator !== '=') continue;

      if (!Node.isPropertyAccessExpression(left)) continue;

      const objExpr = left.getExpression();
      const objName = Node.isIdentifier(objExpr) ? objExpr.getText() : null;

      if (targetVariable && objName === targetVariable) {
        sites.push({
          targetField: left.getName(),
          expression: expr.getRight(),
          targetVariable,
        });
      }
    }

    // Find object literal properties in ToolsService.init(Class, { field: value })
    if (targetVariable) {
      for (const varDecl of body.getDescendantsOfKind(SyntaxKind.VariableDeclaration)) {
        if (varDecl.getName() !== targetVariable) continue;
        const init = varDecl.getInitializer();
        if (!init) continue;
        const unwrapped = unwrapAwait(init);
        if (!Node.isCallExpression(unwrapped)) continue;

        const args = unwrapped.getArguments();
        const objectArg = args.find(a => Node.isObjectLiteralExpression(a));
        if (objectArg && Node.isObjectLiteralExpression(objectArg)) {
          for (const prop of objectArg.getProperties()) {
            if (!Node.isPropertyAssignment(prop)) continue;
            sites.push({
              targetField: prop.getName(),
              expression: prop.getInitializerOrThrow(),
              targetVariable,
            });
          }
        }
      }
    }

    return sites;
  }

  private matchWriteSite(
    writeSite: WriteSite,
    context: AnalysisContext,
    method: MethodDeclaration
  ): MappingEdge[] {
    for (const recognizer of this.recognizers) {
      const result = recognizer.tryMatch(writeSite, context);
      if (result !== null && result.length > 0) {
        return result;
      }
    }
    return [];
  }

  /**
   * When the same target field is written in multiple if/else branches,
   * downgrade those edges to 'conditional' confidence and add branch info.
   */
  private markConditionalEdges(
    edges: MappingEdge[],
    writeSites: WriteSite[],
    body: Node
  ): void {
    // Group edges by target field
    const byTarget = new Map<string, MappingEdge[]>();
    for (const edge of edges) {
      const key = edge.target.path;
      if (!byTarget.has(key)) byTarget.set(key, []);
      byTarget.get(key)!.push(edge);
    }

    // If a target field has multiple edges AND the write sites are inside
    // different branches of if/else, mark as conditional
    for (const [targetField, fieldEdges] of byTarget) {
      if (fieldEdges.length <= 1) continue;

      // Check if the write sites for this field are inside IfStatement branches
      const writeSitesForField = writeSites.filter(ws => ws.targetField === targetField);
      const inIfBranches = writeSitesForField.some(ws => {
        let parent = ws.expression.getParent();
        while (parent) {
          if (parent.getKind() === SyntaxKind.IfStatement) return true;
          parent = parent.getParent();
        }
        return false;
      });

      if (inIfBranches) {
        for (const edge of fieldEdges) {
          edge.confidence = 'conditional';
          edge.transformation = 'conditional';
        }
      }
    }
  }

  private createContext(bindings: BindingTrackerImpl): AnalysisContext {
    return {
      bindings,
      sourceTypes: this.sourceTypes,
      targetTypes: this.targetTypes,
      resolveSubExpression: (node: Node): FieldPath | null => {
        const sourcePath = resolveExpressionToSourcePath(
          node, bindings, this.sourceTypes
        );
        if (!sourcePath) return null;
        const dotIdx = sourcePath.indexOf('.');
        return {
          className: dotIdx >= 0 ? sourcePath.substring(0, dotIdx) : sourcePath,
          path: dotIdx >= 0 ? sourcePath.substring(dotIdx + 1) : '',
          fullPath: sourcePath,
          type: node.getType().getText(),
          isLeaf: true,
        };
      },
      discoveredMappers: this.discoveredMappers,
    };
  }
}
```

- [ ] **Step 2: Write tests using simple-mapper fixture**

`tests/analyzer/AstAnalyzer.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { AstAnalyzer } from '../../src/analyzer/AstAnalyzer.js';
import { ProgramLoader } from '../../src/loader/ProgramLoader.js';
import { MapperDiscovery } from '../../src/discovery/MapperDiscovery.js';
import { getBuiltinRecognizers } from '../../src/analyzer/recognizers/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/simple-mapper');

describe('AstAnalyzer', () => {
  const loader = new ProgramLoader();
  const loadResult = loader.load({
    tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
    fromName: 'Source',
    toName: 'Target',
    discovery: 'crawl',
  });

  const discovery = new MapperDiscovery();
  const discoveryResult = discovery.discover(
    loadResult.sourceFiles,
    loadResult.fromClass,
    loadResult.toClass
  );

  test('analyzes SimpleMapper.mapSourceToTarget producing 3 direct edges', () => {
    const sourceTypes = new Set(discoveryResult.fromTypeGraph.keys());
    const targetTypes = new Set(discoveryResult.toTypeGraph.keys());

    const analyzer = new AstAnalyzer(
      getBuiltinRecognizers(),
      discoveryResult.mapperClassNames,
      sourceTypes,
      targetTypes,
      Infinity
    );

    const mapper = discoveryResult.mappers[0];
    const edges = analyzer.analyzeMethod(mapper.method);

    expect(edges.length).toBeGreaterThanOrEqual(3);

    const fullNameEdge = edges.find(e => e.target.path === 'fullName');
    expect(fullNameEdge).toBeDefined();
    expect(fullNameEdge!.source.fullPath).toBe('Source.name');
    expect(fullNameEdge!.confidence).toBe('direct');

    const ageEdge = edges.find(e => e.target.path === 'userAge');
    expect(ageEdge).toBeDefined();
    expect(ageEdge!.source.fullPath).toBe('Source.age');
    expect(ageEdge!.confidence).toBe('direct');

    const cityEdge = edges.find(e => e.target.path === 'city');
    expect(cityEdge).toBeDefined();
    expect(cityEdge!.source.fullPath).toBe('Source.address.city');
    expect(cityEdge!.confidence).toBe('direct');
  });

  test('all edges include through chain with mapper reference', () => {
    const sourceTypes = new Set(discoveryResult.fromTypeGraph.keys());
    const targetTypes = new Set(discoveryResult.toTypeGraph.keys());

    const analyzer = new AstAnalyzer(
      getBuiltinRecognizers(),
      discoveryResult.mapperClassNames,
      sourceTypes,
      targetTypes,
      Infinity
    );

    const mapper = discoveryResult.mappers[0];
    const edges = analyzer.analyzeMethod(mapper.method);

    for (const edge of edges) {
      expect(edge.through.length).toBeGreaterThanOrEqual(1);
      expect(edge.through[0].className).toBe('SimpleMapper');
      expect(edge.through[0].methodName).toBe('mapSourceToTarget');
    }
  });

  test('respects maxDepth limit', () => {
    const sourceTypes = new Set(discoveryResult.fromTypeGraph.keys());
    const targetTypes = new Set(discoveryResult.toTypeGraph.keys());

    const analyzer = new AstAnalyzer(
      getBuiltinRecognizers(),
      discoveryResult.mapperClassNames,
      sourceTypes,
      targetTypes,
      0 // depth 0 = don't recurse
    );

    // Depth 0 should still analyze the top-level method
    const mapper = discoveryResult.mappers[0];
    const edges = analyzer.analyzeMethod(mapper.method, 0);
    expect(edges.length).toBeGreaterThanOrEqual(3);

    // Depth 1 with maxDepth 0 should return empty
    const noEdges = analyzer.analyzeMethod(mapper.method, 1);
    expect(noEdges).toHaveLength(0);
  });
});
```

- [ ] **Step 3: Run tests**

```bash
bun test tests/analyzer/AstAnalyzer.test.ts
```

Expected: 3 tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/analyzer/AstAnalyzer.ts tests/analyzer/AstAnalyzer.test.ts
git commit -m "feat: add AstAnalyzer orchestrating recognizers per method"
```

---

### Task 14: MappingGraph Builder with Deduplication

**Files:**
- Create: `src/graph/MappingGraphBuilder.ts`
- Create: `tests/graph/MappingGraphBuilder.test.ts`

- [ ] **Step 1: Write MappingGraphBuilder**

`src/graph/MappingGraphBuilder.ts`:

Responsibilities:
- Collect edges from all analyzed mapper methods
- Deduplicate by `source.fullPath + target.fullPath` key (lowest confidence wins, merge through/sourceFields/branches)
- Apply confidence threshold filter
- Compute unmapped source/target fields by comparing graph edges against type graph leaf paths
- Aggregate diagnostics

```typescript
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
```

- [ ] **Step 2: Write tests**

`tests/graph/MappingGraphBuilder.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { MappingGraphBuilder } from '../../src/graph/MappingGraphBuilder.js';
import type { MappingEdge, FieldPath } from '../../src/types/index.js';

function makeEdge(overrides: Partial<MappingEdge> & { sourceFullPath: string; targetFullPath: string }): MappingEdge {
  const { sourceFullPath, targetFullPath, ...rest } = overrides;
  const [sCls, ...sParts] = sourceFullPath.split('.');
  const [tCls, ...tParts] = targetFullPath.split('.');
  return {
    source: { className: sCls, path: sParts.join('.'), fullPath: sourceFullPath, type: 'string', isLeaf: true },
    target: { className: tCls, path: tParts.join('.'), fullPath: targetFullPath, type: 'string', isLeaf: true },
    confidence: 'direct',
    through: [],
    assignmentLocation: { className: 'M', methodName: 'm', filePath: 'f.ts', line: 1 },
    ...rest,
  };
}

function makeFieldPath(fullPath: string): FieldPath {
  const [cls, ...parts] = fullPath.split('.');
  return { className: cls, path: parts.join('.'), fullPath, type: 'string', isLeaf: true };
}

describe('MappingGraphBuilder', () => {
  test('deduplicates edges by source+target, keeping lowest confidence', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.y', confidence: 'direct' }),
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.y', confidence: 'computed' }),
    ]);

    const graph = builder.build('all', [], []);
    expect(graph.edges).toHaveLength(1);
    // "lowest" = most cautious = higher index in CONFIDENCE_ORDER = 'computed'
    expect(graph.edges[0].confidence).toBe('computed');
  });

  test('merges through arrays during deduplication', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({
        sourceFullPath: 'A.x', targetFullPath: 'B.y',
        through: [{ className: 'M1', methodName: 'm1', filePath: 'f1.ts', line: 1 }],
      }),
      makeEdge({
        sourceFullPath: 'A.x', targetFullPath: 'B.y',
        through: [{ className: 'M2', methodName: 'm2', filePath: 'f2.ts', line: 2 }],
      }),
    ]);

    const graph = builder.build('all', [], []);
    expect(graph.edges[0].through).toHaveLength(2);
  });

  test('applies confidence threshold filter', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.x', confidence: 'direct' }),
      makeEdge({ sourceFullPath: 'A.y', targetFullPath: 'B.y', confidence: 'computed' }),
      makeEdge({ sourceFullPath: 'A.z', targetFullPath: 'B.z', confidence: 'conditional' }),
      makeEdge({ sourceFullPath: 'A.w', targetFullPath: 'B.w', confidence: 'opaque' }),
    ]);

    const graphDirect = builder.build('direct', [], []);
    expect(graphDirect.edges).toHaveLength(1);

    const graphComputed = builder.build('computed', [], []);
    expect(graphComputed.edges).toHaveLength(2);

    const graphAll = builder.build('all', [], []);
    expect(graphAll.edges).toHaveLength(4);
  });

  test('computes unmapped source fields', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.x' }),
    ]);

    const sourceLeafs = [makeFieldPath('A.x'), makeFieldPath('A.y'), makeFieldPath('A.z')];
    const targetLeafs = [makeFieldPath('B.x')];

    const graph = builder.build('all', sourceLeafs, targetLeafs);
    expect(graph.unmappedSourceFields).toHaveLength(2);
    expect(graph.unmappedSourceFields.map(f => f.fullPath)).toContain('A.y');
    expect(graph.unmappedSourceFields.map(f => f.fullPath)).toContain('A.z');
  });

  test('computes unmapped target fields', () => {
    const builder = new MappingGraphBuilder();
    builder.addEdges([
      makeEdge({ sourceFullPath: 'A.x', targetFullPath: 'B.x' }),
    ]);

    const sourceLeafs = [makeFieldPath('A.x')];
    const targetLeafs = [makeFieldPath('B.x'), makeFieldPath('B.y')];

    const graph = builder.build('all', sourceLeafs, targetLeafs);
    expect(graph.unmappedTargetFields).toHaveLength(1);
    expect(graph.unmappedTargetFields[0].fullPath).toBe('B.y');
  });

  test('aggregates diagnostics', () => {
    const builder = new MappingGraphBuilder();
    builder.addDiagnostics([
      { level: 'warning', code: 'TEST', message: 'test warning' },
    ]);

    const graph = builder.build('all', [], []);
    expect(graph.diagnostics).toHaveLength(1);
    expect(graph.diagnostics[0].code).toBe('TEST');
  });
});
```

- [ ] **Step 3: Run tests**

```bash
bun test tests/graph/MappingGraphBuilder.test.ts
```

Expected: 6 tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/graph/MappingGraphBuilder.ts tests/graph/
git commit -m "feat: add MappingGraphBuilder with deduplication and threshold filtering"
```

---

### Task 15: Output Formatters

**Files:**
- Create: `src/formatters/GraphFormatter.ts`
- Create: `src/formatters/DocumentationFormatter.ts`
- Create: `src/formatters/MetadataFormatter.ts`
- Create: `tests/formatters/formatters.test.ts`

- [ ] **Step 1: Write GraphFormatter**

`src/formatters/GraphFormatter.ts` — trivial, returns the graph as-is (it's already the default format):
```typescript
import type { MappingGraph } from '../types/index.js';

export function formatGraph(graph: MappingGraph): MappingGraph {
  return graph;
}
```

- [ ] **Step 2: Write DocumentationFormatter**

`src/formatters/DocumentationFormatter.ts` — transforms `MappingGraph` into `MappingDocumentation`:
```typescript
import type { MappingGraph, MappingDocumentation, DocumentedMapping, ConfidenceLevel } from '../types/index.js';
import { CONFIDENCE_ORDER } from '../types/index.js';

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
```

- [ ] **Step 3: Write MetadataFormatter**

`src/formatters/MetadataFormatter.ts` — transforms `MappingGraph` into `MappingMetadata`:
```typescript
import type { MappingGraph, MappingMetadata, MetadataFieldMapping } from '../types/index.js';

export function formatMetadata(graph: MappingGraph): MappingMetadata {
  const fields: Record<string, MetadataFieldMapping> = {};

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
```

- [ ] **Step 4: Write tests**

`tests/formatters/formatters.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { formatDocumentation } from '../../src/formatters/DocumentationFormatter.js';
import { formatMetadata } from '../../src/formatters/MetadataFormatter.js';
import type { MappingGraph, MappingEdge } from '../../src/types/index.js';

function makeTestGraph(): MappingGraph {
  const edges: MappingEdge[] = [
    {
      source: { className: 'Source', path: 'name', fullPath: 'Source.name', type: 'string', isLeaf: true },
      target: { className: 'Target', path: 'fullName', fullPath: 'Target.fullName', type: 'string', isLeaf: true },
      confidence: 'direct',
      transformation: 'direct',
      through: [{ className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 10 }],
      assignmentLocation: { className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 12 },
    },
    {
      source: { className: 'Source', path: 'age', fullPath: 'Source.age', type: 'number', isLeaf: true },
      target: { className: 'Target', path: 'userAge', fullPath: 'Target.userAge', type: 'number', isLeaf: true },
      confidence: 'computed',
      transformation: 'computed',
      through: [{ className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 10 }],
      assignmentLocation: { className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 13 },
    },
  ];

  return {
    edges,
    unmappedSourceFields: [{ className: 'Source', path: 'extra', fullPath: 'Source.extra', type: 'string', isLeaf: true }],
    unmappedTargetFields: [],
    diagnostics: [],
  };
}

describe('DocumentationFormatter', () => {
  test('produces correct summary', () => {
    const graph = makeTestGraph();
    const doc = formatDocumentation(graph);

    expect(doc.summary.sourceClass).toBe('Source');
    expect(doc.summary.targetClass).toBe('Target');
    expect(doc.summary.totalEdges).toBe(2);
    expect(doc.summary.byConfidence.direct).toBe(1);
    expect(doc.summary.byConfidence.computed).toBe(1);
    expect(doc.summary.unmappedSourceCount).toBe(1);
    expect(doc.summary.unmappedTargetCount).toBe(0);
  });

  test('produces mappings grouped by target field', () => {
    const graph = makeTestGraph();
    const doc = formatDocumentation(graph);

    expect(doc.mappings).toHaveLength(2);
    const fullNameMapping = doc.mappings.find(m => m.targetField === 'fullName');
    expect(fullNameMapping).toBeDefined();
    expect(fullNameMapping!.sources[0].path).toBe('Source.name');
  });

  test('collects unique mapper chain', () => {
    const graph = makeTestGraph();
    const doc = formatDocumentation(graph);

    expect(doc.mapperChain).toHaveLength(1);
    expect(doc.mapperChain[0].className).toBe('Mapper');
  });
});

describe('MetadataFormatter', () => {
  test('produces field-keyed metadata', () => {
    const graph = makeTestGraph();
    const meta = formatMetadata(graph);

    expect(meta.targetClass).toBe('Target');
    expect(meta.fields['fullName']).toBeDefined();
    expect(meta.fields['fullName'].references).toHaveLength(1);
    expect(meta.fields['fullName'].references[0].sourceClass).toBe('Source');
    expect(meta.fields['fullName'].references[0].sourceProperty).toBe('name');
    expect(meta.fields['fullName'].references[0].confidence).toBe('direct');
  });

  test('handles multiple edges to same target field', () => {
    const graph = makeTestGraph();
    // Add second edge to fullName
    graph.edges.push({
      source: { className: 'Source', path: 'lastName', fullPath: 'Source.lastName', type: 'string', isLeaf: true },
      target: { className: 'Target', path: 'fullName', fullPath: 'Target.fullName', type: 'string', isLeaf: true },
      confidence: 'conditional',
      through: [],
      assignmentLocation: { className: 'Mapper', methodName: 'map', filePath: 'Mapper.ts', line: 14 },
    });

    const meta = formatMetadata(graph);
    expect(meta.fields['fullName'].references).toHaveLength(2);
  });
});
```

- [ ] **Step 5: Run tests**

```bash
bun test tests/formatters/
```

Expected: 5 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/formatters/ tests/formatters/
git commit -m "feat: add graph, documentation, and metadata output formatters"
```

---

### Task 16: Public API (traceMapping + createTracingSession)

**Files:**
- Create: `src/index.ts`
- Create: `tests/integration/traceMapping.test.ts`

- [ ] **Step 1: Write public API**

`src/index.ts`:
```typescript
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

/**
 * Build a stable cache key from config. Excludes `customRecognizers`
 * (function references can't be serialized) — configs with custom
 * recognizers always bypass cache.
 */
function buildCacheKey(config: TraceMappingConfig): string | null {
  if (config.customRecognizers?.length) return null; // not cacheable
  const { customRecognizers, ...rest } = config;
  return JSON.stringify(rest);
}

const resultCache = new Map<string, MappingGraph>();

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
  const targetLeafPaths = new TypeGraphBuilder().getLeafPaths(toTypeGraph, resolved.toName);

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
  // Pre-load: just create the ts-morph Project so subsequent traces reuse it
  sessionLoader.preloadProject(options.tsconfig);

  return {
    async trace(config) {
      // Use the session's own loader so the cached Project is shared
      return traceMapping({ ...config, tsconfig: options.tsconfig }, sessionLoader);
    },
    dispose() {
      sessionLoader.dispose(options.tsconfig);
    },
  };
}
```

- [ ] **Step 2: Write integration test**

`tests/integration/traceMapping.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { traceMapping } from '../../src/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/simple-mapper');

describe('traceMapping integration', () => {
  test('traces simple Source → Target mapping', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
    });

    expect(result.diagnostics.filter(d => d.level === 'error')).toHaveLength(0);
    expect(result.edges.length).toBeGreaterThanOrEqual(3);

    const fullNameEdge = result.edges.find(e => e.target.path === 'fullName');
    expect(fullNameEdge).toBeDefined();
    expect(fullNameEdge!.source.fullPath).toBe('Source.name');
    expect(fullNameEdge!.confidence).toBe('direct');

    const ageEdge = result.edges.find(e => e.target.path === 'userAge');
    expect(ageEdge).toBeDefined();
    expect(ageEdge!.source.fullPath).toBe('Source.age');

    const cityEdge = result.edges.find(e => e.target.path === 'city');
    expect(cityEdge).toBeDefined();
    expect(cityEdge!.source.fullPath).toBe('Source.address.city');
  });

  test('returns error diagnostic for missing class', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'NonExistent',
      to: 'Target',
    });

    expect(result.edges).toHaveLength(0);
    expect(result.diagnostics.some(d => d.code === 'CLASS_NOT_FOUND')).toBe(true);
  });

  test('produces documentation output when requested', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
      output: ['graph', 'documentation'],
    });

    expect(result.documentation).toBeDefined();
    expect(result.documentation!.summary.totalEdges).toBeGreaterThanOrEqual(3);
    expect(result.documentation!.mappings.length).toBeGreaterThanOrEqual(3);
  });

  test('produces metadata output when requested', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
      output: ['graph', 'metadata'],
    });

    expect(result.metadata).toBeDefined();
    expect(result.metadata!.fields['fullName']).toBeDefined();
    expect(result.metadata!.fields['fullName'].references[0].sourceClass).toBe('Source');
    expect(result.metadata!.fields['fullName'].references[0].sourceProperty).toBe('name');
  });

  test('respects confidence threshold', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
      confidenceThreshold: 'direct',
    });

    // All simple-mapper edges should be direct
    for (const edge of result.edges) {
      expect(edge.confidence).toBe('direct');
    }
  });
});
```

- [ ] **Step 3: Run integration tests**

```bash
bun test tests/integration/
```

Expected: 5 tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/index.ts tests/integration/
git commit -m "feat: add public API (traceMapping, createTracingSession) with integration tests"
```

---

### Task 17: Advanced Fixtures and Integration Tests

**Files:**
- Create: `tests/fixtures/nested-mapper/` (full fixture with sub-mapper delegation)
- Create: `tests/fixtures/conditional-mapper/` (fixture with if/else branching)
- Create: `tests/fixtures/collection-mapper/` (fixture with array/map iteration)
- Create: `tests/integration/nested.test.ts`
- Create: `tests/integration/conditional.test.ts`
- Create: `tests/integration/collection.test.ts`

- [ ] **Step 1: Create nested-mapper fixture**

Models: `Project` with nested `Building` with nested `Address`. Target: `FlatDTO` with flattened fields. Two mapper classes: `ProjectMapper` delegates to `BuildingMapper` for nested objects.

`tests/fixtures/nested-mapper/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*.ts"]
}
```

`tests/fixtures/nested-mapper/src/models.ts`:
```typescript
export class Address { city: string; zip: string; }
export class Building { name: string; address: Address; yearBuilt: number; }
export class Project { title: string; building: Building; }
```

`tests/fixtures/nested-mapper/src/dto.ts`:
```typescript
export class FlatDTO {
  projectTitle: string;
  buildingName: string;
  city: string;
  zip: string;
  yearBuilt: number;
}
```

`tests/fixtures/nested-mapper/src/BuildingMapper.ts`:
```typescript
import { Building } from './models.js';
import { FlatDTO } from './dto.js';

export class BuildingMapper {
  mapBuildingToFlat(building: Building): FlatDTO {
    const dto = new FlatDTO();
    dto.buildingName = building.name;
    dto.city = building.address.city;
    dto.zip = building.address.zip;
    dto.yearBuilt = building.yearBuilt;
    return dto;
  }
}
```

`tests/fixtures/nested-mapper/src/ProjectMapper.ts`:
```typescript
import { Project } from './models.js';
import { FlatDTO } from './dto.js';
import { BuildingMapper } from './BuildingMapper.js';

export class ProjectMapper {
  private buildingMapper = new BuildingMapper();

  mapProjectToDTO(project: Project): FlatDTO {
    const dto = this.buildingMapper.mapBuildingToFlat(project.building);
    dto.projectTitle = project.title;
    return dto;
  }
}
```

- [ ] **Step 2: Create conditional-mapper fixture**

`tests/fixtures/conditional-mapper/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*.ts"]
}
```

`tests/fixtures/conditional-mapper/src/models.ts`:
```typescript
export enum ProjectType { NewBuild = 'NewBuild', Modernization = 'Modernization' }
export class Source {
  projectType: ProjectType;
  buildingYear: number;
  createdDate: Date;
}
export class Target {
  dateInput: string;
}
```

`tests/fixtures/conditional-mapper/src/ConditionalMapper.ts`:
```typescript
import { Source, Target, ProjectType } from './models.js';

export class ConditionalMapper {
  mapSourceToTarget(source: Source): Target {
    const target = new Target();
    if (source.projectType === ProjectType.Modernization) {
      target.dateInput = `${source.buildingYear}.01.01`;
    } else {
      target.dateInput = source.createdDate.toISOString();
    }
    return target;
  }
}
```

- [ ] **Step 3: Create collection-mapper fixture**

`tests/fixtures/collection-mapper/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*.ts"]
}
```

`tests/fixtures/collection-mapper/src/models.ts`:
```typescript
export class Item { name: string; value: number; }
export class Source { items: Item[]; tags: Map<string, string>; }
export class TargetItem { label: string; amount: number; }
export class Target { mappedItems: TargetItem[]; }
```

`tests/fixtures/collection-mapper/src/CollectionMapper.ts`:
```typescript
import { Source, Target, TargetItem } from './models.js';

export class CollectionMapper {
  mapSourceToTarget(source: Source): Target {
    const target = new Target();
    target.mappedItems = source.items.map(item => {
      const ti = new TargetItem();
      ti.label = item.name;
      ti.amount = item.value;
      return ti;
    });
    return target;
  }
}
```

- [ ] **Step 4: Write integration tests for each fixture**

`tests/integration/nested.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { traceMapping } from '../../src/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/nested-mapper');

describe('nested mapper integration', () => {
  test('traces Project → FlatDTO through BuildingMapper delegation', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Project',
      to: 'FlatDTO',
    });

    expect(result.diagnostics.filter(d => d.level === 'error')).toHaveLength(0);

    const titleEdge = result.edges.find(e => e.target.path === 'projectTitle');
    expect(titleEdge).toBeDefined();
    expect(titleEdge!.source.fullPath).toBe('Project.title');

    // These come via BuildingMapper delegation
    const cityEdge = result.edges.find(e => e.target.path === 'city');
    expect(cityEdge).toBeDefined();
    expect(cityEdge!.source.fullPath).toContain('city');

    const yearEdge = result.edges.find(e => e.target.path === 'yearBuilt');
    expect(yearEdge).toBeDefined();
  });
});
```

`tests/integration/conditional.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { traceMapping } from '../../src/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/conditional-mapper');

describe('conditional mapper integration', () => {
  test('detects conditional mapping to dateInput with conditional confidence', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
    });

    expect(result.diagnostics.filter(d => d.level === 'error')).toHaveLength(0);

    const dateEdges = result.edges.filter(e => e.target.path === 'dateInput');
    expect(dateEdges.length).toBeGreaterThanOrEqual(1);

    // Should detect source fields from both branches
    const sourceFullPaths = dateEdges.flatMap(e =>
      e.sourceFields?.map(sf => sf.fullPath) ?? [e.source.fullPath]
    );
    expect(sourceFullPaths.some(p => p.includes('buildingYear') || p.includes('createdDate'))).toBe(true);
  });
});
```

`tests/integration/collection.test.ts`:
```typescript
import { describe, expect, test } from 'bun:test';
import { traceMapping } from '../../src/index.js';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/collection-mapper');

describe('collection mapper integration', () => {
  test('detects collection mapping from source.items to target.mappedItems', async () => {
    const result = await traceMapping({
      tsconfig: path.join(FIXTURE_PATH, 'tsconfig.json'),
      from: 'Source',
      to: 'Target',
    });

    expect(result.diagnostics.filter(d => d.level === 'error')).toHaveLength(0);

    const itemsEdge = result.edges.find(e => e.target.path === 'mappedItems');
    expect(itemsEdge).toBeDefined();
    expect(itemsEdge!.source.fullPath).toContain('items');
  });
});
```

- [ ] **Step 5: Run all tests**

```bash
bun test
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add tests/fixtures/ tests/integration/
git commit -m "feat: add advanced fixture projects and integration tests"
```

---

### Task 18: Build and Package Verification

**Files:**
- Modify: `package.json` (verify scripts)

- [ ] **Step 1: Run full test suite**

```bash
bun test
```

Expected: all tests pass.

- [ ] **Step 2: Build the package**

```bash
bun run build
```

Expected: `dist/index.js`, `dist/index.cjs`, `dist/index.d.ts` are generated.

- [ ] **Step 3: Verify the built output is importable**

```bash
echo 'import { traceMapping } from "./dist/index.js"; console.log(typeof traceMapping);' > verify.mjs
node verify.mjs
rm verify.mjs
```

Expected: prints `function`.

- [ ] **Step 4: Verify CJS output**

```bash
echo 'const { traceMapping } = require("./dist/index.cjs"); console.log(typeof traceMapping);' > verify.cjs
node verify.cjs
rm verify.cjs
```

Expected: prints `function`.

- [ ] **Step 5: Commit final state**

```bash
git add -A
git commit -m "chore: verify build output and package configuration"
```

---

## Summary

| Task | Component | Key Deliverable |
|------|-----------|----------------|
| 1 | Project Init | Bun project with tsconfig, package.json, build scripts |
| 2 | Types | All public interfaces from spec |
| 3 | Config | Config resolution with defaults |
| 4 | Program Loader | tsconfig loading, class resolution, crawl/glob discovery |
| 5 | Type Graph Builder | Nested type extraction with collection/inheritance support |
| 6 | Mapper Discovery | Bidirectional method scanning, type graph matching |
| 7 | Binding Tracker | Variable aliasing, destructuring, property chain resolution |
| 8 | DirectAssignment | First recognizer + shared recognizer utilities |
| 9 | OptionalChaining + ObjectLiteral | Two more recognizers |
| 10 | Enum, StringLiteral, Computed | Three recognizers with tests |
| 11 | Conditional, Helper, SubMapper, Unresolved | Four recognizers with tests |
| 12 | Collection, Barrel Export | CollectionWrapper, CollectionIteration + index.ts |
| 13 | AST Analyzer | Orchestration: target identification, write site collection, recognizer pipeline |
| 14 | MappingGraph Builder | Deduplication, threshold filtering, unmapped field detection |
| 15 | Output Formatters | Graph, Documentation, Metadata formatters |
| 16 | Public API | traceMapping(), createTracingSession(), caching, full pipeline |
| 17 | Advanced Fixtures | Nested, conditional, collection mapper fixtures + integration tests |
| 18 | Build Verification | Build output, ESM/CJS verification |
