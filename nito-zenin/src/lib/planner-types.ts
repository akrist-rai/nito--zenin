// Shapes of the JSON the Python service returns. Fields the planner never reads are left out; fields it may
// meet as null (a link with no reference speed, a stop with no signal layer) are typed as nullable.
export type LonLat = [number, number];
export type LatLon = [number, number];

export type Row = {
  id: string;
  origin?: string;
  destination?: string;
  buses?: number;
  pattern?: string;
  length_m?: number;
  line: number[][];
  free?: number | null;
  speed?: number | null;
  typical?: number | null;
  congestion?: number | null;
  delay_s?: number | null;
  seconds?: number;
  next_hour_kmh?: number | null;
  profile: (number | null)[];
  event_probability?: {slow: number; ordinary?: number; fast: number} | null;
  signal?: [number, number][] | null;
  bump?: [number, number][] | null;
  hotspot?: {name: string; jam_share_pct: number} | null;
  review?: {signal?: number; bump?: number} | null;
  expert?: string | null;
};

export type Control = [number, number, string, number];

export type Snapshot = {
  city: string;
  rows: Row[];
  controls: Control[];
  center: LonLat | [number, number, number];
  places: [string, number, number][];
  ist: string;
  source_updated: number;
  possibly_capped?: boolean;
  map_info?: {timestamp?: string};
  next_hour?: {policy?: string; coverage?: number; pairs?: number; audit?: {events?: {active?: boolean}}};
  realised?: {matched?: number; mae_kmh?: number};
};

export type PathOption = {
  links: string[];
  seconds: number;
  metres: number;
  litres: number;
  inr: number;
  delay: number;
  observed_seconds: number;
  forecast_seconds: number | null;
  signal: number;
  bump: number;
  covered: number;
  profile: (number | null)[];
};

export type Coordination = {
  trips: number;
  capacity: number;
  counts: Record<string, number>;
  overflow_trips: number;
  fastest_minutes: number;
  coordinated_minutes: number;
};

export type Plan = {
  origin: string;
  destination: string;
  paths: Record<string, PathOption>;
  coordination: Coordination;
  assumptions: Record<string, number>;
  as_of: string;
  period: string;
  scope: string;
  hour_ist?: number | null;
};

export type FuelSettings = {price: number; stops: number; idle: number};
