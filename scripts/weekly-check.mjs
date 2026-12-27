// Revisión semanal: busca cambios en Showdown, los aplica en una copia aparte y lo comprueba todo.
//   npm run weekly-check
// Nunca toca la carpeta de trabajo ni publica. Si hay cambios y todo va bien, los deja guardados en
// una rama local "datos-AAAA-MM-DD". Si algo falla, no guarda nada y deja la copia para mirarla.
import { exec } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIN_EQUAL = 99.9; // % de ataques iguales a los del simulador (lo normal es 99,97)
const work = mkdtempSync(join(tmpdir(), 'champions-semanal-'));
const web = join(work, 'web');
const [showdown, calc] = [join(work, 'showdown'), join(work, 'calc')];

const execute = promisify(exec);
const run = async (command, cwd = web) => (await execute(command, { cwd, maxBuffer: 1e8 })).stdout.trim();
// Devuelve el texto tanto si va bien como si falla
const attempt = async command => {
  try {
    return { ok: true, output: await run(command) };
  } catch (error) {
    return { ok: false, output: `${error.stdout ?? ''}${error.stderr ?? ''}`.trim() || error.message };
  }
};
const download = async (repo, target) => {
  for (let tries = 1; ; tries++) {
    try {
      return await run(`git clone --quiet --depth 1 https://github.com/smogon/${repo} "${target}"`, work);
    } catch (error) {
      if (tries === 3) throw error;
      rmSync(target, { recursive: true, force: true });
      await new Promise(done => setTimeout(done, 10000 * tries));
    }
  }
};
const snapshot = () => {
  const { source, ...data } = JSON.parse(readFileSync(join(web, 'src/data/champions.json'), 'utf8'));
  const engine = readdirSync(join(web, 'vendor')).filter(file => file.startsWith('smogon-calc-')).sort()
    .map(file => createHash('sha256').update(readFileSync(join(web, 'vendor', file))).digest('hex')).join();
  return { format: source.format, data: JSON.stringify(data), engine };
};
const finish = async (code, keepCopy) => {
  if (keepCopy) console.log(`\nCopia para mirar el fallo: ${web}`);
  else {
    await run('git worktree remove --force "' + web + '"', ROOT);
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
  process.exit(code);
};

try {
  const now = new Date();
  const branch = `datos-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await run('git worktree prune', ROOT);
  await run(`git worktree add --detach "${web}" HEAD`, ROOT);
  await Promise.all([
    run('npm ci --no-audit --no-fund'),
    download('pokemon-showdown', showdown),
    download('damage-calc', calc),
  ]);
  const before = snapshot();
  const summary = await run(`npm run -s update-data -- --showdown "${showdown}" --calc "${calc}"`);
  const after = snapshot();
  const changed = JSON.stringify(before) !== JSON.stringify(after);
  console.log(summary);
  if (before.format !== after.format) console.log(`REGULACIÓN NUEVA: antes ${before.format}`);
  if (before.engine !== after.engine) console.log('La calculadora de Showdown ha cambiado');

  // Los casos fijos antiguos pueden fallar porque Showdown haya cambiado algo a propósito: se enseñan
  const oldCases = await attempt('npm test');
  if (!oldCases.ok) console.log(`\nCon los casos guardados antes:\n${oldCases.output}`);

  const seed = Math.floor(now / 864e5) * 10; // ataques distintos cada día
  const comparisons = await Promise.all([1, 2, 3, 4].map(i =>
    attempt(`node tests/compare-with-showdown.mjs "${showdown}" --n 5000 --seed ${seed + i}${changed && i === 4 ? ' --save' : ''}`)));
  const equal = comparisons.map(({ output }) => Number(output.match(/^(\d+) de 5000 iguales/m)?.[1] ?? 0)).reduce((a, b) => a + b);
  const percent = equal / 200;
  console.log(`\nDaños iguales a los del simulador: ${equal} de 20000 (${percent.toFixed(2)} %)`);
  for (const { ok, output } of comparisons) console.log(ok ? output.split('\n').filter(line => line.startsWith('  ')).join('\n') : output);

  const [tests, build] = await Promise.all([attempt('npm test'), attempt('npm run build')]);
  const browser = build.ok ? await attempt('npm run -s test:browser') : { ok: false, output: 'No se ha podido abrir: no compila' };
  for (const { ok, output } of [tests, build, browser]) console.log(ok ? output.split('\n').at(-1) : `\n${output}`);

  if (percent < MIN_EQUAL || !tests.ok || !build.ok || !browser.ok) {
    console.log(`\nRESULTADO: FALLA. No se ha guardado nada.${percent < MIN_EQUAL ? ` Los daños bajan del ${MIN_EQUAL} %.` : ''}`);
    await finish(1, true);
  }
  if (!changed) {
    console.log('\nRESULTADO: SIN CAMBIOS. La página está al día.');
    await finish(0, false);
  }
  await run(`git switch -q -C ${branch}`);
  await run('git add package.json package-lock.json src/data/champions.json tests/damage-cases.json vendor public/sprites');
  await run(`git commit -q -m "Datos de Showdown: ${after.format}"`);
  console.log(`\nRESULTADO: HAY CAMBIOS y todo funciona. Guardados sin publicar en la rama ${branch}.`);
  await finish(0, false);
} catch (error) {
  console.log(`\nRESULTADO: FALLA. ${error.message}\n${error.stdout ?? ''}`);
  await finish(1, true);
}
