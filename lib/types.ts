export type FloorPlan = {
  id: string;
  name: string;
  width: number;
  height: number;
  lines: { x1: number; y1: number; x2: number; y2: number }[];
};

export type NodeType = 'boiler' | 'collector' | 'radiator' | 'junction';

export type NetworkNode = {
  id: string;
  name: string;
  type: NodeType;
  x: number;
  y: number;
  metadata?: Record<string, unknown>;
};

export type PipeSegment = {
  id: string;
  start: string;
  end: string;
  circuit: 'supply' | 'return';
  length: number;
  level: 'main' | 'branch';
  insulation: boolean;
};

export type Radiator = {
  id: string;
  nodeId: string;
  label: string;
  powerWatts: number;
  designRoom?: string;
  kvPreset?: number;
};

export type Collector = {
  id: string;
  nodeId: string;
  label: string;
  circuits: number;
};

export type CalculationInputs = {
  deltaT: number;
  supplyTemperature: number;
  returnTemperature: number;
  fluidType: 'water' | 'glycol30';
  roughnessMicrons: number;
  pipeSeries: 'iso' | 'copper' | 'pex';
};

export type CalculationRequest = {
  floorId: string;
  nodes: NetworkNode[];
  pipes: PipeSegment[];
  radiators: Radiator[];
  collectors: Collector[];
  boilerNodeId: string;
  settings: CalculationInputs;
};

export type PipeResult = {
  id: string;
  start: string;
  end: string;
  flowLph: number;
  diameterMm: number;
  velocityMs: number;
  headLossPa: number;
  remarks?: string;
};

export type RadiatorResult = {
  id: string;
  nodeId: string;
  powerWatts: number;
  flowLph: number;
  kvSuggested: number;
  deltaP: number;
};

export type PumpSuggestion = {
  name: string;
  model: string;
  maxFlowM3h: number;
  maxHeadKpa: number;
  curveRef: string;
};

export type CalculationResponse = {
  pipes: PipeResult[];
  radiators: RadiatorResult[];
  worstPath: {
    nodes: string[];
    headLossPa: number;
    flowLph: number;
  };
  totalFlowLph: number;
  pumpOptions: PumpSuggestion[];
  excelReport: string;
  pdfReport: string;
  bom: {
    item: string;
    description: string;
    quantity: number;
    unit: string;
  }[];
};
