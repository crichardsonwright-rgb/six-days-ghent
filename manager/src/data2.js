/* ============================================================
   SIX-DAY MANAGER — the things that happen: dilemmas from sponsors, riders and the six-day circus, and the newspaper.
   ============================================================ */
(() => {
  const D = MG.D, { clamp, rnd, pick, rint, rname, squad, deals, spOf, money, news, sat } = MG, has = (r, t) => r.traits.includes(t);
  const eur = n => (n < 0 ? '−' : '+') + '€' + Math.abs(Math.round(n)).toLocaleString('en');
  const who = (G, w, ctx) => w === 'both' ? [G.riders[G.team.S], G.riders[G.team.R]] : w === 'x' ? [G.riders[ctx.rider]] : w === 'S' || w === 'R' ? [G.riders[G.team[w]]] : [];
  // apply an effect and say what happened
  function applyEff(G, e, ctx) {
    const out = []; if (!e) return out; ctx = ctx || {};
    if (e.cash) { money(G, e.cash, ctx.label || 'Incident', 'misc'); out.push(eur(e.cash)); }
    if (e.fans) { const d = Math.round(G.fans * e.fans / 100) + (e.fans > 0 ? 5 : -5); G.fans = Math.max(50, G.fans + d); out.push((d > 0 ? '+' : '') + d + ' supporters'); }
    if (e.rep) { G.rep = clamp(G.rep + e.rep, 3, 100); out.push('reputation ' + (e.rep > 0 ? '+' : '') + e.rep); }
    for (const s of e.sat ? (Array.isArray(e.sat[0]) ? e.sat : [e.sat]) : []) {
      const w = s[0] === 'sp' ? ctx.sid : s[0]; if (!w) continue;
      const before = deals(G).map(d => d.sat); sat(G, w, s[1]);
      if (deals(G).some((d, i) => d.sat !== before[i])) out.push((w === 'all' ? 'all sponsors' : w === 'sober' ? 'your sober sponsors' : w === 'party' ? 'your livelier sponsors' : G.sponsors[w] ? spOf(G.sponsors[w].sid).short : spOf(w).short) + ' ' + (s[1] > 0 ? 'pleased' : 'displeased') + ' (' + (s[1] > 0 ? '+' : '') + s[1] + ')');
    }
    for (const m of e.morale ? (Array.isArray(e.morale[0]) ? e.morale : [e.morale]) : []) for (const r of who(G, m[0], ctx)) if (r) { r.morale = clamp(r.morale + m[1], 0, 100); out.push(r.last + "'s mood " + (m[1] > 0 ? 'up' : 'down') + ' (' + (m[1] > 0 ? '+' : '') + m[1] + ')'); }
    for (const f of e.fat ? (Array.isArray(e.fat[0]) ? e.fat : [e.fat]) : []) for (const r of who(G, f[0], ctx)) if (r) { MG.tire(G, r, f[1]); out.push(r.last + (f[1] > 0 ? ' more tired' : ' fresher') + ' (' + (f[1] > 0 ? '+' : '') + f[1] + ' fatigue)'); }
    for (const f of e.form ? (Array.isArray(e.form[0]) ? e.form : [e.form]) : []) for (const r of who(G, f[0], ctx)) if (r) { r.form = clamp(r.form + f[1], -2, 2); out.push(r.last + "'s form " + (f[1] > 0 ? 'up' : 'down')); }
    if (e.chem) { MG.addChem(G, e.chem); out.push('the pair\'s understanding ' + (e.chem > 0 ? '+' : '') + e.chem); }
    if (e.buff) { G.team.buffs.push(Object.assign({}, e.buff)); out.push(e.buff.label); }
    if (e.flag) { Object.assign(G.flags, e.flag); }
    if (e.promise && G.mt) { G.mt.promises.push(Object.assign({ night: G.mt.night + (G.mt.phase === 'night' ? 0 : 1), ctx }, e.promise)); out.push('a promise for tomorrow night'); }
    if (e.extend) { const r = G.riders[ctx.rider]; if (r) { r.years += 1; r.wage = Math.round(r.wage * e.extend / 100) * 100; out.push(r.last + ' signs for another season at ' + MG.eur(r.wage) + ' a meeting'); } }
    return out;
  }
  MG.applyEff = applyEff;

  const mine = (G, sid) => deals(G).some(d => d.sid === sid) ? { sid } : null;
  const pair = G => [G.riders[G.team.S], G.riders[G.team.R]];
  const trait = (G, t) => { const r = pair(G).find(x => x && has(x, t)); return r ? { rider: r.id } : null; };
  const anySp = G => { const d = deals(G); return d.length ? { sid: pick(G, d).sid } : null; };
  const rivalCtx = (G, top) => { const rs = top ? D.RIVALS.slice(0, 4) : D.RIVALS; const r = pick(G, rs); return { rival: r.id }; };
  const nightWon = G => G.mt && G.mt.results.some(r => r.night === G.mt.night && r.pos === 1);
  const badNight = G => G.mt && G.mt.sum && G.mt.sum.pos >= 8;

  // when: 'night' = after a night's racing, 'week' = between meetings. cond returns the context (who, which sponsor) or null.
  const CARDS = MG.CARDS = [
    // ----- sponsors -----
    { id: 'mayo_hat', when: 'night', cond: G => mine(G, 'mayo'), title: 'The jar', text: 'Gilbert Van Wesemael has had two foam hats made in the shape of a mayonnaise jar, lid and all. He would like {S} and {R} to wear them for tomorrow\'s introduction lap. "The television will love it."',
      opts: [{ l: 'Both riders wear the jar', e: { sat: ['sp', 8], fans: 3, morale: ['both', -2] }, out: 'The hall roars. The photograph makes the front of the sports pages. {S} has not spoken to you since.' },
        { l: 'The soigneur wears it instead', e: { sat: ['sp', 2], fans: 1 }, out: 'Not what Gilbert had in mind, but the soigneur rather enjoys himself.' },
        { l: 'Decline, politely', e: { sat: ['sp', -6] }, out: 'Gilbert takes the hats home in silence.' }] },
    { id: 'mayo_pallet', when: 'night', cond: G => mine(G, 'mayo'), title: 'Four thousand sachets', text: 'A pallet of Van Wesemael sample sachets has been delivered to the cabin. There is no longer room for the massage table.',
      opts: [{ l: 'Riders hand them out to the crowd', e: { fans: 4, sat: ['sp', 4], fat: ['both', 2] }, out: 'An hour on their feet in the stands. The crowd goes home with full pockets.' },
        { l: 'Stack them outside and hope', e: { sat: ['sp', -2] }, risk: { p: 0.4, e: { sat: ['sp', -4] }, out: 'By midnight the supporters of three other teams have helped themselves. Gilbert counts the empties.' }, out: 'Nobody touches them. Belgium is a civilised country.' },
        { l: 'Send the pallet back', e: { sat: ['sp', -5] }, out: 'The delivery driver has seen this before.' }] },
    { id: 'frituur_promise', when: 'night', cond: G => mine(G, 'frituur'), title: 'A portion every lap', text: 'Nadine De Paepe has told the whole track centre that if your pair take a lap tomorrow night, the frites are free for an hour.',
      opts: [{ l: 'Tell the riders: a lap, whatever it costs', e: { sat: ['sp', 2], promise: { kind: 'lap', text: 'take a lap for Nadine\'s free frites', ok: { fans: 6, sat: ['sp', 6] }, fail: { sat: ['sp', -3], fans: -1 } } }, out: 'The word goes round. Tomorrow the whole hall will be watching your jersey.' },
        { l: 'Ask her to make it a sprint win instead', e: { promise: { kind: 'sprint', text: 'win a sprint for Nadine\'s free frites', ok: { fans: 4, sat: ['sp', 4] }, fail: { sat: ['sp', -2] } } }, out: 'Nadine shrugs. A sprint it is.' },
        { l: 'Talk her out of it', e: { sat: ['sp', -3] }, out: '"You have no feeling for the people," says Nadine.' }] },
    { id: 'ramen_window', when: 'night', cond: G => mine(G, 'ramen'), title: 'A window in the cabin', text: 'Dirk Claeys wants a demonstration PVC window fitted in the cabin wall, "so the people can look in and see quality". The riders sleep in there.',
      opts: [{ l: 'Fit the window', e: { sat: ['sp', 7], fat: ['both', 3] }, out: 'Triple glazed, tilt and turn. Children knock on it all night.' },
        { l: 'Offer a banner on the cabin roof instead', e: { sat: ['sp', 2] }, out: 'Dirk measures the roof twice and agrees.' },
        { l: 'Refuse', e: { sat: ['sp', -5] }, out: '"A cabin without a window," says Dirk, "is a shed."' }] },
    { id: 'beton_platform', when: 'week', cond: G => mine(G, 'beton') && !G.flags.platform && G.cash > 6000 ? { sid: 'beton' } : null, title: 'Poured at cost', text: 'Roger Vermeire offers to pour a proper concrete floor for your rollers at cost price: €4,000. "Rollers on a wooden floor," he says, "that is not training, that is dancing."',
      opts: [{ l: 'Pour it', e: { cash: -4000, sat: ['sp', 5], flag: { platform: 1 } }, out: 'It sets like the man himself. Training blocks give a tenth more for the rest of the winter.' },
        { l: 'Not this month', e: {}, out: 'Roger nods slowly. He will ask again.' }] },
    { id: 'duif_pigeon', when: 'night', cond: G => mine(G, 'duif'), title: 'The pigeon', text: 'Marcel Peeters released a prize pigeon in the hall "for luck". It is now sitting on the lap counter and will not come down. The speaker is furious.',
      opts: [{ l: 'Send the mechanic up a ladder', e: { fans: 3 }, risk: { p: 0.25, e: { cash: -1500, fans: 3 }, out: 'The pigeon comes down. So does the mechanic. The hospital bill is yours; the video is everywhere.' }, out: 'To huge applause the bird is caught on the third attempt.' },
        { l: 'Wait it out and pay the fine', e: { cash: -500, sat: ['sp', 3] }, out: 'Marcel is delighted: the bird was on television for forty minutes.' },
        { l: 'Blame another team\'s soigneur', e: { rep: -2, fans: 1 }, out: 'Nobody believes you, but it was worth a try.' }] },
    { id: 'brouw_barrel', when: 'night', cond: G => mine(G, 'brouw'), title: 'The first barrel', text: 'Lieve Vandenbossche is tapping the first barrel of this year\'s Ploegkoers tripel at midnight in the VIP village and expects her riders beside her.',
      opts: [{ l: 'Both riders go', e: { sat: ['sp', 8], fat: ['both', 4], morale: ['both', 2] }, out: 'Home at half past two. Lieve calls them "my boys" to everyone.' },
        { l: 'Send {S} alone', e: { sat: ['sp', 4], fat: ['S', 4] }, out: '{S} holds the tap, the glass and the room.' },
        { l: 'Riders need their sleep', e: { sat: ['sp', -5] }, out: 'Lieve taps the barrel alone and mentions it twice.' }] },
    { id: 'neus_scarves', when: 'night', cond: G => mine(G, 'neus'), title: 'Tante Jeannine has been knitting', text: 'Two purple scarves, hand-knitted, each with a small woollen nose. Tante Jeannine (82) would like the riders to wear them at the presentation tomorrow.',
      opts: [{ l: 'Of course they will', e: { sat: ['sp', 6], fans: 2 }, out: 'She cries. Half the front row cries. The scarves are, it must be said, very warm.' },
        { l: 'Refuse', e: { sat: ['sp', -7], fans: -2 }, out: 'She cries, but differently, and on local radio.' }] },
    { id: 'uitvaart_banner', when: 'night', cond: G => mine(G, 'uitvaart'), title: 'The banner at the finish', text: 'Etienne Goossens has paid for a banner over the finish line: "De Laatste Ronde — ooit rijdt iedereen ze" (The Last Lap: everyone rides it one day). The race director finds it morbid.',
      opts: [{ l: 'Fight for the banner', e: { sat: ['sp', 7], fans: 2, rep: -1 }, out: 'It stays up. The crowd sings along to it by the third night.' },
        { l: 'Suggest something gentler', e: { sat: ['sp', 2] }, out: 'The new text reads "Tot de laatste ronde". Etienne is content.' },
        { l: 'Take it down', e: { sat: ['sp', -5] }, out: 'Etienne folds the banner with professional care.' }] },
    { id: 'bank_pint', when: 'night', cond: G => mine(G, 'bank'), title: 'A photograph', text: 'Director Verstraete of the Spaarkas has seen a photograph of {S} in the supporters\' bar with a glass in his hand. She would like an explanation.',
      opts: [{ l: '{S} apologises in writing', e: { sat: ['sp', 4], morale: ['S', -5] }, out: 'The letter is short. So is {S}\'s temper.' },
        { l: '"It was alcohol-free"', e: {}, risk: { p: 0.5, e: { sat: ['sp', -6], fans: 2 }, out: 'The barman, asked by a journalist, laughs for a full minute.' }, out: 'She chooses to believe it.' },
        { l: 'Say nothing', e: { sat: ['sp', -4] }, out: 'The silence is noted in a file.' }] },
    { id: 'garage_car', when: 'week', cond: G => mine(G, 'garage'), title: 'Nearly new', text: 'Ronny Standaert has lent the team a car, "nearly new, one careful owner". It has stopped on the hard shoulder of the E40 with the riders in it.',
      opts: [{ l: 'Call a taxi', e: { cash: -350 }, out: 'The taxi driver bought his car from Ronny too. He has opinions.' },
        { l: 'The riders push it to the services', e: { fat: ['both', 3], fans: 3 }, out: 'A passing motorist films it. Two hundred thousand views by the evening.' },
        { l: 'Ring Ronny', e: { sat: ['sp', 2] }, out: 'A tow truck arrives with STANDAERT on the side in letters a metre high. Ronny calls it advertising.' }] },
    { id: 'witloof_auction', when: 'week', cond: G => mine(G, 'witloof'), title: 'Six in the morning', text: 'Chairman Mertens of the chicory growers would like both riders at the auction hall for a photograph with the first crates of the season. At six in the morning.',
      opts: [{ l: 'They will be there', e: { sat: ['sp', 6], fat: ['both', 3] }, out: 'Forty growers shake forty hands. The riders are given a crate each.' },
        { l: 'Send signed photographs', e: { sat: ['sp', -3] }, out: 'The photographs are pinned up next to the price list.' }] },
    { id: 'radio_live', when: 'night', cond: G => mine(G, 'radio'), title: 'Live on 104.6', text: 'DJ Freddy wants a rider live on Radio Scheldeland from the track centre tomorrow, between the races, in dialect if possible.',
      opts: [{ l: 'Put {S} on', e: { sat: ['sp', 5], fans: 4, fat: ['S', 1] }, out: '{S} dedicates a schlager to his mother. The switchboard lights up.' },
        { l: 'Go on yourself', e: { sat: ['sp', 3], fans: 2 }, out: 'You are asked eleven questions about mayonnaise and one about cycling.' },
        { l: 'No interviews during racing', e: { sat: ['sp', -4] }, out: 'Freddy plays a sad song and dedicates it to you.' }] },
    { id: 'tapijt_shag', when: 'night', cond: G => mine(G, 'tapijt'), title: 'Wall to wall', text: 'Mega Maurice wants to carpet the cabin, floor and walls, in orange shag. "A cabin is a showroom that has not realised it yet."',
      opts: [{ l: 'Carpet it', e: { sat: ['sp', 6], buff: { who: 'both', stats: { hand: -1.5 }, nights: 1, label: 'fluff in the chains tomorrow' } }, out: 'It is extremely cosy. It also sheds.' },
        { l: 'A doormat with the logo', e: { sat: ['sp', 1] }, out: 'Maurice calls the doormat "a start".' },
        { l: 'No carpet', e: { sat: ['sp', -4] }, out: 'Maurice shouts about it in his next advert.' }] },
    { id: 'verz_safe', when: 'night', cond: G => mine(G, 'verzekering'), title: 'No risks, please', text: 'Paul Dewaele has his whole board in the stand tomorrow. "No heroics. Upright, all night. That is all I ask."',
      opts: [{ l: 'Promise a quiet, upright night', e: { promise: { kind: 'nocrash', text: 'stay upright for the insurance board', ok: { sat: ['sp', 7] }, fail: { sat: ['sp', -6] } } }, out: 'Paul writes it down. He writes everything down.' },
        { l: '"Racing is racing, Paul"', e: { sat: ['sp', -2] }, out: 'He goes pale but shakes your hand.' }] },
    { id: 'kip_smell', when: 'night', cond: G => mine(G, 'kip'), title: 'Upwind', text: 'Rita has parked the chicken van upwind of the cabins again. {R} has been staring at the rotisserie for twenty minutes.',
      opts: [{ l: 'Half a chicken each. They have earned it', e: { morale: ['both', 5], fat: ['both', 2], sat: ['sp', 3] }, out: 'Rita adds apple sauce without being asked.' },
        { l: 'Rice and an early night', e: { morale: ['both', -2] }, out: 'The cabin door is shut. The smell gets in anyway.' }] },
    { id: 'jenever_toast', when: 'night', cond: G => mine(G, 'jenever'), title: 'One for the bend', text: 'Wilfried Coppens offers €1,500 if a rider of yours wins a race tomorrow and raises a glass of \'t Druppelke on the podium.',
      opts: [{ l: 'Agreed', e: { sat: ['sober', -2], promise: { kind: 'win', text: 'win a race and toast with \'t Druppelke', ok: { cash: 1500, sat: ['sp', 6], fans: 2 }, fail: {} } }, out: 'Wilfried leaves a bottle in the cabin "for the photograph".' },
        { l: 'Not on a podium', e: { sat: ['sp', -3], }, out: 'Wilfried drinks to your health anyway.' }] },
    { id: 'clash', when: 'week', cond: G => { const s = deals(G).find(d => spOf(d.sid).mood === 'sober' && spOf(d.sid).tier >= 3), p = deals(G).find(d => spOf(d.sid).mood === 'party'); return s && p ? { sid: s.sid, sid2: p.sid } : null; }, title: 'Not next to that', text: '{owner} does not wish the {sp} name to appear on the jersey beside {sp2}. "Our clients are serious people."',
      opts: [{ l: 'Move {sp2} to the back of the shorts', e: { sat: [['sp', 5], ['sp2', -6]] }, out: 'The seamstress unpicks forty jerseys.' },
        { l: 'The jersey stays as it is', e: { sat: [['sp', -6], ['sp2', 3]] }, out: 'A stiff letter arrives by registered post.' },
        { l: 'Invite both to dinner and let them fight it out', e: {}, risk: { p: 0.5, e: { sat: [['sp', -4], ['sp2', -4]] }, out: 'They agreed on one thing only: the bill was yours.' }, out: 'By the cheese course they are planning a joint promotion.' , eok: { sat: [['sp', 3], ['sp2', 3]] } }] },
    { id: 'nephew', when: 'night', cond: G => anySp(G), title: 'Kevin', text: '{owner}\'s nephew Kevin is "mad about bikes" and would like to help the mechanic for a night.',
      opts: [{ l: 'Let Kevin do the wheels', e: { sat: ['sp', 5] }, risk: { p: 0.35, e: { sat: ['sp', 5], buff: { who: 'both', stats: { hand: -2, top: -0.8 }, nights: 1, label: 'a wheel fitted badly for tomorrow' } }, out: 'Kevin is very proud. One front wheel is in backwards.' }, out: 'Kevin is careful, quiet and useful. Nobody saw that coming.' },
        { l: 'Kevin may fill the bottles', e: { sat: ['sp', 2] }, out: 'Kevin fills ninety bottles and labels them all "Kevin".' },
        { l: 'The cabin is no place for visitors', e: { sat: ['sp', -4] }, out: 'Kevin watches from the stand, arms folded.' }] },
    { id: 'own_prime', when: 'night', cond: G => anySp(G), title: 'A prime of his own', text: '{owner} wants to put up a prime for tomorrow\'s opening Madison, but only "if our boys are in with a shout". If another team takes it, there will be sulking.',
      opts: [{ l: 'Take the bet', e: { promise: { kind: 'sprint', text: 'win a sprint for ' + '{sp}', ok: { cash: 400, sat: ['sp', 5] }, fail: { sat: ['sp', -3] } } }, out: 'The speaker is given the envelope and a long list of how to pronounce the name.' },
        { l: 'Talk them out of it', e: {}, out: 'The envelope goes back in the jacket.' }] },
    { id: 'misprint', when: 'week', cond: G => G.sponsors.title ? { sid: G.sponsors.title.sid } : null, title: 'The new jerseys', text: 'The new jerseys have arrived from the printer. The {sp} name is spelt wrong across the chest of every one.',
      opts: [{ l: 'Pay for a rush reprint', e: { cash: -900 }, out: 'They arrive the morning of the first night, still warm.' },
        { l: 'Ride in them. Who reads a jersey?', e: { sat: ['sp', -5], fans: 3 }, out: '{owner} reads a jersey. The supporters, though, are already asking where they can buy one.' },
        { l: 'The soigneur\'s wife has an iron and some letters', e: {}, risk: { p: 0.5, e: { sat: ['sp', -3] }, out: 'The letters come off in the first Madison, one by one.' }, out: 'You cannot see the join.' }] },
    // ----- riders -----
    { id: 'bonvivant_night', when: 'night', cond: G => trait(G, 'bonvivant'), title: 'Three in the morning', text: '{x} was seen at three in the morning conducting the supporters\' club in song from a table in Café De Sportwereld.',
      opts: [{ l: 'Fine him', e: { cash: 500, morale: ['x', -8], fans: -1 }, out: 'He pays in coins.' },
        { l: 'Laugh it off', e: { morale: ['x', 3], fat: ['x', 5], fans: 3 }, out: 'The supporters have a new song. It has his name in it.' },
        { l: 'Have the soigneur sit by his door', e: { fat: ['x', 2], morale: ['x', -2] }, out: 'The soigneur brings a chair and a flask.' }] },
    { id: 'hothead_row', when: 'night', cond: G => trait(G, 'hothead'), title: 'Words after the line', text: '{x} had words, and then a shove, with a {rival} rider after the last race. The commissaires fine him €800.',
      opts: [{ l: 'Pay it and back him', e: { cash: -800, morale: ['x', 5], rep: -1 }, out: '"He was provoked," you tell the paper. He was not.' },
        { l: 'He pays it himself', e: { morale: ['x', -6] }, out: 'He pays. He remembers.' },
        { l: 'Appeal', e: {}, risk: { p: 0.5, e: { cash: -1200 }, out: 'The appeal fails and costs extra.' }, out: 'The commissaire on duty turns out to dislike the other team more.' }] },
    { id: 'mercenary_bonus', when: 'night', cond: G => nightWon(G) ? trait(G, 'mercenary') : null, title: 'The envelope', text: '{x} won tonight and would like to discuss, in his words, "what winning is worth".',
      opts: [{ l: 'A bonus of €1,500', e: { cash: -1500, morale: ['x', 8] }, out: 'He counts it in front of you.' },
        { l: 'Winning is in the contract', e: { morale: ['x', -6] }, out: 'He reads the contract again. With a pen.' }] },
    { id: 'homesick_drive', when: 'night', cond: G => G.mt && D.CITIES[G.mt.ci].tired >= 2 ? trait(G, 'homesick') : null, title: 'His own bed', text: '{x} cannot sleep in the hotel in {city} and has been looking at ferry and motorway times home on his telephone.',
      opts: [{ l: 'Fly his partner out for the week', e: { cash: -600, morale: ['x', 8] }, out: 'He sleeps nine hours.' },
        { l: 'Tell him to get on with it', e: { morale: ['x', -5] }, out: 'He rides. He is not good company.' }] },
    { id: 'mentor_sessions', when: 'week', cond: G => trait(G, 'mentor'), title: 'Extra hours', text: '{x} offers to stay on after training and work through changeovers with his partner, an hour a day.',
      opts: [{ l: 'Yes', e: { chem: 6, fat: ['both', 2] }, out: 'By Friday they can do it with their eyes shut. He makes them try.' },
        { l: 'Rest matters more this week', e: {}, out: 'He shrugs and goes home to his pigeons.' }] },
    { id: 'monk_circus', when: 'night', cond: G => deals(G).length >= 3 ? trait(G, 'monk') : null, title: '"I am a bike rider"', text: '{x} has had enough of sponsors\' evenings. "I am a bike rider, not a mascot."',
      opts: [{ l: 'No more stunts for him this meeting', e: { morale: ['x', 5], sat: ['all', -1] }, out: 'He goes back to his rice.' },
        { l: 'The mascot work pays his wages', e: { morale: ['x', -4] }, out: 'He nods, once.' }] },
    { id: 'pair_row', when: 'night', cond: G => badNight(G) ? {} : null, title: 'A row in the cabin', text: 'After a bad night, {S} and {R} are blaming each other for a fumbled changeover. The whole corridor can hear.',
      opts: [{ l: 'Side with {S}', e: { morale: [['S', 4], ['R', -6]] }, out: '{R} takes his dinner outside.' },
        { l: 'Side with {R}', e: { morale: [['R', 4], ['S', -6]] }, out: '{S} takes his dinner outside.' },
        { l: 'Shut the door and let them sort it out', e: {}, risk: { p: 0.4, e: { chem: -4, morale: ['both', -3] }, out: 'They sort nothing out.' }, out: 'An hour later they are laughing.', eok: { chem: 6 } }] },
    { id: 'shy_press', when: 'night', cond: G => trait(G, 'shy'), title: 'The microphone', text: 'Regional television wants {x} for a live interview. He has gone white.',
      opts: [{ l: 'He must learn some time', e: { fans: 2, morale: ['x', -5] }, out: 'He says "yes", "no" and "the legs were good". It is over in forty seconds.' },
        { l: 'Do it yourself', e: { fans: 1 }, out: 'You are rather good on television. You suspected as much.' }] },
    { id: 'poach', when: 'week', cond: G => { const r = pair(G).find(x => x && x.years <= 1 && MG.ov(x) > 62); return r && G.mi >= 2 ? Object.assign({ rider: r.id }, rivalCtx(G, true)) : null; }, title: 'An offer from elsewhere', text: '{rm} of {rival} has offered {x} a fifth more to ride for them next winter. His contract with you ends this season.',
      opts: [{ l: 'Match it now: another season at 15% more', e: { extend: 1.15, morale: ['x', 5] }, out: 'He signs on the bonnet of the team car.' },
        { l: 'Ask him to wait until the winter is over', e: { morale: ['x', -4] }, out: 'He says he will think about it. He is thinking about it.' }] },
    // ----- the six-day circus -----
    { id: 'combine', when: 'night', cond: G => G.mt && G.mt.night >= 2 && G.mt.sum && G.mt.sum.pos >= 5 ? rivalCtx(G, true) : null, title: 'A quiet word', text: '{rm} of {rival} catches you by the cabins. If your pair were to ride a steady tempo on the front in tomorrow\'s closing Madison, and not attack, there would be an envelope: €2,500.',
      opts: [{ l: 'Take the envelope', e: { cash: 2500, flag: { combine: 1 } }, risk: { p: 0.3, e: { cash: 2500, flag: { combine: 1 }, fans: -6, sat: ['sober', -8] }, out: 'A journalist counted your turns on the front. It is in the paper.' }, out: 'Your riders are told to save their legs in tomorrow\'s closing Madison. Nobody notices.' },
        { l: 'No', e: { rep: 1 }, out: '"Suit yourself," says {rm}.' },
        { l: 'No — and tell the paper', e: { fans: 3, rep: 2 }, out: 'The story runs under the headline "Not for sale". {rm} no longer says good evening.' }] },
    { id: 'revanche', when: 'night', cond: G => ({}), title: 'After midnight', text: 'The race director is a rider short for the midnight exhibition sprint and offers €1,000 for {S} to make up the numbers.',
      opts: [{ l: '{S} rides', e: { cash: 1000, fat: ['S', 3], fans: 2 }, out: 'He wins it, naturally. Exhibition sprints are like that.' },
        { l: 'He is in bed', e: {}, out: 'The director finds somebody. He always does.' }] },
    { id: 'organist', when: 'night', cond: G => ({}), title: 'The organist asks', text: 'The hall organist wants to know what to play whenever your pair attack.',
      opts: [{ l: 'A Flemish schlager everyone can sing', e: { fans: 3 }, out: 'By the second chorus the back straight is on its feet.' },
        { l: 'The sponsor\'s jingle', e: { sat: ['title', 4], fans: -1 }, out: 'It is eleven seconds long and he plays it forty times.' },
        { l: 'Whatever he likes', e: {}, out: 'He likes Bach. Your attacks acquire a certain gravity.' }] },
    { id: 'tombola', when: 'night', cond: G => ({}), title: 'The tombola', text: 'The organisers are collecting prizes for the tombola in aid of the youth track school.',
      opts: [{ l: 'A signed jersey', e: { fans: 2 }, out: 'It is won by a man who supports another team. He wears it anyway.' },
        { l: '€500 in an envelope', e: { cash: -500, rep: 1 }, out: 'Your name is read out twice.' },
        { l: 'Nothing this year', e: {}, out: 'Nobody says anything. That is the worst of it.' }] },
    { id: 'coach', when: 'week', cond: G => G.mi >= 1 && G.mi <= 4 && G.fans >= 300 ? {} : null, title: 'A coach to {city}', text: 'The supporters\' club wants to hire a coach to follow the team to {city} and asks for €1,200 towards it.',
      opts: [{ l: 'Pay for the coach', e: { cash: -1200, fans: 5, morale: ['both', 3] }, out: 'Fifty-two voices from home in a foreign hall. The riders hear every one.' },
        { l: 'Not this time', e: { fans: -1 }, out: 'Eight of them drive up anyway in a borrowed van.' }] },
    { id: 'journalist', when: 'night', cond: G => G.mt && G.mt.night >= 3 && G.mt.sum && G.mt.sum.pos <= 4 ? {} : null, title: 'De Pistekrant asks', text: '"You are in the first four with the big nights to come. Can {team} win this?"',
      opts: [{ l: '"We are here to win"', e: { fans: 3, morale: ['both', 2], promise: { kind: 'top3', text: 'a podium place in a race tomorrow, after your big words', ok: { fans: 2 }, fail: { sat: ['all', -2] } } }, out: 'The headline writes itself.' },
        { l: '"Night by night"', e: { morale: ['both', 1] }, out: 'The journalist sighs and writes it down.' },
        { l: '"We are here for our sponsors"', e: { sat: ['all', 3], fans: -2, morale: ['both', -2] }, out: 'Every sponsor cuts the quote out. The riders do not.' }] },
    { id: 'wheels', when: 'week', cond: G => G.staff.mechanic && !G.flags.wheels && G.cash > 5000 ? {} : null, title: 'A pair of wheels', text: 'The mechanic has found a pair of very light wheels, barely used, from a team that folded. €3,000, cash.',
      opts: [{ l: 'Buy them', e: { cash: -3000, flag: { wheels: 1 } }, out: 'A touch more speed in the time trials for the rest of the winter.' },
        { l: 'Too dear', e: {}, out: 'They go to {rival} instead.' , ctx: 1 }] },
    { id: 'tv_cabin', when: 'night', cond: G => deals(G).length ? {} : null, title: 'A camera in the cabin', text: 'Regional television would like a camera in your cabin for tomorrow night: the massage, the food, the waiting.',
      opts: [{ l: 'Let them in', e: { sat: ['all', 3], fans: 3, fat: ['both', 1] }, out: 'The soigneur becomes a minor celebrity.' },
        { l: 'The cabin is private', e: {}, out: 'They film the cabin next door. It rates well.' }] },
    { id: 'mussels', when: 'week', cond: G => G.fans >= 500 ? {} : null, title: 'The mussel supper', text: 'The supporters\' club holds its annual mussel supper on Saturday and hopes the riders will come and serve.',
      opts: [{ l: 'Both riders, in aprons', e: { fans: 6, cash: 800, fat: ['both', 2] }, out: 'Four hundred kilos of mussels. The raffle raises €800 for the team.' },
        { l: 'One rider and a signed photograph of the other', e: { fans: 3, fat: ['S', 2] }, out: '{S} ladles until midnight.' },
        { l: 'They are training', e: { fans: -2 }, out: 'The president\'s speech mentions "commitments elsewhere" with some feeling.' }] },
    { id: 'legend', when: 'week', cond: G => G.cash > 4000 ? {} : null, title: 'De Keizer drops by', text: 'Stan "de Keizer" Opsomer, winner of more six-days than he can count, has been watching your pair train. For €2,000 he will spend the week with them on changeovers and where to sit in the string.',
      opts: [{ l: 'Hire him for the week', e: { cash: -2000, chem: 8, buff: { who: 'both', stats: { draft: 1.5, sling: 2 }, nights: 6, label: 'De Keizer\'s lessons for the next meeting' } }, out: 'He talks for five days without repeating himself. Some of it is even true.' },
        { l: 'Just the photograph', e: { fans: 1 }, out: 'He signs it "to my successors". He signs them all like that.' }] },
    { id: 'ferry', when: 'week', cond: G => G.mi === 0 || G.mi === 4 ? {} : null, title: 'The crossing', text: 'The booking for the journey to {city} has fallen through. Flights for riders and bikes are €1,500; the alternative is to drive through the night.',
      opts: [{ l: 'Fly', e: { cash: -1500 }, out: 'The bikes arrive on a later plane, but they arrive.' },
        { l: 'Drive through the night', e: { fat: ['both', 3] }, out: 'The mechanic drives. The riders sleep sitting up, more or less.' }] }
  ];
  function fill(G, t, ctx) {
    const S = G.riders[G.team.S], R = G.riders[G.team.R], x = ctx.rider ? G.riders[ctx.rider] : null, sp = ctx.sid ? spOf(ctx.sid) : null, sp2 = ctx.sid2 ? spOf(ctx.sid2) : null, rv = ctx.rival ? MG.teamInfo(G, ctx.rival) : null;
    const city = D.CITIES[G.mt ? G.mt.ci : Math.min(5, G.mi)];
    return String(t).replace(/\{S\}/g, S ? S.last : 'your sprinter').replace(/\{R\}/g, R ? R.last : 'your roller').replace(/\{x\}/g, x ? x.first + ' ' + x.last : 'your rider').replace(/\{sp2\}/g, sp2 ? sp2.short : '').replace(/\{sp\}/g, sp ? sp.short : 'the sponsor')
      .replace(/\{owner\}/g, sp ? sp.owner.split(',')[0] : 'The sponsor').replace(/\{city\}/g, city.name).replace(/\{rival\}/g, rv ? rv.short : 'another team').replace(/\{rm\}/g, rv ? rv.boss : 'A rival manager').replace(/\{team\}/g, MG.teamName(G));
  }
  MG.fill = fill;
  function drawCard(G, when) {
    if (rnd(G) > (when === 'night' ? 0.6 : 0.85)) return null;
    const c = [];
    for (const card of CARDS) { if (card.when !== when || G.seen[card.id]) continue; let ctx = null; try { ctx = card.cond(G); } catch (e) { ctx = null; } if (ctx) c.push({ card, ctx }); }
    if (!c.length) return null;
    const x = pick(G, c); G.seen[x.card.id] = 1;
    if (!x.ctx.rival) x.ctx.rival = pick(G, D.RIVALS).id;
    return { id: x.card.id, ctx: x.ctx };
  }
  MG.drawCard = drawCard;
  MG.cardOf = id => CARDS.find(c => c.id === id);
  function resolveCard(G, i) {
    const c = G.card; if (!c || c.done) return null;
    const card = MG.cardOf(c.id), o = card.opts[i], ctx = Object.assign({ label: card.title }, c.ctx);
    const sub = e => { if (!e) return e; const f = JSON.parse(JSON.stringify(e)); if (f.sat) { const a = Array.isArray(f.sat[0]) ? f.sat : [f.sat]; for (const s of a) if (s[0] === 'sp2') s[0] = ctx.sid2; f.sat = a; } if (f.promise) { f.promise.text = fill(G, f.promise.text, ctx); for (const k of ['ok', 'fail']) if (f.promise[k] && f.promise[k].sat) { const a = Array.isArray(f.promise[k].sat[0]) ? f.promise[k].sat : [f.promise[k].sat]; for (const s of a) if (s[0] === 'sp') s[0] = ctx.sid; f.promise[k].sat = a; } } return f; };
    let eff = o.e, text = o.out;
    if (o.risk) { if (rnd(G) < o.risk.p) { eff = o.risk.e; text = o.risk.out; } else if (o.eok) eff = o.eok; }
    const res = applyEff(G, sub(eff), ctx);
    if (G.flags.combine === 1) G.flags.combine = G.mt ? G.mt.night + 1 : 0;      // the agreed night
    c.done = { text: fill(G, text, ctx), res, pick: i };
    return c.done;
  }
  MG.resolveCard = resolveCard;

  // ---------- De Pistekrant: tomorrow's headlines ----------
  function headlines(G, nres, pos) {
    const mt = G.mt, me = MG.teamInfo(G, 'P'), t = G.sponsors.title ? spOf(G.sponsors.title.sid) : null, lead = MG.ranking(G)[0], li = MG.teamInfo(G, lead.id), n = mt.night, city = D.CITIES[mt.ci];
    const won = nres.filter(r => r.pos === 1), ev = r => MG.EVNAME[r.event].toLowerCase(), best = nres.slice().sort((a, b) => a.pos - b.pos)[0], laps = nres.reduce((a, r) => a + r.laps, 0);
    let mine = '', top = '';
    if (won.length && t) mine = t.short + ' ' + pick(G, t.puns) + ': ' + (won.length > 1 ? won.length + ' wins on night ' + n : 'victory in the ' + ev(won[0])) + '.';
    else if (won.length) mine = me.short + ' take the ' + ev(won[0]) + ' on night ' + n + '.';
    else if (laps >= 1) mine = me.short + ' take ' + (laps > 1 ? laps + ' laps' : 'a lap') + ' on the field' + (laps > 1 ? '; the organist runs out of tunes.' : '.');
    else if (best && best.pos <= 3) mine = me.short + ' on the podium in the ' + ev(best) + '.';
    else if (pos >= 10 && t) mine = pick(G, ['A long night for ' + t.short + '.', t.owner.split(',')[0] + ' left before the last Madison.', '"' + t.nl + '," says the slogan. Not tonight.']);
    else if (best) mine = pick(G, ['A quiet night for ' + me.short + ': ' + MG.ord(best.pos) + ' in the ' + ev(best) + ' was the best of it.', me.short + ' kept out of trouble and out of the photographs.', 'Nothing for ' + me.short + ' to frame tonight.']);
    if (lead.id === 'P') top = (n === 6 ? 'They have done it: ' + me.short + ' win in ' : 'Night ' + n + ': ' + me.short + ' lead in ') + city.name + (t ? '. ' + t.owner.split(',')[0] + ' is "speechless", then speaks for twenty minutes.' : '.');
    else top = pick(G, n === 6 ? ['{l} win in {c}.', 'The flowers go to {l}.'] : ['{l} lead after night {n}.', 'Night {n} belongs to {l}.', '{l} hold the lead in {c}.']).replace('{l}', li.short).replace('{c}', city.name).replace('{n}', n) + (pos <= 3 ? ' ' + me.short + ' are ' + MG.ord(pos) + '.' : '');
    const out = won.length || lead.id === 'P' ? [lead.id === 'P' ? top : mine, lead.id === 'P' ? mine : top] : [top, mine];
    if (city.bits && rnd(G) < 0.7) { mt.bits = mt.bits || []; const left = city.bits.filter(x => !mt.bits.includes(x)); if (left.length) { const x = pick(G, left); mt.bits.push(x); out.push(x); } }
    return out.filter(Boolean).slice(0, 3);
  }
  MG.headlines = headlines;
})();
