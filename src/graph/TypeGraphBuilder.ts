import { ClassDeclaration, Type, PropertyDeclaration, PropertySignature } from 'ts-morph';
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
  public build(classDecl: ClassDeclaration): Map<string, TypeNode> {
    const graph = new Map<string, TypeNode>();
    const visited = new Set<string>();
    this.extractTypeNode(classDecl, graph, visited);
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

      if (field.isLeaf) {
        // Build root-relative FieldPath (e.g. Source.address.city, not Address.city)
        result.push({
          className: rootClassName,
          path: currentPath,
          fullPath: `${rootClassName}.${currentPath}`,
          type: field.type,
          isLeaf: true,
          collectionKind: field.collectionKind,
        });
      } else if (field.elementClassName) {
        this.collectLeafPaths(graph, field.elementClassName, pathWithCollection, rootClassName, result, visited);
      }
    }
  }

  private extractTypeNode(classDecl: ClassDeclaration, graph: Map<string, TypeNode>, visited: Set<string>): void {
    const className = classDecl.getName();
    if (!className || visited.has(className)) return;
    visited.add(className);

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
          this.extractTypeNode(nestedClass, graph, visited);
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
