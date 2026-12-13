const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
global.window=global;for(const file of ['game-data.js','game-engine.js'])vm.runInThisContext(fs.readFileSync(require('node:path').join(__dirname,'../docs',file),'utf8'));
const E=KHEngine,online={a:true,b:true,c:true,d:true,e:true};
for(const mode of ['shared','individual','random']){
 const r=E.create('ABCDE','a');for(const id of Object.keys(online))E.member(r,id,{type:'join',name:id,avatar:0},1);E.member(r,'tv',{type:'spectate'},1);
 E.action(r,'a',{type:'settings',settings:{mode,impostors:2,rounds:1}},1,online);E.action(r,'a',{type:'start'},1,online);
 assert.equal(r.phase,'reveal');assert.equal(r.impostors.length,2);assert.equal(E.view(r,'tv',1,online).secret,undefined);assert.equal(E.view(r,'tv',1,online).players.length,0);
 assert.throws(()=>E.action(r,'b',{type:'reset'},2,online));E.clock(r,7,online);assert.equal(r.phase,'draw');
 while(r.phase==='draw'){const id=r.mode==='shared'?r.order[r.turn]:r.order.find(x=>!r.done.includes(x));const ink={id:'line-1',points:[[0.1,0.2],[0.5,0.6]],size:10,alpha:1,color:'#202036',erase:false,tool:'pen'};E.action(r,id,{type:'stroke',stroke:ink},8,online);E.action(r,id,{type:'undo'},8,online);E.action(r,id,{type:'redo'},8,online);E.action(r,id,{type:'done'},8,online);}
 assert.equal(r.phase,'vote');const first=r.order[0],own=r.mode==='individual'?r.aliases[first]:first;assert.throws(()=>E.action(r,first,{type:'vote',target:own},9,online));
 for(const id of r.order){const target=r.order.find(x=>x!==id);E.action(r,id,{type:'vote',target:r.mode==='individual'?r.aliases[target]:target},9,online);}
 assert.equal(r.phase,'final');assert.equal(E.view(r,'tv',9,online).result.impostors,undefined);let score=JSON.stringify(r.players);assert.throws(()=>E.action(r,first,{type:'vote',target:own},10,online));assert.equal(JSON.stringify(r.players),score);
 E.action(r,'a',{type:'reset'},11,online);assert.equal(r.phase,'lobby');assert.equal(r.round,0);assert.throws(()=>E.action(r,'a',{type:'settings',settings:{mode:'solo'}},11,online));
}
console.log('PASS: shared, individual, random; reveal, drawing, undo/redo, voting, result, reset, spectator privacy, permissions.');
