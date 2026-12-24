// ==========================================================================
// FRIENDSHIP HEARTS FROM A SAVE FILE
// A row of hearts drawn with the game's own sprites (LooseSprites/Cursors,
// 211,428 full and 218,428 empty, 7x6 each). Perfection counts datable
// villagers as maxed at 8 hearts and everyone else at 10, so the slots past
// what Perfection needs (9-10 for a datable, 11-14 for a spouse) are purple.
// Co-op saves keep friendship per player: one row each.
// ==========================================================================

import { loadJSON, KEYS } from './storage.js';
import { DATABLE } from '../../data/journal-data.js';
import { t } from './i18n.js';

const SPRITE = {
  full: 'assets/hearts/heart-full.png',
  empty: 'assets/hearts/heart-empty.png',
  extra: 'assets/hearts/heart-purple.png',
  extraEmpty: 'assets/hearts/heart-purple-empty.png'
};
const STATUS = { Dating: 'Đang hẹn hò', Engaged: 'Đã đính hôn', Married: 'Đã kết hôn', Divorced: 'Đã ly hôn' };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The name the save keys friendship by
export const saveKey = npc => (npc.nameEn === 'Wizard (M. Rasmodius)' ? 'Wizard' : npc.nameEn === 'Mayor Lewis' ? 'Lewis' : npc.nameEn);

// Players of the last save read, each with their friendships; [] without a save.
// Every villager card asks (once a second while the schedule plays), so the
// journal is parsed again only when the stored text changes.
let cache = { raw: undefined, players: [] };
export function savePlayers() {
  let raw = null;
  try { raw = localStorage.getItem(KEYS.journal); } catch { /* storage blocked */ }
  if (raw === cache.raw) return cache.players;
  const d = raw === null ? null : loadJSON(KEYS.journal, null);
  const players = !d ? [] : d.players?.length ? d.players : [{ name: '', friends: d.friends || {} }];
  cache = { raw, players };
  return players;
}

// Villagers the game keeps friendship with (seen in any player's save)
const tracked = (players, key) => players.some(p => p.friends?.[key]);

// { hearts, slots, need, points, status } for one player's friendship (f may be missing: not met)
export function heartInfo(f, key) {
  const status = f?.status || 'Friendly';
  const slots = status === 'Married' ? 14 : 10;
  const need = DATABLE.includes(key) ? 8 : 10;
  const points = f?.points || 0;
  return { hearts: Math.min(slots, Math.floor(points / 250)), slots, need, points, status, met: !!f };
}

export function heartRow(info) {
  const cells = Array.from({ length: info.slots }, (_, i) => {
    const on = i < info.hearts;
    const src = i < info.need ? (on ? SPRITE.full : SPRITE.empty) : (on ? SPRITE.extra : SPRITE.extraEmpty);
    return `<img src="${src}" alt="" class="pixel-img heart-sprite${i >= info.need ? ' heart-sprite--extra' : ''}">`;
  }).join('');
  const tip = `${info.hearts}/${info.slots} ${t('tim')} (${info.points} ${t('điểm')}) · ${t('Hoàn Hảo cần')} ${info.need} ${t('tim')}`;
  return `<span class="heart-row" title="${esc(tip)}" aria-label="${esc(tip)}">${cells}</span>`;
}

// One line per player: name, hearts, count. '' when no save is loaded or the
// game keeps no friendship with this villager (Gunther, Marlon, Mr. Qi...)
export function npcHeartsHtml(npc, { compact = false } = {}) {
  const players = savePlayers();
  const key = saveKey(npc);
  if (!players.length || !tracked(players, key)) return '';
  const coop = players.length > 1;
  const rows = players.map(p => {
    const info = heartInfo(p.friends?.[key], key);
    const done = info.hearts >= info.need;
    return `
      <li class="npc-hearts__row${done ? ' is-done' : ''}">
        ${coop ? `<span class="npc-hearts__who" data-no-i18n>${esc(p.name || '?')}</span>` : ''}
        ${info.met ? `${heartRow(info)}
        <span class="npc-hearts__count">${Math.min(info.hearts, info.need)}/${info.need}${info.hearts > info.need ? `<small>+${info.hearts - info.need}</small>` : ''}</span>` : `<span class="muted">${t('Chưa gặp')}</span>`}
        ${STATUS[info.status] ? `<span class="tag ${info.status === 'Married' ? 'tag--green' : info.status === 'Divorced' ? 'tag--red' : 'tag--gold'}">${t(STATUS[info.status])}</span>` : ''}
      </li>`;
  }).join('');
  return `
    <div class="npc-hearts${compact ? ' npc-hearts--compact' : ''}">
      <div class="section-label section-label--red"><img src="${SPRITE.full}" alt="" class="pixel-img heart-sprite"> ${t(coop ? 'Tim tình bạn của từng người chơi' : 'Tim tình bạn')}:</div>
      <ul class="npc-hearts__list">${rows}</ul>
    </div>`;
}

// Legend for the purple hearts, shown above the villager cards when a save is loaded
export function heartsLegendHtml() {
  const players = savePlayers();
  if (!players.length) return '';
  const names = players.length > 1 ? ` <span data-no-i18n>(${players.map(p => esc(p.name)).join(', ')})</span>` : '';
  return `
    <img src="${SPRITE.full}" alt="" class="pixel-img heart-sprite"> ${t('Tim theo file save')}${names}.
    <img src="${SPRITE.extra}" alt="" class="pixel-img heart-sprite"> ${t('Tim tím: không bắt buộc cho Hoàn Hảo. Người có thể kết hôn chỉ cần 8 tim (tim 9-10, và 11-14 khi đã cưới, là tím); những người khác cần đủ 10 tim.')}`;
}
