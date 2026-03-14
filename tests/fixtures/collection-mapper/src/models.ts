export class Item { name: string; value: number; }
export class Source { items: Item[]; tags: Map<string, string>; }
export class TargetItem { label: string; amount: number; }
export class Target { mappedItems: TargetItem[]; }
