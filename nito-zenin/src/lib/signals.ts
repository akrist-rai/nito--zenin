import type {Control, Row} from './planner-types.ts';

export type SignalLink = {row: Row; distance: number};
export type SignalNode = {id: number; pos: [number, number]; links: SignalLink[]; name: string; search: string};

// Join by OSM id, keeping unmatched nodes visible. One node can touch several directions.
export function signalIndex(data: {controls: Control[]; rows: Partial<Row>[]}): Map<number, SignalNode> {
  const index = new Map<number, SignalNode>();
  for (const [lon, lat, kind, id] of data.controls) {
    if (kind === 'signal') index.set(id, {id, pos: [lat, lon], links: [], name: '', search: ''});
  }
  for (const row of data.rows) {
    for (const [id, distance] of row.signal || []) {
      index.get(id)?.links.push({row: row as Row, distance});
    }
  }
  for (const node of index.values()) {
    node.links.sort((a, b) => a.distance - b.distance);
    node.name = node.links.length ? label(node.links[0].row) : 'Signal ' + node.id;
    node.search = [node.id, ...node.links.map(({row}) => label(row))].join(' ').toLowerCase();
  }
  return index;
}

export function label(row: Partial<Row>): string {
  return (row.origin || 'Unnamed stop') + ' → ' + (row.destination || 'Unnamed stop');
}
