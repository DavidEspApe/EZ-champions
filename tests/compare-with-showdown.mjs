// Compara los daños de la página con el simulador de Pokémon Showdown en ataques al azar.
//   node tests/compare-with-showdown.mjs DIR [--n 4000] [--seed 1] [--save]
// DIR es una copia compilada de pokemon-showdown. --save reescribe tests/damage-cases.json con los
// casos que coinciden; hazlo sólo después de revisar las diferencias que se imprimen.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadPage } from './load-page.mjs';

const option = (name, value) => (process.argv.includes(`--${name}`) ? Number(process.argv[process.argv.indexOf(`--${name}`) + 1]) : value);
const { Battle, Dex } = createRequire(import.meta.url)(join(resolve(process.argv[2]), 'dist/sim'));
const total = option('n', 4000);
const page = await loadPage();
const { POKEDEX, CHAMPIONS_ROSTER, MOVES_DB, ITEMS_DB, createDefaultPlayer, calculateMove } = page;

// Números al azar repetibles
let state = option('seed', 1) * 7919 + 13;
const random = () => {
  state = (state + 0x6D2B79F5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = list => list[Math.floor(random() * list.length)];
const chance = p => random() < p;

const toId = text => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const formats = Dex.formats.all();
const doubles = formats.find(f => /^\[Gen 9 Champions\] VGC \d+ Reg [\w-]+$/.test(f.name));
const singles = formats.find(f => /^\[Gen 9 Champions\] BSS Reg [\w-]+$/.test(f.name));
const dex = Dex.forFormat(doubles);
const natures = dex.natures.all().filter(n => n.plus);
const STATS = ['atk', 'def', 'spa', 'spd', 'spe'];
const WEATHER = { Sun: 'sunnyday', Rain: 'raindance', Sand: 'sandstorm', Snow: 'snowscape' };

// Dependen de la vida, del orden del turno o de lo que haga el rival: la página no lo pregunta
const SKIPPED_MOVES = new Set(['payback', 'avalanche', 'revenge', 'boltbeak', 'fishiousrend', 'superfang', 'naturesmadness',
  'ruination', 'endeavor', 'counter', 'mirrorcoat', 'metalburst', 'comeuppance', 'beatup', 'bide', 'naturalgift', 'fling', 'snore',
  'sleeptalk', 'dreameater', 'spitup', 'futuresight', 'finalgambit', 'fissure', 'horndrill', 'guillotine', 'sheercold', 'assurance']);
// Igual con estas habilidades: dependen del turno o actúan al entrar en el campo, que aquí no se simula
const SKIPPED_ABILITIES = new Set(['Analytic', 'Disguise', 'Forecast', 'Download', 'Special Order']);

const setOf = (player, nature) => ({
  name: '', species: POKEDEX[player.speciesId].name, ability: 'No Ability', item: '', moves: ['tackle'], nature,
  evs: player.evs, ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }, level: 50, gender: 'N',
});
const filler = { ...setOf({ speciesId: 'ditto', evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } }, 'Hardy'), moves: ['transform'] };

const simulate = (attacker, defender, moveId, field, hits, crit, roll) => {
  const battle = new Battle({
    formatid: (field.isDoubles ? doubles : singles).id, seed: [1, 2, 3, 4],
    p1: { name: 'a', team: [setOf(attacker.player, attacker.nature), filler, filler, filler] },
    p2: { name: 'b', team: [setOf(defender.player, defender.nature), filler, filler, filler] },
  });
  if (battle.requestState === 'teampreview') battle.makeChoices('team 1234', 'team 1234');
  const [source, target] = battle.sides.map(side => side.active[0]);
  for (const [pokemon, player] of [[source, attacker.player], [target, defender.player]]) {
    const effect = id => battle.initEffectState({ id, target: pokemon });
    pokemon.ability = toId(player.abilityId);
    pokemon.abilityState = effect(pokemon.ability);
    pokemon.item = player.itemId === 'None' ? '' : toId(ITEMS_DB[player.itemId].name);
    pokemon.itemState = effect(pokemon.item);
    pokemon.status = player.isBurned ? 'brn' : player.isParalyzed ? 'par' : '';
    pokemon.statusState = effect(pokemon.status);
    pokemon.boosts = { ...pokemon.boosts, ...player.stages };
    for (const [key, id] of [['hasReflect', 'reflect'], ['hasLightScreen', 'lightscreen'], ['hasAuroraVeil', 'auroraveil'], ['hasTailwind', 'tailwind']]) {
      if (player[key]) pokemon.side.sideConditions[id] = battle.initEffectState({ id, target: pokemon.side, duration: 5 });
    }
  }
  if (field.weather) battle.field.setWeather(WEATHER[field.weather], source);
  if (field.terrain) battle.field.setTerrain(`${field.terrain.toLowerCase()}terrain`, source);
  if (attacker.player.hasHelpingHand) source.addVolatile('helpinghand', source.side.active[1] ?? source);
  if (defender.player.hasProtect) target.addVolatile('protect');
  target.maxhp = target.baseMaxhp = target.hp = 1e6;
  source.maxhp = source.hp;
  if (['electroshot', 'meteorbeam'].includes(moveId)) {
    source.boosts.spa = Math.max(-6, Math.min(6, source.boosts.spa + (source.ability === 'contrary' ? -1 : 1)));
  }
  const move = battle.dex.getActiveMove(moveId);
  if (!['steelroller', 'poltergeist'].includes(moveId)) move.onTry = undefined;
  move.onTryMove = undefined;
  move.accuracy = true;
  if (!move.willCrit) move.willCrit = crit;
  if (move.multihit) move.multihit = hits;
  battle.randomChance = (_, denominator) => denominator === 100;
  battle.random = (from, to) => (to !== undefined ? to - 1 : from ? from - 1 : 0.999);
  battle.randomizer = damage => battle.trunc(battle.trunc(damage * roll) / 100);
  let sum = 0;
  const getDamage = battle.actions.getDamage.bind(battle.actions);
  battle.actions.getDamage = (...args) => {
    const damage = getDamage(...args);
    if (args[1] === target && typeof damage === 'number') sum += damage;
    return damage;
  };
  battle.actions.useMove(move, source, { target });
  return sum;
};

