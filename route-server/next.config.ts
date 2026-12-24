import { join } from 'node:path';
import type { NextConfig } from 'next';

const root = join(import.meta.dirname, '..'); // the sharing rule is imported from the website app
export default { turbopack: { root }, outputFileTracingRoot: root, poweredByHeader: false } satisfies NextConfig;
