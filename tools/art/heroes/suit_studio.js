import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Figure } from '../../../src/client/world/figure';
import { assemble, loadArms } from '../../../src/client/world/cast';
import { model, skin } from '../../../src/client/world/load';

const send=(name,body)=>fetch('/'+name,{method:'POST',body});
async function render() {
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(1440,560);renderer.setClearColor(0x464952);
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;
  const env=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
  const arms=await loadArms(env);
  for(const key of window.keys){
    const hero=key.split('_')[0];
    const cast=assemble(hero,await model(key),await skin(key),await skin(hero+'_cloth'),env,
      {model:await model(hero+'_head'),skin:await skin(hero+'_head')});
    const [weapon,off]=({knight:['armingsword','buckler'],paladin:['mace','heater'],mage:['staff','tome'],warlock:['skullcrook','grimoire'],archer:['longbow','quiver']})[hero];
    const scene=new T.Scene();
    for(const [x,y,z,c,p] of [[4,5,2,0xffe8cf,2.8],[-3,4,-3,0xb6ddff,3],[2,1,-4,0xd6ddff,1]]){
      const l=new T.DirectionalLight(c,p);l.position.set(x,y,z);scene.add(l);
    }
    const attack=cast.clips.attack1;
    for(let i=0;i<3;i++){
      if(i===1)cast.clips.idle=[attack[Math.floor(attack.length/2)],attack[0]];
      const fig=new Figure(cast,arms,{kind:'player',facing:0},true);
      fig.still({weapon:{base:weapon},offhand:{base:off}},0,0);
      scene.add(fig.group);
      const cam=new T.OrthographicCamera(-.90,.90,1.05,-1.05,.05,20);
      cam.position.set(...[[4,1.65,1.6],[3.8,2,-2],[-4,2.4,1.9]][i]);cam.lookAt(0,.89,0);
      renderer.setViewport(i*480,0,480,560);renderer.setScissor(i*480,0,480,560);renderer.setScissorTest(true);
      renderer.render(scene,cam);fig.dispose();
    }
    await send(key,await new Promise(r=>renderer.domElement.toBlob(r)));
  }
  await send('done','done');
}
render().catch(e=>send('error',e.stack||String(e)));
