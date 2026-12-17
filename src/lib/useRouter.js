import { useEffect, useState, useCallback } from 'react';

/* Роутер на хеше вместо react-router.
   Причина: сборка в один HTML открывается по file://, где history API
   не работает, а хеш работает везде. Плюс проект держится без лишних
   зависимостей. */

export function useRouter(routes, fallback) {
  const read = useCallback(() => {
    const id = window.location.hash.replace(/^#\/?/, '');
    return routes.includes(id) ? id : fallback;
  }, [routes, fallback]);

  const [route, setRoute] = useState(read);

  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, [read]);

  const navigate = useCallback((id) => {
    if (window.location.hash.replace(/^#\/?/, '') === id) return;
    window.location.hash = `/${id}`;
  }, []);

  return [route, navigate];
}
