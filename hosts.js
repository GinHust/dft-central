/* Add future monitors here. IDs must remain stable to retain saved credentials. */
globalThis.DFTHosts ??= [
  {id: 'pc', name: 'PC', url: 'https://pc.tail9fca90.ts.net', image: 'pc.webp'},
  {id: 'truong', name: 'truong', url: 'https://trgpc.tail9fca90.ts.net', legacyUrls: ['https://truongpc.tail9fca90.ts.net', 'https://truong.tail9fca90.ts.net'], tailnetPort:8443, image: 'truong.webp', webMode: 'direct'}
];

// Validate once for both native links and API origins.
const hosts = DFTHosts.filter((host,index,list) => {
  try {
    const url = new URL(host.url);
    return /^[a-z0-9_-]+$/.test(host.id) && typeof host.name === 'string' &&
      url.protocol === 'https:' && !url.username && !url.password &&
      url.pathname === '/' && !url.search && !url.hash &&
      list.findIndex(item=>item.id===host.id)===index;
  } catch {return false;}
}).map(host=>{
  const url = new URL(host.url);
  const origin = url.origin;
  if (Number.isInteger(host.tailnetPort) && host.tailnetPort > 0 && host.tailnetPort <= 65535) url.port = host.tailnetPort;
  return {...host,url:origin,tailnetOrigin:url.origin === origin ? null : url.origin};
});
function machineFromLink() {
  const params = new URLSearchParams(location.search);
  const id = params.get('may') || (!params.has('muc') && history.state?.dftView?.scope);
  return hosts.find(host=>host.id===id);
}
// Start a saved machine shortcut as soon as its configured destination is known.
const initialMachine = machineFromLink();
if (initialMachine) location.replace(initialMachine.url + '/');
