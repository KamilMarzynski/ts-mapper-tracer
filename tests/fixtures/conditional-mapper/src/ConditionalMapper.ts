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
