// ==========================================================================
// PROGRESS FROM A SAVE FILE
// Reads the main player's progress from a Stardew Valley save and maps it
// onto this site's checklists:
//   recipes  - dishes cooked, items crafted, buildings built, house and tool
//              upgrades, forged weapons owned
//   bundles  - Community Center slots turned in (rooms already completed
//              count as fully done)
//   museum   - pieces donated to Gunther
//   quests   - guessed from flags (see QUEST_RULES), since a save keeps only
//              the quests still open
// It also lists the fish never caught, for the Master Angler goal.
// Everything is matched by English name; the game's numeric item ids are
// turned into names with data/item-ids.js.
// ==========================================================================

import { parseSave, kids, kid, text, xsiType, cleanId, location } from './farm-save.js';
import { OBJECT_NAMES } from '../../data/item-ids.js';
import { RECIPES_DATA } from '../../data/recipes-data.js';
import { CC_ROOMS } from '../../data/bundles-data.js';
import { MUSEUM_ITEMS } from '../../data/museum-data.js';
import { ITEMS_DATA } from '../../data/items-data.js';
import { trinketNameEn } from './trinket-name.js';

// "Large Egg (White)", "Cookies", "Wild Horseradish" -> comparable keys
const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
const nameOf = id => OBJECT_NAMES[cleanId(id)] || '';
const DOLLS = { 126: 'Strange Doll (green)', 127: 'Strange Doll (yellow)' };
const ALIASES = { cookie: 'cookies', cranberries: 'cranberries' };
const same = (a, b) => { const x = norm(a), y = norm(b); return x === y || ALIASES[x] === y || ALIASES[y] === x || x + 's' === y || y + 's' === x; };

// <item><key><string>K</string></key><value><int>V</int></value></item> -> [[K, V]]
const dict = el => kids(el, 'item').map(i => [kid(i, 'key')?.textContent.trim(), kid(i, 'value')]);

const ROOM_MAIL = { crafts_room: 'ccCraftsRoom', pantry: 'ccPantry', fish_tank: 'ccFishTank', boiler_room: 'ccBoilerRoom', bulletin_board: 'ccBulletin', vault: 'ccVault' };
const TOOL_LEVELS = ['', 'Copper Tool Upgrades', 'Steel Tool Upgrades', 'Gold Tool Upgrades', 'Iridium Tool Upgrades'];
// A bigger building means the smaller one was built first
const BUILT_BEFORE = { 'Big Coop': ['Coop'], 'Deluxe Coop': ['Coop', 'Big Coop'], 'Big Barn': ['Barn'], 'Deluxe Barn': ['Barn', 'Big Barn'], 'Big Shed': ['Shed'] };

// A save only lists the quests still in the journal, so each of this site's
// quests is matched to what finishing it leaves behind: a mail/world flag, an
// event seen, a completed special order, the deepest mine floor... A quest
// that came by letter (or is given at the start) and has left the journal was
// done. Numbers are the game's quest ids (Data/Quests). Solid Gold Lewis and
// the secret statues leave no trace, so they stay manual.
//   s: { open(id), flag(name), event(id), order(key), deepest, done(siteId) }
const QUEST_RULES = {
  introductions: s => !s.open(9),
  how_to_win_friends: s => s.done('introductions') && !s.open(25),
  getting_started: s => !s.open(6) && !s.open(132),
  raising_animals: s => !s.open(7) && !s.open(133) && (s.built.has('Coop') || s.done('getting_started')),
  explore_the_mines: s => s.deepest >= 5,
  deeper_in_the_mines: s => s.deepest >= 40,
  to_the_bottom: s => s.deepest >= 120,
  robins_lost_axe: s => s.flag('spring_11_1') && !s.open(100),
  jodis_request: s => s.flag('spring_19_1') && !s.open(101),
  mayors_shorts: s => s.flag('summer_3_1') && !s.open(102),
  pam_is_thirsty: s => s.flag('summer_14_1') && !s.open(103),
  blackberry_basket: s => s.flag('fall_8_1') && !s.open(107),
  a_winter_mystery: s => s.flag('HasMagnifyingGlass'),
  fish_casserole: s => s.event('94') || s.event('95'),
  goblin_problem: s => s.flag('HasMagicInk') || s.flag('hasPickedUpMagicInk'),
  dark_talisman: s => (s.flag('HasDarkTalisman') || s.done('goblin_problem')) && !s.open(28),
  the_mysterious_qi: s => s.flag('HasClubCard'),
  qis_challenge: s => s.deepest >= 145 || (s.flag('skullCave') && !s.open(20)),
  cryptic_note_100: s => s.deepest >= 220,
  special_charm_luck: s => s.flag('HasSpecialCharm'),
  bears_knowledge: s => s.event('2120303'),
  pirates_wife: s => s.flag('birdieQuestFinished') || s.flag('gotBirdieReward'),
  mermaid_flute_puzzle: s => s.flag('gotPearl') || s.island('IslandSouthEast', 'mermaidPuzzleFinished'),
  gem_birds_shrine: s => s.island('IslandShrine', 'puzzleFinished'),
  community_cleanup: s => s.order('Linus'),
  prismatic_jelly: s => s.order('Wizard2'),
  ectoplasm: s => s.order('Wizard'),
  the_strong_stuff: s => s.order('Pam'),
  qis_crop: s => s.order('QiChallenge2'),
  danger_in_the_mines: s => s.order('QiChallenge9'),
  raccoon_family_tree: s => s.flag('raccoonMovedIn') || s.raccoonsFed > 0,
  mastery_cave_pillars: s => [0, 1, 2, 3, 4].every(n => s.stat(`mastery_${n}`) > 0)
};

