// Inside the race frame: what the Godot version asks of the manager (window.MGR), and the card shown before the start.
// The manager's own bridge.js is loaded just before this, so its riders are written onto the field with this page's engine (the sprint's numbers are worked out there).
(() => {
  const L = parent !== window && parent.MGLINK; if (!L) { location.replace(new URL('index.html', location.href)); return; }
  let going = false, sent = false;
  window.MGR = {
    opts(o) { const tt = !!(SIM.EVENTS[L.spec.event] || {}).tt; Object.assign(o, MG.raceOpts(L.spec, tt ? { _sub: true } : null), { autopilot: false }); },
    dress(R) { MG.dress(R, L.spec); },
    go: () => (going ? 1 : 0),
    done() { if (sent) return; sent = true; const H = MG.harvest(SD.R); setTimeout(() => L.done(H), 0); },
    quit() { if (sent) return; sent = true; setTimeout(() => L.quit(), 0); }
  };
  addEventListener('DOMContentLoaded', () => {
    const el = (tag, cls, text, to) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (to) to.appendChild(e); return e; };
    const card = el('div', '', '', document.body); card.id = 'pre';
    const box = el('div', 'box', '', card);
    el('div', 'where', L.card.where, box); el('h1', '', L.card.event, box); el('p', '', L.card.team + ': ' + L.card.who, box);
    const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
    const row = (name, opts, cur, pick) => { const r = el('div', 'row', '', box); el('span', '', name, r); const s = el('div', 'seg', '', r);
      for (const [v, t] of opts) { const b = el('button', v === cur ? 'on' : '', t, s); b.onclick = () => { for (const x of s.children) x.className = ''; b.className = 'on'; if (window.PH) PH.set(pick, v); show(); }; } return r; };
    const touch = matchMedia('(pointer: coarse)').matches || /[?&]phone=1/.test(location.search);
    let sens = null; const show = () => { if (sens) sens.hidden = get('sixdays-tilt', 'off') === 'off'; };
    if (touch) { row('Tilt steering', [['off', 'Off'], ['on', 'On'], ['rev', 'Reversed']], get('sixdays-tilt', 'off'), 'tilt'); sens = row('Sensitivity', [['28', 'Low'], ['20', 'Medium'], ['13', 'High']], get('sixdays-tilt-s', '20'), 'sens'); show(); }
    const foot = el('div', 'foot', '', box), back = el('button', '', 'Back', foot), go = el('button', 'go', 'Loading', foot); go.disabled = true;
    back.onclick = () => MGR.quit();
    const ready = setInterval(() => { if (window.SD && SD.R && window.PH) { clearInterval(ready); go.disabled = false; go.textContent = 'Start'; } }, 100);
    // from the tap itself: full screen, the sideways lock and an iPhone's motion prompt are only allowed then (the prompt is asked by phone.js, on any tap)
    go.onclick = () => { if (PH.on) PH.go(); going = true; setTimeout(() => { card.remove(); const c = document.getElementById('canvas'); if (c) c.focus(); }, 60); };
  });
})();