const roster = CHAMPIONS_ROSTER.filter(id => !id.startsWith('castform'));
const itemIds = Object.keys(ITEMS_DB).filter(id => id !== 'None');
const randomPlayer = () => {
  const player = createDefaultPlayer(pick(roster));
  player.abilityId = pick(POKEDEX[player.speciesId].abilities);
  if (chance(0.6)) player.itemId = pick(itemIds);
  for (const key of ['hp', ...STATS]) player.evs[key] = pick([0, 0, 2, 17, 32]);
  for (const key of STATS) if (chance(0.12)) player.stages[key] = pick([-2, -1, 1, 2, 3]);
  player.isBurned = chance(0.08);
  player.isParalyzed = !player.isBurned && chance(0.06);
  player.hasTailwind = chance(0.1);
  const nature = pick(natures);
  player.nature[nature.plus] = 1.1;
  player.nature[nature.minus] = 0.9;
  return { player, nature: nature.name };
};

const same = [];
const different = [];
while (same.length + different.length < total) {
  const [attacker, defender] = [randomPlayer(), randomPlayer()];
  if (SKIPPED_ABILITIES.has(attacker.player.abilityId) || SKIPPED_ABILITIES.has(defender.player.abilityId)) continue;
  const moves = POKEDEX[attacker.player.speciesId].learnset.filter(id => MOVES_DB[id].category !== 'Status' && !SKIPPED_MOVES.has(id));
  if (!moves.length) continue;
  const move = pick(moves);
  const crit = chance(0.12);
  attacker.player.moves[0] = move;
  attacker.player.crits[0] = crit;
  attacker.player.hasHelpingHand = chance(0.08);
  for (const [key, p] of [['hasReflect', 0.08], ['hasLightScreen', 0.08], ['hasAuroraVeil', 0.05], ['hasProtect', 0.03]]) defender.player[key] = chance(p);
  const field = { isDoubles: chance(0.75) };
  if (chance(0.35)) field.weather = pick(Object.keys(WEATHER));
  if (chance(0.3)) field.terrain = pick(['Electric', 'Grassy', 'Psychic', 'Misty']);
  const result = calculateMove(attacker.player, defender.player, 0, field);
  const expected = [
    simulate(attacker, defender, move, field, result.minHits, crit, 85),
    simulate(attacker, defender, move, field, result.maxHits, crit, 100),
  ];
  const entry = { move, attacker: attacker.player, defender: defender.player, field, expected, actual: [result.min, result.max], result };
  (String(entry.actual) === String(expected) ? same : different).push(entry);
}

console.log(`${same.length} de ${total} iguales (${(100 * same.length / total).toFixed(2)} %) en ${doubles.name}`);
for (const { move, attacker, defender, field, expected, actual } of different.slice(0, 40)) {
  const who = p => `${p.speciesId}/${p.abilityId}/${p.itemId}`;
  console.log(`  ${move}: página ${actual.join('-')}, Showdown ${expected.join('-')} | ${who(attacker)} -> ${who(defender)} ${JSON.stringify(field)}`);
}

if (process.argv.includes('--save')) {
  const compact = player => {
    const small = { speciesId: player.speciesId, abilityId: player.abilityId };
    if (player.itemId !== 'None') small.itemId = player.itemId;
    for (const [key, neutral] of [['evs', 0], ['stages', 0], ['nature', 1]]) {
      const changed = Object.fromEntries(Object.entries(player[key]).filter(([, value]) => value !== neutral));
      if (Object.keys(changed).length) small[key] = changed;
    }
    for (const key in player) if (player[key] === true) small[key] = true;
    if (player.crits[0]) small.crit = true;
    return small;
  };
  // Se guardan los casos que añaden algún movimiento, habilidad, objeto o situación nuevos
  const seen = new Set();
  const lines = [];
  for (const { move, attacker, defender, field, expected, result } of same) {
    const keys = [`move ${move}`, `item ${attacker.itemId}`, `held ${defender.itemId}`, `weather ${field.weather} ${result.type}`,
      `terrain ${field.terrain} ${result.type}`, `crit ${attacker.crits[0]} ${field.isDoubles}`, `burn ${attacker.isBurned}`,
      `ability ${attacker.abilityId} ${!!result.attackerAbility}`, `against ${defender.abilityId} ${!!result.defenderAbility}`,
      ...['hasReflect', 'hasLightScreen', 'hasAuroraVeil', 'hasProtect'].filter(key => defender[key]).map(key => `${key} ${field.isDoubles}`)];
    const added = keys.filter(key => !seen.has(key));
    if (!added.length) continue;
    added.forEach(key => seen.add(key));
    lines.push(`  ${JSON.stringify({ move, attacker: compact(attacker), defender: compact(defender), field, expected })}`);
  }
  writeFileSync(new URL('./damage-cases.json', import.meta.url), `[\n${lines.join(',\n')}\n]\n`);
  console.log(`Guardados ${lines.length} casos en tests/damage-cases.json`);
}
await page.close();
process.exit(0);
