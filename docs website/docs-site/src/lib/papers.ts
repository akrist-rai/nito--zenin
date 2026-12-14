import catalog from './research-catalog.json';
export type Paper = {n: number; cluster: string; title: string; by: string; when: string; what: string; arxiv: string; review: string};
export const PAPERS: Paper[] = catalog;
export const CLUSTERS = [...new Set(PAPERS.map(p => p.cluster))];
