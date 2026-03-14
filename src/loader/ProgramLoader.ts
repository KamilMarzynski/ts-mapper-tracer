import path from 'path';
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

    if (!options.fromFile && this.countClasses(project, options.fromName) > 1) {
      diagnostics.push({
        level: 'warning',
        code: 'AMBIGUOUS_CLASS',
        message: `Multiple classes named "${options.fromName}" found; using first match. Use "from: { name, file }" to disambiguate.`,
      });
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
      : this.filterByGlobs(project, options.discovery.include, options.tsconfig);

    return { project, sourceFiles, fromClass, toClass, diagnostics };
  }

  /** Pre-load and cache a ts-morph Project without looking up any classes */
  public preloadProject(tsconfig: string): void {
    this.getOrCreateProject(tsconfig);
  }

  public dispose(tsconfig: string): void {
    this.projectCache.delete(path.resolve(tsconfig));
  }

  public disposeAll(): void {
    this.projectCache.clear();
  }

  private getOrCreateProject(tsconfig: string): Project {
    const resolved = path.resolve(tsconfig);
    let project = this.projectCache.get(resolved);
    if (!project) {
      project = new Project({ tsConfigFilePath: resolved });
      this.projectCache.set(resolved, project);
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

      // Forward: follow imports out of this file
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

      // Reverse: find all project files that import this file
      for (const sf of project.getSourceFiles()) {
        const sfPath = sf.getFilePath();
        if (visited.has(sfPath) || sfPath.includes('node_modules')) continue;
        for (const importDecl of sf.getImportDeclarations()) {
          const moduleFile = importDecl.getModuleSpecifierSourceFile();
          if (moduleFile && moduleFile.getFilePath() === filePath) {
            queue.push(sf);
            break;
          }
        }
      }
    }

    return project.getSourceFiles().filter(sf => visited.has(sf.getFilePath()));
  }

  private filterByGlobs(project: Project, patterns: string[], tsconfigPath: string): SourceFile[] {
    const projectRoot = path.dirname(path.resolve(tsconfigPath));
    return project.getSourceFiles().filter(sf => {
      const relPath = path.relative(projectRoot, sf.getFilePath()).replace(/\\/g, '/');
      return patterns.some(pattern => this.matchGlob(pattern, relPath));
    });
  }

  private matchGlob(pattern: string, filePath: string): boolean {
    const regexStr = '^' + pattern
      .replace(/\./g, '\\.') // escape dots
      .replace(/\*\*/g, '\u0000') // placeholder for **
      .replace(/\*/g, '[^/]*') // single * = any segment chars
      .replace(/\u0000/g, '.*') // ** = any path segments
      + '$';
    return new RegExp(regexStr).test(filePath);
  }

  private countClasses(project: Project, name: string): number {
    let count = 0;
    for (const sourceFile of project.getSourceFiles()) {
      if (sourceFile.getClass(name)) count++;
    }
    return count;
  }
}
