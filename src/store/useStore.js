import { useSyncExternalStore } from 'react';
import { store } from './store.js';

/* Возвращает всё состояние целиком.

   Селекторы намеренно не поддерживаются: useSyncExternalStore сравнивает
   снимки по ссылке, и селектор, создающий новый объект на каждом вызове,
   уводит React в бесконечный цикл. Производные значения считаются в
   компонентах через useMemo. */
export function useStore() {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export { store };
