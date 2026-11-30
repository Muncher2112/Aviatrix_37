/* Browser interface. All rule decisions live in engine.js. */
(function () {
  'use strict';
  const { planes, OUTCOMES: O, rollFromTable } = window.AviatrixData;
  const { Game, LEG_NAMES, MODES, TARGET_TIME } = window.AviatrixEngine;
  const $ = id => document.getElementById(id);
  const icon = (name, className = '') => `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const storage = {
    get(key, fallback) { try { return JSON.parse(localStorage.getItem(`aviatrix37.${key}.v1`)) ?? fallback; } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(`aviatrix37.${key}.v1`, JSON.stringify(value)); return true; } catch { return false; } }
  };
  let records = storage.get('records', {});
  if (!records || typeof records !== 'object' || Array.isArray(records)) records = {};
  let game = null, busy = false, recorded = false, tutorialIndex = null, setupOrigin = null;
  let fastRoll = storage.get('fastRoll', storage.get('quick', false)) === true;
  let rollSerial = 0;
  const noticeTimers = new Map();
  $('fastRoll').checked = fastRoll; $('setupFastRoll').checked = fastRoll;

  const pips = {
    1: [[16,16]], 2: [[9,9],[23,23]], 3: [[9,9],[16,16],[23,23]],
    4: [[9,9],[23,9],[9,23],[23,23]], 5: [[9,9],[23,9],[16,16],[9,23],[23,23]],
    6: [[9,8],[23,8],[9,16],[23,16],[9,24],[23,24]]
  };
  function diceSVG(value) {
    return `<svg viewBox="0 0 32 32" aria-hidden="true">${pips[value].map(([cx,cy]) => `<circle cx="${cx}" cy="${cy}" r="2.4" fill="currentColor"/>`).join('')}</svg>`;
  }
  function newSeed() {
    const words = ['AURORA', 'SKYLARK', 'COMPASS', 'VOYAGER', 'HORIZON', 'TAILWIND'];
    const values = new Uint32Array(2); crypto.getRandomValues(values);
    return `${words[values[0] % words.length]}-${values[1].toString(36).slice(0,5).toUpperCase()}`;
  }
  function recordKey(mode, planeId) { return `${mode}:${planeId}`; }
  function tableHTML(plane, current = '') {
    const rows = [['Takeoff','takeOffTable'], ['Low flight','flyLowTable'], ['Cruising','inFlightTable'], ['Landing','landingTable'], ['Emergency','crashLandingTable']];
    return `<table class="reference-table"><caption class="eyebrow">${escape(plane.shortName)} · ROLL OUTCOMES</caption><thead><tr><th scope="col">Action</th>${[1,2,3,4,5,6].map(n => `<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${rows.map(([label,key]) => `<tr class="${current === label ? 'active-row' : ''}"><th scope="row">${label}</th>${[1,2,3,4,5,6].map(n => {
      const outcome = rollFromTable(plane[key], n);
      const text = outcome === O.SAFE || outcome === O.SUCCESS ? (key.includes('landing') || key.includes('Landing') ? 'Safe' : `+${n}`) : outcome === O.DAMAGE_STOP ? 'Stop' : outcome === O.DOUBLE_DAMAGE ? '2×' : 'Check';
      const title = outcome === O.DAMAGE ? (key === 'landingTable' || key === 'crashLandingTable' ? 'Damage check' : 'Choose risky movement or 2 safe moves') : outcome === O.DOUBLE_DAMAGE ? 'Two damage checks' : outcome === O.DAMAGE_STOP ? 'Damage check and no movement' : text;
      return `<td class="${outcome.includes('damage') ? 'check' : ''}" title="${title}">${text}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function setupCards() {
    $('planeOptions').innerHTML = planes.map((plane, i) => {
      const safeFlight = [1,2,3,4,5,6].filter(n => rollFromTable(plane.inFlightTable,n) === O.SAFE).length;
      const safeLanding = [1,2,3,4,5,6].filter(n => rollFromTable(plane.landingTable,n) === O.SAFE).length;
      return `<div class="plane-option"><label class="plane-card" data-plane="${plane.id}"><input type="radio" name="plane" value="${plane.id}" ${i === 0 ? 'checked' : ''} required aria-label="${plane.name}"><svg class="aircraft-art" role="img" aria-label="${escape(plane.appearance)}"><use href="#i-plane-${plane.id}"/></svg><h3>${plane.name}</h3><span class="plane-role">${plane.role}</span><p>${plane.desc}</p><div class="plane-traits"><span><b>${plane.fuelDice}</b> fuel</span><span><b>${safeFlight}/6</b> cruise safe</span><span><b>${safeLanding}/6</b> land safe</span></div><span class="chart-hint">Hover or focus for roll chart</span></label><section class="plane-chart-preview" aria-label="${plane.name} roll chart">${tableHTML(plane)}<p class="chart-key">+N: move · Check: damage check · Stop: damage, no movement · 2×: two checks. Flight checks offer 2 safe moves.</p></section></div>`;
    }).join('');
  }
  function setupBest() {
    const plane = document.querySelector('input[name="plane"]:checked')?.value;
    const mode = document.querySelector('input[name="mode"]:checked')?.value;
    const record = records[recordKey(mode, plane)];
    $('setupBest').textContent = record?.bestTime != null ? `Personal best with this aircraft: ${record.bestTime} time · ${record.wins} completed ${record.wins === 1 ? 'flight' : 'flights'}.` : 'Every great journey begins with a takeoff.';
  }
  function showSetup() {
    if (busy) return;
    setupOrigin = document.activeElement;
    $('cancelSetupBtn').hidden = !game;
    if (game) {
      document.querySelector(`input[name="plane"][value="${game.plane.id}"]`).checked = true;
      document.querySelector(`input[name="mode"][value="${game.mode}"]`).checked = true;
      $('seedInput').value = newSeed();
    }
    setupBest(); $('setupDialog').showModal();
  }
  function startGame(config, tutorial = false) {
    game = new Game(config); recorded = false;
    rollSerial = 0; clearNotices(); $('boardDiceLayer').hidden = true;
    $('playerAircraft').setAttribute('href', `#i-plane-${game.plane.id}`);
    $('player').setAttribute('aria-label', game.plane.name);
    for (const id of ['setupDialog','summaryDialog','choiceModal','helpDialog']) $(id).close();
    $('diceFace').innerHTML = diceSVG(1); $('diceLabel').textContent = 'READY FOR TAKEOFF';
    $('diceResult').textContent = 'Clear skies ahead';
    $('mapScroll').scrollLeft = 0;
    try {
      const url = new URL(location.href);
      url.searchParams.set('seed', game.seed); url.searchParams.set('mode', game.mode); url.searchParams.set('plane', game.plane.id);
      history.replaceState(null, '', url);
    } catch { /* A file URL can restrict history writes. The seed field still works. */ }
    render(true);
    if (tutorial) showTutorial(0); else $('rollBtn').focus();
  }
  function tileDescription(tile) {
    let desc;
    if (tile.type === 'airport') desc = `${tile.code} airfield. Landing ends movement. Repair: ${tile.repairTime}–${tile.repairTime * 6} time per damage. Refuel and rest available.`;
    else if (tile.type === 'wind') desc = tile.used ? 'Spent wind current. No fuel recovery remaining; normal movement.' : 'Wind current. Recover 1 fuel up to tank capacity, then movement ends. Collect once per leg.';
    else desc = `${tile.type === 'sky' ? 'Open sky' : `${tile.type[0].toUpperCase()}${tile.type.slice(1)} terrain`}. ${tile.r >= 4 ? 'Low flight: rolls 5–6 trigger damage and stop movement.' : 'Cruising altitude: uses your aircraft’s cruising table.'}`;
    return `${String.fromCharCode(65 + tile.c)}${tile.r + 1} · ${desc}${tile.c === 11 ? ' Reaching this hex completes the leg.' : ''}`;
  }
  function renderMap(jump = false) {
    const focused = document.activeElement?.classList.contains('hex') ? { r: document.activeElement.dataset.r, c: document.activeElement.dataset.c } : null;
    const legal = new Set(game.legalMoves().map(tile => `${tile.r},${tile.c}`));
    $('hexRows').innerHTML = game.board.map(row => `<div class="hex-row">${row.map(tile => {
      const current = tile.r === game.row && tile.c === game.col;
      const canMove = legal.has(`${tile.r},${tile.c}`) && !busy;
      const content = tile.type === 'airport' ? `${icon('airport','tile-icon')}<span>${tile.code}</span><small>repair ×${tile.repairTime}</small>` : tile.type === 'wind' ? icon('wind','tile-icon') : '';
      return `<button class="hex ${tile.type}${tile.used ? ' used' : ''}${canMove ? ' legal' : ''}${current ? ' current' : ''}${tile.c === 11 ? ' exit' : ''}" data-r="${tile.r}" data-c="${tile.c}" aria-label="${escape(tileDescription(tile))}${canMove ? ' Available move.' : ''}${current ? ' Your aircraft is here.' : ''}" aria-disabled="${!canMove}" ${current ? 'aria-current="location"' : ''} tabindex="${canMove || current ? '0' : '-1'}">${content}${tile.c === 11 ? '<span class="exit-mark" aria-hidden="true">›</span>' : ''}${tile.visited ? '<span class="visited-dot"></span>' : ''}</button>`;
    }).join('')}</div>`).join('');
    placePlayer(jump);
    if (focused) document.querySelector(`.hex[data-r="${focused.r}"][data-c="${focused.c}"]`)?.focus({ preventScroll: true });
  }
  function hexCenter(r, c) {
    const tile = document.querySelector(`.hex[data-r="${r}"][data-c="${c}"]`);
    if (!tile) return null;
    const rect = tile.getBoundingClientRect(), grid = $('hexGrid').getBoundingClientRect();
    return { x: rect.left - grid.left + rect.width / 2, y: rect.top - grid.top + rect.height / 2 };
  }
  function placePlayer(jump = false, r = game.row, c = game.col) {
    const pos = hexCenter(r,c); if (!pos) return;
    $('player').classList.toggle('jump', jump);
    $('player').classList.toggle('grounded', game.grounded);
    $('player').style.left = `${pos.x}px`; $('player').style.top = `${pos.y}px`;
    $('traceLine').setAttribute('points', game.path.map(tile => hexCenter(tile.r,tile.c)).filter(Boolean).map(point => `${point.x},${point.y}`).join(' '));
    if (jump) requestAnimationFrame(() => $('player').classList.remove('jump'));
  }
  function renderControls() {
    if (!game) return;
    $('rollBtn').disabled = busy || !game.canRoll;
    $('rollBtn').textContent = game.phase === 'over' ? 'Expedition ended' : game.grounded ? 'Roll for takeoff' : 'Roll for flight';
    $('endMoveBtn').hidden = game.phase !== 'moving'; $('endMoveBtn').disabled = busy;
    $('newRunBtn').disabled = busy; $('helpBtn').disabled = busy;
    $('repairBtn').disabled = busy || !game.canService || game.damage === 0;
    $('refuelBtn').disabled = busy || !game.canService || game.fuel >= game.plane.fuelDice;
    $('restBtn').disabled = busy || !game.canService || !game.fatigueEnabled || game.sinceRest === 0;
    $('restBtn').hidden = !game.fatigueEnabled;
    $('nextAction').textContent = busy ? 'Resolving your flight…' : game.phase === 'over' ? game.result.reason : game.phase === 'choice' ? 'Choose how far to push this flight.' : game.moves > 0 ? `Choose an adjacent hex — ${game.moves} ${game.moves === 1 ? 'move' : 'moves'} remaining.` : game.atAirport ? `${game.tile.code}: service your aircraft, or roll to take off.` : game.fuel > 0 ? 'Read the chart, then roll for your next move.' : 'No fuel remaining.';
    $('rollHint').textContent = game.moves > 0 ? 'Use your highlighted moves, or end movement to roll again.' : game.phase === 'over' ? 'Open New flight to try another route.' : 'One fuel die + one time unit per flight roll.';
  }
  function render(jump = false) {
    $('routeEyebrow').textContent = `YOUR EXPEDITION · LEG ${String(game.leg).padStart(2,'0')}`;
    $('legTitle').textContent = LEG_NAMES[game.leg - 1]; $('routeNote').textContent = game.profile.note;
    $('modeBadge').textContent = `${MODES[game.mode].name.toUpperCase()} FLIGHT`;
    $('seedBadge').textContent = `SEED · ${game.seed}`;
    $('mapHeading').textContent = game.profile.name;
    $('conditionBadge').textContent = game.phase === 'over' ? 'Flight ended' : game.condition;
    $('planeName').textContent = game.plane.name;
    $('levelTracker').innerHTML = `Leg ${game.leg} <small>/ 13</small>`;
    $('legProgress').innerHTML = Array.from({length:13}, (_,i) => `<span class="${i + 1 < game.leg || game.result?.won ? 'complete' : i + 1 === game.leg ? 'current' : ''}"></span>`).join('');
    $('diceLeft').innerHTML = `${game.fuel} <small>/ ${game.plane.fuelDice}</small>`;
    $('fuelSlots').innerHTML = Array.from({length:game.plane.fuelDice}, (_,i) => `<span class="fuel-slot${i >= game.fuel ? ' empty' : ''}"></span>`).join('');
    $('diceLeft').parentElement.classList.toggle('danger',game.fuel <= 1);
    $('movesLeft').innerHTML = `${game.moves} <small>hexes</small>`;
    $('movementNote').textContent = game.moves ? 'Highlighted hexes are legal' : game.grounded ? 'Roll to take off' : 'Roll to continue';
    $('planeDamage').innerHTML = `${game.damage} <small>damage</small>`;
    $('damageNote').textContent = game.damage >= 6 ? 'All flight rolls are blocked' : game.damage > 0 ? `Rolls 1${game.damage > 1 ? `–${game.damage}` : ''} give no movement` : 'All systems ready';
    $('planeDamage').parentElement.classList.toggle('danger',game.damage > 0);
    $('timeTracker').innerHTML = `${game.time} <small>/ ${TARGET_TIME}</small>`;
    $('timeNote').textContent = game.time >= TARGET_TIME ? 'Finish for journey complete' : `${TARGET_TIME - game.time} until time target`;
    $('timeTracker').parentElement.classList.toggle('danger',game.time >= 300);
    $('fatigueLabel').textContent = !game.fatigueEnabled ? 'Practice' : game.sinceRest >= 12 ? 'Exhausted' : game.sinceRest >= 8 ? 'Tired' : game.sinceRest ? 'Alert' : 'Rested';
    $('fatigueFill').style.width = game.fatigueEnabled ? `${Math.min(100, game.sinceRest / 12 * 100)}%` : '0%';
    $('fatigueNote').textContent = game.fatigueEnabled ? `Check in ${game.nextSleepCheck} roll${game.nextSleepCheck === 1 ? '' : 's'} · unsafe ${game.unsafeMin === 6 ? '6' : `${game.unsafeMin}–6`}` : 'No fatigue · reduced damage';
    $('fatigueLabel').parentElement.classList.toggle('danger',game.fatigueEnabled && game.sinceRest >= 8);
    $('airportName').textContent = game.atAirport ? `${game.tile.code} airfield` : 'Services on landing';
    $('serviceIntro').textContent = game.atAirport ? 'Prepare for the next stretch. Each service spends time.' : 'Land at a runway hex to refuel, repair, or rest.';
    $('repairCost').textContent = game.atAirport ? `−1 damage · ${game.tile.repairTime}–${game.tile.repairTime * 6} time (base × d6)` : 'Removes one damage';
    $('refuelCost').textContent = `Fill to ${game.plane.fuelDice} · 1–4 costs 1; 5 costs 2; each 6 doubles`;
    $('restCost').textContent = `Clear fatigue · 2 time + 2 per consecutive 6`;
    $('flightReference').innerHTML = tableHTML(game.plane,game.grounded ? 'Takeoff' : game.condition);
    const lastMessage = [...game.log].reverse().find(entry => entry.type === 'message');
    if (lastMessage) { $('statusMessage').textContent = lastMessage.text; $('statusMessage').className = `status-message ${lastMessage.tone}`; }
    $('flightLog').innerHTML = [...game.log].reverse().map(entry => `<li class="${entry.tone}"><span class="log-meta">LEG ${String(entry.leg).padStart(2,'0')} · T+${entry.time}</span><span>${escape(entry.text)}</span></li>`).join('');
    const record = records[recordKey(game.mode, game.plane.id)];
    $('bestTime').textContent = record?.bestTime != null ? `${MODES[game.mode].name} personal best · ${record.bestTime} time` : `${MODES[game.mode].name} · set your first personal best`;
    renderControls(); renderMap(jump);
  }
  async function animateRoll(event) {
    $('diceLabel').textContent = event.label.toUpperCase();
    $('diceResult').textContent = 'Rolling…'; $('diceFace').classList.add('rolling');
    try {
      if (!reducedMotion.matches && !fastRoll && typeof $('boardDie').animate === 'function') {
        await rollAcrossBoard(event);
      } else if (!reducedMotion.matches) {
        // Fast roll preserves the compact cockpit animation. No gameplay RNG here.
        for (let i = 0; i < 5; i++) {
          $('diceFace').innerHTML = diceSVG((event.value + i) % 6 + 1); await delay(55);
        }
        $('diceFace').innerHTML = diceSVG(event.value);
        $('diceResult').textContent = `${event.label}: ${event.value}`;
        await delay(180);
      }
    } finally {
      $('diceFace').classList.remove('rolling'); $('diceFace').innerHTML = diceSVG(event.value);
      $('diceResult').textContent = `${event.label}: ${event.value}`;
      $('boardDiceLayer').hidden = true;
    }
  }
  async function rollAcrossBoard(event) {
    const token = $('boardDie'), face = $('boardDieFace'), layer = $('boardDiceLayer');
    face.innerHTML = diceSVG(event.value);
    $('boardDiceLabel').textContent = event.label;
    const clamp = (value, min, max) => Math.max(min, Math.min(Math.max(min,max), value));
    const width = document.documentElement.clientWidth, height = window.innerHeight;
    const tray = $('diceFace').getBoundingClientRect(), board = $('mapScroll').getBoundingClientRect();
    const n = rollSerial++;
    const startX = clamp(tray.left, 16, width - 90), startY = clamp(tray.top, 70, height - 140);
    const boardVisible = board.bottom > 130 && board.top < height - 130;
    const endX = clamp(boardVisible ? board.left + Math.min(board.width,width) * (.3 + n % 3 * .13) : width * (.22 + n % 3 * .12), 20, width - 105);
    const endY = clamp(boardVisible ? Math.max(90,board.top) + 110 + n % 3 * 27 : height * .38, 85, height - 150);
    const frame = (progress, lift, angle, offset) => ({
      transform: `translate(${startX + (endX-startX) * progress}px,${clamp(startY + (endY-startY) * progress - lift, 35, height - 115)}px) rotate(${angle}deg)`, offset
    });
    const duration = 1050;
    layer.hidden = false;
    const travel = token.animate([
      frame(0,0,-35,0), frame(.25,65,35,.22), frame(.52,0,125,.46),
      frame(.72,30,220,.65), frame(.86,0,290,.79), frame(.95,9,340,.9), frame(1,0,360,1)
    ], { duration, easing:'linear', fill:'forwards' });
    let ticks = 0;
    const faceTimer = setInterval(() => {
      ticks++;
      face.innerHTML = diceSVG(ticks < 10 ? (event.value + ticks) % 6 + 1 : event.value);
      if (ticks >= 10) clearInterval(faceTimer);
    }, 70);
    const shadow = token.querySelector('.board-die-shadow').animate([
      { opacity:.15, transform:'scale(.7)' }, { opacity:.4, transform:'scale(1.05)', offset:.46 },
      { opacity:.2, transform:'scale(.8)', offset:.65 }, { opacity:.35, transform:'scale(1)', offset:1 }
    ], {duration,fill:'forwards'});
    try {
      await travel.finished;
      face.innerHTML = diceSVG(event.value);
      $('boardDiceLabel').textContent = `${event.label} · rolled ${event.value}`;
      $('diceFace').innerHTML = diceSVG(event.value);
      $('diceResult').textContent = `${event.label}: ${event.value}`;
      await delay(400);
    } finally {
      layer.hidden = true;
      clearInterval(faceTimer); travel.cancel(); shadow.cancel();
    }
  }
  function clearNotices() {
    for (const timer of noticeTimers.values()) clearTimeout(timer);
    noticeTimers.clear(); $('flightNotices').replaceChildren();
  }
  function removeNotice(notice) {
    clearTimeout(noticeTimers.get(notice)); noticeTimers.delete(notice); notice.remove();
  }
  function showNotice({ title, detail, metric, tone = 'warning', symbol = 'clock', key }) {
    const stack = $('flightNotices');
    mountNotices();
    let notice = key ? [...stack.children].find(item => item.dataset.noticeKey === key) : null;
    if (!notice) {
      notice = document.createElement('article'); notice.className = `flight-notice ${tone}`;
      if (key) notice.dataset.noticeKey = key;
      notice.innerHTML = `${icon(symbol,'notice-icon')}<div class="notice-body"><strong class="notice-title"></strong><p class="notice-detail"></p><span class="notice-metric"></span></div><button type="button" class="notice-close" aria-label="Dismiss notification">×</button>`;
      notice.querySelector('button').addEventListener('click',() => removeNotice(notice));
      notice.addEventListener('pointerenter',() => clearTimeout(noticeTimers.get(notice)));
      notice.addEventListener('focusin',() => clearTimeout(noticeTimers.get(notice)));
      notice.addEventListener('pointerleave',() => scheduleDismiss(notice));
      notice.addEventListener('focusout',() => scheduleDismiss(notice));
      stack.prepend(notice);
    }
    notice.querySelector('.notice-title').textContent = title;
    notice.querySelector('.notice-detail').textContent = detail;
    notice.querySelector('.notice-metric').textContent = metric;
    scheduleDismiss(notice);
    while (stack.children.length > 3) removeNotice(stack.lastElementChild);
    const rect = $('boardStage').getBoundingClientRect();
    if (rect.bottom < 110 || rect.top > window.innerHeight - 110) {
      $('boardStage').scrollIntoView({ block:'center', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
  }
  function mountNotices() {
    const board = $('boardStage');
    if ($('flightNotices').parentElement !== board) board.append($('flightNotices'));
  }
  function scheduleDismiss(notice) {
    clearTimeout(noticeTimers.get(notice));
    noticeTimers.set(notice,setTimeout(() => {
      // Keep feedback visible until its action finishes, including long roll chains.
      if (busy || document.querySelector('dialog[open]') || notice.matches(':hover,:focus-within')) scheduleDismiss(notice);
      else removeNotice(notice);
    }, 7000));
  }
  function mapEffect(amount, kind, r = game.row, c = game.col) {
    if (!amount) return;
    const pos = hexCenter(r,c); if (!pos) return;
    const effect = $('mapEffect'); effect.className = 'map-effect';
    effect.textContent = `+${amount} ${kind}`; effect.style.left = `${pos.x}px`; effect.style.top = `${pos.y - 20}px`;
    void effect.offsetWidth; effect.className = `map-effect show ${kind === 'damage' ? 'danger' : ''}`;
  }
  async function act(action) {
    if (busy || !game || $('setupDialog').open || $('helpDialog').open || $('summaryDialog').open) return;
    busy = true; renderControls();
    try {
      const oldLeg = game.leg;
      const events = action();
      if (!events.length) return;
      for (const event of events) {
        if (event.type === 'move') {
          placePlayer(false,event.r,event.c);
          if (!fastRoll && !reducedMotion.matches) await delay(270);
        } else if (event.type === 'roll') await animateRoll(event);
        else if (event.type === 'message') {
          $('statusMessage').textContent = event.text; $('statusMessage').className = `status-message ${event.tone}`;
        } else if (event.type === 'damage') {
          mapEffect(event.amount,'damage',event.r,event.c);
          if (event.amount > 0) showNotice({
            title: `${event.part} damaged`, detail: `${event.flavor} ${event.total >= 6 ? 'All flight rolls are now blocked. Repair at an airport.' : `Flight rolls of ${event.total === 1 ? '1' : `1–${event.total}`} now give no movement.`}`,
            metric: `+${event.amount} damage · ${event.total} total`, tone:'danger', symbol:'warning'
          });
          else if (event.prevented > 0) showNotice({ title:`${event.part} protected`, detail:'Practice protection keeps the component intact.',metric:'No damage added',tone:'good',symbol:'plane' });
        } else if (event.type === 'service-delay') showNotice({
          title: event.title,
          detail:event.detail, metric:`+${event.extra} extra time · ${event.ongoing ? 'at least ' : ''}${event.cost} total`,
          symbol:{repair:'tool',refuel:'fuel',rest:'rest'}[event.service],key:`delay-${event.service}`
        });
        else if (event.type === 'fuel') mapEffect(event.amount,'fuel',event.r,event.c);
      }
      if (oldLeg !== game.leg) $('mapScroll').scrollLeft = 0;
    } catch (error) {
      console.error(error);
      $('statusMessage').textContent = 'The flight could not resolve. Open New flight to start again.';
    } finally {
      busy = false; render();
      if (game.phase === 'choice') {
        const roll = game.pending.roll;
        $('choiceText').textContent = `Your ${game.grounded ? 'takeoff' : 'flight'} roll is ${roll}. The damage check can add damage, reducing your chances on future flight rolls.`;
        $('riskBtn').innerHTML = `Move ${roll} + damage check<small>More distance now; a chance of airframe damage</small>`;
        $('choiceModal').showModal();
        mountNotices();
      } else if (game.phase === 'over') showSummary();
    }
  }

  const tutorials = [
    { title: 'Your aircraft. Your expedition.', body: '<p>Cross 13 legs by reaching the right edge of each chart. Finish in fewer than 360 time units for the ahead-of-clock ending. You can still finish after the target.</p><p>Your instruments show fuel, movement, damage, time, and pilot fatigue. Practice adds airports and damage protection, with fatigue switched off.</p>' },
    { title: 'Roll, then follow the chart.', body: '<p>Each flight roll spends one fuel die and one time unit. The result grants movement or asks you to choose: take the full distance with a damage check, or move two safely.</p><p>Click a highlighted adjacent hex to move one step. Spend your moves or choose End movement before another roll. The lower two rows use the low-flight table; the upper four use your cruising table.</p>' },
    { title: 'Give yourself somewhere to land.', body: '<p>A runway hex is an airport. Landing ends movement and checks for damage. Landing on your last fuel die uses the emergency table. Refuel, repair, or rest before taking off again.</p><p>A wind hex restores one fuel, up to your aircraft’s capacity, and ends movement. Each current can be collected once per leg. Hover or focus any hex for details.</p>' },
    { title: 'Look after the plane. And the pilot.', body: '<p>Flight rolls at or below your damage grant no movement. A damage check rolls again on every 6; each 6 adds one damage, and a final 4–5 adds another. Consecutive flight rolls of 3 or 4 cause turbulence checks.</p><p>In Standard, the first fatigue check arrives after 12 flight rolls without rest, then every 6. It starts unsafe on 6, and the unsafe range grows after each passed check. Rest at an airport to reset it. The seed lets you replay the same expedition.</p>' }
  ];
  function showTutorial(index) {
    tutorialIndex = index; $('helpEyebrow').textContent = 'YOUR FIRST-FLIGHT BRIEFING';
    $('helpTitle').textContent = tutorials[index].title;
    $('helpContent').innerHTML = `<section class="manual-section">${tutorials[index].body}</section>`;
    $('tutorialBackBtn').hidden = index === 0; $('tutorialNextBtn').hidden = false;
    $('tutorialNextBtn').textContent = index === tutorials.length - 1 ? 'Ready for takeoff' : 'Next';
    $('tutorialStep').textContent = `${index + 1} / ${tutorials.length}`;
    $('closeHelpBtn').textContent = 'Skip briefing';
    if (!$('helpDialog').open) $('helpDialog').showModal();
  }
  function closeHelp() {
    if (tutorialIndex !== null) storage.set('briefed',true);
    tutorialIndex = null; $('helpDialog').close(); $('rollBtn').focus();
  }
  function showManual() {
    if (busy) return;
    tutorialIndex = null; $('helpEyebrow').textContent = 'THE FLIGHT MANUAL';
    $('helpTitle').textContent = 'A little preparation goes a long way.';
    $('helpContent').innerHTML = tutorials.map(step => `<section class="manual-section"><h3>${step.title}</h3>${step.body}</section>`).join('') + '<section class="manual-section"><h3>Airport service costs</h3><p>Repair removes one damage for the airfield’s base cost × d6. Refueling fills the tank: a 1–4 costs one time unit, 5 costs two, and every preceding 6 doubles that cost. Rest costs two time units plus two per preceding 6. Practice reduces each damage check by one (minimum zero), uses cheaper repair bases, and disables fatigue.</p><h3>Replaying a flight</h3><p>Seeds reproduce maps and dice. Use the same seed, mode, aircraft, and decisions to reproduce a result. Cosmetic animation and Quick rolls do not change dice. Personal bests are stored on this browser, separately for each mode and aircraft. There is no automatic mid-flight save.</p></section>';
    $('tutorialBackBtn').hidden = true; $('tutorialNextBtn').hidden = true; $('tutorialStep').textContent = '';
    $('closeHelpBtn').textContent = 'Close manual'; $('helpDialog').showModal();
  }
  function saveResult() {
    const key = recordKey(game.mode, game.plane.id), summary = game.summary();
    const previous = records[key] || { wins: 0, runs: 0, bestTime: null, bestLeg: 0, seeds: {} };
    const next = { ...previous, runs: (previous.runs || 0) + 1, wins: (previous.wins || 0) + (summary.won ? 1 : 0), bestLeg: Math.max(previous.bestLeg || 0,summary.leg), seeds: { ...previous.seeds } };
    const seedKey = `seed:${game.seed}`;
    const seedBest = next.seeds[seedKey];
    let text = summary.won ? 'Expedition completed. A new route is waiting.' : `Reached leg ${game.leg}. Every attempt teaches you a little more about the route.`;
    if (summary.won) {
      if (previous.bestTime == null || game.time < previous.bestTime) { next.bestTime = game.time; text = `New ${MODES[game.mode].name} personal best for the ${game.plane.shortName}: ${game.time} time.`; }
      else text = `Personal best: ${previous.bestTime} time. This flight: ${game.time}.`;
      if (seedBest == null || game.time < seedBest) next.seeds[seedKey] = game.time;
      text += ` Best on this seed: ${next.seeds[seedKey]} time.`;
    }
    // Keep local history bounded even when many distinct seeds are played.
    next.seeds = Object.fromEntries(Object.entries(next.seeds).slice(-100));
    records[key] = next;
    if (!storage.set('records',records)) text += ' Browser storage is unavailable; this record lasts for this session.';
    $('summaryRecord').textContent = text;
  }
  function showSummary() {
    if (!recorded) { saveResult(); recorded = true; }
    const summary = game.summary();
    $('summaryEyebrow').textContent = `${MODES[game.mode].name.toUpperCase()} · EXPEDITION REPORT`;
    $('summaryTitle').textContent = summary.won ? summary.ending : 'The horizon will wait.';
    $('summaryReason').textContent = summary.reason;
    const stats = [['LEGS REACHED',`${summary.leg} / 13`],['TOTAL TIME',summary.time],['FLIGHT ROLLS',summary.flights],['DAMAGE TAKEN',summary.damageTaken],['REPAIRS',summary.repairs],['RISKY CHOICES',summary.riskyChoices],['REFUELS',summary.refuels],['RESTS',summary.rests],['HEXES FLOWN',summary.distance]];
    $('summaryStats').innerHTML = stats.map(([label,value]) => `<div class="summary-stat"><span>${label}</span><strong>${value}</strong></div>`).join('');
    $('summarySeed').textContent = `${game.plane.name} · Seed ${game.seed}. Replay uses the same aircraft, mode, map, and dice sequence; different choices can change the outcome.`;
    if (!$('summaryDialog').open) $('summaryDialog').showModal();
    mountNotices();
  }

  setupCards();
  $('diceFace').innerHTML = diceSVG(1);
  $('setupForm').addEventListener('submit', event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    startGame({ planeId: fields.get('plane'), mode: fields.get('mode'), seed: fields.get('seed') }, $('tutorialCheck').checked);
  });
  $('setupForm').addEventListener('change',setupBest);
  $('randomSeedBtn').addEventListener('click',() => { $('seedInput').value = newSeed(); });
  $('cancelSetupBtn').addEventListener('click',() => { $('setupDialog').close(); setupOrigin?.focus(); });
  $('setupDialog').addEventListener('cancel',event => { if (!game) event.preventDefault(); });
  $('newRunBtn').addEventListener('click',showSetup);
  $('rollBtn').addEventListener('click',() => act(() => game.beginFlight()));
  $('endMoveBtn').addEventListener('click',() => act(() => game.endMovement()));
  $('repairBtn').addEventListener('click',() => act(() => game.repair()));
  $('refuelBtn').addEventListener('click',() => act(() => game.refuel()));
  $('restBtn').addEventListener('click',() => act(() => game.rest()));
  $('hexRows').addEventListener('click',event => {
    const tile = event.target.closest('.hex');
    if (!tile || busy || tile.getAttribute('aria-disabled') === 'true') return;
    act(() => game.move(Number(tile.dataset.r),Number(tile.dataset.c)));
  });
  function inspectTile(event) {
    const tile = event.target.closest('.hex');
    if (tile && game) $('tileInfo').textContent = tileDescription(game.board[Number(tile.dataset.r)][Number(tile.dataset.c)]);
  }
  $('hexRows').addEventListener('pointerover',inspectTile); $('hexRows').addEventListener('focusin',inspectTile);
  for (const [id,risk] of [['riskBtn',true],['safeBtn',false]]) $(id).addEventListener('click',() => {
    if (busy) return; $('choiceModal').close(); act(() => game.chooseRisk(risk));
  });
  $('choiceModal').addEventListener('cancel',event => event.preventDefault());
  for (const id of ['choiceModal','summaryDialog']) $(id).addEventListener('close',mountNotices);
  $('helpBtn').addEventListener('click',showManual); $('closeHelpBtn').addEventListener('click',closeHelp);
  $('helpDialog').addEventListener('cancel',event => { event.preventDefault(); closeHelp(); });
  $('tutorialNextBtn').addEventListener('click',() => tutorialIndex === tutorials.length - 1 ? closeHelp() : showTutorial(tutorialIndex + 1));
  $('tutorialBackBtn').addEventListener('click',() => showTutorial(tutorialIndex - 1));
  $('playAgainBtn').addEventListener('click',() => { $('summaryDialog').close(); showSetup(); });
  $('replayBtn').addEventListener('click',() => startGame({ seed: game.seed, planeId: game.plane.id, mode: game.mode }));
  $('closeSummaryBtn').addEventListener('click',() => $('summaryDialog').close());
  for (const id of ['fastRoll','setupFastRoll']) $(id).addEventListener('change',event => {
    fastRoll = event.target.checked; storage.set('fastRoll',fastRoll);
    $('fastRoll').checked = fastRoll; $('setupFastRoll').checked = fastRoll;
  });
  let resizeFrame;
  new ResizeObserver(() => { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(() => { if (game) placePlayer(true); }); }).observe($('hexGrid'));
  window.addEventListener('resize',() => { if (game) placePlayer(true); });
  // Arrow keys navigate neighboring hexes; Enter/Space activates a focused move.
  $('hexRows').addEventListener('keydown',event => {
    const tile = event.target.closest('.hex');
    if (!tile || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const r = Number(tile.dataset.r), c = Number(tile.dataset.c);
    const delta = { ArrowLeft:[0,-1], ArrowRight:[0,1], ArrowUp:[-1,0], ArrowDown:[1,0] }[event.key];
    document.querySelector(`.hex[data-r="${Math.max(0,Math.min(5,r + delta[0]))}"][data-c="${Math.max(0,Math.min(11,c + delta[1]))}"]`)?.focus();
  });
  $('tutorialCheck').checked = storage.get('briefed',false) !== true;
  const params = new URLSearchParams(location.search);
  $('seedInput').value = params.get('seed')?.slice(0,48) || newSeed();
  const initialPlane = planes.find(plane => plane.id === params.get('plane'));
  if (initialPlane) document.querySelector(`input[name="plane"][value="${initialPlane.id}"]`).checked = true;
  const initialMode = Object.hasOwn(MODES,params.get('mode')) ? params.get('mode') : 'standard';
  document.querySelector(`input[name="mode"][value="${initialMode}"]`).checked = true;
  showSetup();
})();
