import {
  Node, MethodDeclaration, SyntaxKind,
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
      const matched = this.matchWriteSite(writeSite, context);
      edges.push(...matched);
    }

    // Step 6: Detect if/else conditional writes — when the same target field
    // appears in multiple write sites from different if/else branches,
    // downgrade their confidence to 'conditional'
    this.markConditionalEdges(edges, writeSites, body);

    // Fill in method/class info on edges
    const parent = method.getParent();
    const className = (Node.isClassDeclaration(parent) || Node.isClassExpression(parent))
      ? (parent.getName() ?? '')
      : '';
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
    context: AnalysisContext
  ): MappingEdge[] {
    for (const recognizer of this.recognizers) {
      const result = recognizer.tryMatch(writeSite, context);
      if (result !== null && result.length > 0) {
        return result;
      }
    }
    return [];
  }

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

    for (const [targetField, fieldEdges] of byTarget) {
      if (fieldEdges.length <= 1) continue;

      const writeSitesForField = writeSites.filter(ws => ws.targetField === targetField);
      const inIfBranches = writeSitesForField.some(ws => {
        let parent = ws.expression.getParent();
        // Walk up but stop at the method body to avoid false positives from outer scopes
        while (parent && parent !== body) {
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
