/** What things are called. Everything here is drawn at random, so any two words side by side have to make sense. */
import type { Make } from './arms';

/** A tired one: "Salt-Eaten Broadsword". */
const METAL = ['Rusted', 'Notched', 'Salt-Eaten', 'Gaol-Forged', 'Pitted', 'Ill-Tempered'];
const WOODEN = ['Splintered', 'Tar-Black', 'Driftwood', 'Worm-Bored', 'Green-Cut'];
const PLAIN = ['Weathered', "Conscript's", "Deserter's", "Dead Man's", 'Twice-Mended', 'Bilge-Stained', "Crofter's", 'Borrowed', 'Unblessed', 'Gutter-Found'];
export const WORN: Record<Make, readonly string[]> = {
  blade: [...METAL, ...PLAIN],
  blunt: [...METAL, ...PLAIN],
  staff: [...WOODEN, ...PLAIN],
  bow: [...WOODEN, ...PLAIN],
  shield: [...METAL, 'Splintered', ...PLAIN],
  focus: ['Smoke-Dark', 'Water-Stained', ...PLAIN],
  quiver: ['Rat-Gnawed', 'Sun-Cracked', ...PLAIN],
};

/** One with a past: "Hangman's Broadsword", "Broadsword of the Ninth Bell". Trades and moods only: people and places of the story are not for this list to invent. */
export const OWNERS = ["Hangman's", "Gravedigger's", "Ferryman's", "Widow's", "Exile's", "Heretic's", "Pilgrim's", "Executioner's", "Oathbreaker's", "Poacher's", "Penitent's", "Wanderer's"];
export const PLACES = [
  'of the Ninth Bell', 'of Broken Vows', 'of the Long Vigil', 'of Hollow Saints', 'of Cold Hearths', 'of the Unburied', 'of Quiet Graves',
  'of the Thirteenth Hour', 'of Bitter Winters', 'of the Forsworn', 'of Lost Causes', 'of the Last Watch', 'of Empty Thrones', 'of Slow Rain',
];

/** One that has earned a name of its own: "Mournrend", "Gravewick". */
export const FIRSTS = ['Mourn', 'Grave', 'Salt', 'Tide', 'Ash', 'Oath', 'Wolf', 'Crow', 'Rime', 'Hollow', 'Dusk', 'Bone', 'Vow', 'Gallow', 'Thorn', 'Wither', 'Bleak', 'Raven', 'Cinder', 'Dirge', 'Brine', 'Sorrow', 'Pall', 'Gloam'];
export const SECONDS: Record<Make, readonly string[]> = {
  blade: ['rend', 'fang', 'bite', 'shear', 'kiss', 'edge', 'whisper', 'tongue', 'sliver', 'reaver'],
  blunt: ['toll', 'knell', 'breaker', 'fall', 'weight', 'verdict', 'crown', 'fist'],
  staff: ['wick', 'brand', 'bough', 'spire', 'root', 'candle', 'kiln', 'pyre'],
  bow: ['string', 'wail', 'flight', 'lash', 'song', 'sigh', 'limb'],
  shield: ['wall', 'gate', 'ward', 'bulwark', 'door', 'shell', 'face', 'keep'],
  focus: ['psalm', 'eye', 'lantern', 'chant', 'heart', 'hymn', 'veil'],
  quiver: ['quill', 'flock', 'thorns', 'sting', 'rain', 'feather'],
};

/** What a legend is called after its name: "Mournrend, Heir to No Throne". */
export const TITLES = [
  "the Storm's Last Word", 'Heir to No Throne', 'the Unforgiven', 'Ender of Vigils', "the King's Regret", 'Mercy of the Deep', 'the Candle Unlit', 'the Seventh Silence',
  'Crown of the Forsworn', 'the Winter That Stayed', 'Sorrow Without End', 'the Long Farewell', 'Bane of the Faithless', 'Last to Kneel', 'the Dawn Denied', 'Keeper of No Peace',
];
