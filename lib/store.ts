import { nanoid } from 'nanoid';
import { create } from 'zustand';
import type {
  Collector,
  CalculationInputs,
  FloorPlan,
  NetworkNode,
  PipeSegment,
  Radiator
} from './types';

export type NetworkState = {
  floorPlan?: FloorPlan;
  floors: FloorPlan[];
  nodes: NetworkNode[];
  pipes: PipeSegment[];
  radiators: Radiator[];
  collectors: Collector[];
  boilerNodeId?: string;
  settings: CalculationInputs;
  ui: {
    selectedNodeId?: string;
    selectedPipeId?: string;
    activeTool: 'select' | 'junction' | 'radiator' | 'collector' | 'boiler';
  };
};

const defaultSettings: CalculationInputs = {
  deltaT: 20,
  supplyTemperature: 75,
  returnTemperature: 55,
  fluidType: 'water',
  roughnessMicrons: 15,
  pipeSeries: 'pex'
};

export type NetworkActions = {
  setFloors: (floors: FloorPlan[]) => void;
  setFloorPlan: (floor?: FloorPlan) => void;
  setActiveTool: (tool: NetworkState['ui']['activeTool']) => void;
  addNode: (node: Omit<NetworkNode, 'id'> & { id?: string }) => string;
  updateNode: (id: string, partial: Partial<NetworkNode>) => void;
  deleteNode: (id: string) => void;
  addPipe: (pipe: Omit<PipeSegment, 'id'> & { id?: string }) => string;
  updatePipe: (id: string, partial: Partial<PipeSegment>) => void;
  deletePipe: (id: string) => void;
  setBoiler: (nodeId: string) => void;
  addRadiator: (radiator: Omit<Radiator, 'id'> & { id?: string }) => string;
  updateRadiator: (id: string, partial: Partial<Radiator>) => void;
  deleteRadiator: (id: string) => void;
  addCollector: (collector: Omit<Collector, 'id'> & { id?: string }) => string;
  updateCollector: (id: string, partial: Partial<Collector>) => void;
  deleteCollector: (id: string) => void;
  setSettings: (settings: Partial<CalculationInputs>) => void;
  resetNetwork: () => void;
};

export type ActiveTool = NetworkState['ui']['activeTool'];

export const useNetworkStore = create<NetworkState & NetworkActions>((set, get) => ({
  floorPlan: undefined,
  floors: [],
  nodes: [],
  pipes: [],
  radiators: [],
  collectors: [],
  boilerNodeId: undefined,
  settings: defaultSettings,
  ui: {
    selectedNodeId: undefined,
    selectedPipeId: undefined,
    activeTool: 'junction'
  },
  setFloors: (floors) => set({ floors }),
  setFloorPlan: (floor) =>
    set({
      floorPlan: floor,
      nodes: [],
      pipes: [],
      radiators: [],
      collectors: [],
      boilerNodeId: undefined
    }),
  setActiveTool: (tool) => set((state) => ({ ui: { ...state.ui, activeTool: tool } })),
  addNode: ({ id, ...rest }) => {
    const nodeId = id ?? nanoid(8);
    const node: NetworkNode = { id: nodeId, ...rest };
    set((state) => ({ nodes: [...state.nodes, node], ui: { ...state.ui, selectedNodeId: nodeId } }));
    if (node.type === 'boiler') {
      set({ boilerNodeId: nodeId });
    }
    return nodeId;
  },
  updateNode: (id, partial) =>
    set((state) => ({
      nodes: state.nodes.map((node) => (node.id === id ? { ...node, ...partial } : node))
    })),
  deleteNode: (id) =>
    set((state) => ({
      nodes: state.nodes.filter((node) => node.id !== id),
      pipes: state.pipes.filter((pipe) => pipe.start !== id && pipe.end !== id),
      radiators: state.radiators.filter((rad) => rad.nodeId !== id),
      collectors: state.collectors.filter((c) => c.nodeId !== id),
      boilerNodeId: state.boilerNodeId === id ? undefined : state.boilerNodeId
    })),
  addPipe: ({ id, ...rest }) => {
    const pipeId = id ?? nanoid(8);
    const pipe: PipeSegment = { id: pipeId, ...rest };
    set((state) => ({ pipes: [...state.pipes, pipe], ui: { ...state.ui, selectedPipeId: pipeId } }));
    return pipeId;
  },
  updatePipe: (id, partial) =>
    set((state) => ({
      pipes: state.pipes.map((pipe) => (pipe.id === id ? { ...pipe, ...partial } : pipe))
    })),
  deletePipe: (id) =>
    set((state) => ({ pipes: state.pipes.filter((pipe) => pipe.id !== id) })),
  setBoiler: (nodeId) => set({ boilerNodeId: nodeId }),
  addRadiator: ({ id, ...rest }) => {
    const radiatorId = id ?? nanoid(8);
    const radiator: Radiator = { id: radiatorId, ...rest };
    set((state) => ({ radiators: [...state.radiators, radiator] }));
    return radiatorId;
  },
  updateRadiator: (id, partial) =>
    set((state) => ({
      radiators: state.radiators.map((rad) => (rad.id === id ? { ...rad, ...partial } : rad))
    })),
  deleteRadiator: (id) =>
    set((state) => ({ radiators: state.radiators.filter((rad) => rad.id !== id) })),
  addCollector: ({ id, ...rest }) => {
    const collectorId = id ?? nanoid(8);
    const collector: Collector = { id: collectorId, ...rest };
    set((state) => ({ collectors: [...state.collectors, collector] }));
    return collectorId;
  },
  updateCollector: (id, partial) =>
    set((state) => ({
      collectors: state.collectors.map((collector) =>
        collector.id === id ? { ...collector, ...partial } : collector
      )
    })),
  deleteCollector: (id) =>
    set((state) => ({ collectors: state.collectors.filter((collector) => collector.id !== id) })),
  setSettings: (settings) => set((state) => ({ settings: { ...state.settings, ...settings } })),
  resetNetwork: () =>
    set({
      nodes: [],
      pipes: [],
      radiators: [],
      collectors: [],
      boilerNodeId: undefined,
      ui: { selectedNodeId: undefined, selectedPipeId: undefined, activeTool: 'junction' }
    })
}));
