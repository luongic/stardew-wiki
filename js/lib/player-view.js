// ==========================================================================
// VIEW ONE CO-OP PLAYER'S PROGRESS (Recipes, Quests)
// The ticks of those tabs are shared by the whole farm (and the co-op room).
// After a save import each farmer's own recipes and quests are kept too, so a
// tab can show one player's progress instead: read-only, straight from the
// save. -1 means the shared ticks.
// ==========================================================================

import { loadJSON, saveJSON, KEYS } from './storage.js';
import { ico } from './icons.js';
import { t } from './i18n.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = loadJSON(KEYS.playerView, {});

export const savePlayers = () => loadJSON(KEYS.playerProgress, null)?.players || [];

export function viewIndex(tab) {
  const i = view[tab] ?? -1;
  return i >= 0 && i < savePlayers().length ? i : -1;
}

export function setViewIndex(tab, i) {
  view[tab] = Number.isInteger(i) ? i : -1;
  saveJSON(KEYS.playerView, view);
}

// The done set the tab shows: one player's from the save, or null for the shared ticks
export function viewedDone(tab, domain) {
  const i = viewIndex(tab);
  return i < 0 ? null : new Set(savePlayers()[i]?.[domain] || []);
}

// Chip row: shared ticks, then each farmer with their count. Nothing for a single player.
export function playerChips(tab, domain, ids, sharedDone) {
  const players = savePlayers();
  if (players.length < 2) return '';
  const cur = viewIndex(tab);
  const count = set => ids.filter(id => set.has(id)).length;
  const chip = (i, label, n) => `<button class="chip ${cur === i ? 'is-active' : ''}" type="button" data-action="player-view" data-tab="${tab}" data-index="${i}">${label} <span class="muted">${n}/${ids.length}</span></button>`;
  return `
    <div class="journal-players player-view">
      ${ico('members')}
      ${chip(-1, t('Đánh dấu chung'), count(sharedDone))}
      ${players.map((p, i) => chip(i, `<span data-no-i18n>${esc(p.name)}</span>`, count(new Set(p[domain] || [])))).join('')}
    </div>
    ${cur >= 0 ? `<p class="callout callout--tip player-view__note">${ico('save')} ${t('Đang xem theo file save của')} <strong data-no-i18n>${esc(players[cur].name)}</strong>. ${t('Chọn "Đánh dấu chung" để tự đánh dấu.')}</p>` : ''}`;
}

export const playerViewActions = {
  'player-view': (app, el) => { setViewIndex(el.dataset.tab, Number(el.dataset.index)); app.sfx?.play('click'); app.render(); }
};
