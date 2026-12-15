// A model can suggest only read tools. Arguments are matched against the live inventory.
const samples={
  brief:['生成运维简报','过去24小时情况','汇总今天的运行记录','运行报告','值班交接'],
  health:['检查所有世界的健康状态','巡检所有节点','哪些世界离线了','全网运行情况怎么样','有没有异常故障','服务正常吗','哪些连接中断了','统计在线数量','世界状态'],
  routes:['如何到达这个世界','查询传送门','通往哪里','入口和出口','有哪些路线','世界关系','怎么去','从哪来','连接哪些地方','星门列表','怎么返回雾港'],
  incidents:['近期异常记录','之前有什么故障','历史告警','掉线历史','最近恢复了什么','最近的事件','查维护记录','上次离线时间','巡检历史'],
  memory:['查询长期记忆','运维笔记','有哪些备注','还记得什么','查找记录的内容','历史备忘'],
  impact:['影响哪些世界','暂停入场前评估影响','故障影响范围','哪些世界依赖它'],
  audit:['管理操作日志','谁执行过操作','查看审计','管理任务记录','操作历史','最近的任务']
};
const grams=s=>{
  const v=Array.from(s.replace(/[\s，。？,.!?]/g,''));
  return new Set([...v,...v.slice(1).map((c,i)=>v[i]+c)]);
};
const examples=Object.entries(samples).flatMap(([intent,list])=>list.map(text=>[intent,grams(text)]));
function classify(s){
  const words=grams(s);
  let score=0,choice=null;
  for(const [name,set] of examples){
    const hits=[...set].filter(g=>words.has(g)).reduce((sum,g)=>sum+g.length,0);
    const weight=hits/Math.sqrt(Math.max(1,words.size)*set.size);
    if(hits>=2&&weight>score){choice=name;score=weight;}
  }
  return score>=0.25?choice:null;
}
export function targets(text,worlds){
  const s=text.toLowerCase();
  return worlds.filter(w=>s.includes(w.title.toLowerCase())||s.split(/[^a-z0-9_-]+/).includes(w.id));
}
export async function intent(text,worlds,adapter){
  if(adapter){
    try{
      const prompt={profile:'atlas.intent/1',text,tools:Object.keys(samples),worlds:worlds.map(({id,title})=>({id,title}))};
      const chat=typeof adapter==='object';
      const payload=chat?{model:adapter.model,temperature:0,max_tokens:80,messages:[
        {role:'system',content:'你是 OASIS 运维意图分类器。只能返回一个 JSON 对象 {"tool":"工具名"}。仅允许使用以下只读工具。brief 值班简报，health 诊断，routes 路线，incidents 事件，impact 依赖分析，memory 笔记，audit 审计。无法判断时返回 {}。'},
        {role:'user',content:JSON.stringify(prompt)}
      ]}:prompt;
      const response=await fetch(chat?adapter.url:adapter,{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
        headers:{'content-type':'application/json'},
        body:JSON.stringify(payload)});
      if(response.ok){
        const reply=await response.json();
        const {tool}=chat?JSON.parse(reply.choices[0].message.content):reply;
        if(typeof tool==='string'&&Object.hasOwn(samples,tool))return {tool,source:'模型适配器'};
      }
    }catch{/* Local classification remains available. */}
  }
  const source=adapter?'本地回退':'本地意图识别';
  const tool=/简报|日报|交接|报告/.test(text)?'brief':/影响|依赖|波及/.test(text)?'impact':/审计|操作日志/.test(text)?'audit':/记忆|笔记|备忘|备注/.test(text)?'memory':
    /历史|事件|告警|上次|近期|最近/.test(text)?'incidents':
    /入口|出口|怎么去|路线|星门|传送门|关系|连接到|前往|直达|去往|到达/.test(text)?'routes':
    /巡检|检查|状态|在线|离线|异常|健康|故障|延迟|诊断/.test(text)?'health':
    classify(text)??(targets(text,worlds).length?'health':'help');
  return {tool,source};
}
export function routeText(worlds,edges,focus){
  const name=id=>worlds.find(w=>w.id===id)?.title??id;
  if(focus.length===2){
    const [a,b]=focus;
    const queue=[[a.id,[]]],seen=new Set([a.id]);
    for(const [node,path] of queue){
      if(node===b.id)return path.map(e=>name(e.from)+' → '+name(e.to)+' · '+e.label).join('\n');
      for(const e of edges.filter(e=>e.from===node)){
        const w=worlds.find(x=>x.id===e.to);
        if(!w?.online||w.until||seen.has(e.to))continue;
        seen.add(e.to);queue.push([e.to,[...path,e]]);
      }
    }
    return name(a.id)+' 到 '+name(b.id)+' 暂无可用的有向路线。';
  }
  const relevant=focus.length?edges.filter(e=>e.from===focus[0].id||e.to===focus[0].id):edges;
  return relevant.map(e=>name(e.from)+' → '+name(e.to)+' · '+e.label+
    (worlds.find(w=>w.id===e.to)?.until?'（暂停入场）':'')).join('\n')||'未找到相关路线。';
}
export function impact(s,id){
  const names=new Map(s.worlds.map(w=>[w.id,w.title]));
  if(id==='host')return '宿主状态未知，暂停判断下游世界，等待恢复连接。';
  if(id==='voice')return '世界入口仍可使用，角色对话可使用预录回退。';
  const incoming=s.edges.filter(e=>e.to===id);
  const reachable=skip=>{
    const seen=new Set(skip==='fogharbor'?[]:['fogharbor']);
    for(const from of seen)for(const e of s.edges)if(e.from===from&&e.to!==skip)seen.add(e.to);
    return seen;
  };
  const remaining=reachable(id),lost=[...reachable()].filter(x=>x!==id&&!remaining.has(x));
  const sources=[...new Set(incoming.map(e=>names.get(e.from)))];
  return names.get(id)+' · 按登记路线推算，停止入场将影响 '+incoming.length+' 条入站路线。'+
    (sources.length?'来源为'+sources.join('、')+'。':'')+
    (lost.length?'从雾港还会失去通往'+lost.map(x=>names.get(x)).join('、')+'的路线。':'其他世界从雾港仍有可达路线。');
}
export function healthText(s,focus){
  if(s.stale)return '宿主暂时无法连接。保留上一次观测，当前世界状态未知。';
  const list=focus.length?focus:s.worlds;
  const down=list.filter(w=>!w.online),paused=list.filter(w=>w.until);
  const lines=[(focus.length?list.map(w=>w.title).join('、')+' · ':'')+(list.length-down.length)+' / '+list.length+' 个世界在线。'];
  if(down.length){
    lines.push('无法验证连接 · '+down.map(w=>w.title).join('、'));
    const count=s.edges.filter(e=>down.some(w=>w.id===e.to)).length;
    lines.push('影响 '+count+' 条入站路线。建议复查对应节点的服务状态。');
  }
  if(paused.length)lines.push('暂停入场 · '+paused.map(w=>w.title).join('、'));
  if(!s.voice.online)lines.push('角色服务失联，对话将使用回退内容。');
  if(!focus.length&&!down.length&&!paused.length&&s.voice.online)lines.push('共 '+s.edges.length+' 条有向路线，角色服务在线。');
  for(const w of focus)lines.push(w.id+' · '+(w.engine==='godot'?'Godot Web':'Three.js')+
    (w.ms==null?'':' · 探测 '+w.ms+' ms')+' · '+s.edges.filter(e=>e.to===w.id).length+' 条入站路线');
  return lines.join('\n');
}
