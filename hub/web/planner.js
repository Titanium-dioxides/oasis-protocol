import {catalog,resolve,spatialPlan} from './composition.js';
import presets from './component-presets.json' with {type:'json'};
import {toComposition,FORMAT} from './components.js';

const scopes={world:'世界',region:'区域',entity:'实体',view:'视图',device:'设备'};
const fieldNames={capacity:'房间人数上限',fps:'每秒帧数',slots:'背包格数'};
const labels={UNSUPPORTED_COMPONENT:'宿主未实现此组件或对象',MISSING_TARGET:'缺少依赖对象',COMPONENT_CONFLICT:'同一对象存在互斥组件',
  COMPONENT_SCOPE:'组件所属对象类型不符',INVALID_CONFIG:'参数超出范围',OBJECT_SCOPE:'对象 ID 或类型无效',DUPLICATE_OBJECT:'对象 ID 已使用',
  MISSING_WORLD:'需要 world 对象',DEPENDENCY_CYCLE:'循环依赖',COMPONENT_VERSION:'请导入 v2 组件清单'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option=(k,name,selected)=>'<option value="'+esc(k)+'"'+(selected?' selected':'')+'>'+esc(name)+'</option>';
const errorText=e=>(labels[e.code]??'清单校验失败')+' '+(e.at??e.code??'请检查文件');
const state={index:0,doc:structuredClone(presets[0].manifest),focus:'player',filter:'',undo:[]};
function load(doc,index){
  state.doc=structuredClone(doc);state.index=index;state.filter='';
  state.focus=doc.objects.find(o=>o.id==='player')?.id??'world';
}
function remember(){
  state.undo.push({doc:structuredClone(state.doc),index:state.index,focus:state.focus});
  if(state.undo.length>24)state.undo.shift();
}
const $=(root,sel)=>root.querySelector(sel);
export function planner(root){
  function problem(msg){const box=$(root,'.plan-error');box.textContent=msg;box.scrollIntoView({block:'nearest'});}
  function draw(){
    const {doc,index,focus}=state,obj=doc.objects.find(o=>o.id===focus);
    let plan,status='',issue='',ready=false;
    try{
      plan=resolve(doc);
      try{
        const spatial=spatialPlan(doc,plan.has('world','space.generated')?'generated':'finite');
        status=spatial.skipped.length?'空间宿主将跳过 '+spatial.skipped.map(x=>x.key).join('、'):'空间宿主支持所选组件';
        ready=true;
      }catch(e){status='空间宿主需适配 · '+errorText(e);}
    }catch(e){issue=errorText(e);}
    const active=(plan?.order??[]).filter(row=>row.id===focus);
    const enabled=new Set(active.map(row=>row.key));
    const choices=[...new Set([...obj.components,...(obj.optional??[]),...enabled,...Object.keys(catalog).filter(k=>catalog[k].scope===obj.scope)])];
    const cards=choices.map(k=>{
      const spec=catalog[k],on=enabled.has(k),required=obj.components.includes(k),optional=obj.optional?.includes(k),auto=on&&!required&&!optional;
      const fields=Object.entries(spec?.fields??{}).map(([key,[lo,hi,value]])=>
        '<label>'+esc(fieldNames[key]??key)+'<input data-param="'+key+'" type="number" min="'+lo+'" max="'+hi+'" value="'+esc(obj.config?.[k]?.[key]??value)+'"></label>').join('');
      return '<div class="plan-row '+(on?'chosen':'')+'" data-key="'+esc(k)+'">'+
        '<div><b>'+esc(spec?.label??k)+'</b> <small>'+esc(k)+' · '+(spec?.owner==='client'?'客户端':spec?'宿主':'扩展')+'</small>'+
        (spec?.requires?'<small>依赖 '+spec.requires.map(d=>esc(catalog[d.split('/').at(-1)]?.label??d)).join('、')+'</small>':'')+'</div>'+
        '<select aria-label="'+esc(spec?.label??k)+'">'+option('off',auto?'自动依赖':'不使用',!required&&!optional)+option('required','必需',required)+option('optional','可选',optional)+'</select>'+
        ((required||optional)?fields:'')+'</div>';
    }).join('');
    const counts=id=>(plan?.order??[]).filter(row=>row.id===id).length;
    root.innerHTML='<div class="heading"><h2>世界组件</h2><div class="tools">'+
      '<button data-plan="undo" '+(state.undo.length?'':'disabled')+'>撤销</button><button data-plan="import">导入清单</button>'+
      '<input type="file" hidden accept=".json,.oasis" id="plan-file"><button data-plan="export" class="primary" '+(plan?'':'disabled')+'>下载清单</button></div></div>'+
      '<section class="plan-intro"><div><small>模板</small><select id="plan-preset" aria-label="世界模板">'+
      (index<0?option(-1,'已导入清单',true):'')+presets.map((p,i)=>option(i,p.title,i===index)).join('')+'</select></div>'+
      '<div><b>'+esc(presets[index]?.description??'在本机编辑导入的组件清单。')+'</b>'+
      '<small>支持导入 JSON 或含组件的 .oasis 包。仅编辑能力清单，不改动剧情。切换模板可撤销。</small></div></section>'+
      '<div class="plan-error" role="alert">'+esc(issue)+'</div>'+
      (plan?'<div class="plan-status"><b>'+plan.order.length+' 个组件实例 · '+plan.order.filter(r=>r.implicit).length+' 个自动依赖</b><span class="'+(ready?'ok':'pending')+'">'+esc(status)+'</span></div>':'')+
      '<div class="plan-grid"><section class="plan-objects"><h3>对象</h3>'+doc.objects.map(o=>
        '<button data-focus="'+esc(o.id)+'" class="'+(focus===o.id?'active':'')+'"><span>'+esc(scopes[o.scope])+' · '+esc(o.id)+'</span><small>'+counts(o.id)+'</small></button>').join('')+
      '<details><summary>＋ 添加对象</summary><form id="plan-add"><label>类型<select name="scope">'+
      Object.entries(scopes).slice(1).map(([k,v])=>option(k,v,false)).join('')+'</select></label>'+
      '<label>对象 ID<input name="id" required pattern="[a-z][a-z0-9_\\-]{0,47}" placeholder="如 train"></label><button>添加</button></form></details>'+
      (focus==='world'?'':'<button data-plan="remove">移除当前对象</button>')+'</section>'+
      '<section class="plan-list"><div class="plan-toolbar"><h3>'+esc(scopes[obj.scope])+' · '+esc(focus)+'</h3>'+
      '<input id="plan-search" type="search" aria-label="搜索组件" placeholder="按名称或 ID 搜索" value="'+esc(state.filter)+'"></div>'+
      '<small>必需组件缺失时阻止加载。可选组件无法安装时整组跳过。取消显式选择后，其他组件仍需要的能力会保留。</small>'+
      '<div class="plan-cards">'+cards+'</div><p class="no-results" hidden>当前对象中没有匹配的组件。</p></section></div>'+
      (plan?'<details class="plan-order"><summary>查看装配顺序与跳过项</summary><ol>'+plan.order.map(r=>'<li><code>'+esc(r.id+' / '+r.key)+'</code>'+(r.implicit?' · 自动依赖':'')+'</li>').join('')+'</ol>'+
      plan.skipped.map(r=>'<p>'+esc(r.id+' / '+r.key+' · '+errorText(r))+'</p>').join('')+'</details>':'');
    filter();
    $(root,'#plan-add').onsubmit=e=>{
      e.preventDefault();const {scope,id}=Object.fromEntries(new FormData(e.target));
      if(doc.objects.length>=256)return problem('最多 256 个对象。');
      if(doc.objects.some(o=>o.id===id)||id==='player'&&scope!=='entity')return problem('请使用唯一的 ID，player 只能用于实体。');
      remember();doc.objects.push({id,scope,components:[]});state.focus=id;state.filter='';draw();
    };
  }
  function filter(){
    let count=0;
    for(const row of root.querySelectorAll('.plan-row')){
      row.hidden=!row.textContent.toLowerCase().includes(state.filter.toLowerCase());
      if(!row.hidden)count++;
    }
    $(root,'.no-results').hidden=!!count;
  }
  root.oninput=e=>{if(e.target.id==='plan-search'){state.filter=e.target.value;filter();}};
  root.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const cmd=b.dataset.plan;
    if(b.dataset.focus){state.focus=b.dataset.focus;state.filter='';draw();return;}
    if(cmd==='undo'&&state.undo.length){Object.assign(state,state.undo.pop(),{filter:''});draw();}
    if(cmd==='remove'&&state.focus!=='world'){
      remember();state.doc.objects=state.doc.objects.filter(o=>o.id!==state.focus);state.focus='world';state.filter='';draw();
    }
    if(cmd==='import')$(root,'#plan-file').click();
    if(cmd==='export'){
      const a=document.createElement('a');
      a.download='oasis-components.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(state.doc,null,2)],{type:'application/json'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    }
  };
  root.onchange=async e=>{
    const target=e.target,card=target.closest('[data-key]');
    if(target.id==='plan-preset'){remember();const i=Number(target.value);load(presets[i].manifest,i);draw();}
    if(target.id==='plan-file'){
      const file=target.files?.[0];if(!file)return;
      try{
        if(file.size>1048576)throw Error();
        const data=JSON.parse(await file.text());
        const source=data?.data?.experience?.composition??data;
        const doc=source?.format===FORMAT?toComposition(source):source;
        resolve(doc);remember();load(doc,-1);draw();
      }catch(err){problem(errorText(err));target.value='';}
    }
    if(!card)return;
    const obj=state.doc.objects.find(o=>o.id===state.focus),key=card.dataset.key;
    remember();
    if(target.dataset.param){
      obj.config??={};obj.config[key]??={};obj.config[key][target.dataset.param]=Number(target.value);
    }else{
      obj.components=obj.components.filter(k=>k!==key);
      obj.optional=(obj.optional??[]).filter(k=>k!==key);
      if(target.value==='off'){if(obj.config)delete obj.config[key];}
      else (target.value==='required'?obj.components:obj.optional).push(key);
    }
    draw();
  };
  draw();
}
