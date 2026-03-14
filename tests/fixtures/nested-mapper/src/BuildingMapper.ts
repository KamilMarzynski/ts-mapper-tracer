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