// Before 1.6 these were booleans on the player instead of mail flags
const OLD_FLAG_FIELDS = { HasMagnifyingGlass: 'hasMagnifyingGlass', HasDarkTalisman: 'hasDarkTalisman', HasMagicInk: 'hasMagicInk', HasClubCard: 'hasClubCard', HasSpecialCharm: 'hasSpecialCharm' };

function readQuests(root, player, mail, built) {
  // Quests still to do. A finished quest can stay in the journal until the next
  // morning (completed / destroy = true), so it does not count as open.
  const open = new Set(kids(kid(player, 'questLog'), 'Quest')
    .filter(q => text(q, 'completed') !== 'true' && text(q, 'destroy') !== 'true')
    .map(q => Number(text(q, 'id'))));
  const flags = new Set([...mail, ...kids(kid(root, 'worldStateIDs'), 'string').map(s => s.textContent.trim())]);
  for (const [flag, field] of Object.entries(OLD_FLAG_FIELDS)) if (text(player, field) === 'true') flags.add(flag);
  // <string> since 1.6, <int> before
  const events = new Set([...(kid(player, 'eventsSeen')?.children || [])].map(e => e.textContent.trim()));
  const orders = new Set(kids(kid(root, 'completedSpecialOrders'), 'string').map(s => s.textContent.trim()));
  const stats = new Map(dict(kid(kid(player, 'stats'), 'Values')).map(([k, v]) => [k, Number(v?.textContent) || 0]));
  const done = new Set();
  const s = {
    built,
    open: id => open.has(id),
    flag: f => flags.has(f),
    event: id => events.has(id),
    order: key => orders.has(key),
    stat: key => stats.get(key) || 0,
    island: (type, field) => text(location(root, type), field) === 'true',
    deepest: Number(text(player, 'deepestMineLevel')) || 0,
    raccoonsFed: Number(text(root, 'timesFedRaccoons')) || 0,
    done: id => done.has(id)
  };
  // In order, so rules can lean on quests checked before them
  for (const [id, rule] of Object.entries(QUEST_RULES)) if (rule(s)) done.add(id);
  return [...done];
}


// ---------- Player profiles: skills, professions, mastery, a few totals ----------
const SKILL_FIELDS = ['farmingLevel', 'fishingLevel', 'foragingLevel', 'miningLevel', 'combatLevel'];

// The trinket slot (1.6, opened by Combat Mastery)
// 1.6 saves keep the worn trinket as a single <trinketItem>; a list form is read too
const trinketList = el => [...(el?.children || [])].filter(c => /^trinket/i.test(c.localName) && c.getAttribute('xsi:nil') !== 'true')
  .flatMap(c => (kid(c, 'name') ? [c] : [...c.children]));
// What the player is wearing: { slot: { name (English), id } }; a Combined Ring lists both rings
function readWear(el) {
  const piece = e => e && e.getAttribute('xsi:nil') !== 'true' && text(e, 'name') ? { name: text(e, 'name'), id: cleanId(text(e, 'itemId')) } : null;
  const ring = e => {
    const r = piece(e);
    if (r) r.parts = kids(kid(e, 'combinedRings'), 'Ring').map(piece).filter(Boolean);
    return r;
  };
  return { hat: piece(kid(el, 'hat')), shirt: piece(kid(el, 'shirtItem')), pants: piece(kid(el, 'pantsItem')), boots: piece(kid(el, 'boots')),
    leftRing: ring(kid(el, 'leftRing')), rightRing: ring(kid(el, 'rightRing')),
    // Trinket slot (1.6, opened by Combat Mastery)
    trinkets: trinketList(el).map(e => {
      const x = piece(e);
      return x && { ...x, name: trinketNameEn(x.name), stats: kids(kid(e, 'descriptionSubstitutionTemplates'), 'string').map(v => v.textContent.trim()).filter(v => /^[\d.]+$/.test(v)) };
    }).filter(Boolean) };
}

