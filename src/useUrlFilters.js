import { useEffect, useRef, useState } from 'react';
import { activityFilterKeys, activityFilterParams, readActivityFilters } from './activityFilters.js';

function readFilters() {
  return readActivityFilters(new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search));
}

function filterUrl(filters) {
  const url = new URL(window.location.href);
  for (const key of activityFilterKeys) url.searchParams.delete(key);
  for (const [key, value] of activityFilterParams(filters)) url.searchParams.append(key, value);
  return url.pathname + url.search + url.hash;
}

export default function useUrlFilters() {
  const [filters, setFilters] = useState(readFilters);
  const previous = useRef(filters);

  useEffect(() => {
    const target = filterUrl(filters);
    const current = window.location.pathname + window.location.search + window.location.hash;
    if (target !== current) {
      if (previous.current === filters) window.history.replaceState(window.history.state, '', target);
      else window.history.pushState(window.history.state, '', target);
    }
    previous.current = filters;
  }, [filters]);

  useEffect(() => {
    function restore() {
      const restored = readFilters();
      previous.current = restored;
      setFilters(restored);
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  function setFilter(key, value) {
    setFilters(previousFilters => ({
      ...previousFilters,
      [key]: typeof value === 'function' ? value(previousFilters[key]) : value,
    }));
  }
  return [filters, setFilter];
}
