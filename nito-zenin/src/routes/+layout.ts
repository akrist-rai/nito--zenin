// Everything is prerendered to static HTML. No page ships client code unless it opts in (the decision log does,
// for its filter buttons): the guide reads without JavaScript and the strict CSP never meets an inline script.
export const prerender = true;
export const csr = false;
export const trailingSlash = 'always';
