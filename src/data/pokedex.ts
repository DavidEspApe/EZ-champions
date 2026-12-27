import data from './champions.json';

export interface PokemonEntry {
  id: string;
  name: string;
  types: string[];
  baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  abilities: string[];
  weightkg: number;
  learnset: string[];
  sprite: string;
  megaStone?: string;
}

// Pokémon legales en la regulación actual. Los datos los genera "npm run update-data" desde Showdown.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const POKEDEX: Record<string, any> = {};

for (const [id, entry] of Object.entries(data.pokemon)) {
  POKEDEX[id] = { ...entry, id, sprite: `https://play.pokemonshowdown.com/sprites/${entry.sprite}` } satisfies PokemonEntry;
}

// Otros nombres de la misma entrada (Sinistcha-Masterpiece, Basculegion...). No salen en las listas.
for (const [alias, id] of Object.entries(data.aliases)) {
  if (!POKEDEX[alias]) Object.defineProperty(POKEDEX, alias, { value: POKEDEX[id], enumerable: false });
}
