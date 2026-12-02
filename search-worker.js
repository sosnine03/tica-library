import { hasTerm, prepareText } from './search.mjs';

let index;
let latestRequest;

async function getIndex() {
  index ??= fetch('./search-index.json')
    .then(response => {
      if (!response.ok) throw new Error('Не удалось загрузить индекс поиска');
      return response.json();
    })
    .then(documents => documents.map(({ id, pages }) => ({
      id,
      pages: pages.map(({ page, text }) => ({ page, ...prepareText(text) })),
    })))
    .catch(error => {
      index = undefined;
      throw error;
    });
  return index;
}

self.onmessage = async ({ data: { request, candidates } }) => {
  latestRequest = request;
  try {
    const documents = await getIndex();
    if (request !== latestRequest) return;
    const pending = new Map(candidates);
    const matches = [];
    for (const { id, pages } of documents) {
      const terms = pending.get(id);
      if (!terms) continue;
      const match = pages.find(page => terms.every(term => hasTerm(page, term)));
      if (match) matches.push([id, match.page]);
    }
    self.postMessage({ request, matches });
  } catch {
    self.postMessage({ request, unavailable: true });
  }
};
