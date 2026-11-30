import { activityFilterKeys, activityFilterParams, activityPath, getActivityResults, readActivityFilters } from './activityFilters.js';

export function initActivityFavorite(root = document, onChange = () => {}) {
  const button = root.querySelector('[data-favorite-id]');
  if (!button) return;
  const storageKey = 'permliv-favorites';
  const id = button.dataset.favoriteId;
  let favorites = new Set();

  function updateButton() {
    button.setAttribute('aria-pressed', String(favorites.has(id)));
    onChange(favorites);
  }

  function syncFavorites() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
      favorites = new Set(Array.isArray(stored) ? stored.filter(value => typeof value === 'string') : []);
    } catch {
      // Keep the in-memory selection if storage is unavailable.
    }
    updateButton();
  }

  syncFavorites();
  button.hidden = false;
  button.addEventListener('click', () => {
    syncFavorites();
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...favorites]));
    } catch {
      // The button still works for this visit.
    }
    updateButton();
  });
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) syncFavorites();
  });
  window.addEventListener('pageshow', syncFavorites);
}

export function initShareActivity(root = document) {
  const container = root.querySelector('.share-activity');
  if (!container) return;
  const button = container.querySelector('[aria-controls]');
  const panel = container.querySelector('.share-activity-panel');
  const input = panel.querySelector('input');
  const copy = panel.querySelector('button');
  const check = panel.querySelector('.share-activity-check');
  const notice = panel.querySelector('[role="status"]');
  const url = new URL(container.dataset.sharePath, window.location.origin).href;
  input.value = url;
  button.hidden = false;
  function setPanelOpen(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    check.hidden = true;
    notice.textContent = '';
  }
  button.addEventListener('click', () => setPanelOpen(panel.hidden));
  container.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || panel.hidden) return;
    event.preventDefault();
    setPanelOpen(false);
    button.focus();
  });
  copy.addEventListener('click', async () => {
    check.hidden = true;
    notice.textContent = '';
    try {
      await navigator.clipboard.writeText(url);
      if (panel.hidden) return;
      check.hidden = false;
      notice.textContent = 'Lenken er kopiert.';
    } catch {
      if (panel.hidden) return;
      notice.textContent = 'Kopier den markerte lenken manuelt.';
      input.focus();
      input.select();
    }
  });
}

function navigationFilters(referrer) {
  let params = new URLSearchParams(window.location.search);
  if (referrer && !activityFilterKeys.some(key => params.has(key))) {
    // Older overview links did not include their filters in the destination URL.
    try {
      const previous = new URL(referrer);
      if (previous.origin === window.location.origin && previous.pathname === '/') params = previous.searchParams;
    } catch {
      // A missing or invalid referrer leaves the current URL as the source.
    }
  }
  return readActivityFilters(params);
}

export function initActivityNavigation(root = document, referrer = document.referrer) {
  const filters = navigationFilters(referrer);
  const params = activityFilterParams(filters);
  const isFiltered = params.size > 0;
  const back = root.querySelector('.activity-back');
  if (back && isFiltered) back.href = `/?${params}#aktiviteter`;

  const id = root.querySelector('[data-activity-id]')?.dataset.activityId;
  const pagination = root.querySelectorAll('.activity-pagination');
  return favorites => {
    if (!id) return;
    // Keep the current activity as a position in the list if it is unsaved.
    const candidates = filters.onlySaved ? new Set([...favorites, id]) : favorites;
    const { matches, unknownAge } = getActivityResults(filters, candidates);
    const list = [...matches, ...unknownAge];
    const index = list.findIndex(activity => activity.id === id);
    const atEnd = index === list.length - 1;
    const previous = index > 0 ? list[index - 1] : undefined;
    const next = index >= 0 && list.length > 1 ? list[atEnd ? 0 : index + 1] : undefined;

    for (const nav of pagination) {
      nav.removeAttribute('data-pagination-pending');
      nav.hidden = index < 0;
      if (nav.hidden) continue;
      nav.querySelector('[data-activity-position]').textContent =
        `${index + 1} av ${list.length}${isFiltered ? ' treff' : ''}`;
      const nextLink = nav.querySelector('[data-activity-next]');
      nextLink.querySelector('span').textContent = atEnd ? 'Til første' : 'Neste';
      const previousLink = nav.querySelector('[data-activity-previous]');
      for (const [link, activity, label] of [
        [previousLink, previous === next ? undefined : previous, 'Forrige aktivitet'],
        [nextLink, next, atEnd ? 'Til første aktivitet' : 'Neste aktivitet'],
      ]) {
        link.hidden = !activity;
        if (activity) {
          link.href = activityPath(activity.id, params);
          link.setAttribute('aria-label', `${label}: ${activity.title}`);
        } else {
          link.removeAttribute('href');
          link.removeAttribute('aria-label');
        }
      }
    }
  };
}

if (typeof document !== 'undefined') {
  initShareActivity();
  initActivityFavorite(document, initActivityNavigation());
}
