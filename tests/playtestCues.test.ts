import {expect, it} from 'vitest';
import {Sound} from '../src/client/audio/sound';
import {boonNote} from '../src/sim/data/boons';
import {CLASS_IDS} from '../src/sim/data/classes';
import {Simulation} from '../src/sim/world';
import {NO_INPUT} from '../src/sim/types';
import {buildKeep} from './keep';

it('states the Strong Rum bonus unambiguously', () => {
  expect(boonNote('brew', false)).toBe('Flasks and prayers heal 25% more.');
});
it.each(CLASS_IDS)('chimes only for my fully drawn %s attack, once per hold', id => {
  const sim = new Simulation(buildKeep());
  const me = sim.addPlayer('local',id);
  const sound = new Sound(sim.dungeon);
  const play = (ticks:number, attack:boolean) => {
    for (let i=0;i<ticks;i++) for(const ev of sim.step({local:{...NO_INPUT,attack}})) {
      if (ev.type === 'charged') sound.handle(ev,sim.state,me.id);
    }
  };
  sound.handle({type:'charged',actorId:me.id+1},sim.state,me.id);
  play(5,true);
  play(60,false);
  expect(sound.played).not.toHaveProperty('chargeReady');
  play(115,true);
  expect(sound.played).toHaveProperty('chargeReady',1);
  play(90,false);
  play(115,true);
  expect(sound.played).toHaveProperty('chargeReady',2);
});
