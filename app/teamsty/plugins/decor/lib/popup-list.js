// Quais decorações aparecem numa seção do popup antes de clicar em "Ver todas".
(function (root) {
  'use strict';

  /**
   * @returns {{ shown: object[], hidden: number }}
   * - Até `limit` itens (com um botão "Ver todas" ocupando a célula seguinte da grade).
   * - Esconder um único item não compensa um botão: aí mostra todos.
   * - A decoração atual (`current`) sempre fica visível, no lugar do último item.
   */
  function visibleItems(items, { limit, expanded = false, current = null }) {
    if (expanded || items.length <= limit + 1) return { shown: items, hidden: 0 };
    const shown = items.slice(0, limit);
    if (current && !shown.some((d) => d.id === current)) {
      const selected = items.find((d) => d.id === current);
      if (selected) shown[limit - 1] = selected;
    }
    return { shown, hidden: items.length - limit };
  }

  const api = { visibleItems };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorPopupList = api;
})(globalThis);
