// How freely the streets flow, read from the file written by india/flow.py, and the time each street takes.
import { unpack, type Graph } from './graph.ts';
import type { Cost } from './search.ts';

/** table: 26 numbers a row, 200 is as on an empty road: now, in an hour, then every hour of the day in India. */
export type Flow = { readings: number; row: Uint32Array; table: Uint8Array; /** rows below this one are the usual flow of a kind of road, not of a street with a bus */ measured: number };
export type Mode = 'forecast' | 'typical' | 'assumed';

const COLUMNS = 26, FREE = 200, HOUR = 3600, INDIA = 5.5 * HOUR, OLD = 90 * 60;

/** Null when the file was made for other streets: its rows would land on the wrong ones. */
export function readFlow(bytes: ArrayBuffer, g: Graph): Flow | null {
  const { header, arrays } = unpack(bytes);
  if (header.version !== 1 || header.streets !== g.header.id || arrays.row.length !== g.header.edges) return null;
  return { readings: header.readings, row: arrays.row, table: arrays.table, measured: header.rows - (header.covered ?? 0) };
}

/** What the times stand on at this moment. now is in seconds since 1970, as is every time here. */
export const mode = (flow: Flow | null, now: number): Mode => (!flow ? 'assumed' : now - flow.readings > OLD ? 'typical' : 'forecast');

/** How freely a street flows at a time, 1 is as on an empty road. */
export function freely(flow: Flow, edge: number, at: number, live: boolean): number {
  const row = flow.row[edge] * COLUMNS, age = at - flow.readings;
  if (!live || age > HOUR) {
    // each number stands for the middle of its hour, and between two middles the flow changes slowly: no jump when the clock strikes
    const h = (at + INDIA) / HOUR - 0.5, k = Math.floor(h), part = h - k;
    return (flow.table[row + 2 + (k % 24)] * (1 - part) + flow.table[row + 2 + ((k + 1) % 24)] * part) / FREE;
  }
  const u = Math.max(0, age) / HOUR;
  return (flow.table[row] * (1 - u) + flow.table[row + 1] * u) / FREE;
}

export function seconds(g: Graph, flow: Flow | null, now: number): Cost {
  const live = mode(flow, now) === 'forecast', empty = (edge: number) => (g.metres[edge] * 3.6) / g.free[edge];
  return flow ? (edge, at) => empty(edge) / freely(flow, edge, at, live) : empty;
}
