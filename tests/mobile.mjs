// Comprueba la página en varios tamaños de móvil y tableta: nada se sale de la pantalla y todo se puede tocar.
//   npm run build && npm run test:mobile   (SHOTS=carpeta guarda capturas)
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const TEAM = `Heatran @ Heatranite
EVs: 32 SpA / 32 Spe
Timid Nature
- Heat Wave
- Earth Power
- Flash Cannon
- Protect

Goodra-Hisui @ Assault Vest
EVs: 32 HP
- Draco Meteor
- Flash Cannon

Dondozo @ Leftovers
- Wave Crash

Latios @ Choice Specs
- Draco Meteor`;
const SIZES = [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390]];

const server = await preview({
  root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', preview: { port: 4699, open: false },
});
const launch = channel => puppeteer.launch({ channel, headless: true, args: process.env.CI ? ['--no-sandbox'] : [] });
const browser = await launch('chrome').catch(() => launch('msedge'));
const failures = [];
const pause = ms => new Promise(done => setTimeout(done, ms));

// Se ejecuta dentro de la página
const findProblems = () => {
  const view = document.documentElement.clientWidth;
  const found = [];
  // Lo que está dentro de una tira que se desliza puede salirse
  const slides = element => {
    for (let e = element.parentElement; e && e !== document.body; e = e.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth) return true;
    }
    return false;
  };
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
    if ((r.right > view + 1 || r.left < -1) && !slides(e)) {
      found.push(`se sale: ${e.tagName} "${e.innerText?.slice(0, 20) ?? ''}" ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    if (e.tagName === 'BUTTON' && (r.height < 28 || r.width < 27)) {
      found.push(`muy pequeño: "${e.innerText || e.title}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  return found.slice(0, 5);
};

const review = async ([width, height]) => {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height, isMobile: true, hasTouch: true });
  page.on('pageerror', error => failures.push(`${width}: ${error.message}`));
  const check = async name => {
    await pause(250);
    for (const problem of await page.evaluate(findProblems)) failures.push(`${width}x${height} ${name}: ${problem}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${width}-${name}.png`, fullPage: width === 390 });
  };
  const tap = async (label, selector = 'button') => {
    const handle = await page.evaluateHandle((label, selector) => [...document.querySelectorAll(selector)]
      .find(e => e.getBoundingClientRect().width && (e.innerText.trim() === label || e.title === label)), label, selector);
    if (!handle.asElement()) throw new Error(`no se ve el botón ${label}`);
    await handle.asElement().tap();
    await pause(250);
  };
  try {
    await page.goto(server.resolvedUrls.local[0], { waitUntil: 'load' });
    await page.waitForSelector('[role=tab]');
    for (const [tab, member] of [['A', 0], ['B', 1]]) {
      await tap(tab, '[role=tab]');
      await tap('Import Showdown Team');
      await check(`${tab}-importar`);
      await page.evaluate(team => {
        const area = document.querySelector('textarea[placeholder*="Multiple"]');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, team);
        area.dispatchEvent(new Event('input', { bubbles: true }));
      }, TEAM);
      await tap('Import');
      const visible = [];
      for (const slot of await page.$$('.cursor-pointer.h-16')) if (await slot.boundingBox()) visible.push(slot);
      await visible[member].tap({ offset: { x: 10, y: 40 } });
      await check(tab);
      await tap('Load');
      await check(`${tab}-cargar`);
      await tap('Load');
    }
    await tap('Field', '[role=tab]');
    await check('Field');
    await tap('Damage', '[role=tab]');
    await check('Damage');
    const damage = (await page.evaluate(() => document.body.innerText)).match(/[1-9][\d.]*% - [\d.]+%/g) ?? [];
    if (damage.length < 5) failures.push(`${width}: faltan daños (${damage.length})`);
    await tap('App Guide');
    await check('Guia');
    await page.reload({ waitUntil: 'load' });
    await tap('Speed');
    await pause(1200);
    await check('Speed');
    await tap('Feedback');
    await check('Feedback');
  } catch (error) {
    failures.push(`${width}x${height}: ${error.message}`);
  }
  await context.close();
};

await Promise.all(SIZES.map(review));
await browser.close();
await server.close();
console.log(failures.length ? `FALLA en móvil:\n${failures.join('\n')}` : `Móvil y tableta correctos en ${SIZES.length} tamaños.`);
process.exit(failures.length ? 1 : 0);
