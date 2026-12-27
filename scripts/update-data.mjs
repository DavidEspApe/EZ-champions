// Actualiza los datos y el motor de daños desde los repositorios oficiales de Pokémon Showdown.
//   npm run update-data                              descarga lo último y lo compila en una carpeta temporal
//   npm run update-data -- --showdown DIR --calc DIR usa copias ya descargadas
// Escribe src/data/champions.json, los iconos de objetos que falten y vendor/smogon-calc.tgz.
// No publica nada. Después hay que pasar "npm test" y abrir la página.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUTPUT = join(ROOT, 'src/data/champions.json');
const ICONS = join(ROOT, 'public/sprites');
const SPRITES = 'https://play.pokemonshowdown.com/sprites';

// Ids que la página ya usaba (hay equipos guardados con ellos) y que en Showdown se llaman de otra forma
const PAGE_IDS = {
  basculegion: 'basculegionm', indeedee: 'indeedeem', meowsticmmega: 'meowsticmega',
  floettemega: 'floetteeternalmega', tatsugiricurlymega: 'tatsugirimega',
};

const run = (command, cwd) => execSync(command, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
const option = name => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? resolve(process.argv[index + 1]) : null;
};
const download = repo => {
  const dir = mkdtempSync(join(tmpdir(), 'champions-'));
  console.log(`Descargando ${repo}...`);
  run(`git clone --quiet --depth 1 -c core.autocrlf=false https://github.com/smogon/${repo} .`, dir);
  return dir;
};
const commitOf = dir => {
  const [commit, date] = run('git log -1 --format=%h,%cs', dir).split(',');
  return { commit, date };
};

// --- 1. Motor de daños: el código oficial, sin modificar, como paquete instalable ---
const calcDir = option('calc') ?? download('damage-calc');
const calcPackage = join(calcDir, 'calc');
if (!existsSync(join(calcPackage, 'dist/index.js'))) {
  if (!existsSync(join(calcPackage, 'node_modules'))) run('npm install --ignore-scripts --no-audit --no-fund', calcPackage);
  run('npx tsc -p . --newLine lf', calcPackage);
}
const tarball = join(calcPackage, run('npm pack --ignore-scripts --silent', calcPackage).split('\n').pop());
const calcInfo = commitOf(calcDir);
for (const old of readdirSync(join(ROOT, 'vendor')).filter(file => file.startsWith('smogon-calc-'))) rmSync(join(ROOT, 'vendor', old));
const vendored = `vendor/smogon-calc-${calcInfo.commit}.tgz`;
writeFileSync(join(ROOT, vendored), readFileSync(tarball));
rmSync(tarball);
run(`npm install ./${vendored} --no-audit --no-fund`, ROOT);

// --- 2. Datos de la regulación vigente ---
const showdownDir = option('showdown') ?? download('pokemon-showdown');
if (!existsSync(join(showdownDir, 'dist/sim/index.js'))) {
  run('npm install --ignore-scripts --no-audit --no-fund', showdownDir);
  run('node build', showdownDir);
}
const { Dex } = createRequire(import.meta.url)(join(showdownDir, 'dist/sim'));
// Formato VGC de Champions activo: el primero de la lista de Showdown que no es Bo3
const format = Dex.formats.all().find(f => /^\[Gen 9 Champions\] VGC \d+ Reg [\w-]+$/.test(f.name));
if (!format) throw new Error('No encuentro el formato VGC de Champions en Showdown');
const dex = Dex.forFormat(format);
const rules = dex.formats.getRuleTable(format);

const legal = dex.species.all().filter(s => s.exists && !s.isNonstandard && s.tier !== 'Illegal'
  && !s.isCosmeticForme && !rules.isBannedSpecies(s));
const pageId = id => PAGE_IDS[id] ?? id;
const movepool = species => [...dex.species.getMovePool(species.id)]
  .filter(id => !dex.moves.get(id).isNonstandard && !rules.isBanned(`move:${id}`)).sort();
const sameKey = (species, moves) => JSON.stringify([
  species.baseSpecies, species.types, species.baseStats, species.abilities, species.weightkg, moves, species.isMega ?? false,
]);

