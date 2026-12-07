(() => {
  const gate = document.createElement('div');
  gate.id = 'console-gate';
  gate.innerHTML = '<div class="gate-card"><h1>DFT Console</h1><p id="gate-status" role="status">Đang kiểm tra quyền thiết bị…</p>'+
    '<form id="gate-form"><label>Tên thiết bị<input id="gate-name" maxlength="64" required></label>'+
    '<label>Liên kết khởi tạo hoặc cấp quyền<input id="gate-link" type="url" required autocomplete="off"></label>'+
    '<button type="submit">Xác nhận thiết bị</button></form></div>';
  document.body.append(gate);
  const gateName = gate.querySelector('#gate-name');
  gateName.value = store.get('ui:device-name') ||
    (/iPad/i.test(navigator.userAgent)?'iPad':/iPhone/i.test(navigator.userAgent)?'iPhone':'Desktop');
  let checkingGate = false;
  let lastAllowed = false;
  async function checkGate() {
    if (checkingGate || document.hidden) return;
    checkingGate = true;
    try {
      const results = await Promise.all(hosts.map(async host=>{
        try {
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
      const allowed = results.every(result=>result.allowed);
      const locked = results.some(result=>result.locked);
      document.body.dataset.accessLocked=String(locked);
      let admin = false;
      if (allowed && locked) {
        const roles = await Promise.all(hosts.map(async host=>{
          try {await request(host,'/api/central-devices');return true;}
          catch {return false;}
        }));
        admin = roles.some(Boolean);
      }
      panel.hidden = locked && !admin;
      document.body.classList.toggle('gated',!allowed);
      gate.hidden = allowed;
      gate.querySelector('#gate-status').textContent = allowed ? '' : results.map((result,index)=>{
        const host=hosts[index];
        const note=result.allowed ? (result.locked ? DFTBrowser.status(host) : 'Không yêu cầu cấp quyền.') :
          result.error?.status===401 && DFTBrowser.credential(host) && !DFTBrowser.pending(host) ? 'Phiên chưa được monitor xác nhận; cần liên kết mới.' :
          DFTBrowser.status(host);
        return host.name+': '+note;
      }).join('  ');
      if (allowed && !lastAllowed) refresh();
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
      const result=await DFTBrowser.importLink(gate.querySelector('#gate-link').value,name);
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
  const accessHosts = document.createElement('div');
  accessHosts.id = 'access-hosts';
  panel.append(accessHosts);
  const adminDevices = document.createElement('div');
  adminDevices.id = 'admin-devices';
  panel.append(adminDevices);
  const createAll = document.createElement('button');
  createAll.type = 'button';
  createAll.textContent = 'Cấp quyền toàn hệ thống';
  create.after(createAll);
  create.hidden = createAll.hidden = true;
  let checking = false;
  async function checkAccess() {
    if (checking || !panel.open || document.hidden) return;
    checking = true;
    const results = await Promise.all(hosts.map(async host => {
      try {
        await request(host,'/api/central-session');
        return {host,kind:'online',label:'Có quyền điều khiển'};
      } catch (error) {
        return {host,kind:error.status===401 || error.status===403 ? 'denied' : 'offline',
          label:error.status===401 || error.status===403 ? 'Chỉ xem' : 'Chưa kết nối'};
      }
    }));
    const lists = await Promise.all(hosts.map(async host=>{
      try {return {host,devices:(await request(host,'/api/central-devices')).devices};}
      catch {return {host,devices:null};}
    }));
    const isAdmin = lists.some(item=>Array.isArray(item.devices));
    panel.hidden = document.body.dataset.accessLocked==='true' && !isAdmin;
    accessHosts.hidden = create.hidden = createAll.hidden = !isAdmin;
    adminDevices.hidden = !isAdmin;
    accessHosts.innerHTML = '<h3>Quyền trên từng máy</h3>' + results.map(({host,kind,label}) =>
      '<div class="access-host"><strong>'+esc(host.name)+'</strong>'+statusBadge(kind,label)+
      '<button type="button" data-access-open="'+esc(host.id)+'">'+(kind==='online'?'Quản lý':'Xem')+'</button></div>').join('')+
      '<button type="button" data-access-open="">Mở toàn hệ thống</button>';
    adminDevices.innerHTML = isAdmin ? '<h3>Thiết bị được cấp quyền</h3>' + lists.map(({host,devices})=>
      '<section><h4>'+esc(host.name)+'</h4>'+(devices || []).filter(device=>!device.admin).map(device=>
        '<div class="access-host"><strong>'+esc(device.name)+'</strong>'+
        statusBadge(device.approved?'online':'hold_review',device.approved?'Đã duyệt':'Chờ duyệt')+
        (!device.approved?'<button type="button" data-device-action="approve" data-host="'+esc(host.id)+'" data-code="'+esc(device.code)+'">Duyệt</button>':'')+
        '<button type="button" data-device-action="revoke" data-host="'+esc(host.id)+'" data-code="'+esc(device.code)+'">Thu hồi</button></div>').join('')+
      '</section>').join('') : '';
    checking = false;
  }
  accessHosts.addEventListener('click',event=>{
    const button=event.target.closest('[data-access-open]');
    if (!button) return;
    workHost=hosts.find(host=>host.id===button.dataset.accessOpen) || null;
    select('tasks');
  });
  adminDevices.addEventListener('click',async event=>{
    const button=event.target.closest('[data-device-action]');
    if (!button) return;
    const host=hosts.find(item=>item.id===button.dataset.host);
    if (!host) return;
    const action=button.dataset.deviceAction;
    if (action==='revoke' && !await ui.ask('Thu hồi quyền trên '+host.name+' của thiết bị này?',{title:'Thu hồi quyền'})) return;
    button.disabled=true;
    try {await request(host,'/api/central-devices',{action,code:button.dataset.code});await checkAccess();}
    catch(error) {feedback.textContent=error.message;}
    finally {button.disabled=false;}
  });
  panel.addEventListener('toggle',()=>{if(panel.open)void checkAccess();});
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
    gate.querySelector('#gate-link').value=link;
    gate.querySelector('#gate-status').textContent='Nhập tên thiết bị và chọn Kết nối để gửi yêu cầu cho admin.';
    select('settings');
    panel.open=true;input.value=link;
    $('copy-offer').hidden=false;
    feedback.textContent='Chạm Kích hoạt để điều khiển tại đây. Nếu dùng ứng dụng ở Màn hình chính, hãy sao chép liên kết rồi dán trong ứng dụng đó.';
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
    panel.open=true;
    input.focus();
  });
  panel.addEventListener('toggle',()=>{if (!panel.open) forgetLink();});
  addEventListener('pagehide',forgetLink);
  $('access-form').addEventListener('submit',async event=>{
    event.preventDefault();
    try {
      const name=deviceName.value.trim();
      if (!name) {deviceName.focus();return;}
      store.set('ui:device-name',name);
      const {ready,pending}=await DFTBrowser.importLink(input.value,name);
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
    if (!await ui.ask('Cấp quyền điều khiển '+names+' cho thiết bị nhận liên kết? Mỗi liên kết chỉ dùng cho một thiết bị.',{title:'Cấp quyền điều khiển'})) return;
    create.disabled=createAll.disabled=true;
    feedback.textContent='Đang tạo liên kết…';
    try {
      const results=await Promise.all(chosen.map(async host=>{
        try {
          const payload=await request(host,'/api/central-browser',{action:'invite'});
          if (!/^[A-Za-z0-9_-]{43}$/.test(payload?.ticket || '')) throw Error('unsupported');
          return {host,fragment:host.id+'.'+payload.ticket};
        } catch (error) {return {host,error};}
      }));
      const accepted=results.filter(r=>r.fragment);
      const failed=results.filter(r=>!r.fragment);
      const messages=[];
      const skipped=scope.filter(h=>!chosen.includes(h)).map(h=>h.name);
      if (skipped.length) messages.push('Chưa có phiên quản lý cho '+skipped.join(', ')+'.');
      if (accepted.length && (!all || accepted.length===scope.length)) {
        const url=new URL('./',location.href);
        url.hash='manage='+accepted.map(r=>r.fragment).join('~');
        output.value=url.href;
        $('access-output').hidden=false;
        messages.push('Dán liên kết trong DFT Console trên thiết bị nhận để điều khiển '+accepted.map(r=>r.host.name).join(', ')+'.');
        expiryTimer=setTimeout(forgetLink,600000);
      }
      for (const {host,error} of failed) {
        if (error.status===403) messages.push('Để cấp quyền cho '+host.name+', dùng thiết bị quản lý ban đầu.');
        else if (error.status===400 || error.status===404 || error.message==='unsupported') messages.push(host.name+' chưa hỗ trợ tạo liên kết từ web. Trong thư mục monitor của máy, chạy python3 central_auto.py link --host '+host.id+'.');
        else messages.push(host.name+' chưa xác nhận cấp liên kết. Kiểm tra kết nối và quyền quản lý.');
      }
      feedback.textContent=messages.join(' ');
    } finally {create.disabled=createAll.disabled=false;}
  }
  create.addEventListener('click',()=>void createLink(visibleHosts()));
  createAll.addEventListener('click',()=>void createLink(hosts,true));
  $('copy-access').addEventListener('click',async()=>{
    if (!output.value) return;
    try {await navigator.clipboard.writeText(output.value); feedback.textContent='Đã sao chép liên kết điều khiển.';}
    catch {output.focus();output.select();feedback.textContent='Liên kết đã được chọn. Hãy dùng Sao chép.';}
  });
})();
