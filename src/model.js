// Small offline multinomial Naive Bayes model for the demo's Chinese intent vocabulary.
// It selects authored dialogue by intent and permitted world facts.
const corpus={
  train:['车什么时候来','列车几点到','火车会开吗','还能坐车出发吗','今晚会有车吗','还有多久到站'],
  person:['你是谁','你叫什么名字','阿澄你好','你为什么在这里','站长是谁','介绍一下你自己'],
  key:['钥匙有什么用','谁拿着铜钥匙','钥匙该给谁','我该怎么做','怎么开门','下一步呢'],
  sky:['云汀站在哪里','票上写着什么','灯塔为什么亮了','云海里有什么','目的地是什么','车票能去哪']
};
const tokens=s=>Array.from(s.toLowerCase().replace(/[\s？！，。,.?!]/gu,''));
const vocab=new Set(tokens(Object.values(corpus).flat().join('')));
const classes=Object.entries(corpus).map(([label,lines])=>{
  const chars=tokens(lines.join(''));
  const freq=new Map();
  for(const c of chars) freq.set(c,(freq.get(c)??0)+1);
  return {label,freq,total:chars.length+vocab.size};
});

export function predict(text) {
  const chars=tokens(text).filter(c=>vocab.has(c));
  let best='key',score=-Infinity;
  for(const item of classes){
    const value=chars.reduce((sum,c)=>sum+Math.log(((item.freq.get(c)??0)+1)/item.total),0);
    if(chars.length && value>score){best=item.label;score=value;}
  }
  return best;
}

export function offline({character,facts:f,utterance}){
  const intent=predict(utterance);
  if(character==='keeper@1'){
    const line=intent==='person'?'我叫舟白，替云汀站照看这座灯塔。':
      f.beacon==='amber'?'灯塔亮了。把票举起来，看看背面多了哪一站。':'票根上的潮水还没干，等灯塔亮起来吧。';
    return {line,emotion:'warm'};
  }
  if(intent==='person')return {line:'我叫阿澄。这扇窗里，我等了七年。',emotion:'quiet'};
  if(intent==='sky')return {line:'云汀站在云海上。下车时别忘了让舟白给车票盖个章。',emotion:'curious'};
  const train={approaching:'听，列车正在进站。',docked:'车门开了，去云汀站吧。',departed:'下一次相遇，也许要等到明天。'};
  return {line:train[f.train]??(intent==='train'?'蓝灯还没亮。把铜钥匙交给我，列车就能进站。':'你手里的铜钥匙能点亮信号灯。'),emotion:'quiet'};
}

export async function infer(input,adapter,signal) {
  if(!adapter) return offline(input);
  // A user-configured service implements character.dialogue/1 directly.
  const res=await fetch(adapter,{method:'POST',redirect:'error',signal,
    headers:{'content-type':'application/json'},body:JSON.stringify(input)});
  if(!res.ok) throw new Error('ADAPTER_OFFLINE');
  return res.json();
}
