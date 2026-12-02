import { hasTerm, prepareText, searchTerms } from './search.mjs';

const origin = new URL('https://sosnine03.github.io/tica-library/');
const pageSize = 12;
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const plural = new Intl.PluralRules('ru-RU');
const documentForms = { one: 'документ', few: 'документа', many: 'документов', other: 'документа' };

const form = document.querySelector('.search-form');
const input = document.querySelector('#search');
const clear = document.querySelector('.clear-search');
const filters = document.querySelector('#filters');
const results = document.querySelector('.results');
const count = document.querySelector('#count');
const notice = document.querySelector('#notice');
const cards = document.querySelector('#cards');
const empty = document.querySelector('#empty');
const more = document.querySelector('#more');
const template = document.querySelector('#card');

let activeCategory = 'all';
let documents = [];
let categoryById;
let selectedDocuments = [];
let shown = 0;
let request = 0;
let timer;
let worker;

function setNotice(message = '') {
  notice.textContent = message;
  notice.hidden = !message;
}

function formatSize(bytes) {
  const size = bytes / 1024;
  return size >= 1024 ? `${number.format(size / 1024)} МБ` : `${number.format(size)} КБ`;
}

function makeCard({ doc, page }) {
  const card = template.content.firstElementChild.cloneNode(true);
  const title = card.querySelector('.card-title');
  title.textContent = doc.title;
  card.querySelector('.card-category').textContent = categoryById.get(activeCategory === 'all' ? doc.categories[0] : activeCategory).label;
  card.querySelector('.card-meta').textContent = `${doc.pages} стр. · ${formatSize(doc.size)}`;

  const link = card.querySelector('.card-link');
  link.setAttribute('aria-label', `Открыть PDF «${doc.title}» в новой вкладке`);
  if (page) {
    const match = card.querySelector('.card-match');
    match.textContent = `Совпадение на стр. ${page}`;
    match.hidden = false;
    const viewer = new URL('viewer.html', origin);
    viewer.searchParams.set('path', doc.path);
    viewer.searchParams.set('page', page);
    link.href = viewer.href;
  } else {
    link.href = new URL('documents' + doc.path.split('/').map(encodeURIComponent).join('/'), origin).href;
  }

  return card;
}

function appendCards(moveFocus = false) {
  const newCards = selectedDocuments.slice(shown, shown + pageSize).map(makeCard);
  cards.append(...newCards);
  shown += newCards.length;
  more.hidden = shown >= selectedDocuments.length;
  if (moveFocus) newCards[0]?.querySelector('a').focus();
}

function updateCards(items, pending = false) {
  selectedDocuments = items;
  count.textContent = pending
    ? 'Ищем в тексте PDF…'
    : `${items.length} ${documentForms[plural.select(items.length)]}`;
  empty.hidden = pending || items.length > 0;
  shown = 0;
  cards.replaceChildren();
  appendCards();
}

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./search-worker.js', import.meta.url), { type: 'module' });
  worker.addEventListener('error', () => {
    worker.terminate();
    worker = undefined;
    if (count.textContent === 'Ищем в тексте PDF…') handleUnavailable();
  });
  return worker;
}

function handleUnavailable() {
  updateCards(selectedDocuments);
  setNotice('Поиск по тексту PDF временно недоступен. Поиск по названиям и разделам работает.');
}

function filterDocuments() {
  if (!categoryById) return;
  const currentRequest = ++request;
  clearTimeout(timer);
  setNotice();
  clear.hidden = !input.value;
  const terms = searchTerms(input.value);
  const eligible = documents.filter(doc => activeCategory === 'all' || doc.categories.includes(activeCategory));
  const matches = [];
  const candidates = [];

  for (const doc of eligible) {
    const titleHits = terms.filter(term => hasTerm(doc.names, term));
    const remaining = terms.filter(term => !hasTerm(doc.metadata, term) && !titleHits.includes(term));
    if (!remaining.length) matches.push({ doc, score: titleHits.length });
    else candidates.push([doc.id, remaining]);
  }
  matches.sort((a, b) => b.score - a.score);

  const fulltext = terms.join('').length >= 2 && candidates.length > 0;
  updateCards(matches, fulltext);
  if (!fulltext) return;

  timer = setTimeout(() => {
    try {
      const search = ensureWorker();
      search.onmessage = ({ data }) => {
        if (data.request !== request || data.request !== currentRequest) return;
        if (data.unavailable) {
          handleUnavailable();
          return;
        }
        const byId = new Map(eligible.map(doc => [doc.id, doc]));
        const foundInPdf = data.matches.map(([id, page]) => ({ doc: byId.get(id), page }));
        updateCards([...matches, ...foundInPdf]);
      };
      search.postMessage({ request: currentRequest, candidates });
    } catch {
      handleUnavailable();
    }
  }, 140);
}

function selectCategory(id) {
  activeCategory = id;
  for (const button of filters.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.category === id));
  }
  filterDocuments();
}

function clearSearch() {
  input.value = '';
  filterDocuments();
  input.focus();
}

async function start() {
  try {
    const response = await fetch('./catalog.json');
    if (!response.ok) throw new Error('Не удалось загрузить каталог');
    const catalog = await response.json();
    categoryById = new Map(catalog.categories.map(category => [category.id, category]));
    documents = catalog.documents.map(doc => ({
      ...doc,
      names: prepareText([doc.title, ...doc.aliases].join(' ')),
      metadata: prepareText(doc.categories.map(id => {
        const { label, aliases } = categoryById.get(id);
        return `${label} ${aliases}`;
      }).join(' ')),
    }));
    for (const { id, label } of [{ id: 'all', label: 'Все' }, ...catalog.categories]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.category = id;
      button.textContent = label;
      button.setAttribute('aria-pressed', String(id === activeCategory));
      filters.append(button);
    }
    filterDocuments();
  } catch {
    count.textContent = '';
    setNotice('Каталог не загрузился. Обновите страницу или откройте исходную библиотеку.');
  } finally {
    results.setAttribute('aria-busy', 'false');
  }
}

input.addEventListener('input', filterDocuments);
input.addEventListener('keydown', event => {
  if (event.key === 'Escape' && input.value) {
    event.preventDefault();
    clearSearch();
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  filterDocuments();
});
clear.addEventListener('click', clearSearch);
filters.addEventListener('click', event => {
  const button = event.target.closest('button[data-category]');
  if (button && button.dataset.category !== activeCategory) selectCategory(button.dataset.category);
});
document.querySelector('#reset').addEventListener('click', () => {
  input.value = '';
  selectCategory('all');
  input.focus();
});
more.addEventListener('click', () => appendCards(true));

start();