const pokemon = {};
const aliases = {};
const usedMoves = new Set();
const seen = new Map();
for (const species of legal.sort((a, b) => a.num - b.num || (a.forme ? 1 : 0) - (b.forme ? 1 : 0))) {
  const id = pageId(species.id);
  const moves = movepool(species);
  // Formas que sólo cambian el aspecto (Vivillon, Sinistcha...): una sola entrada
  const key = sameKey(species, moves);
  if (seen.has(key)) {
    aliases[id] = seen.get(key);
    continue;
  }
  seen.set(key, id);
  moves.forEach(move => usedMoves.add(move));
  pokemon[id] = {
    name: species.name,
    types: species.types,
    baseStats: species.baseStats,
    abilities: Object.values(species.abilities),
    weightkg: species.weightkg,
    ...(species.requiredItem && species.isMega ? { megaStone: dex.items.get(species.requiredItem).id } : {}),
    sprite: `dex/${species.spriteid}.png`,
    learnset: moves,
  };
}
for (const [from, to] of Object.entries(PAGE_IDS)) if (pokemon[to]) aliases[from] = to;

const moves = Object.fromEntries([...usedMoves].sort().map(id => {
  const move = dex.moves.get(id);
  return [id, { name: move.name, type: move.type, category: move.category, power: move.basePower, accuracy: move.accuracy }];
}));
const legalItems = dex.items.all().filter(item => item.exists && !item.isNonstandard && !rules.isBanned(`item:${item.id}`));
const items = Object.fromEntries(legalItems.sort((a, b) => a.id < b.id ? -1 : 1).map(item => [item.id, { name: item.name }]));

// --- 3. Imágenes ---
const exists = async url => (await fetch(url, { method: 'HEAD' })).ok;
const entries = Object.values(pokemon);
const withoutImage = [];
await Promise.all(Array.from({ length: 12 }, async (_, worker) => {
  for (let i = worker; i < entries.length; i += 12) {
    if (await exists(`${SPRITES}/${entries[i].sprite}`)) continue;
    entries[i].sprite = entries[i].sprite.replace('dex/', 'home-centered/');
    if (!await exists(`${SPRITES}/${entries[i].sprite}`)) withoutImage.push(entries[i].name);
  }
}));
const missingIcons = legalItems.filter(item => !existsSync(join(ICONS, `${item.id}.png`)));
if (missingIcons.length) {
  const sheet = PNG.sync.read(Buffer.from(await (await fetch(`${SPRITES}/itemicons-sheet.png`)).arrayBuffer()));
  for (const item of missingIcons) {
    const icon = new PNG({ width: 24, height: 24 });
    PNG.bitblt(sheet, icon, (item.spritenum % 16) * 24, Math.floor(item.spritenum / 16) * 24, 24, 24, 0, 0);
    writeFileSync(join(ICONS, `${item.id}.png`), PNG.sync.write(icon));
  }
}

// --- 4. Guardar (una línea por elemento, para que se vea bien qué cambia) y resumir ---
const previous = existsSync(OUTPUT) ? JSON.parse(readFileSync(OUTPUT, 'utf8')) : null;
const data = {
  source: { format: format.name, showdown: commitOf(showdownDir), calc: calcInfo },
  aliases, pokemon, moves, items,
};
const block = object => `{\n${Object.entries(object).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}`;
writeFileSync(`${OUTPUT}.tmp`, `{\n${Object.entries(data).map(([k, v]) => `${JSON.stringify(k)}:${block(v)}`).join(',\n')}\n}\n`);
renameSync(`${OUTPUT}.tmp`, OUTPUT);

console.log(`${format.name} (Showdown ${data.source.showdown.date}, calculadora ${calcInfo.date})`);
console.log(`${Object.keys(pokemon).length} Pokémon, ${Object.keys(moves).length} movimientos, ${Object.keys(items).length} objetos`);
if (withoutImage.length) console.log(`Sin imagen: ${withoutImage.join(', ')}`);
if (previous) {
  for (const [group, title] of [['pokemon', 'Pokémon'], ['moves', 'Movimientos'], ['items', 'Objetos']]) {
    const [before, now] = [previous[group], data[group]];
    const list = (label, ids, source) => ids.length && console.log(`${title} ${label}: ${ids.map(id => source[id].name).join(', ')}`);
    list('nuevos', Object.keys(now).filter(id => !before[id]), now);
    list('retirados', Object.keys(before).filter(id => !now[id]), before);
    list('cambiados', Object.keys(now).filter(id => before[id] && JSON.stringify(before[id]) !== JSON.stringify(now[id])), now);
  }
}
