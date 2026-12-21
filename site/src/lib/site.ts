// The only hand-kept list in the Svelte code: the order and wording of the header links (as in the old guide's shell).
// Every slug here must be a page in pages.json (the layout load fails the build otherwise). All other page lists,
// the "all pages" index in the footer, the routes and the previous/next links come from pages.json.
export const PRIMARY_NAV: {slug: string; label: string}[] = [
  {slug: 'big-picture', label: 'big picture'},
  {slug: 'scoreboard', label: 'scoreboard'},
  {slug: 'findings', label: 'findings'},
  {slug: 'evidence', label: 'evidence'},
  {slug: 'essays', label: 'essays'},
  {slug: 'route-lab', label: 'route lab'},
  {slug: 'decision-log', label: 'decisions'},
  {slug: 'trip-planner', label: 'planner'},
];

export const SITE_TITLE = 'Nito Zenin';
export const HOME_TITLE = 'Nito Zenin · Trip planner and Route lab guide';
export const FOOTER_SENTENCE = 'Bus speeds from public feeds. Every number is tagged measured, simulated, assumed, unproven or not built.';

export type PageRef = {slug: string; title: string};
export type NavGroup = {name: string; pages: PageRef[]};
