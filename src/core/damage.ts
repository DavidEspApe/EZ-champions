// Cálculo de daños: la página describe el combate y el motor de Showdown (@smogon/calc) hace las cuentas.
// La "generación 0" de la librería es Pokémon Champions.
import { calculate, Field, Generations, Move, Pokemon } from '@smogon/calc';
import { POKEDEX } from '../data/pokedex';
import { MOVES_DB } from '../data/moves';
import { ITEMS_DB } from '../data/items';
import type { PlayerState } from '../AdvancedMode';
import type { Terrain, Weather } from '../App';

const champions = Generations.get(0);
const gen9 = Generations.get(9);

const toId = (text: string) => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

export interface DamageResult {
  min: number;
  max: number;
  hp: number;
  type: string;
  power: number;
  hits: number[];
  minHits: number;
  maxHits: number;
  attackerAbility?: string;
  defenderAbility?: string;
  isImmune: boolean;
  isProtected: boolean;
  isPartiallyProtected: boolean;
}

// Mimicry copia el tipo del campo activo (la librería no lo aplica)
const TERRAIN_TYPES: Record<string, string> = { Electric: 'Electric', Grassy: 'Grass', Misty: 'Fairy', Psychic: 'Psychic' };

const toPokemon = (state: PlayerState, terrain?: Terrain, isAttacking = false) => {
  const poke = POKEDEX[state.speciesId] ?? POKEDEX['dragapult'];
  // Aegislash cambia a la forma Espada antes de golpear
  const attackForm = isAttacking && toId(state.abilityId ?? '') === 'stancechange' ? POKEDEX['aegislashblade'] : poke;
  const mimicType = toId(state.abilityId ?? '') === 'mimicry' ? TERRAIN_TYPES[terrain ?? ''] : undefined;
  const species = champions.species.get(toId(poke.name) as any);
  const itemName = ITEMS_DB[state.itemId]?.name ?? '';
  const base = { ...poke.baseStats, atk: attackForm.baseStats.atk, spa: attackForm.baseStats.spa };
  // La página permite naturalezas incompletas (sólo sube o sólo baja), así que se pasa la
  // estadística ya calculada como base: en Champions, estadística = base + 20 + puntos.
  const stat = (key: 'atk' | 'def' | 'spa' | 'spd' | 'spe') =>
    Math.floor((base[key] + 20 + state.evs[key]) * state.nature[key]) - 20;

  return new Pokemon(champions, species?.name ?? poke.name, {
    ability: champions.abilities.get(toId(state.abilityId ?? '') as any)?.name ?? ('No Ability' as any),
    item: champions.items.get(toId(itemName) as any)?.name,
    gender: 'N',
    evs: { hp: state.evs.hp },
    boosts: state.stages,
    status: state.isBurned ? 'brn' : state.isParalyzed ? 'par' : '',
    overrides: {
      // '???' anula el segundo tipo: la librería mezcla esta lista con la original
      types: mimicType ? [mimicType, '???'] : poke.types,
      weightkg: poke.weightkg,
      baseStats: { hp: base.hp, atk: stat('atk'), def: stat('def'), spa: stat('spa'), spd: stat('spd'), spe: stat('spe') },
    } as any,
  });
};

const toSide = (state: PlayerState) => ({
  isProtected: state.hasProtect,
  isTailwind: state.hasTailwind,
  isReflect: state.hasReflect,
  isLightScreen: state.hasLightScreen,
  isAuroraVeil: state.hasAuroraVeil,
  isHelpingHand: state.hasHelpingHand,
  isFriendGuard: state.hasFriendGuard,
});

// Números de golpes que puede dar un movimiento
const possibleHits = (moveId: string, abilityId: string): number[] => {
  const multihit = (champions.moves.get(moveId as any) ?? gen9.moves.get(moveId as any))?.multihit;
  if (!multihit) return [1];
  if (moveId === 'populationbomb') return toId(abilityId) === 'skilllink' ? [10] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  if (typeof multihit === 'number') return [multihit];
  if (toId(abilityId) === 'skilllink') return [multihit[1]];
  return Array.from({ length: multihit[1] - multihit[0] + 1 }, (_, i) => multihit[0] + i);
};

// Suma el daño mínimo o máximo de todos los golpes
const total = (damage: number | number[] | number[][], pick: 'min' | 'max'): number => {
  if (typeof damage === 'number') return damage;
  if (Array.isArray(damage[0])) return (damage as number[][]).reduce((sum, hit) => sum + total(hit, pick), 0);
  return pick === 'min' ? Math.min(...(damage as number[])) : Math.max(...(damage as number[]));
};

export const calculateMove = (
  attacker: PlayerState, defender: PlayerState, moveIndex: number,
  field: { weather?: Weather; terrain?: Terrain; isDoubles?: boolean },
): DamageResult => {
  const moveId = attacker.moves[moveIndex];
  const data = MOVES_DB[moveId];
  const known = champions.moves.get(moveId as any);
  const hits = possibleHits(moveId, attacker.abilityId);
  const chosen = attacker.hits?.[moveIndex] || 0;
  const [minHits, maxHits] = hits.includes(chosen) ? [chosen, chosen] : [hits[0], hits[hits.length - 1]];

  const source = toPokemon(attacker, field.terrain, data.category !== 'Status');
  const target = toPokemon(defender, field.terrain);
  const calcField = new Field({
    gameType: field.isDoubles ? 'Doubles' : 'Singles',
    weather: !field.weather || field.weather === 'None' ? undefined : (field.weather as any),
    terrain: !field.terrain || field.terrain === 'None' ? undefined : (field.terrain as any),
    attackerSide: toSide(attacker) as any,
    defenderSide: toSide(defender) as any,
  });
  const run = (count: number) => calculate(champions, source, target, new Move(champions, known?.name ?? data.name, {
    isCrit: attacker.crits?.[moveIndex],
    hits: count,
    ability: source.ability,
    item: source.item,
    // Los datos de Showdown mandan, por si la librería va por detrás en algún cambio
    overrides: { ...(known ? {} : gen9.moves.get(moveId as any)), type: data.type, category: data.category, basePower: data.power } as any,
  }), calcField);

  const low = run(minHits);
  const high = minHits === maxHits ? low : run(maxHits);
  const max = total(high.damage as any, 'max');
  const isStatus = data.category === 'Status';
  const isPartiallyProtected = defender.hasProtect && max > 0;

  return {
    min: total(low.damage as any, 'min'),
    max,
    hp: target.maxHP(),
    type: high.move.type,
    power: isStatus ? 0 : (high.rawDesc.moveBP ?? high.move.bp),
    hits,
    minHits,
    maxHits,
    attackerAbility: high.rawDesc.attackerAbility,
    defenderAbility: high.rawDesc.defenderAbility,
    isPartiallyProtected,
    isProtected: defender.hasProtect && !isStatus && max === 0,
    isImmune: !defender.hasProtect && !isStatus && max === 0,
  };
};
