import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeSeoPages } from './seo-pages.mjs';
import { activities } from '../src/activities.js';
import { fitsParentalLeave } from '../src/parentalLeave.js';
import { matchesView } from '../src/participation.js';
import { initActivityNavigation } from '../src/activity-detail.js';

let directory;
let paths;
const documentFor = async path => new DOMParser().parseFromString(await readFile(join(directory, path, 'index.html'), 'utf8'), 'text/html');

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'haugalandet-seo-test-'));
  paths = await writeSeoPages('https://example.no/', directory, () => '<svg aria-hidden="true"></svg>', '/assets/activity-rating.js');
});
afterAll(async () => { if (directory) await rm(directory, { recursive: true, force: true }); });

describe('forhåndsgenererte innholdssider', () => {
  it('gir hver aktivitet en side med korrekt canonical og synlig innhold', async () => {
    const descriptions = new Set();
    for (const activity of activities) {
      const path = `/aktiviteter/${activity.id}/`;
      expect(paths).toContain(path);
      const document = await documentFor(path);
      expect(document.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`https://example.no${path}`);
      expect(document.querySelector('h1').textContent).toBe(activity.title);
      expect(document.title).toContain(activity.title);
      expect(document.title.toLocaleLowerCase('nb-NO')).toContain(activity.municipality.toLocaleLowerCase('nb-NO'));
      const description = document.querySelector('meta[name="description"]').content;
      expect(description).toMatch(new RegExp(`^${activity.municipality} · `));
      expect(descriptions.has(description)).toBe(false);
      descriptions.add(description);
      expect(document.querySelector('.intro').textContent).toBe(activity.description);
      expect(document.querySelector('.detail > .action:last-child').getAttribute('href')).toBe(activity.url);
      expect([...document.querySelectorAll('.detail dt')].map(term => term.textContent)).not.toContain('Tilbud');
      if (activity.age) {
        const age = [...document.querySelectorAll('.detail dt')].find(term => term.textContent === 'Alder');
        expect(age?.nextElementSibling.textContent).toBe(activity.age);
      }
      expect(document.querySelector('.activity-back').getAttribute('href')).toBe('/?tilbud=all#aktiviteter');
      expect(document.querySelector('script[src="/src/activity-detail.js"]')).not.toBeNull();
      expect(document.querySelector('.activity-illustration svg').getAttribute('aria-hidden')).toBe('true');
      expect(document.querySelector('[data-activity-rating]').dataset.activityRating).toBe(activity.id);
      expect(document.querySelector('script[src="/assets/activity-rating.js"]')).not.toBeNull();
      expect(document.querySelector('script[src="/analytics-consent.js"]')).not.toBeNull();
      expect(document.querySelector('[data-analytics-settings]')).not.toBeNull();
    }
  });

  it('viser alle kurs og lar stedssiden åpne hele oversikten med valgt sted', async () => {
    const courses = await documentFor('/kurs/');
    expect(courses.querySelector('[data-activity-rating]')).toBeNull();
    const courseLinks = [...courses.querySelectorAll('.columns a')].map(link => link.getAttribute('href'));
    expect(courseLinks).toEqual(activities.filter(activity => matchesView(activity, 'courses')).map(activity => `/aktiviteter/${activity.id}/?tilbud=courses`));
    const karmoy = await documentFor('/steder/karmoy/');
    expect(karmoy.querySelector('h1').textContent).toBe('Aktiviteter for barn på Karmøy');
    const href = new URL(karmoy.querySelector('.filter-link').getAttribute('href'), 'https://example.no');
    expect(href.searchParams.get('tilbud')).toBe('all');
    expect(href.searchParams.get('sted')).toBe('Karmøy');
    expect(karmoy.querySelector('.columns a').getAttribute('href')).toMatch(/\?sted=Karm%C3%B8y$/);
    expect(karmoy.querySelector('.skip-link').getAttribute('href')).toBe('#innhold');
  });

  it('aktiverer overgang mellom aktivitetssider når brukeren tillater bevegelse', async () => {
    const activity = await documentFor('/aktiviteter/babysvomming/');
    const selector = 'head style[media="(prefers-reduced-motion: no-preference)"]';
    expect(activity.querySelector(selector)?.textContent).toContain('@view-transition { navigation: auto; }');
    expect((await documentFor('/kurs/')).querySelector(selector)).toBeNull();
  });

  it.each([
    ['padling-eivindsvatnet', 'Bestilling', 'Kreves'],
    ['bowling-lucky-bowl', 'Bestilling', 'Valgfri'],
    ['rush-trampolinepark', 'Bestilling', 'Sjekk med arrangøren'],
    ['babysvomming-karmoyhallen', 'Påmelding', 'Kreves'],
  ])('viser bestillingsinformasjon i praktisk informasjon for %s', async (id, label, value) => {
    const document = await documentFor(`/aktiviteter/${id}/`);
    const field = [...document.querySelectorAll('.detail dt')].find(term => term.textContent === label);
    expect(field?.nextElementSibling.textContent).toBe(value);
  });
  it('viser en tydelig sti og markerer riktig navigasjon på underliggende sider', async () => {
    const activity = await documentFor('/aktiviteter/babysvomming/');
    const trail = activity.querySelector('nav[aria-label="Du er her"]');
    expect([...trail.querySelectorAll('li')].map(item => item.textContent)).toEqual([
      'Alle aktiviteter', 'Steder', 'Haugesund', 'Babysvømming på Havnaberg',
    ]);
    expect(trail.querySelector('[aria-current="page"]').textContent).toBe('Babysvømming på Havnaberg');
    expect(trail.querySelector('a[href="/steder/haugesund/"]')).not.toBeNull();
    const breadcrumbs = JSON.parse(activity.querySelector('script[type="application/ld+json"]').textContent);
    expect(breadcrumbs['@type']).toBe('BreadcrumbList');
    expect(breadcrumbs.itemListElement.map(({ position, name, item }) => [position, name, item])).toEqual([
      [1, 'Alle aktiviteter', 'https://example.no/'],
      [2, 'Steder', 'https://example.no/steder/'],
      [3, 'Haugesund', 'https://example.no/steder/haugesund/'],
      [4, 'Babysvømming på Havnaberg', 'https://example.no/aktiviteter/babysvomming/'],
    ]);
    const places = await documentFor('/steder/karmoy/');
    expect(places.querySelector('.page-nav [aria-current]')).toBeNull();
    expect(activity.querySelector('.page-nav [aria-current]')).toBeNull();
    expect(activity.querySelector('.page-nav .is-current-section')).toBeNull();
    const placesIndex = await documentFor('/steder/');
    expect(placesIndex.querySelector('.page-nav [aria-current="page"]').textContent).toBe('Steder');
    const courses = await documentFor('/kurs/');
    expect(courses.querySelector('.page-nav a').getAttribute('href')).toBe('/?tilbud=all#aktiviteter');
    expect(courses.querySelector('.breadcrumbs a').getAttribute('href')).toBe('/?tilbud=all#aktiviteter');
    expect(courses.querySelector('.page-nav [aria-current="page"]').textContent).toBe('Kurs og påmelding');
  });

  it.each([
    ['Haugesund', 'haugesund', 'i'],
    ['Karmøy', 'karmoy', 'på'],
    ['Sveio', 'sveio', 'i'],
    ['Tysvær', 'tysvaer', 'i'],
    ['Vindafjord', 'vindafjord', 'i'],
  ])('lenker til en egen permisjonsoversikt for %s', async (place, slug, preposition) => {
    const placePath = `/steder/${slug}/`;
    const path = `${placePath}permisjon/`;
    const placeDocument = await documentFor(placePath);
    expect(placeDocument.querySelector(`main a[href="${path}"]`)).not.toBeNull();
    expect(paths).toContain(path);

    const document = await documentFor(path);
    expect(document.querySelector('h1').textContent).toBe(`I permisjon ${preposition} ${place} – aktiviteter med baby`);
    expect(document.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`https://example.no${path}`);
    const links = [...document.querySelectorAll('main section .columns a')];
    const expected = activities.filter(activity => activity.municipality === place && fitsParentalLeave(activity));
    if (place === 'Vindafjord') {
      expect(expected).toHaveLength(0);
      expect(document.querySelector('main section').textContent).toContain('Ingen permisjonsaktiviteter');
    } else {
      expect(expected.length).toBeGreaterThan(0);
    }
    expect(links.map(link => link.getAttribute('href'))).toEqual(expected.map(activity => `/aktiviteter/${activity.id}/?sted=${encodeURIComponent(place)}&permisjon=1`));
    const filterUrl = new URL(document.querySelector('.filter-link').getAttribute('href'), 'https://example.no');
    expect(filterUrl.searchParams.get('sted')).toBe(place);
    expect(filterUrl.searchParams.get('permisjon')).toBe('1');
  });

  it('blar i den filtrerte listen og beholder filtervalgene på neste side og tilbake', async () => {
    const firstPath = '/aktiviteter/babysang-norheim/';
    const lastPath = '/aktiviteter/babysang-akra/';
    const filters = new URLSearchParams({
      tilbud: 'courses', kategori: 'Sang & musikk', sted: 'Karmøy', favoritter: '1', permisjon: '1',
    });
    filters.append('alder', 'baby');
    filters.append('alder', 'age-1');
    const favorites = new Set(['babysang-norheim', 'babysang-akra', 'sang']);
    const oldUrl = window.location.href;
    try {
      window.history.replaceState(null, '', `${firstPath}?${filters}`);
      const first = await documentFor(firstPath);
      expect(first.querySelectorAll('.activity-pagination[hidden][data-pagination-pending]')).toHaveLength(2);
      const update = initActivityNavigation(first, '');
      update(favorites);
      expect(first.querySelectorAll('.activity-pagination:not([hidden]):not([data-pagination-pending])')).toHaveLength(2);
      expect(first.querySelector('[data-activity-previous]').hidden).toBe(true);
      const nextLinks = [...first.querySelectorAll('[data-activity-next]')];
      expect(nextLinks.map(link => link.getAttribute('href'))).toEqual(Array(2).fill(`${lastPath}?${filters}`));
      expect(nextLinks.every(link => !link.hidden)).toBe(true);
      expect(first.querySelector('.activity-back').getAttribute('href')).toBe(`/?${filters}#aktiviteter`);
      expect(first.querySelector('[data-activity-position]').textContent).toBe('1 av 2 treff');
      expect(first.querySelector('.activity-pagination').textContent).not.toContain('Se alle aktiviteter');
      expect(nextLinks.every(link => link.querySelector('svg[aria-hidden="true"]'))).toBe(true);

      favorites.delete('babysang-norheim');
      update(favorites);
      expect(nextLinks[0].getAttribute('href')).toBe(`${lastPath}?${filters}`);

      window.history.replaceState(null, '', nextLinks[0].getAttribute('href'));
      const last = await documentFor(lastPath);
      const updateLast = initActivityNavigation(last, '');
      updateLast(new Set([...favorites, 'babysang-norheim']));
      const restart = last.querySelector('[data-activity-next]');
      expect(restart.textContent).toBe('Til første');
      expect(restart.getAttribute('aria-label')).toBe('Til første aktivitet: Babysang i Norheim kirke');
      expect(restart.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
      expect(restart.getAttribute('href')).toBe(`${firstPath}?${filters}`);
      expect(last.querySelector('[data-activity-previous]').hidden).toBe(true);
      updateLast(favorites);
      expect(restart.hidden).toBe(true);
      expect(last.querySelector('[data-activity-position]').textContent).toBe('1 av 1 treff');
      expect(last.querySelector('.activity-back').getAttribute('href')).toBe(`/?${filters}#aktiviteter`);
      expect(last.querySelector('.share-activity').dataset.sharePath).toBe(lastPath);
    } finally {
      window.history.replaceState(null, '', oldUrl);
    }
  });

  it('lar brukeren nå alle aktivitetene når blaingen starter nest sist', async () => {
    const order = activities.map(activity => `/aktiviteter/${activity.id}/`);
    const oldUrl = window.location.href;
    const visited = [];
    let path = order.at(-2);
    try {
      for (let index = 0; index < order.length; index += 1) {
        visited.push(path);
        window.history.replaceState(null, '', path);
        const page = await documentFor(path);
        initActivityNavigation(page, '')(new Set());
        const next = page.querySelector('[data-activity-next]');
        expect(next.hidden).toBe(false);
        if (path === order.at(-1)) {
          expect(next.textContent).toBe('Til første');
          expect(page.querySelector('[data-activity-position]').textContent).toBe(`${order.length} av ${order.length}`);
        }
        path = next.getAttribute('href');
      }
      expect(visited).toEqual([...order.slice(-2), ...order.slice(0, -2)]);
      expect(path).toBe(visited[0]);
    } finally {
      window.history.replaceState(null, '', oldUrl);
    }
  });

  it('deler hovednavigasjon og utelater personvernlenken på selve personvernsiden', async () => {
    const privacy = new DOMParser().parseFromString(await readFile('public/personvern/index.html', 'utf8'), 'text/html');
    const activity = await documentFor('/aktiviteter/babysvomming/');
    const links = (doc, selector) => [...doc.querySelectorAll(selector)].map(a => [a.textContent.trim(), a.getAttribute('href')]);
    expect(links(privacy, '.page-nav a')).toEqual(links(activity, '.page-nav a'));
    expect(privacy.querySelector('.site-footer a[href="/personvern"]')).toBeNull();
    expect(activity.querySelector('.site-footer a[href="/personvern"]')).not.toBeNull();
    for (const page of [privacy, activity]) {
      expect(page.querySelector('.site-name img').getAttribute('src')).toBe('/logo.svg');
    }
    expect(privacy.querySelector('.activity-back').getAttribute('href')).toBe('/?tilbud=all#aktiviteter');
    expect(privacy.querySelector('.site-footer img')).toBeNull();
    expect(privacy.querySelector('script[src="/analytics-consent.js"]')).not.toBeNull();
    expect(privacy.querySelector('[data-analytics-settings]')).not.toBeNull();
  });

  it('bruker samme nettleserikoner på forsiden, personvernsiden og innholdssidene', async () => {
    const parseFile = async path => new DOMParser().parseFromString(await readFile(path, 'utf8'), 'text/html');
    const pages = [
      await parseFile('index.html'), await parseFile('public/personvern/index.html'),
      await documentFor('/aktiviteter/babysvomming/'), await documentFor('/kurs/'),
    ];
    const expected = [
      '/favicon.ico?v=4', '/favicon-kysttur.png?v=4', '/favicon-kysttur.svg?v=4', '/apple-touch-icon.png?v=4',
    ];
    for (const page of pages) {
      const icons = page.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]');
      expect([...icons].map(icon => icon.getAttribute('href'))).toEqual(expected);
    }
  });

  it('har egne landemerker for navigasjon, hovedinnhold og footer', async () => {
    const privacy = new DOMParser().parseFromString(await readFile('public/personvern/index.html', 'utf8'), 'text/html');
    const pages = [privacy, await documentFor('/aktiviteter/babysvomming/'), await documentFor('/kurs/'), await documentFor('/steder/'), await documentFor('/steder/karmoy/')];
    for (const document of pages) {
      const shell = document.querySelector('.site-shell');
      expect(shell.querySelector(':scope > header.site-header')).not.toBeNull();
      expect(shell.querySelector(':scope > main#innhold').getAttribute('tabindex')).toBe('-1');
      expect(shell.querySelector(':scope > footer.site-footer')).not.toBeNull();
      expect(document.querySelector('.skip-link').getAttribute('href')).toBe('#innhold');
    }
  });

});
