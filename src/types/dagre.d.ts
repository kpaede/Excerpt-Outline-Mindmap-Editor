declare module 'dagre' {
  export interface Point { x: number; y: number }
  interface PositionedNode extends Point { width: number; height: number }
  interface PositionedEdge extends Partial<Point> { points: Point[] }
  class Graph {
    constructor(options?: { multigraph?: boolean });
    setGraph(options: { rankdir: 'LR' | 'BT' | 'TB' | 'RL'; align?: string; ranker?: string; ranksep: number; nodesep: number; edgesep: number; marginx: number; marginy: number }): void;
    setDefaultEdgeLabel(makeLabel: () => object): void;
    setNode(id: string, label: { width: number; height: number }): void;
    setEdge(source: string, target: string, label: { width?: number; height?: number; weight?: number; labelpos?: 'c' }, name: string): void;
    node(id: string): PositionedNode;
    edge(source: string, target: string, name: string): PositionedEdge;
  }
  const dagre: { graphlib: { Graph: typeof Graph }; layout(graph: Graph): void };
  export default dagre;
}
