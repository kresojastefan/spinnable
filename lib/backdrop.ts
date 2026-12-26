/** Studio paper colours. Each model keeps the one its id lands on. */
const PAPERS = ["tangerine", "sky", "mint", "pink", "sun", "lilac"];

export const backdrop = (id: string) => `paper-${PAPERS[parseInt(id.slice(-6), 36) % PAPERS.length]}`;
