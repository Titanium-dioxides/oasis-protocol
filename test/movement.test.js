import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advance} from '../client/movement.js';

test('walk in camera direction, with analog speed and normalized diagonals',()=>{
  const p={x:2,z:6};
  advance(p,[0,-1],Math.PI/2,.1,'fogharbor');
  assert(Math.abs(p.x-1.54)<1e-8);
  assert.equal(p.z,6);
  const q={x:2,z:6};
  advance(q,[1,-1],0,.1,'fogharbor');
  assert(Math.abs(Math.hypot(q.x-2,q.z-6)-.46)<1e-8);
  advance(p,[0,.5],0,.1,'fogharbor');
  assert(Math.abs(p.z-6.23)<1e-8);
});

test('limit stalled frames, stop at walls and slide along the harbor building',()=>{
  const p={x:2,z:-1};
  advance(p,[1,-1],0,10,'fogharbor');
  assert(p.x>2&&p.x<=2.46&&p.z>=-1.05);
  for(let i=0;i<100;i++)advance(p,[-1,0],0,.1,'well');
  assert.equal(p.x,.43);
  assert.equal(p.z,1.9);
  advance(p,[0,0],0,1,'well');
  assert.deepEqual(p,{x:.43,z:1.9});
});
