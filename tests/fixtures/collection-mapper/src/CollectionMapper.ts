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
