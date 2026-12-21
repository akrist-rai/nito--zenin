// The old Route lab address. Written as lab.html (like 404.html) so a static host that still serves that path
// answers with a meta refresh to /lab/; the Koa server answers the same path with a 301 before it gets here.
export const trailingSlash = 'never';
