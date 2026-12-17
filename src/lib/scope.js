/* Кто какие сделки видит.

   Менеджер работает только со своими клиентами — чужие сделки ему не
   видны нигде: ни на доске, ни в счётчиках, ни в архиве. Так было в v1.
   Руководитель и админ видят всё, иначе не смогут оценивать работу
   менеджеров. Оператор видит только те заявки, которые завёл сам. */

export function visibleDeals(deals, user) {
  if (!user) return [];
  switch (user.role) {
    case 'manager':
      return deals.filter((d) => d.manager === user.id);
    case 'operator':
      return deals.filter((d) => d.createdBy === user.id);
    default:
      return deals;
  }
}

/** Видна ли конкретная сделка — для проверки прав на действие */
export const canSee = (deal, user) =>
  Boolean(deal) && visibleDeals([deal], user).length === 1;
