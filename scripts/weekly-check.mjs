// Revisión semanal: busca cambios en Showdown, los aplica en una copia aparte y lo comprueba todo.
//   npm run weekly-check
// Nunca toca la carpeta de trabajo ni publica. Si hay cambios y todo va bien, los deja guardados en
// una rama local "datos-AAAA-MM-DD". Si algo falla, no guarda nada y deja la copia para mirarla.
import { exec } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

// En GitHub el informe se guarda además en el archivo REPORT y el resultado en GITHUB_OUTPUT
const report = [];
const print = text => {
  console.log(text);
  report.push(text);
};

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
      return await run(`git clone --quiet --depth 1 -c core.autocrlf=false https://github.com/smogon/${repo} "${target}"`, work);
    } catch (error) {
      if (tries === 3) throw error;
      rmSync(target, { recursive: true, force: true });
      await new Promise(done => setTimeout(done, 10000 * tries));
    }
  }
};
const snapshot = () => {
  const { source, ...data } = JSON.parse(readFileSync(join(web, 'src/data/champions.json'), 'utf8'));
  // Sólo cuenta el código: el paquete puede variar según el sistema donde se haga
  const dist = join(web, 'node_modules/@smogon/calc/dist');
  const hash = createHash('sha256');
  for (const file of readdirSync(dist, { recursive: true }).map(file => file.replaceAll('\\', '/')).filter(file => file.endsWith('.js')).sort()) {
    hash.update(file).update(readFileSync(join(dist, file), 'utf8').replaceAll('\r\n', '\n'));
  }
  const engine = hash.digest('hex');
  return { format: source.format, data: JSON.stringify(data), engine };
};
const finish = async (result, branch = '') => {
  const keepCopy = result === 'falla';
  if (process.env.REPORT) writeFileSync(process.env.REPORT, report.join('\n').replace(/\x1b\[\d+m/g, ''));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `result=${result}\nbranch=${branch}\n`);
  if (keepCopy) console.log(`\nCopia para mirar el fallo: ${web}`);
  else {
    await run('git worktree remove --force "' + web + '"', ROOT);
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
  process.exit(keepCopy ? 1 : 0);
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
  print(summary);
  if (before.format !== after.format) print(`REGULACIÓN NUEVA: antes ${before.format}`);
  if (before.engine !== after.engine) print('La calculadora de Showdown ha cambiado');

  // Los casos fijos antiguos pueden fallar porque Showdown haya cambiado algo a propósito: se enseñan
  const oldCases = await attempt('npm test');
  if (!oldCases.ok) print(`\nCon los casos guardados antes:\n${oldCases.output}`);

  const seed = Math.floor(now / 864e5) * 10; // ataques distintos cada día
  const comparisons = await Promise.all([1, 2, 3, 4].map(i =>
    attempt(`node tests/compare-with-showdown.mjs "${showdown}" --n 5000 --seed ${seed + i}${changed && i === 4 ? ' --save' : ''}`)));
  const equal = comparisons.map(({ output }) => Number(output.match(/^(\d+) de 5000 iguales/m)?.[1] ?? 0)).reduce((a, b) => a + b);
  const percent = equal / 200;
  print(`\nDaños iguales a los del simulador: ${equal} de 20000 (${percent.toFixed(2)} %)`);
  for (const { ok, output } of comparisons) print(ok ? output.split('\n').filter(line => line.startsWith('  ')).join('\n') : output);

  const [tests, build] = await Promise.all([attempt('npm test'), attempt('npm run build')]);
  const browser = build.ok ? await attempt('npm run -s test:browser') : { ok: false, output: 'No se ha podido abrir: no compila' };
  for (const { ok, output } of [tests, build, browser]) print(ok ? output.split('\n').at(-1) : `\n${output}`);

  if (percent < MIN_EQUAL || !tests.ok || !build.ok || !browser.ok) {
    print(`\nRESULTADO: FALLA. No se ha guardado nada.${percent < MIN_EQUAL ? ` Los daños bajan del ${MIN_EQUAL} %.` : ''}`);
    await finish('falla');
  }
  if (!changed) {
    print('\nRESULTADO: SIN CAMBIOS. La página está al día.');
    await finish('sin-cambios');
  }
  await run(`git switch -q -C ${branch}`);
  await run('git add package.json package-lock.json src/data/champions.json tests/damage-cases.json vendor public/sprites');
  await run(`git commit -q -m "Datos de Showdown: ${after.format}"`);
  print(`\nRESULTADO: HAY CAMBIOS y todo funciona. Guardados sin publicar en la rama ${branch}.`);
  await finish('cambios', branch);
} catch (error) {
  print(`\nRESULTADO: FALLA. ${error.message}\n${error.stdout ?? ''}`);
  await finish('falla');
}
