/* JammmyRewards TEST SITE guard. Loaded first on every page of the staging repo only.
   - Public pages show real, live data (read only, never with a login).
   - Anything that saves, pays, posts or logs in is stopped here and never reaches the worker.
   - Player / Mod / Admin views use the sample data in staging-data.js. */
(function(){
  var HOST = 'jammy-lb-proxy.sahil-sah2603.workers.dev', SAMPLE = window.STG_SAMPLE || { at: Date.now(), data: {} };
  var USERS = {
    player: { discord_id:'P', username:'TestPlayer', avatar:'https://cdn.discordapp.com/embed/avatars/0.png', coin_balance:4250, is_admin:false, is_mod:false, as_mod:false, is_blocked:false },
    mod:    { discord_id:'M', username:'TestMod', avatar:'https://cdn.discordapp.com/embed/avatars/2.png', coin_balance:820, is_admin:false, is_mod:true, as_mod:false, is_blocked:false },
    admin:  { discord_id:'A', username:'TestAdmin', avatar:'https://cdn.discordapp.com/embed/avatars/1.png', coin_balance:1000, is_admin:true, is_mod:false, as_mod:false, is_blocked:false }
  };
  function get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
  function set(k, v){ try{ v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); }catch(e){} }
  var role = get('stg_role'); if(!USERS[role]) role = 'visitor';
  /* only ever a pretend login; it means nothing to the real worker */
  if(role === 'visitor'){ set('jammy_session_token', null); set('jammy_user', null); }
  else { set('jammy_session_token', 'staging'); set('jammy_user', JSON.stringify(USERS[role])); }
  function go(r){ set('stg_role', r); if(r !== 'admin') set('jm_as_mod', null); location.reload(); }
  window.stgRole = go;

  /* move the sample dates up to now: whole days, or whole weeks for the Mod Booth */
  function fresh(obj, step){
    var d = Math.floor((Date.now() - SAMPLE.at) / step) * step; if(d <= 0) return obj;
    return JSON.parse(JSON.stringify(obj), function(k, v){
      if(typeof v === 'number' && v > 1.5e12 && v < 3e12) return v + d;
      if(typeof v === 'string' && /^20\d\d-\d\d-\d\d/.test(v)){ var t = Date.parse(v.slice(0, 10) + 'T00:00:00Z'); if(t) return new Date(t + d).toISOString().slice(0, 10) + v.slice(10); }
      return v;
    });
  }
  function reply(o, status){ return Promise.resolve(new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json' } })); }
  var tT;
  function toast(m){
    if(!document.body) return;
    var t = document.getElementById('stgToast'); if(!t){ t = document.createElement('div'); t.id = 'stgToast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = m; t.classList.add('on'); clearTimeout(tT); tT = setTimeout(function(){ t.classList.remove('on'); }, 3500);
  }
  var MSG = 'Test site: nothing is saved or sent.';
  var NAMES = ['TestPlayer', 'TestWinner', 'Testing123'];
  function sample(path, q, r){
    var D = SAMPLE.data, booth = path.indexOf('/api/booth') === 0, key = path, o;
    if(path === '/api/me') return { user: Object.assign({}, USERS[r], r === 'mod' && role === 'admin' ? { discord_id:'A', username:'TestAdmin', as_mod:true } : {}) };
    if(path === '/api/claimable-usernames'){ var s = (q.get('q') || '').toLowerCase(); return { casino: q.get('casino'), q: s, usernames: s.length < 3 ? [] : NAMES.filter(function(n){ return n.toLowerCase().indexOf(s) >= 0; }) }; }
    if(path === '/api/admin/pending-claims' && q.get('status') && q.get('status') !== 'pending') key = path + '?status=' + q.get('status');
    if(path === '/api/booth' && q.get('user')) key = 'user:' + path;
    else if(r === 'mod' && D['mod:' + path]) key = 'mod:' + path;
    o = D[key]; if(o === undefined) return undefined;
    o = fresh(o, booth ? 6048e5 : 864e5);
    if(path === '/api/profile') o = Object.assign({}, o, { user: sample('/api/me', q, r).user });
    if(path === '/api/games/state') o = Object.assign({}, o, { username: USERS[r].username, balance: USERS[r].coin_balance, is_admin: USERS[r].is_admin });
    return o;
  }
  var STAFF = /^\/api\/(admin|booth)(\/|$)/, ADMIN_ONLY = /^\/api\/(booth\/team|admin\/(bot-settings|maintenance|vault|audit-log|mod-budget-set))$/;

  var real = window.fetch;
  window.fetch = function(input, init){
    var url = typeof input === 'string' ? input : (input && input.url) || String(input), u;
    try{ u = new URL(url, location.href); }catch(e){ return real.apply(this, arguments); }
    if(u.host !== HOST) return real.apply(this, arguments);
    /* preview the new cash-out numbers before the new worker is live */
    if(u.pathname === '/api/guide-info') return real.apply(this, arguments).then(function(r){ return r.json(); }).then(function(j){ j.redeem_min_crypto = 5000; j.redeem_month_cap = 5000; return new Response(JSON.stringify(j), { headers: { 'Content-Type':'application/json' } }); });
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var h = new Headers((init && init.headers) || (input && typeof input !== 'string' && input.headers) || {});
    var authed = !!h.get('Authorization'), r = role === 'admin' && h.get('X-JR-As-Mod') === '1' ? 'mod' : role, p = u.pathname;
    if(p === '/api/track') return reply({ ok: true });
    if(method !== 'GET'){ toast(MSG); return reply({ error: MSG, staging: true }, 403); }
    if(p.indexOf('/auth/') === 0) return reply({ error: MSG }, 403);
    if(STAFF.test(p) && r !== 'admin' && r !== 'mod') return reply({ error: 'staff only' }, 403);
    if(r === 'mod' && ADMIN_ONLY.test(p)) return reply({ error: 'admin access required' }, 403);
    if(role !== 'visitor'){ var o = sample(p, u.searchParams, r); if(o !== undefined) return reply(o); }
    if(STAFF.test(p) || p === '/api/me') return reply({ error: 'No sample data for this on the test site.' }, 404);
    /* public data: straight from the live worker, without any login or visitor id */
    u.searchParams.delete('jrd');
    return real.call(window, u.toString(), { cache: (init && init.cache) || 'default', signal: init && init.signal });
  };
  if(navigator.sendBeacon) navigator.sendBeacon = function(){ return true; };

  if(window.top !== window.self) return;
  document.addEventListener('DOMContentLoaded', function(){
    if(/overlay-hp/.test(location.pathname)) return;
    window.startDiscordLogin = function(){ go('player'); };
    window.logoutUser = function(){ go('visitor'); };
    var st = document.createElement('style');
    st.textContent = '#stgBar{position:fixed;left:10px;bottom:10px;z-index:2147483000;display:flex;align-items:center;gap:4px;padding:5px;border-radius:14px;background:#facc15;color:#1c1500;font:700 12px/1 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.45)}'
      + '#stgBar>b{padding:0 6px;border:0;background:none;color:inherit;font:800 12px/1 system-ui,sans-serif;cursor:pointer;height:32px}#stgBar button{border:0;border-radius:10px;padding:0 10px;height:32px;font:700 12px/1 system-ui,sans-serif;background:transparent;color:#1c1500;cursor:pointer}'
      + '#stgBar button:hover{background:rgba(0,0,0,.12)}#stgBar button.on{background:#1c1500;color:#fde047}#stgBar button:focus-visible{outline:2px solid #1c1500;outline-offset:1px}#stgBar.min .r{display:none}'
      + '@media(max-width:820px){#stgBar{bottom:calc(78px + env(safe-area-inset-bottom,0px))}}'
      + '#stgToast{position:fixed;left:50%;top:86px;transform:translate(-50%,-20px);opacity:0;pointer-events:none;z-index:2147483001;background:#facc15;color:#1c1500;font:700 14px/1.3 system-ui,sans-serif;padding:11px 16px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.45);transition:.2s;max-width:88vw}#stgToast.on{opacity:1;transform:translate(-50%,0)}';
    document.head.appendChild(st);
    var bar = document.createElement('div'); bar.id = 'stgBar'; bar.setAttribute('aria-label', 'Test site controls');
    bar.innerHTML = '<button type="button" class="m" aria-label="Show or hide the test views">🧪 TEST SITE</button>' + ['visitor', 'player', 'mod', 'admin'].map(function(k){ return '<button type="button" class="r' + (k === role ? ' on' : '') + '" data-r="' + k + '" aria-pressed="' + (k === role) + '">' + k.charAt(0).toUpperCase() + k.slice(1) + '</button>'; }).join('');
    if(get('stg_min') === '1' || (get('stg_min') === null && innerWidth <= 820)) bar.classList.add('min');
    bar.onclick = function(e){ var b = e.target.closest('button'); if(!b) return; if(b.dataset.r) return go(b.dataset.r); set('stg_min', bar.classList.toggle('min') ? '1' : '0'); };
    document.body.appendChild(bar);
    if(document.title.indexOf('[TEST]') < 0) document.title = '[TEST] ' + document.title;
  });
})();
