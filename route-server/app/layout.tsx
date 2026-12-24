import type { ReactNode } from 'react';

// Next.js wants a page frame, even for a server that only answers questions.
export default ({ children }: { children: ReactNode }) => <html lang="en"><body>{children}</body></html>;
