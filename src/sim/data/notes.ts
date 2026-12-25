/** What the dead left written down. Every one tells a little of the story and something worth knowing. */
export type NoteId = 'carter' | 'gatekeeper' | 'cook' | 'priest' | 'armourer' | 'wrecker' | 'chaplain' | 'smuggler' | 'log';

export interface NoteDef {
  id: NoteId;
  look: 'scroll' | 'note';
  title: string;
  /** Paragraphs. */
  text: string[];
  /** The useful part, said plainly. */
  hint: string;
}

export const NOTES: Record<NoteId, NoteDef> = {
  carter: {
    id: 'carter',
    look: 'note',
    title: "The carter's warning",
    text: [
      'Whoever finds my fire, keep it lit and keep your back to it.',
      'I sold salt fish to this keep for twenty years. Then the sea came up through its floors in a single night, and a ship came in on it with nobody living aboard. My brother went to see. I have waited nine days.',
    ],
    hint: 'No chest opens while anything in its room still moves. Clear the room first.',
  },
  gatekeeper: {
    id: 'gatekeeper',
    look: 'scroll',
    title: "The gatekeeper's last watch",
    text: [
      'Third bell. Water in the lower passage, and it is salt.',
      'Fourth bell. I have set the old spikes in the corridors. They will not tell the crew from us, and I no longer care. Let the captain walk over his own dead to reach me.',
    ],
    hint: 'Spikes rattle before they rise. Wait for them to drop, or lead your foes across.',
  },
  cook: {
    id: 'cook',
    look: 'note',
    title: "The ship's cook, to his wife",
    text: [
      'We have shut him in, Marit. Three of us broke the key to his hall and hid the pieces in three chests. He cannot drown and he cannot leave.',
      'The chests do not stay where we put them. I think the tide moves them. And there is one more now than we brought ashore.',
    ],
    hint: 'One chest is not a chest. Watch it a while: it breathes.',
  },
  priest: {
    id: 'priest',
    look: 'scroll',
    title: 'A roll of the buried',
    text: [
      'Eleven sailors laid in stone, with prayers. Two that we could not find.',
      'Added below, in another hand: Found them. They were under the water, standing up.',
    ],
    hint: 'Rings on still water mean a drowned man beneath. Meet him on dry floor, where you are quicker.',
  },
  armourer: {
    id: 'armourer',
    look: 'note',
    title: "The armourer's complaint",
    text: [
      'My lord had his guard sealed into their harness so that none could run. It is the best plate I ever made. I am sorry for that now.',
      'I made the front to turn anything. He never paid me for the back.',
    ],
    hint: 'Armour turns blows from the front. Get behind it, stagger it, or hold your strike for a heavy one.',
  },
  wrecker: {
    id: 'wrecker',
    look: 'note',
    title: "The wreckers' tally",
    text: [
      'Put out the harbour light, as agreed. Lit ours on the rocks. One ship, Dutch, rich in the water. All hands lost but the captain, who stood at the wheel and swore he would make this port if it took him until the end of the world.',
      'Paid in full by the lord of Satis.',
    ],
    hint: 'Traps do not take sides. A blade on a chain will cut whoever is chasing you.',
  },
  chaplain: {
    id: 'chaplain',
    look: 'scroll',
    title: "The chaplain's confession",
    text: [
      'I knew about the light, and I blessed the money. Smugglers carried it out through my own north wall, and I had the stones put back with poor mortar.',
      'I hear the draught in it at night. It sounds like someone breathing in to speak.',
    ],
    hint: 'The cracked stones in the north wall will fall to one heavy blow.',
  },
  smuggler: {
    id: 'smuggler',
    look: 'scroll',
    title: 'A page from the hoard',
    text: [
      'Left behind, one chest, too heavy to run with.',
      'Willem saw the captain cut to half of himself by the guard. He did not fall. He raised his hand, and a ship that was not there fired every gun it had. Watch the floor, Willem said. The shot shows you where it means to land.',
    ],
    hint: 'At half health the Dutchman calls his ship. Keep moving, and stay out of the red rings.',
  },
  log: {
    id: 'log',
    look: 'scroll',
    title: "The captain's log",
    text: [
      'No date. No wind. I have made port, and there is no one here to take my rope.',
      'They think a lock keeps me in. I am waiting for whoever put out the light. There are four floors beneath this one, and he has gone down to the last of them.',
    ],
    hint: 'No shield stops the anchor. Stand close when he whirls it, and step aside when he throws it.',
  },
};
