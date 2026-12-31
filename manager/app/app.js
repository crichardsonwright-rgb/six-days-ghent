// The Six-Day Manager as an app: riding a race in the Godot version (in a frame over the manager), the offline copy, and the install button.
(() => {
  const $ = id => document.getElementById(id);
  MG.APP = true;      // no 'Racing game' button: there is no game underneath here
  // ---- riding a race. The frame is made for each race and thrown away after it, which gives the phone its memory back ----
  const gl2 = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } })();
  let frame = null;
  function shut() {
    if (!frame) return; frame.remove(); frame = null; window.MGLINK = null;
    try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) {}
    try { screen.orientation.unlock(); } catch (e) {}
  }
  MG.ride = {
    cur: () => null, ok: () => gl2,
    start(spec, onDone, onAbort) {
      if (frame) return;
      const G = MG.UI.G, L = spec.field[6], one = MG.SOLO[spec.event];
      window.MGLINK = {
        spec: JSON.parse(JSON.stringify(spec)),
        card: { event: spec.label.split(' (')[0], where: MG.D.CITIES[G.mt.ci].name + ' · night ' + G.mt.night, team: MG.teamName(G), who: one ? L[spec.startRider].name : L[spec.startRider].name + ' starts, with ' + L[spec.startRider === 'S' ? 'R' : 'S'].name },
        done(H) { const h = structuredClone(H); shut(); onDone(h); }, quit() { shut(); onAbort(); }
      };
      frame = document.createElement('iframe'); frame.id = 'ride'; frame.title = 'Race'; frame.allow = 'fullscreen; accelerometer; gyroscope; magnetometer; screen-wake-lock; autoplay';
      frame.src = 'race.html'; document.body.appendChild(frame);
      history.pushState({ ride: 1 }, '');
    }
  };
  // the phone's Back button must not throw a race away
  addEventListener('popstate', () => { if (frame) history.pushState({ ride: 1 }, ''); });
  // the tab in use is kept in sight in its row
  new MutationObserver(() => { const r = $('mgTabs'), t = r.querySelector('.on'); if (t) r.scrollLeft = t.offsetLeft - (r.clientWidth - t.offsetWidth) / 2; }).observe($('mgTabs'), { childList: true });
  // ---- the offline copy (sw.js) and installing ----
  const top = document.querySelector('#mg .mg-top'), chip = document.createElement('div'), inst = document.createElement('button');
  chip.id = 'mgOff'; chip.hidden = true; inst.textContent = 'Install'; inst.hidden = true; top.insertBefore(chip, $('mgMenuB')); top.insertBefore(inst, $('mgMenuB'));
  let ask = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; inst.hidden = false; });
  addEventListener('appinstalled', () => { inst.hidden = true; });
  inst.addEventListener('click', () => { if (ask) { ask.prompt(); ask = null; inst.hidden = true; } });
  if ('serviceWorker' in navigator) {
    const SW = navigator.serviceWorker, fresh = !(SW.controller && SW.controller.scriptURL.includes('six-day-manager'));
    SW.addEventListener('message', e => {
      const d = e.data || {}; if (d.t !== 'save') return;
      if (d.fail) { chip.hidden = false; chip.textContent = 'Offline copy not saved'; return; }
      chip.hidden = d.p >= 1; chip.textContent = 'Saving ' + Math.floor(d.p * 100) + '%';
      if (d.p >= 1 && fresh) MG.toast('Ready to play offline');
    });
    SW.register('sw.js', { updateViaCache: 'none' }).then(r => {
      // a newer version finished downloading earlier: change over now, while nothing is going on
      if (r.waiting && SW.controller && !frame) { SW.addEventListener('controllerchange', () => { if (!frame) location.reload(); }, { once: true }); r.waiting.postMessage('go'); }
    }).catch(() => {});
    try { navigator.storage.persist(); } catch (e) {}
  }
})();
