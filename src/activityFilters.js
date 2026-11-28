import { activities, categories } from './activities.js';
import { ageGroups, isAllAges, matchesAge } from './ageFilters.js';
import { fitsParentalLeave } from './parentalLeave.js';
import { activityViews, matchesView } from './participation.js';

export const activityFilterKeys = ['tilbud', 'kategori', 'sted', 'favoritter', 'permisjon', 'alder'];

const defaultView = 'all';
const defaultCategory = 'Alle aktiviteter';
const defaultPlace = 'Alle steder';
const municipalities = new Set(activities.map(activity => activity.municipality));

export function readActivityFilters(params) {
  const view = params.get('tilbud');
  const category = params.get('kategori');
  const municipality = params.get('sted');
  const selectedAges = new Set(params.getAll('alder'));
  if (selectedAges.has('toddler')) {
    selectedAges.add('age-1');
    selectedAges.add('age-2');
  }
  return {
    view: activityViews.some(item => item.value === view) ? view : defaultView,
    category: categories.includes(category) ? category : defaultCategory,
    municipality: municipalities.has(municipality) ? municipality : defaultPlace,
    onlySaved: params.get('favoritter') === '1',
    parentalLeaveOnly: params.get('permisjon') === '1',
    selectedAges: ageGroups.filter(group => group.value !== 'all' && selectedAges.has(group.value)).map(group => group.value),
  };
}

export function activityFilterParams(filters) {
  const params = new URLSearchParams();
  if (filters.view !== defaultView) params.set('tilbud', filters.view);
  if (filters.category !== defaultCategory) params.set('kategori', filters.category);
  if (filters.municipality !== defaultPlace) params.set('sted', filters.municipality);
  if (filters.onlySaved) params.set('favoritter', '1');
  if (filters.parentalLeaveOnly) params.set('permisjon', '1');
  for (const group of ageGroups) {
    if (group.value !== 'all' && filters.selectedAges.includes(group.value)) params.append('alder', group.value);
  }
  return params;
}

export function activityPath(id, params) {
  const query = params?.toString();
  return `/aktiviteter/${id}/${query ? `?${query}` : ''}`;
}

export function getActivityResults(filters, favorites) {
  const { view, category, municipality, onlySaved, parentalLeaveOnly, selectedAges } = filters;
  const selectedAgeGroups = ageGroups.filter(group => selectedAges.includes(group.value));
  const filtered = activities.filter(activity =>
    (municipality === defaultPlace || activity.municipality === municipality) &&
    (category === defaultCategory || activity.category === category) &&
    (!onlySaved || favorites.has(activity.id)) &&
    (!parentalLeaveOnly || fitsParentalLeave(activity)),
  );
  const ageMatches = selectedAgeGroups.length === 0 ? filtered : filtered
    .filter(activity => selectedAgeGroups.some(group => matchesAge(activity, group)))
    .sort((a, b) => Number(isAllAges(a)) - Number(isAllAges(b)));
  const matches = ageMatches.filter(activity => matchesView(activity, view));
  const unknownAge = selectedAgeGroups.length === 0 ? [] :
    filtered.filter(activity => !activity.ageRange && matchesView(activity, view));
  return { matches, unknownAge, otherViewCount: ageMatches.length - matches.length };
}
