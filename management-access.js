(() => {
  const panel = $('management-access'), input = $('access-input'), output = $('access-url');
  const feedback = $('access-feedback'), create = $('create-access');
  const accessHosts = document.createElement('div');
  accessHosts.id = 'access-hosts';
  panel.append(accessHosts);
  const createAll = document.createElement('button');
  createAll.type = 'button';
  createAll.textContent = 'Cấp quyền toàn hệ thống';
  create.after(createAll);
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
    accessHosts.innerHTML = '<h3>Quyền trên từng máy</h3>' + results.map(({host,kind,label}) =>
      '<div class="access-host"><strong>'+esc(host.name)+'</strong>'+statusBadge(kind,label)+
      '<button type="button" data-access-open="'+esc(host.id)+'">'+(kind==='online'?'Quản lý':'Xem')+'</button></div>').join('')+
      '<button type="button" data-access-open="">Mở toàn hệ thống</button>';
    checking = false;
  }
  accessHosts.addEventListener('click',event=>{
    const button=event.target.closest('[data-access-open]');
    if (!button) return;
    workHost=hosts.find(host=>host.id===button.dataset.accessOpen) || null;
    select('tasks');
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
      const {ready,pending}=await DFTBrowser.importLink(input.value);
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
