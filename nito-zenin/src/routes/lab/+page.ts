// The replay form and its fetch need client code (with the fallback replay in the browser); the page still reads
// without it: the explanation, both baselines and the temperature table are prerendered.
export const csr = true;
