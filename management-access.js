function groupDeviceRows(lists) {
  const groups=new Map();
  let legacy=0;
  for (const {host,devices} of lists) for (const device of devices || []) {
    if (device.primary) continue;
    if (!device.batch) {legacy++;continue;}
    if (!groups.has(device.batch)) groups.set(device.batch,{name:device.name,entries:[]});
    groups.get(device.batch).entries.push({host,device});
  }
  return {groups,legacy};
}

(() => {
  const gate = document.createElement('div');
  gate.id = 'console-gate';
  gate.innerHTML = '<div class="gate-card"><h1>DFT Console</h1><p id="gate-status" role="status">Đang kiểm tra quyền thiết bị…</p>'+
    '<form id="gate-form"><label>Tên thiết bị<input id="gate-name" maxlength="64" required></label>'+
    '<label>Mã cấp quyền 6 số<input id="gate-link" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code"></label>'+
    '<button type="submit">Xác nhận thiết bị</button></form></div>';
  document.body.append(gate);
  const gateName = gate.querySelector('#gate-name');
  gateName.value = store.get('ui:device-name') ||
    (/iPad/i.test(navigator.userAgent)?'iPad':/iPhone/i.test(navigator.userAgent)?'iPhone':'Desktop');
  // A saved credential may show the shell at once. All protected data remains
  // hidden until the monitor verifies it, and a revoked credential re-gates it.
  if (hosts.some(host=>DFTBrowser.credential(host))) {
    for (const host of hosts) {
      host.consoleAllowed=false;
      Object.assign(state[host.id],{data:null,detail:null,history:null,receipts:null,activity:null,ok:false,reason:'Đang xác minh quyền'});
    }
    render();
    document.body.classList.remove('gated');
    gate.hidden=true;
  }
  let checkingGate = false;
  let lastAllowed = false;
  async function checkGate() {
    if (checkingGate || document.hidden) return;
    checkingGate = true;
    try {
      const results = await Promise.all(hosts.map(async host=>{
        try {
          if (DFTBrowser.credential(host)) {
            const session=await DFTBrowser.verify(host);
            if (!session.approved) throw Object.assign(Error('Phiên chưa được monitor xác nhận.'),{status:session.status});
            host.consoleLocked=true;
            return {allowed:true,locked:true};
          }
          const status = await fetchHost(host,host.url,'/api/central-gate');
          host.consoleLocked=!!status.locked;
          if (!status.locked) return {allowed:true,locked:false};
          const session=await DFTBrowser.verify(host);
          if (!session.approved) throw Object.assign(Error('Phiên chưa được monitor xác nhận.'),{status:session.status});
          return {allowed:true,locked:true};
        } catch (error) {
          return {allowed:error.status===404,locked:error.status!==404,error};
        }
      }));
      const allowed = results.some(result=>result.allowed);
      const locked = results.some(result=>result.locked);
      document.body.dataset.accessLocked=String(locked);
      let changed=false;
      results.forEach((result,index)=>{
        const host=hosts[index], previous=host.consoleAllowed;
        host.consoleAllowed=result.allowed;
        if (previous!==result.allowed) changed=true;
        if (!result.allowed && previous!==false) {
          Object.assign(state[host.id],{data:null,detail:null,history:null,receipts:null,activity:null,nextQueued:null,ok:false,reason:'Chưa được cấp quyền'});
          try {localStorage.removeItem('snapshot:'+host.id);} catch {}
        }
        if (result.allowed && previous===false) state[host.id].nextRetry=state[host.id].nextNotices=0;
      });
      for (const button of $('work-hosts').querySelectorAll('[data-work-host]')) {
        const host=hosts.find(item=>item.id===button.dataset.workHost);
        button.disabled=!!host && host.consoleAllowed===false;
      }
      if (workHost?.consoleAllowed===false) {workHost=null;select(tab,true);}
      permissionTab.hidden = !allowed;
      if (permissionTab.hidden && selectedSettingsTab==='permissions') setSettingsTab('general');
      document.body.classList.toggle('gated',!allowed);
      gate.hidden = allowed;
      gate.querySelector('#gate-status').textContent = allowed ? '' : results.map((result,index)=>{
        const host=hosts[index];
        const note=result.allowed ? (result.locked ? DFTBrowser.status(host) : 'Không yêu cầu cấp quyền.') :
          result.error?.status===401 && DFTBrowser.credential(host) && !DFTBrowser.pending(host) ? 'Phiên chưa được monitor xác nhận; cần liên kết mới.' :
          DFTBrowser.status(host);
        return host.name+': '+note;
      }).join('  ');
      if (allowed && (changed || !lastAllowed)) {render();refresh();dispatchEvent(new Event('dft-access-change'));}
      if (!allowed && lastAllowed) document.querySelector('dialog[open]')?.close();
      lastAllowed=allowed;
    } finally {checkingGate=false;}
  }
  gate.querySelector('#gate-form').addEventListener('submit',async event=>{
    event.preventDefault();
    const button=gate.querySelector('button[type="submit"]');
    button.disabled=true;
    try {
      const name=gateName.value.trim();
      store.set('ui:device-name',name);
      const result=await DFTBrowser.importCode(gate.querySelector('#gate-link').value.trim(),name);
      gate.querySelector('#gate-link').value='';
      gate.querySelector('#gate-status').textContent=[result.ready.length && 'Đã cấp quyền: '+result.ready.join(', ')+'.',
        result.pending.length && 'Đang kiểm tra hoặc chờ duyệt: '+result.pending.join(', ')+'.'].filter(Boolean).join(' ');
      void checkGate();
    } catch(error) {gate.querySelector('#gate-status').textContent=error.message;}
    finally {button.disabled=false;}
  });
  addEventListener('dft-browser-change',()=>void checkGate());
  addEventListener('online',()=>void checkGate());
  document.addEventListener('visibilitychange',()=>void checkGate());
  setInterval(()=>void checkGate(),5000);
  void checkGate();
  const panel = $('management-access'), input = $('access-input'), output = $('access-url');
  const feedback = $('access-feedback'), create = $('create-access');
  const permissionTab = $('settings-tabs').querySelector('[data-settings-tab="permissions"]');
  let selectedSettingsTab='general';
  function setSettingsTab(value) {
    selectedSettingsTab=value;
    $('settings-general').hidden=value!=='general';
    $('settings-permissions').hidden=value!=='permissions';
    for (const button of $('settings-tabs').querySelectorAll('button'))
      button.setAttribute('aria-selected',String(button.dataset.settingsTab===value));
    if (value==='permissions') void checkAccess();
  }
  $('settings-tabs').addEventListener('click',event=>{
    const button=event.target.closest('[data-settings-tab]');
    if (button && !button.hidden) setSettingsTab(button.dataset.settingsTab);
  });
  const deviceName = document.createElement('input');
  deviceName.id = 'access-device-name';
  deviceName.maxLength = 64;
  deviceName.required = true;
  deviceName.value = store.get('ui:device-name') ||
    (/iPad/i.test(navigator.userAgent) ? 'iPad' : /iPhone/i.test(navigator.userAgent) ? 'iPhone' : 'Desktop');
  $('access-form').prepend(deviceName);
  const deviceLabel = document.createElement('label');
  deviceLabel.htmlFor = deviceName.id;
  deviceLabel.textContent = 'Tên thiết bị này';
  deviceName.before(deviceLabel);
  store.set('ui:device-name',deviceName.value);
  deviceName.addEventListener('change',()=>store.set('ui:device-name',deviceName.value.trim()));
  const adminDevices = document.createElement('div');
  adminDevices.id = 'admin-devices';
  panel.append(adminDevices);
  const createAll = document.createElement('button');
  createAll.type = 'button';
  createAll.textContent = 'Tạo mã toàn hệ thống';
  createAll.className='issue-code';
  create.after(createAll);
  create.hidden = true;
  createAll.hidden = true;
  for (const button of $('settings-tabs').querySelectorAll('button'))
    button.insertAdjacentHTML('afterbegin',icon(button.dataset.settingsTab==='permissions'?'shield':'server'));
  $('access-form').querySelector('button[type="submit"]').insertAdjacentHTML('afterbegin',icon('check'));
  createAll.insertAdjacentHTML('afterbegin',icon('key'));
  $('copy-access').insertAdjacentHTML('afterbegin',icon('check'));
  let latestLists=[];
  let devicePage=0;
  function renderDevices() {
    const scope=workHost?.id || 'all';
    const title=scope==='all'?'Toàn hệ thống':workHost.name;
    createAll.innerHTML=icon('key')+(scope==='all'?'Tạo mã toàn hệ thống':'Tạo mã riêng '+esc(workHost.name));
    const purge='<div id="device-actions"><strong>'+icon('user')+' Thiết bị · '+esc(title)+'</strong><button type="button" data-device-action="purge" title="Xóa yêu cầu chờ quá 24 giờ">'+icon('trash')+' Dọn yêu cầu cũ</button></div>';
    let cards=[];
    if (scope==='all') {
      const {groups,legacy}=groupDeviceRows(latestLists);
      cards=[...groups].map(([batch,{name,entries}])=>{
        const pending=entries.some(({device})=>!device.approved);
        const elevated=entries.some(({device})=>device.admin);
        const paired=entries.length===hosts.length;
        const summary=hosts.map(host=>{
          const entry=entries.find(item=>item.host.id===host.id);
          return esc(host.name)+': '+(entry?(entry.device.approved?'Đã duyệt':'Chờ duyệt'):'Chưa yêu cầu');
        }).join(' · ');
        return '<article class="device-card"><header><strong>'+esc(name)+'</strong>'+statusBadge(pending?'hold_review':'online',pending?'Chờ duyệt':elevated?'Admin phụ':'Đã duyệt')+'</header><p>'+summary+'</p><div class="actions">'+
          (pending && paired?'<button type="button" data-device-action="approve" data-batch="'+esc(batch)+'">'+icon('check')+' Duyệt cả hai</button>':'')+
          (pending && !paired?'<span class="muted">Chọn tab máy để duyệt riêng, hoặc chờ thiết bị gửi đủ hai yêu cầu.</span>':'')+
          (!pending && paired?'<button type="button" data-device-action="'+(elevated?'demote':'promote')+'" data-batch="'+esc(batch)+'">'+icon('shield')+(elevated?'Bỏ admin':'Admin phụ')+'</button>':'')+
          '<button type="button" data-device-action="revoke" data-batch="'+esc(batch)+'">'+icon('trash')+' Thu hồi</button></div></article>';
      });
      if (legacy) cards.push('<p class="muted">'+legacy+' yêu cầu cũ: xem và xử lý trong tab PC hoặc truong.</p>');
    } else {
      const record=latestLists.find(item=>item.host.id===scope);
      cards=(record?.devices || []).filter(device=>!device.primary).map(device=>
        '<article class="device-card"><header><strong>'+esc(device.name)+'</strong>'+statusBadge(device.approved?'online':'hold_review',device.approved?(device.admin?'Admin phụ':'Đã duyệt'):'Chờ duyệt')+'</header>'+
        '<p>'+esc(workHost.name)+' · '+(device.created ? new Date(device.created*1000).toLocaleString('vi-VN') : 'Yêu cầu cũ')+'</p><div class="actions">'+
        (!device.approved?'<button type="button" data-device-action="approve" data-host="'+esc(scope)+'" data-code="'+esc(device.code)+'">'+icon('check')+' Duyệt '+esc(workHost.name)+'</button>':'')+
        (device.approved?'<button type="button" data-device-action="'+(device.admin?'demote':'promote')+'" data-host="'+esc(scope)+'" data-code="'+esc(device.code)+'">'+icon('shield')+(device.admin?'Bỏ admin':'Admin phụ')+'</button>':'')+
        '<button type="button" data-device-action="revoke" data-host="'+esc(scope)+'" data-code="'+esc(device.code)+'">'+icon('trash')+' Thu hồi</button></div></article>');
    }
    const pages=Math.max(1,Math.ceil(cards.length/4));
    devicePage=Math.min(devicePage,pages-1);
    const pager=pages>1?'<div class="device-pager"><button type="button" data-device-page="prev" '+(devicePage===0?'disabled':'')+' aria-label="Trang trước">‹</button><span>'+(devicePage+1)+' / '+pages+'</span><button type="button" data-device-page="next" '+(devicePage===pages-1?'disabled':'')+' aria-label="Trang sau">›</button></div>':'';
    adminDevices.innerHTML=purge+
      '<div class="device-grid">'+(cards.length?cards.slice(devicePage*4,devicePage*4+4).join(''):'<p class="muted">Không có thiết bị trong mục này.</p>')+'</div>'+pager;
  }
  let checking = false;
  async function checkAccess() {
    if (checking || $('settings').hidden || $('settings-permissions').hidden || document.hidden) return;
    checking = true;
    try {
      latestLists=await Promise.all(hosts.map(async host=>{
        try {return {host,devices:(await request(host,'/api/central-devices')).devices};}
        catch {return {host,devices:null};}
      }));
      const isAdmin=latestLists.some(item=>Array.isArray(item.devices));
      permissionTab.hidden = !hosts.some(host=>host.consoleAllowed);
      createAll.hidden=adminDevices.hidden=!isAdmin;
      if (isAdmin) renderDevices();
    } finally {checking=false;}
  }
  addEventListener('dft-scope-change',()=>{
    devicePage=0;
    if (!$('settings-permissions').hidden) {renderDevices();void checkAccess();}
  });
  adminDevices.addEventListener('click',event=>{
    const button=event.target.closest('[data-device-page]');
    if (!button) return;
    devicePage+=button.dataset.devicePage==='next'?1:-1;
    renderDevices();
  });
  adminDevices.addEventListener('click',async event=>{
    const button=event.target.closest('[data-device-action]');
    if (!button) return;
    const action=button.dataset.deviceAction;
    const entries=button.dataset.batch ? latestLists.flatMap(({host,devices})=>(devices||[]).filter(device=>device.batch===button.dataset.batch).map(device=>({host,device}))) :
      latestLists.flatMap(({host,devices})=>host.id===button.dataset.host?(devices||[]).filter(device=>device.code===button.dataset.code).map(device=>({host,device})):[]);
    const targets=action==='purge'?(workHost?[workHost]:hosts):entries.map(item=>item.host);
    if (!targets.length) return;
    if (action==='purge' && !await ui.ask('Xóa yêu cầu chờ duyệt quá 24 giờ trên '+targets.map(host=>host.name).join(', ')+'?',{title:'Dọn hàng chờ'})) return;
    if (action==='revoke' && !await ui.ask('Thu hồi quyền thiết bị trên '+targets.map(host=>host.name).join(', ')+'?',{title:'Thu hồi quyền'})) return;
    if (action==='promote' && !await ui.ask('Cho thiết bị này quyền duyệt và thu hồi thiết bị khác trên '+targets.map(host=>host.name).join(', ')+'?',{title:'Chỉ định admin phụ'})) return;
    if (action==='demote' && !await ui.ask('Bỏ quyền admin phụ trên '+targets.map(host=>host.name).join(', ')+'?',{title:'Bỏ quyền admin'})) return;
    button.disabled=true;
    try {
      const results=await Promise.allSettled(action==='purge'?targets.map(host=>request(host,'/api/central-devices',{action:'purge'})):
        entries.filter(({device})=>action==='approve'?!device.approved:action==='promote'?!device.admin:action==='demote'?device.admin:true)
          .map(({host,device})=>request(host,'/api/central-devices',{action,code:device.code})));
      const failed=results.filter(item=>item.status==='rejected');
      feedback.textContent=failed.length ? 'Chưa áp dụng được trên tất cả máy. Kiểm tra kết nối và thử lại.' :
        action==='purge' ? 'Đã xóa '+results.reduce((sum,item)=>sum+(item.value?.deleted||0),0)+' yêu cầu chờ cũ.' :
        action==='approve' ? 'Đã duyệt '+targets.map(host=>host.name).join(', ')+'.' :
        action==='promote' ? 'Đã chỉ định admin phụ.' : action==='demote' ? 'Đã bỏ quyền admin phụ.' : 'Đã thu hồi quyền.';
      await checkAccess();
    } catch(error) {feedback.textContent=error.message;}
    finally {button.disabled=false;}
  });
  addEventListener('online',()=>void checkAccess());
  document.addEventListener('visibilitychange',()=>void checkAccess());
  setInterval(()=>void checkAccess(),5000);
  let expiryTimer;
  function forgetLink() {
    clearTimeout(expiryTimer);
    output.value='';
    $('access-output').hidden=true;
  }
  function showOffer() {
    const link=DFTBrowser.takeOffer();
    if (!link) return;
    void DFTBrowser.importLink(link,deviceName.value).then(()=>checkGate()).catch(error=>{
      gate.querySelector('#gate-status').textContent=error.message;
    });
  }
  addEventListener('dft-management-offer',showOffer);
  showOffer();
  $('copy-offer').addEventListener('click',async()=>{
    try {await navigator.clipboard.writeText(input.value);feedback.textContent='Mở DFT Console ở Màn hình chính, vào Cài đặt → Quyền điều khiển rồi dán liên kết.';}
    catch {input.focus();input.select();feedback.textContent='Liên kết đã được chọn để sao chép.';}
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-manage-host]');
    if (!button) return;
    workHost=hosts.find(h=>h.id===button.dataset.manageHost) || null;
    select('settings');
    setSettingsTab('permissions');
    input.focus();
  });
  addEventListener('pagehide',forgetLink);
  $('access-form').addEventListener('submit',async event=>{
    event.preventDefault();
    try {
      const name=deviceName.value.trim();
      if (!name) {deviceName.focus();return;}
      store.set('ui:device-name',name);
    const {ready,pending}=await DFTBrowser.importCode(input.value.trim(),name);
      input.value='';$('copy-offer').hidden=true;
      feedback.textContent=[ready.length && 'Đã kích hoạt '+ready.join(', ')+'.',pending.length && 'Đang kiểm tra quyền trên '+pending.join(', ')+'.'].filter(Boolean).join(' ');
    } catch (error) {feedback.textContent=error.message;}
  });
  addEventListener('dft-browser-change',event=>{
    const host=hosts.find(h=>h.id===event.detail);
    if (host && DFTBrowser.credential(host)) feedback.textContent=host.name+' đã cấp quyền điều khiển.';
  });
  async function createLink(scope,all=false) {
    const checks=await Promise.all(scope.map(async host=>{
      try {await request(host,'/api/central-session');return host;}
      catch {return null;}
    }));
    const chosen=checks.filter(Boolean);
    forgetLink();
    if (!chosen.length || (all && chosen.length!==scope.length)) {
      feedback.textContent='Cần có quyền điều khiển trên '+scope.filter(h=>!chosen.includes(h)).map(h=>h.name).join(', ')+'. Kiểm tra từng máy bên dưới.';
      void checkAccess();
      return;
    }
    const names=chosen.map(h=>h.name).join(', ');
    if (!await ui.ask('Tạo mã 6 số cho '+names+'? Mã dùng một lần trong 2 phút.',{title:'Cấp quyền thiết bị'})) return;
    create.disabled=createAll.disabled=true;
    feedback.textContent='Đang tạo mã…';
    try {
      const batch=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
      const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
      const results=await Promise.all(chosen.map(async host=>{
        try {
          const payload=await request(host,'/api/central-browser',{action:'invite',batch,code});
          if (payload?.ticket!==code || payload?.expires_in!==120) throw Error('unsupported');
          return {host,accepted:true};
        } catch (error) {return {host,error};}
      }));
      const accepted=results.filter(r=>r.accepted);
      const failed=results.filter(r=>!r.accepted);
      const messages=[];
      const skipped=scope.filter(h=>!chosen.includes(h)).map(h=>h.name);
      if (skipped.length) messages.push('Chưa có phiên quản lý cho '+skipped.join(', ')+'.');
      if (accepted.length && (!all || accepted.length===scope.length)) {
        output.value=code;
        $('access-output').hidden=false;
        messages.push('Nhập mã trên thiết bị nhận trong 2 phút để yêu cầu quyền '+accepted.map(r=>r.host.name).join(', ')+'.');
        expiryTimer=setTimeout(forgetLink,120000);
      }
      for (const {host,error} of failed) {
        if (error.status===403) messages.push('Thiết bị này chưa có quyền admin trên '+host.name+'.');
        else if (error.status===400 || error.status===404 || error.message==='unsupported') messages.push(host.name+' cần cập nhật monitor để dùng mã 6 số.');
        else messages.push(host.name+' chưa xác nhận mã. Kiểm tra kết nối và quyền admin.');
      }
      feedback.textContent=messages.join(' ');
    } finally {create.disabled=createAll.disabled=false;}
  }
  create.addEventListener('click',()=>void createLink(workHost?[workHost]:hosts,!workHost));
  createAll.addEventListener('click',()=>void createLink(workHost?[workHost]:hosts,!workHost));
  $('copy-access').addEventListener('click',async()=>{
    if (!output.value) return;
    try {await navigator.clipboard.writeText(output.value); feedback.textContent='Đã sao chép mã 6 số.';}
    catch {output.focus();output.select();feedback.textContent='Đã chọn mã để sao chép.';}
  });
})();
