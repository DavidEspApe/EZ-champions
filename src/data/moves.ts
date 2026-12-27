import data from './champions.json';

// Movimientos de la regulación actual. Los datos los genera "npm run update-data" desde Showdown.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const MOVES_DB: Record<string, any> = {};

for (const [id, move] of Object.entries(data.moves)) MOVES_DB[id] = { id, ...move };
