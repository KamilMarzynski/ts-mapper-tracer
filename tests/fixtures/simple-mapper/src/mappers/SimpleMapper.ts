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
