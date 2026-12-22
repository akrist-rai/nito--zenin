import {readFile, stat} from 'node:fs/promises';

/** A file that is re-read only when its mtime or size changes. */
export function cachedFile<T>(file: string, parse: (text: string) => T): () => Promise<T> {
  let stamp = '';
  let value: T;
  return async () => {
    const s = await stat(file);
    const key = `${s.mtimeMs}:${s.size}`;
    if (key !== stamp) {
      value = parse(await readFile(file, 'utf8'));
      stamp = key;
    }
    return value;
  };
}

/** The JSON snapshot written by `python -m india.status_snapshot` (nito-zenin/content/data/data-status.json). */
export const statusReader = (file: string) => cachedFile<unknown>(file, (text) => JSON.parse(text));
