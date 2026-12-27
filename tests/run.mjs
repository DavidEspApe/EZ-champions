// Pruebas de la calculadora: npm test
// Los daños esperados salen del simulador de Pokémon Showdown (formato Champions Reg M-D), no de la página.
import { readFileSync } from 'node:fs';
import { loadPage } from './load-page.mjs';

const page = await loadPage();
const { createDefaultPlayer, parseShowdown, exportShowdown, parseShowdownTeam, calculateMove } = page;
const { POKEDEX, MOVES_DB, ITEMS_DB, CHAMPIONS_ROSTER, VGC_BUILDS } = page;

const failures = [];
const check = (name, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${name}: sale ${JSON.stringify(actual)}, se esperaba ${JSON.stringify(expected)}`);
  }
};

// 1. Daños
const toPlayer = ({ crit, evs, stages, nature, ...rest }, move = '') => {
  const base = createDefaultPlayer(rest.speciesId);
  return {
    ...base, ...rest, moves: [move, '', '', ''], crits: [!!crit, false, false, false],
    evs: { ...base.evs, ...evs }, stages: { ...base.stages, ...stages }, nature: { ...base.nature, ...nature },
  };
};
const cases = JSON.parse(readFileSync(new URL('./damage-cases.json', import.meta.url), 'utf8'));
for (const { move, attacker, defender, field, expected } of cases) {
  const result = calculateMove(toPlayer(attacker, move), toPlayer(defender), 0, field);
  check(`Daño de ${move} (${attacker.speciesId} -> ${defender.speciesId})`, [result.min, result.max], expected.slice(0, 2));
}

// 2. Todos los Pokémon, con todas sus habilidades y movimientos: nada falla y se exportan e importan igual
let combos = 0;
check('Huecos en la lista de Pokémon', Array.from(CHAMPIONS_ROSTER).filter(id => !POKEDEX[id]), []);
const target = createDefaultPlayer('garchomp');
for (const id of CHAMPIONS_ROSTER.filter(id => POKEDEX[id])) {
  for (const ability of POKEDEX[id].abilities) {
    const player = { ...createDefaultPlayer(id), abilityId: ability };
    const back = parseShowdown(exportShowdown(player));
    check(`Exportar e importar ${id}`, [back?.speciesId, back?.abilityId], [id, ability]);
  }
  for (const move of POKEDEX[id].learnset) {
    combos++;
    try {
      const { min, max, hp } = calculateMove({ ...createDefaultPlayer(id), moves: [move, '', '', ''] }, target, 0, {});
      if (![min, max, hp].every(Number.isFinite) || min > max) failures.push(`${id} ${move}: daño no válido ${min}-${max}`);
      if (MOVES_DB[move].category === 'Status' && max > 0) failures.push(`${move}: es de estado y hace daño`);
    } catch (error) {
      failures.push(`${id} ${move}: ${error.message}`);
    }
  }
}

// 3. Importar y exportar
const natures = ['Adamant', 'Bold', 'Brave', 'Calm', 'Careful', 'Gentle', 'Hasty', 'Impish', 'Jolly', 'Lax', 'Lonely',
  'Mild', 'Modest', 'Naive', 'Naughty', 'Quiet', 'Rash', 'Relaxed', 'Sassy', 'Timid'];
for (const nature of natures) {
  const player = { ...createDefaultPlayer('garchomp'), ...parseShowdown(`Garchomp\n${nature} Nature`) };
  check(`Naturaleza ${nature}`, exportShowdown(player).includes(`${nature} Nature`), true);
}
const nicknamed = parseShowdown('Pepito (Garchomp) (M) @ Life Orb\nEVs: 252 Atk / 4 SpD / 252 Spe');
check('Mote y sexo', [nicknamed.speciesId, nicknamed.itemId], ['garchomp', 'lifeorb']);
check('EVs clásicos a puntos', nicknamed.evs, { hp: 0, atk: 32, def: 0, spa: 0, spd: 1, spe: 32 });
check('Pokémon desconocido', parseShowdown('Noexiste @ Life Orb'), null);
check('Forma cosmética', ['Vivillon-Ocean', 'Sinistcha-Masterpiece', 'Basculegion', 'Floette-Mega']
  .map(name => parseShowdown(name)?.speciesId), ['vivillon', 'sinistcha', 'basculegionm', 'floetteeternalmega']);
const team = parseShowdownTeam('=== [gen9] Equipo ===\n\nGarchomp\n- Earthquake\n\nNoexiste\n- Tackle');
check('Equipo con un desconocido', [team.members.length, team.unknown], [1, ['Noexiste']]);

// 4. Coherencia de los datos
for (const id of CHAMPIONS_ROSTER.filter(page.isMegaForm)) {
  const stone = page.autoEquipMegaItem(id);
  const base = page.getTransformData(id, stone)?.target;
  check(`Megaevolución ${id}`, [!!ITEMS_DB[stone], !!POKEDEX[base], page.getTransformData(base, stone)?.target], [true, true, id]);
}
for (const build of VGC_BUILDS) {
  const pokemon = POKEDEX[build.speciesId];
  const wrong = [
    pokemon ? null : build.speciesId,
    pokemon?.abilities.includes(build.abilityId) ? null : build.abilityId,
    ITEMS_DB[build.itemId] ? null : build.itemId,
    ...build.moves.filter(move => !pokemon?.learnset.includes(move)),
  ].filter(Boolean);
  check(`Equipo predefinido ${build.id} (no legal)`, wrong, []);
}

await page.close();
if (failures.length) {
  console.error(`FALLAN ${failures.length} comprobaciones:\n${failures.slice(0, 40).join('\n')}`);
  process.exit(1);
}
console.log(`Todo correcto: ${cases.length} daños de Showdown, ${combos} combinaciones de Pokémon y movimiento, ${natures.length} naturalezas, ${VGC_BUILDS.length} equipos predefinidos.`);
process.exit(0);
