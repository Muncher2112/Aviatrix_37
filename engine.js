/* Deterministic rules: no DOM, animation, network, or storage dependencies. */
(function (root) {
  'use strict';
  const Data = typeof module !== 'undefined' && module.exports ? require('./planes.js') : root.AviatrixData;
  const { planes, OUTCOMES: O, rollFromTable } = Data;
  const ROWS = 6, COLS = 12, LEGS = 13, TARGET_TIME = 360;
  const MODES = Object.freeze({
    standard: { name: 'Standard', fatigue: true, damageReduction: 0 },
    practice: { name: 'Practice', fatigue: false, damageReduction: 1 }
  });
  const LEG_NAMES = ['The first horizon', 'Across the estuary', 'Inland passage', 'The trade winds', 'A river of silver', 'Desert mail route', 'The long coast', 'Cross-country', 'Bluewater passage', 'The northern lights', 'Following the railway', 'The homeward stretch', 'One last horizon'];
  const PROFILES = [
    { name: 'Coastal crossing', note: 'Airports along the coast. Climb for wind, descend for services.', cities: [0, 4, 8, 11], winds: [[2, 3], [1, 7], [3, 10]] },
    { name: 'Inland corridor', note: 'A dependable chain of airfields. Choose your stops carefully.', cities: [0, 3, 7, 10, 11], winds: [[3, 2], [2, 6], [1, 9]] },
    { name: 'High winds', note: 'A higher route offers more wind recovery, but fewer airport approaches.', cities: [0, 4, 7, 11], winds: [[1, 2], [0, 5], [1, 8], [2, 10]] },
    { name: 'Dusk approach', note: 'Closely spaced final airfields offer a chance to repair before the next leg.', cities: [0, 4, 8, 10, 11], winds: [[2, 3], [3, 6], [1, 9]] }
  ];
  const AIRPORTS = ['BWI', 'JFK', 'ORD', 'DFW', 'DEN', 'SEA', 'YYZ', 'LHR', 'CDG', 'FRA', 'DXB', 'DEL', 'HKG', 'NRT', 'SYD', 'AKL', 'SCL', 'GRU', 'EZE', 'CPT'];
  const FLIGHT_DAMAGE = [
    { part: 'Rudder', flavor: 'The rudder linkage buckles in a sudden gust.' },
    { part: 'Aileron', flavor: 'An aileron hinge bends as the wing shudders.' },
    { part: 'Elevator', flavor: 'The elevator control cable frays under strain.' },
    { part: 'Engine mount', flavor: 'A rough vibration cracks an engine-mount bracket.' },
    { part: 'Wing root', flavor: 'A hard jolt tears a seam at the wing root.' },
    { part: 'Engine cowling', flavor: 'A cowling fastener gives way with a sharp rattle.' }
  ];
  const LANDING_DAMAGE = [
    { part: 'Landing gear', flavor: 'A heavy touchdown bends a landing-gear brace.' },
    { part: 'Flaps', flavor: 'A flap hinge twists during the rough approach.' },
    { part: 'Tailwheel', flavor: 'The tailwheel takes a punishing bounce on the runway.' },
    { part: 'Wingtip', flavor: 'A wingtip scrapes the edge of the airfield.' },
    { part: 'Wheel brake', flavor: 'A brake assembly buckles over a rut in the runway.' }
  ];
  const SERVICE_FLAVOR = {
    repair: [
      { title: 'A seized bolt', flavor: 'A stubborn bolt refuses to turn. The mechanic reaches for a longer wrench.' },
      { title: 'The wrong spare', flavor: 'The replacement bracket does not fit. The ground crew must hand-fit another.' },
      { title: 'A missing tool', flavor: 'The mechanic’s socket rolls into the grass. Everyone joins the search.' },
      { title: 'A late parts crate', flavor: 'The spare parts are still on a cart at the far end of the airfield.' }
    ],
    refuel: [
      { title: 'Fuel pump jammed', flavor: 'The hand pump jams. The crew stops to free the mechanism.' },
      { title: 'A clogged fuel filter', flavor: 'A clogged filter slows the fuel cart to a trickle.' },
      { title: 'Waiting on fuel drums', flavor: 'Fresh fuel drums arrive on a very unhurried truck.' },
      { title: 'A leaky pump hose', flavor: 'The ground crew stops to replace a leaking pump hose.' }
    ],
    rest: [
      { title: 'An engine outside your window', flavor: 'A mechanic starts an engine test just as you drift off.' },
      { title: 'A restless night', flavor: 'Wind rattles the hangar doors. Sleep comes in fits and starts.' },
      { title: 'Mosquitoes in the bunkhouse', flavor: 'The bunkhouse mosquitoes have other plans for your nap.' },
      { title: 'The midnight mail flight', flavor: 'A late mail plane roars past the bunkhouse and wakes you.' }
    ]
  };
  function hashSeed(value) {
    let hash = 2166136261;
    for (const char of String(value)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return hash >>> 0;
  }
  function randomSource(seed) {
    let value = hashSeed(seed);
    return () => {
      value += 0x6D2B79F5;
      let n = value;
      n = Math.imul(n ^ n >>> 15, n | 1);
      n ^= n + Math.imul(n ^ n >>> 7, n | 61);
      return ((n ^ n >>> 14) >>> 0) / 4294967296;
    };
  }
  function isAdjacent(r1, c1, r2, c2) {
    const directions = r1 % 2 === 0
      ? [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]]
      : [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]];
    return directions.some(([dr, dc]) => r1 + dr === r2 && c1 + dc === c2);
  }
  function makeBoard(seed, leg, mode, carriedAirport = null, row = 5) {
    const random = randomSource(`${seed}:map:${mode}:${leg}`);
    const profile = PROFILES[(leg - 1) % PROFILES.length];
    const board = Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => ({
      r, c, type: r < 4 ? 'sky' : ['grass', 'desert', 'water'][Math.floor(random() * 3)], visited: false
    })));
    const cityCols = new Set(mode === 'practice' ? [...profile.cities, 0, 3, 6, 9, 11] : profile.cities);
    let index = 0;
    for (const c of [...cityCols].sort((a, b) => a - b)) {
      const times = mode === 'practice' ? [2, 3, 4, 6] : [4, 6, 8, 10, 16, 24];
      const i = Math.floor(Math.pow(random(), 1.8 - Math.min(leg / LEGS, 1)) * times.length);
      Object.assign(board[5][c], { type: 'airport', code: AIRPORTS[((leg - 1) * 3 + index++) % AIRPORTS.length], repairTime: times[i] });
    }
    for (const [r, c] of profile.winds) {
      const windRow = Math.max(0, r + (random() > 0.6 ? -1 : 0));
      Object.assign(board[windRow][c], { type: 'wind', used: false });
    }
    if (carriedAirport) Object.assign(board[row][0], { type: 'airport', code: carriedAirport.code, repairTime: carriedAirport.repairTime });
    return { board, profile };
  }
  class Game {
    constructor({ seed = 'FIRST-FLIGHT', mode = 'standard', planeId = 'dc2' } = {}) {
      this.seed = String(seed).trim().slice(0, 48) || 'FIRST-FLIGHT';
      this.mode = Object.hasOwn(MODES, mode) ? mode : 'standard';
      this.plane = planes.find(plane => plane.id === planeId) || planes[0];
      this.random = randomSource(`${this.seed}:dice:${this.mode}:v1`);
      this.leg = 1; this.row = 5; this.col = 0; this.fuel = this.plane.fuelDice;
      this.moves = 0; this.damage = 0; this.time = 0; this.grounded = true;
      this.phase = 'ready'; this.lastRoll = null; this.flights = 0; this.sinceRest = 0; this.sleepChecks = 0;
      this.stats = { damageTaken: 0, repairs: 0, refuels: 0, rests: 0, riskyChoices: 0, safeChoices: 0, distance: 0, winds: 0 };
      this.events = []; this.log = []; this.path = []; this.result = null; this.pending = null;
      this.loadLeg();
      this.message(`${this.plane.name} ready at ${this.tile.code}. Your first horizon awaits.`, 'good');
    }
    get tile() { return this.board[this.row][this.col]; }
    get atAirport() { return this.grounded && this.tile.type === 'airport'; }
    get fatigueEnabled() { return MODES[this.mode].fatigue; }
    get nextSleepCheck() { return this.sinceRest < 12 ? 12 - this.sinceRest : 6 - (this.sinceRest % 6); }
    get unsafeMin() { return Math.max(6 - this.sleepChecks, 1); }
    get condition() { return this.atAirport ? 'At airport' : this.grounded ? 'Takeoff' : this.row >= 4 ? 'Low flight' : 'Cruising'; }
    get canRoll() { return this.phase === 'ready' && this.moves === 0 && this.fuel > 0; }
    get canService() { return this.atAirport && this.phase === 'ready' && this.moves === 0; }
    loadLeg(carriedAirport = null) {
      const map = makeBoard(this.seed, this.leg, this.mode, carriedAirport, this.row);
      this.board = map.board; this.profile = map.profile;
      this.tile.visited = true; this.path = [{ r: this.row, c: this.col }];
    }
    beginAction() { this.events = []; }
    message(text, tone = 'info') {
      const entry = { type: 'message', text, tone, leg: this.leg, time: this.time };
      this.events.push(entry); this.log.push(entry);
      if (this.log.length > 150) this.log.shift();
    }
    die(label) {
      const roll = Math.floor(this.random() * 6) + 1;
      this.events.push({ type: 'roll', label, value: roll });
      return roll;
    }
    flavorFor(choices, context) {
      // Flavor is derived separately; it must never consume gameplay dice.
      return choices[hashSeed(`${this.seed}:flavor:${context}:${this.leg}:${this.flights}:${this.time}:${this.damage}:${this.events.length}`) % choices.length];
    }
    takeDamage(amount, source) {
      const actual = Math.max(0, amount - MODES[this.mode].damageReduction);
      const incident = this.flavorFor(/landing/i.test(source) ? LANDING_DAMAGE : FLIGHT_DAMAGE, source);
      this.damage += actual; this.stats.damageTaken += actual;
      this.events.push({ type: 'damage', amount: actual, prevented: amount - actual, total: this.damage, source, ...incident, r: this.row, c: this.col });
      this.message(actual ? `${incident.part} damaged: ${incident.flavor} +${actual} damage (${source}). Total damage ${this.damage}.` : `${source}: no damage${amount ? `; Practice protection keeps the ${incident.part.toLowerCase()} intact` : ''}.`, actual ? 'danger' : 'good');
    }
    damageCheck(source) {
      let sixes = 0, roll;
      do { roll = this.die(source); if (roll === 6) sixes++; } while (roll === 6);
      this.takeDamage(sixes + (roll >= 4 ? 1 : 0), source);
    }
    beginFlight() {
      if (!this.canRoll) return [];
      this.beginAction(); this.fuel--; this.time++; this.flights++; this.sinceRest++;
      const roll = this.die(this.grounded ? 'Takeoff' : this.condition);
      if (roll <= this.damage) {
        this.message(`Rolled ${roll}; damage ${this.damage} prevents movement. One fuel and one time spent.`, 'danger');
        this.lastRoll = roll; this.finishFlight(0); return this.events;
      }
      const entries = this.grounded ? this.plane.takeOffTable : this.row >= 4 ? this.plane.flyLowTable : this.plane.inFlightTable;
      const outcome = rollFromTable(entries, roll);
      if ((roll === 3 || roll === 4) && this.lastRoll === roll) {
        this.message(`Consecutive ${roll}s: turbulence damage check.`, 'warning'); this.damageCheck('Turbulence');
      }
      this.lastRoll = roll;
      if (outcome === O.DAMAGE_STOP) {
        this.message(`Low flight roll ${roll}: no movement; checking damage.`, 'warning');
        this.damageCheck('Low flight'); this.finishFlight(0);
      } else if (outcome === O.DAMAGE) {
        this.phase = 'choice'; this.pending = { roll };
        this.message(`Roll ${roll}: choose ${roll} moves with a damage check, or 2 moves safely.`, 'warning');
      } else {
        this.message(`Rolled ${roll}: ${roll} moves available.`, 'good'); this.finishFlight(roll);
      }
      return this.events;
    }
    chooseRisk(risk) {
      if (this.phase !== 'choice' || !this.pending) return [];
      this.beginAction(); const roll = this.pending.roll; this.pending = null;
      this.stats[risk ? 'riskyChoices' : 'safeChoices']++;
      if (risk) this.damageCheck('Risky flight');
      this.message(risk ? `Risk accepted: ${roll} moves available.` : 'Played safe: 2 moves available.', risk ? 'warning' : 'good');
      this.finishFlight(risk ? roll : 2); return this.events;
    }
    finishFlight(moves) {
      this.moves = moves; this.phase = moves > 0 ? 'moving' : 'ready';
      if (moves > 0) this.grounded = false;
      if (this.fatigueEnabled && this.sinceRest >= 12 && this.sinceRest % 6 === 0) {
        const threshold = this.unsafeMin;
        const roll = this.die(`Fatigue check · unsafe ${threshold}–6`);
        if (roll >= threshold) { this.endRun(false, `Fatigue check ${roll}: you fell asleep at the controls.`); return; }
        this.sleepChecks++;
        this.message(`Fatigue check ${roll}: stayed awake. Next check is unsafe on ${this.unsafeMin}–6. Rest at an airport.`, 'warning');
      }
      this.checkFuel();
    }
    legalMoves() {
      return this.phase === 'moving' && this.moves > 0 ? this.board.flat().filter(tile => isAdjacent(this.row, this.col, tile.r, tile.c)) : [];
    }
    move(r, c) {
      if (!this.legalMoves().some(tile => tile.r === r && tile.c === c)) return [];
      this.beginAction(); this.row = r; this.col = c; this.moves--; this.stats.distance++;
      this.tile.visited = true; this.path.push({ r, c }); this.events.push({ type: 'move', r, c });
      if (this.tile.type === 'airport') {
        this.moves = 0; this.grounded = true; this.lastRoll = null;
        const crash = this.fuel === 0;
        const outcome = rollFromTable(crash ? this.plane.crashLandingTable : this.plane.landingTable, this.die(crash ? 'Crash landing' : 'Landing'));
        this.message(`${crash ? 'Emergency arrival' : 'Arrived'} at ${this.tile.code}.`, crash ? 'warning' : 'good');
        if (outcome === O.DAMAGE || outcome === O.DOUBLE_DAMAGE) this.damageCheck('Landing damage');
        if (outcome === O.DOUBLE_DAMAGE) this.damageCheck('Second landing check');
      } else if (this.tile.type === 'wind' && !this.tile.used) {
        this.tile.used = true;
        const gained = Math.min(1, this.plane.fuelDice - this.fuel);
        this.fuel += gained; this.moves = 0; this.stats.winds++;
        this.events.push({ type: 'fuel', amount: gained, r, c });
        this.message(`Wind recovered ${gained} fuel. Movement ends; this current is now spent.`, 'good');
      }
      if (c === COLS - 1) {
        if (this.leg === LEGS) {
          this.endRun(true, this.time < TARGET_TIME ? 'The journey is complete, ahead of the clock.' : 'The journey is complete. Every landing brought you home.'); return this.events;
        }
        const airport = this.tile.type === 'airport' ? { ...this.tile } : null;
        this.leg++; this.col = 0; this.lastRoll = null; this.loadLeg(airport);
        this.events.push({ type: 'leg', leg: this.leg });
        this.message(`Leg ${this.leg}: ${LEG_NAMES[this.leg - 1]}. ${this.profile.name}.`, 'good');
      }
      this.phase = this.moves > 0 ? 'moving' : 'ready'; this.checkFuel(); return this.events;
    }
    endMovement() {
      if (this.phase !== 'moving') return [];
      this.beginAction(); this.message(`Ended movement with ${this.moves} unused ${this.moves === 1 ? 'move' : 'moves'}.`);
      this.moves = 0; this.phase = 'ready'; this.checkFuel(); return this.events;
    }
    repair() {
      if (!this.canService || this.damage < 1) return [];
      this.beginAction(); const roll = this.die('Repair');
      const cost = this.tile.repairTime * roll;
      if (roll > 1) this.serviceDelay('repair', roll, cost - this.tile.repairTime, cost,
        `Repair roll ${roll} multiplies the airfield's ${this.tile.repairTime}-time base by ${roll}.`);
      this.damage--; this.time += cost; this.stats.repairs++;
      this.message(`Repaired 1 damage at ${this.tile.code}. Time +${cost}; ${this.damage} damage remains.`, 'good'); return this.events;
    }
    refuel() {
      if (!this.canService || this.fuel >= this.plane.fuelDice) return [];
      this.beginAction(); let multiplier = 1, roll;
      do {
        roll = this.die('Refuel');
        if (roll === 6) {
          multiplier *= 2;
          this.serviceDelay('refuel', roll, multiplier / 2, multiplier,
            `Rolled 6: refueling time doubles to at least ${multiplier}. Roll again to finish.`, true);
        } else if (roll === 5) this.serviceDelay('refuel', roll, multiplier, multiplier * 2,
          `Rolled 5: refueling costs 2 × the ${multiplier} time multiplier.`);
      } while (roll === 6);
      const cost = multiplier * (roll === 5 ? 2 : 1), gain = this.plane.fuelDice - this.fuel;
      this.time += cost; this.fuel = this.plane.fuelDice; this.stats.refuels++;
      this.events.push({ type: 'fuel', amount: gain, r: this.row, c: this.col });
      this.message(`Tank full: ${this.fuel}/${this.plane.fuelDice} fuel. Time +${cost}.`, 'good'); return this.events;
    }
    rest() {
      if (!this.canService || !this.fatigueEnabled || this.sinceRest === 0) return [];
      this.beginAction(); let sixes = 0, roll;
      do {
        roll = this.die('Rest');
        if (roll === 6) {
          sixes++;
          this.serviceDelay('rest', roll, 2, 2 + sixes * 2,
            'Rolled 6: the pilot is still tired. Two more time units are needed; roll again.', true);
        }
      } while (roll === 6);
      const cost = 2 + sixes * 2;
      this.time += cost; this.sinceRest = 0; this.sleepChecks = 0; this.stats.rests++;
      this.message(`Rest complete. Time +${cost}; fatigue cleared. Next check in 12 flight rolls.`, 'good'); return this.events;
    }
    serviceDelay(service, roll, extra, cost, detail, ongoing = false) {
      const incident = this.flavorFor(SERVICE_FLAVOR[service], service);
      detail = `${incident.flavor} ${detail}`;
      this.events.push({ type: 'service-delay', service, roll, extra, cost, detail, ongoing, ...incident });
      const name = { repair: 'Repairs', refuel: 'Refueling', rest: 'Rest' }[service];
      this.message(`${name} delayed: +${extra} extra time. ${ongoing ? 'At least' : 'Total'} ${cost} time. ${detail}`, 'warning');
    }
    checkFuel() {
      if (this.phase !== 'over' && this.fuel === 0 && this.moves === 0 && !this.atAirport) this.endRun(false, 'Out of fuel, with no movement left and no airport beneath you.');
    }
    endRun(won, reason) {
      this.phase = 'over'; this.moves = 0; this.pending = null;
      this.result = { won, reason, ending: won ? (this.time < TARGET_TIME ? 'Ahead of the clock' : 'Journey complete') : 'Flight ended' };
      this.message(reason, won ? 'good' : 'danger');
    }
    summary() {
      return { seed: this.seed, mode: this.mode, planeId: this.plane.id, plane: this.plane.name, leg: this.leg, time: this.time, flights: this.flights, ...this.stats, ...this.result };
    }
  }
  const api = { Game, makeBoard, randomSource, isAdjacent, ROWS, COLS, LEGS, TARGET_TIME, LEG_NAMES, PROFILES, MODES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AviatrixEngine = api;
})(globalThis);
