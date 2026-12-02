export function normalize(value) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\u00ad\ufffe]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function compactModels(value) {
  return value.replace(/[a-z0-9]+(?:[./_–—-][a-z0-9]+)+/gi, match => match.replace(/[^a-z0-9]/gi, ''));
}

export function prepareText(value) {
  return { text: normalize(value), compact: normalize(compactModels(value)) };
}

export function searchTerms(value) {
  return [...new Set(normalize(value).split(' ').filter(Boolean))];
}

export function hasTerm({ text, compact }, term) {
  return text.includes(term) || compact.includes(term);
}