function readPlayer(el, root) {
  const xp = kids(kid(el, 'experiencePoints'), 'int').map(i => Number(i.textContent) || 0);
  const stats = new Map(dict(kid(kid(el, 'stats'), 'Values')).map(([k, v]) => [k, Number(v?.textContent) || 0]));
  return {
    name: text(el, 'name'),
    skills: SKILL_FIELDS.map((f, i) => ({ level: Number(text(el, f)) || 0, xp: xp[i] || 0 })),
    professions: kids(kid(el, 'professions'), 'int').map(i => Number(i.textContent)),
    masteryXp: stats.get('MasteryExp') || 0,
    masteryClaimed: [0, 1, 2, 3, 4].filter(n => (stats.get(`mastery_${n}`) || 0) > 0),
    money: Number(text(el, 'money')) || 0,
    earned: Number(text(el, 'totalMoneyEarned')) || 0,
    daysPlayed: stats.get('daysPlayed') || 0,
    hoursPlayed: Math.round((Number(text(el, 'millisecondsPlayed')) || 0) / 3600000),
    deepestMine: Number(text(el, 'deepestMineLevel')) || 0,
    maxHealth: Number(text(el, 'maxHealth')) || 0,
    maxStamina: Number(text(el, 'maxStamina')) || 0,
    fishCaught: stats.get('fishCaught') || 0,
    monstersKilled: stats.get('monstersKilled') || 0,
    walnuts: Number(text(root, 'goldenWalnutsFound')) || 0,
    qiGems: Number(text(el, 'qiGems')) || 0,
    wear: readWear(el)
  };
}

// The host first, then co-op farmhands kept in the same save
export function readPlayers(root) {
  const host = readPlayer(kid(root, 'player'), root);
  const hands = kids(kid(root, 'farmhands'), 'Farmer').map(f => readPlayer(f, root)).filter(p => p.name);
  return [host, ...hands];
}

// ---------- Recipes: what one farmer has cooked, crafted, built and upgraded ----------
// Buildings stand on the shared farm; the house, tools and recipes are each farmer's own.
function readRecipes(player, built) {
  const recipes = new Set();
  const markRecipe = (pred) => RECIPES_DATA.forEach(r => { if (pred(r)) recipes.add(r.id); });
  const cooked = dict(kid(player, 'recipesCooked')).filter(([, v]) => Number(v?.textContent) > 0).map(([k]) => nameOf(k));
  for (const name of cooked) markRecipe(r => r.category === 'cooking' && same(r.nameEn, name));
  const crafted = dict(kid(player, 'craftingRecipes')).filter(([, v]) => Number(v?.textContent) > 0).map(([k]) => k);
  for (const name of crafted) markRecipe(r => !['cooking', 'buildings', 'magical_buildings', 'farmhouse', 'tools'].includes(r.category) && same(r.nameEn, name));
  for (const b of built) markRecipe(r => ['buildings', 'magical_buildings'].includes(r.category) && same(r.nameEn, b));

  const house = Number(text(player, 'houseUpgradeLevel')) || 0;
  markRecipe(r => r.category === 'farmhouse' && Number((r.nameEn.match(/Upgrade (\d)/) || [])[1]) <= house);

  // Tools in the backpack: the best upgrade level reached
  const items = kids(kid(player, 'items'), 'Item');
  let toolLevel = 0;
  for (const it of items) {
    if (['Axe', 'Pickaxe', 'Hoe', 'WateringCan'].includes(xsiType(it))) toolLevel = Math.max(toolLevel, Number(text(it, 'upgradeLevel')) || 0);
  }
  for (let lv = 1; lv <= toolLevel; lv++) markRecipe(r => r.category === 'tools' && r.nameEn === TOOL_LEVELS[lv]);
  const trashLevel = Number(text(player, 'trashCanLevel')) || 0;
  if (trashLevel > 0) markRecipe(r => r.category === 'tools' && /trash can/i.test(r.nameEn));
  const owned = new Set(items.map(it => norm(text(it, 'name'))));
  markRecipe(r => r.category === 'weapons' && owned.has(norm(r.nameEn)));
  return recipes;
}

