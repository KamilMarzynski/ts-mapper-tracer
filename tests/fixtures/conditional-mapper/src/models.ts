export enum ProjectType { NewBuild = 'NewBuild', Modernization = 'Modernization' }
export class Source {
  projectType: ProjectType;
  buildingYear: number;
  createdDate: Date;
}
export class Target {
  dateInput: string;
}
