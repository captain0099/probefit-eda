import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { table, parseProbes, probeCSV, csv } from '../src/csv.mjs';
import { loadBoard } from '../src/files.mjs';

const root=new URL('../examples/PF-Link/',import.meta.url);
test('all 79 native CSV points agree with their board, including negative coordinates',()=>{
  let total=0;
  for(const name of ['A_Base','B_Frame','C_ECO','D_Datum','E_Overlap']){
    const pts=parseProbes(fs.readFileSync(new URL('evidence/'+name+'.csv',root),'utf8'));
    const board=loadBoard(new URL('PF-Link.eprj3',root),name);
    assert.equal(pts.length,board.stats.tests);
    for(const p of pts){
      const actual=board.pads.find(q=>q.key===p.id);
      assert.deepEqual([actual.net,actual.side,actual.x,actual.y],[p.net,p.side,p.x,p.y]);
      total++;
    }
  }
  assert.equal(total,79);
});
test('quoted cells, formula-safe exports and precise fixture round trips',()=>{
  const list=[{id:'P"2',net:'=A,1',x:-1.1,y:3.1,side:'bottom',radius:.23,pad:'TP3'},
    {id:'-x',net:'+3V3',x:4,y:2,side:'top',radius:undefined,pad:null}];
  const out=probeCSV(list);
  assert.match(out,/'\+3V3/);
  assert.deepEqual(parseProbes(out),list);
  assert.equal(table(csv([['a','b'],['x\ny','"quoted"']]))[0].a,'x\ny');
  assert.equal(table('Name\tN\r\nx\t3')[0].n,'3');
});
test('reject invalid units, missing values, aliases and duplicated pins',()=>{
  const flat='id,net,x_mm,y_mm,side\n';
  for(const line of ['p,N,,1,top','p,N,2mil,1,top','p,N,NaN,1,top','p,N,2,2,right','p,N,1,1,top\np,N,1,2,top','"p,N,1,2,top'])
    assert.throws(()=>parseProbes(flat+line),e=>e.code.startsWith('CSV_'));
  assert.throws(()=>parseProbes('Number,Net,Center X,Center Y,Layer\nT,GND,2,5 mil,Top'),{code:'CSV_UNIT'});
  assert.throws(()=>parseProbes('Net,Net\nGND,GND'),{code:'CSV_HEADER'});
});
