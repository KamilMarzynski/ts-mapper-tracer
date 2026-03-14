import { Project } from './models.js';
import { FlatDTO } from './dto.js';
import { BuildingMapper } from './BuildingMapper.js';

export class ProjectMapper {
  private buildingMapper = new BuildingMapper();

  mapProjectToDTO(project: Project): FlatDTO {
    const dto = this.buildingMapper.mapBuildingToFlat(project.building);
    dto.projectTitle = project.title;
    return dto;
  }
}
