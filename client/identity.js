const $=id=>document.getElementById(id);
const titles={'oasis/compass':'指南针','oasis/archive-pass':'档案馆通行证','oasis/tide-glass':'潮汐琉璃'};
const title=id=>Object.hasOwn(titles,id)?titles[id]:id;
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const profile='oasis-identity/1.9.0';

async function storage(write,newOnly=false){
  return new Promise((ok,fail)=>{
    const open=indexedDB.open('oasis-identity-v1',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('player');
    open.onerror=()=>fail(Error('STORAGE'));
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('player',write?'readwrite':'readonly');
      const table=tx.objectStore('player');
      const req=write?(newOnly?table.add(write,'local'):table.put(write,'local')):table.get('local');
      tx.oncomplete=()=>{db.close();ok(req.result);};
      tx.onabort=()=>{db.close();fail(Error('STORAGE'));};
    };
  });
}
async function create(audience){
  const pair=await crypto.subtle.generateKey('Ed25519',false,['sign','verify']);
  return {publicKey:b64(await crypto.subtle.exportKey('spki',pair.publicKey)),key:pair.privateKey,
    audience,active:true,registered:false};
}
async function sign(local,c,update){
  if(c.kind!==profile||local.audience!==c.audience)throw Error('HOST_CHANGED');
  const payload={version:'oasis-link/1.0.0',kind:profile,nonce:c.nonce,audience:c.audience,expires:c.expires,
    action:update?'save':'login',...update};
  const bytes=new TextEncoder().encode(JSON.stringify(payload));
  const signature=await crypto.subtle.sign('Ed25519',local.key,bytes);
  return {publicKey:local.publicKey,envelope:{data:b64(bytes),signature:b64(signature)}};
}
const help={
  HOST_CHANGED:'调度者身份已变化，已暂停自动登录。请重新连接原来的宿主。',
  PROFILE_CONFLICT:'另一窗口已更新身份，请刷新后再编辑。',
  PLAYER_PROFILE:'请输入 1 至 18 个中英文字符、数字、空格、下划线或短横线。',
  PLAYER_UNKNOWN:'当前宿主未找到原档案，请返回原来的宿主与数据目录。',
  STORAGE:'无法使用浏览器存储，仍可作为访客进入。',
  IDENTITY_UNAVAILABLE:'此世界暂不支持更新身份。'
};
export function passport({request,apply,stop,notice}){
  const dialog=$('passport'),button=$('identity-button'),submit=$('save-identity');
  const field=$('nickname'),message=$('identity-message'),guest=$('as-guest');
  let wallet,local,tint,choices=[],busy=false;
  function renderBadge(){
    button.querySelector('span').textContent=wallet?.profile.name??'旅客身份';
    button.style.setProperty('--tint',wallet?.profile.tint??'#334745');
  }
  function error(e){return help[e.message]??'操作暂未完成。请确认浏览器支持 Ed25519 并重新打开身份面板。';}
  async function authenticate(c,update){
    const data=await request('identify',{proof:await sign(local,c,update)});
    wallet=data.wallet;
    delete data.wallet;
    apply(data);
    renderBadge();
    if(!local.active||!local.registered){
      local={...local,active:true,registered:true};
      await storage(local);
    }
  }
  async function resume(){
    wallet=null;renderBadge();
    try{
      local=await storage();
      if(local?.active){
        try{await authenticate(await request('challenge'));}
        catch(e){if(local.registered||e.message!=='PLAYER_UNKNOWN')throw e;}
      }
    }catch(e){notice(error(e),6000);}
  }
  function preview(){
    $('passport-name').textContent=field.value||'访客';
    dialog.querySelector('.portrait').style.color=tint;
    for(const b of $('tints').children)b.setAttribute('aria-pressed',String(b.dataset.color===tint));
  }
  function populate(c){
    const current=wallet?.profile;
    const inventory=wallet?.inventory??c.grants;
    field.value=current?.name??'';
    tint=current?.tint??c.colors[0];
    const uid=$('passport-id');
    uid.textContent=wallet?'UID  '+wallet.id.slice(10,18)+' · '+wallet.id.slice(-8):'本机创建 · 自主管理';
    uid.title=wallet?.id??'';
    $('tints').replaceChildren(...c.colors.map((color,i)=>{
      const b=document.createElement('button');
      b.type='button';b.setAttribute('aria-label',['松石绿','赤陶橙','深海蓝','紫藤','琥珀','青灰'][i]);
      b.dataset.color=color;b.style.background=color;
      b.onclick=()=>{tint=color;preview();};
      return b;
    }));
    preview();
    $('inventory').replaceChildren(...[...c.grants,...c.rewards.map(r=>r.asset)].map(asset=>{
      const tag=document.createElement('span');
      tag.textContent=title(asset);
      if(!inventory.includes(asset)){
        tag.className='locked';
        const destination=c.rewards.find(r=>r.asset===asset)?.world;
        tag.textContent+=' · 到访'+(c.destinations.find(d=>d.world===destination)?.title??destination)+'领取';
      }
      return tag;
    }));
    choices=[];
    $('permissions').replaceChildren(...c.destinations.map(({world,title:place,accept})=>{
      const policy=current?.sharing.find(rule=>rule.world===world);
      const group=document.createElement('fieldset'),legend=document.createElement('legend');
      legend.textContent=place;group.append(legend);
      function option(text,checked){
        const input=document.createElement('input'),label=document.createElement('label');
        input.type='checkbox';input.checked=Boolean(checked);
        label.append(input,document.createTextNode(text));group.append(label);
        return input;
      }
      const appearance=option('昵称与外观',policy?.appearance);
      const assets=inventory.filter(id=>accept===null||accept.includes(id)).map(id=>
        [id,option(title(id),policy?.assets.includes(id))]);
      choices.push(()=>({world,appearance:appearance.checked,assets:assets.filter(([,b])=>b.checked).map(([id])=>id)}));
      return group;
    }));
    $('passport-body').hidden=false;
    guest.hidden=!wallet;
    submit.textContent=wallet?'保存授权':'创建本机身份';
    submit.disabled=false;
  }
  button.onclick=async()=>{
    if(busy)return;
    stop();dialog.showModal();
    busy=true;submit.disabled=true;guest.hidden=true;message.textContent='';
    $('passport-body').hidden=true;submit.textContent='正在读取…';
    try{
      local=await storage();
      const c=await request('challenge');
      if(local?.audience&&local.audience!==c.audience)throw Error('HOST_CHANGED');
      if(local?.registered&&!wallet){
        submit.textContent='使用本机身份';submit.disabled=false;
        $('passport-name').textContent='访客';$('passport-id').textContent='本机已保存身份';
        message.textContent='重新登录可恢复背包和上次的授权选择。';
        field.required=false;
      }else{
        field.required=true;
        if(wallet)wallet=await request('wallet');
        populate(c);
      }
    }catch(e){message.textContent=error(e);submit.textContent='身份不可用';}
    finally{busy=false;}
  };
  field.oninput=preview;
  $('passport-close').onclick=()=>dialog.close();
  guest.onclick=async()=>{
    if(busy)return;
    busy=true;
    try{await storage({...local,active:false});location.reload();}
    catch(e){message.textContent=error(e);busy=false;}
  };
  $('passport-form').onsubmit=async event=>{
    event.preventDefault();
    if(busy||submit.disabled)return;
    busy=true;submit.disabled=true;
    try{
      const c=await request('challenge');
      if(!local){
        const created=await create(c.audience);
        await storage(created,true);
        local=created;
      }
      const login=local.registered&&!wallet;
      await authenticate(c,login?undefined:{revision:wallet?.revision??0,
        profile:{name:field.value.trim(),tint,sharing:choices.map(read=>read())}});
      dialog.close();notice('身份已连接　·　'+wallet.profile.name);
    }catch(e){message.textContent=error(e);}
    finally{busy=false;submit.disabled=false;}
  };
  return {resume,open:()=>dialog.open,reset(){wallet=null;renderBadge();}};
}
