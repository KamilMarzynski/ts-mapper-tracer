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
