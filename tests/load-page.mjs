// Carga los módulos de la página sin navegador
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

export const loadPage = async () => {
  const vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, ws: false, hmr: false }, optimizeDeps: { noDiscovery: true },
  });
  const files = ['AdvancedMode.tsx', 'components/TeamPanel.tsx', 'core/damage.ts', 'core/nucleo.tsx', 'data/pokedex.ts',
    'data/moves.ts', 'data/items.ts', 'data/lista-champions.ts', 'data/builds.ts'];
  const page = {};
  for (const file of files) Object.assign(page, await vite.ssrLoadModule(`/src/${file}`));
  return { ...page, close: () => vite.close() };
};
