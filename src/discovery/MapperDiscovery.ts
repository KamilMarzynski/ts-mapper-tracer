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
