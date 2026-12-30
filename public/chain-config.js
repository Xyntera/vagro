/* The chain the page is on, as the server configured it.
   The server injects window.__CHAIN into the page from chain-config.js, the same profile it signs attestations with, so the
   browser cannot hold a chain id the server disagrees with. There is deliberately no fallback value: a page without the
   injection is a page that cannot know which chain it is on, and guessing X Layer is how the last bug was born. */
const cfg = typeof window !== 'undefined' ? window.__CHAIN : null;
if (!cfg || !cfg.chainId) throw new Error('chain config missing: the server injects window.__CHAIN into the page');
export const CHAIN = cfg;