// Takes the save's text, or its <SaveGame> element when already parsed
export function readSaveProgress(xml) {
  const root = typeof xml === 'string' ? parseSave(xml) : xml;
  const player = kid(root, 'player');
  const mail = new Set(kids(kid(player, 'mailReceived'), 'string').map(s => s.textContent.trim()));

  const farm = location(root, 'Farm');
  const built = new Set(kids(kid(farm, 'buildings'), 'Building').map(b => text(b, 'buildingType')));
  for (const b of [...built]) (BUILT_BEFORE[b] || []).forEach(x => built.add(x));
  const recipes = readRecipes(player, built);

  // ---------- Community Center ----------
  const bundles = new Set();
  const cc = location(root, 'CommunityCenter');
  const slots = new Map(dict(kid(cc, 'bundles')).map(([k, v]) => [k, kids(kid(v, 'ArrayOfBoolean'), 'boolean').map(b => b.textContent.trim() === 'true')]));
  const allBundles = CC_ROOMS.flatMap(room => room.bundles.map(b => ({ room, b })));
  const unmatchedBundles = [];
  for (const [k, v] of dict(kid(root, 'bundleData'))) {
    const index = k.split('/')[1];
    const f = (v?.textContent || '').split('/');
    const hit = allBundles.find(({ b }) => same(b.nameEn, `${f[0]} Bundle`) || same(b.nameEn, f[0]));
    if (!hit) { unmatchedBundles.push(f[0]); continue; }
    const done = slots.get(index) || [];
    const list = (f[2] || '').trim().split(/\s+/);
    for (let i = 0; i * 3 < list.length; i++) {
      if (!done[i]) continue;
      const id = list[i * 3];
      const name = id === '-1' ? 'gold' : nameOf(id);
      let j = hit.b.items.findIndex((it, n) => !bundles.has(`${hit.b.id}:${n}`) && (id === '-1' ? /g$|gold/i.test(it.nameEn) : same(it.nameEn, name)));
      if (j < 0 && hit.b.items.length === list.length / 3) j = i;
      if (j >= 0) bundles.add(`${hit.b.id}:${j}`);
    }
  }
  // Rooms finished in the game: every slot of every bundle in them
  for (const room of CC_ROOMS) {
    if (!mail.has(ROOM_MAIL[room.id])) continue;
    for (const b of room.bundles) b.items.forEach((it, i) => bundles.add(`${b.id}:${i}`));
  }

  // ---------- Museum ----------
  const museum = new Set();
  const lib = location(root, 'LibraryMuseum');
  for (const [, v] of kids(kid(lib, 'museumPieces'), 'item').map(i => [null, kid(i, 'value')])) {
    // The two Strange Dolls share one name in the save: tell them apart by id
    const id = cleanId(v?.textContent.trim());
    const m = DOLLS[id] ? MUSEUM_ITEMS.find(x => x.nameEn === DOLLS[id]) : MUSEUM_ITEMS.find(x => same(x.nameEn, nameOf(id)));
    if (m) museum.add(m.id);
  }

  // ---------- Fish ----------
  const caught = new Set(dict(kid(player, 'fishCaught')).map(([k]) => norm(nameOf(k))));
  // Fish collection: every fish incl. crab pot catches; the Extended Family legends don't count
  const fish = ITEMS_DATA.filter(i => i.category === 'fish' && !i.subCategory?.includes('Extended Family'));
  const missingFish = fish.filter(f => !caught.has(norm(f.nameEn)));
  // Each player keeps their own collection (co-op): host first, then farmhands
  const fishBy = [player, ...kids(kid(root, 'farmhands'), 'Farmer').filter(f => text(f, 'name'))].map(f => {
    const got = new Set(dict(kid(f, 'fishCaught')).map(([k]) => norm(nameOf(k))));
    return { name: text(f, 'name'), caughtEn: fish.filter(x => got.has(norm(x.nameEn))).map(x => x.nameEn) };
  });

  return {
    farmName: text(player, 'farmName'),
    playerName: text(player, 'name'),
    recipes: [...recipes],
    bundles: [...bundles],
    museum: [...museum],
    quests: readQuests(root, player, mail, built),
    // Recipes and quests of each farmer (co-op), host first
    progressBy: [player, ...kids(kid(root, 'farmhands'), 'Farmer').filter(f => text(f, 'name'))].map(f => ({
      name: text(f, 'name'),
      recipes: [...readRecipes(f, built)],
      quests: readQuests(root, f, new Set(kids(kid(f, 'mailReceived'), 'string').map(x => x.textContent.trim())), built)
    })),
    players: readPlayers(root),
    fish: { caught: fish.length - missingFish.length, total: fish.length, missing: missingFish, caughtEn: fish.filter(f => caught.has(norm(f.nameEn))).map(f => f.nameEn), byPlayer: fishBy },
    unmatchedBundles
  };
}
