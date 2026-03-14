export class Address { city: string; zip: string; }
export class Building { name: string; address: Address; yearBuilt: number; }
export class Project { title: string; building: Building; }
