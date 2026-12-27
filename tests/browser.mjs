// Abre la página ya compilada en Chrome (o Edge) y comprueba que se puede usar.
//   npm run build && npm run test:browser
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const TEAM_A = `Heatran @ Heatranite
EVs: 32 SpA / 32 Spe
Timid Nature
- Heat Wave
- Earth Power

Dondozo @ Assault Vest
- Wave Crash`;
const TEAM_B = `Goodra-Hisui @ Assault Vest
EVs: 32 HP
- Draco Meteor`;

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await preview({ root, logLevel: 'error', preview: { port: 4599, open: false } });
const launch = channel => puppeteer.launch({ channel, headless: true, args: process.env.CI ? ['--no-sandbox'] : [] });
const browser = await launch('chrome').catch(() => launch('msedge'));
const failures = [];
const check = (name, ok, detail = '') => ok || failures.push(`${name}${detail ? `: ${detail}` : ''}`);

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 1200 });
  page.on('pageerror', error => failures.push(`Error de la página: ${error.message}`));
  const text = () => page.evaluate(() => document.body.innerText);
  const brokenImages = async () => {
    await page.waitForFunction(() => [...document.images].every(image => image.complete), { timeout: 30000 });
    return page.evaluate(() => [...new Set([...document.images].filter(image => !image.naturalWidth).map(image => image.src))]);
  };
  const clickButton = (label, index = 0) => page.evaluate((label, index) => {
    const button = [...document.querySelectorAll('button')].filter(b => b.textContent.trim().toLowerCase() === label.toLowerCase())[index];
    if (!button) throw new Error(`No está el botón ${label}`);
    button.click();
  }, label, index);
  const pause = ms => new Promise(done => setTimeout(done, ms));

  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'load' });
  await page.waitForFunction(() => /damage exchange/i.test(document.body.innerText), { timeout: 15000 });

  for (const [index, team] of [TEAM_A, TEAM_B].entries()) {
    await page.evaluate(index => document.querySelectorAll('button[title="Import Showdown Team"]')[index].click(), index);
    await page.waitForSelector('textarea[placeholder*="Multiple"]');
    await page.evaluate(team => {
      const area = document.querySelector('textarea[placeholder*="Multiple"]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, team);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }, team);
    await pause(150);
    await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Import').at(-1).click());
    await pause(400);
    await page.evaluate(title => {
      const heading = [...document.querySelectorAll('h3')].filter(h => h.textContent.trim().toUpperCase() === title).at(-1);
      heading.parentElement.parentElement.querySelector('img').closest('div').click();
    }, index ? 'TEAM B' : 'TEAM A');
    await pause(400);
  }
  await clickButton('Mega Evolve');
  await pause(500);
  const advanced = await text();
  check('Importar y megaevolucionar', advanced.includes('Heatran-Mega') && advanced.includes('Goodra-Hisui'));
  check('Cálculo de daños', (advanced.slice(advanced.search(/damage exchange/i)).match(/[1-9][\d.]*% - [\d.]+%/g) ?? []).length >= 3);
  let broken = await brokenImages();
  check('Imágenes rotas en Advanced', !broken.length, broken.slice(0, 10).join(', '));

  await clickButton('Speed');
  await page.waitForFunction(() => /speed tiers/i.test(document.body.innerText), { timeout: 10000 });
  await pause(1500);
  broken = await brokenImages();
  check('Imágenes rotas en Speed', !broken.length, broken.slice(0, 10).join(', '));
  check('Pantalla de error', !(await text()).includes('Something went wrong'));
  if (process.env.SCREENSHOT) writeFileSync(process.env.SCREENSHOT, await page.screenshot());
} catch (error) {
  failures.push(error.message);
} finally {
  await browser.close();
  await server.close();
}

if (failures.length) console.log(`FALLA la página en el navegador:\n${failures.join('\n')}`);
else console.log('La página funciona en el navegador: importar, megaevolucionar, daños, velocidad e imágenes.');
process.exit(failures.length ? 1 : 0);
