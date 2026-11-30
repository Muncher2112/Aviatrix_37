'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Game, makeBoard, isAdjacent, MODES } = require('../engine.js');
const { planes, rollFromTable, OUTCOMES: O } = require('../planes.js');

function rolls(game, ...values) {
  let index = 0;
  game.random = () => {
    assert.ok(index < values.length, 'Unexpected extra gameplay roll');
    return (values[index++] - 0.5) / 6;
  };
}
function airborne(game, r = 2, c = 2) {
  game.row = r; game.col = c; game.grounded = false;
  game.board[r][c].type = r < 4 ? 'sky' : 'grass';
}

test('every aircraft table covers each d6 face exactly once', () => {
  for (const plane of planes) {
    for (const [name,table] of Object.entries(plane).filter(([name]) => name.endsWith('Table'))) {
      for (let roll = 1; roll <= 6; roll++) {
        assert.equal(table.filter(entry => roll >= entry.range[0] && roll <= entry.range[1]).length,1,`${plane.id} ${name} ${roll}`);
        assert.ok(rollFromTable(table,roll));
      }
    }
  }
  assert.equal(rollFromTable(planes[0].crashLandingTable,5),O.DOUBLE_DAMAGE);
});

test('maps are repeatable, have valid service gaps, and vary across curated legs', () => {
  for (const mode of Object.keys(MODES)) for (let leg = 1; leg <= 13; leg++) for (let seed = 0; seed < 30; seed++) {
    const first = makeBoard(String(seed),leg,mode), second = makeBoard(String(seed),leg,mode);
    assert.deepEqual(first,second);
    const airports = first.board[5].filter(tile => tile.type === 'airport');
    assert.equal(airports[0].c,0); assert.equal(airports.at(-1).c,11);
    for (let i = 1; i < airports.length; i++) assert.ok(airports[i].c - airports[i-1].c <= (mode === 'practice' ? 3 : 4));
    assert.ok(first.board.flat().filter(tile => tile.type === 'wind').length >= 3);
  }
  assert.notEqual(makeBoard('a',1,'standard').profile.name,makeBoard('a',2,'standard').profile.name);
});

test('hex adjacency is symmetric for both row parities and does not wrap', () => {
  for (let r = 0; r < 6; r++) for (let c = 0; c < 12; c++) {
    for (let r2 = 0; r2 < 6; r2++) for (let c2 = 0; c2 < 12; c2++) assert.equal(isAdjacent(r,c,r2,c2),isAdjacent(r2,c2,r,c));
  }
  assert.equal(isAdjacent(0,0,0,11),false);
});

test('initial airport services and refueling respect all aircraft capacities', () => {
  for (const plane of planes) {
    const game = new Game({ planeId:plane.id });
    assert.ok(game.atAirport && game.canService);
    game.fuel = 1; rolls(game,6,6,5); game.refuel();
    assert.equal(game.fuel,plane.fuelDice); assert.equal(game.time,8);
    assert.deepEqual(game.refuel(),[]);
  }
});

test('repair consumes base times d6 and rest clears fatigue with escalating cost', () => {
  const game = new Game(); game.damage = 2; const base = game.tile.repairTime;
  rolls(game,3); game.repair(); assert.equal(game.damage,1); assert.equal(game.time,base * 3);
  game.sinceRest = 14; game.sleepChecks = 2; rolls(game,6,6,2); game.rest();
  assert.equal(game.time,base * 3 + 6); assert.equal(game.sinceRest,0); assert.equal(game.sleepChecks,0);
  assert.equal(game.nextSleepCheck,12);
});

test('services are guarded away from airports and after the game ends', () => {
  const game = new Game(); game.damage = 2; game.fuel = 1; game.sinceRest = 13;
  airborne(game);
  assert.deepEqual(game.repair(),[]); assert.deepEqual(game.refuel(),[]); assert.deepEqual(game.rest(),[]);
  game.row = 5; game.col = 0; game.grounded = true; game.endRun(false,'test');
  assert.deepEqual(game.repair(),[]); assert.deepEqual(game.refuel(),[]); assert.deepEqual(game.rest(),[]);
  assert.deepEqual(game.beginFlight(),[]);
});

test('rolling and airport services cannot discard unused movement or a pending choice', () => {
  const game = new Game(); rolls(game,4); game.beginFlight();
  assert.equal(game.moves,4); assert.equal(game.fuel,4); assert.equal(game.time,1);
  assert.deepEqual(game.beginFlight(),[]); assert.deepEqual(game.refuel(),[]);
  game.endMovement(); rolls(game,1); game.beginFlight(); assert.equal(game.flights,2);
  const choice = new Game(); rolls(choice,5); choice.beginFlight();
  assert.equal(choice.phase,'choice'); assert.deepEqual(choice.beginFlight(),[]); assert.deepEqual(choice.endMovement(),[]);
});

test('safe and risky choices use the original flight roll and charge once', () => {
  for (const risk of [false,true]) {
    const game = new Game(); rolls(game,6); game.beginFlight();
    if (risk) rolls(game,4);
    game.chooseRisk(risk);
    assert.equal(game.moves,risk ? 6 : 2); assert.equal(game.damage,risk ? 1 : 0);
    assert.equal(game.time,1); assert.equal(game.fuel,4);
    assert.equal(game.stats[risk ? 'riskyChoices' : 'safeChoices'],1);
    assert.deepEqual(game.chooseRisk(risk),[]);
  }
});

test('low-flight table is authoritative; stop outcomes consume fuel without movement', () => {
  const game = new Game(); airborne(game,4,2); rolls(game,4); game.beginFlight();
  assert.equal(game.moves,4); assert.equal(game.phase,'moving');
  game.endMovement(); rolls(game,5,4); game.beginFlight();
  assert.equal(game.moves,0); assert.equal(game.damage,1); assert.equal(game.fuel,3);
});

test('damage blocks low rolls; repeated 3/4 rolls trigger turbulence checks', () => {
  const blocked = new Game(); blocked.damage = 2; rolls(blocked,2); blocked.beginFlight();
  assert.equal(blocked.moves,0); assert.equal(blocked.fuel,4); assert.equal(blocked.time,1);
  const game = new Game(); airborne(game); game.lastRoll = 3; rolls(game,3,6,6,5); game.beginFlight();
  assert.equal(game.damage,3); assert.equal(game.moves,3);
});

test('wind ends movement, respects tank size, and cannot be harvested twice', () => {
  for (const plane of planes) {
    const game = new Game({planeId:plane.id}); airborne(game,2,2);
    game.phase = 'moving'; game.moves = 4; game.fuel = plane.fuelDice - 1;
    Object.assign(game.board[2][3],{type:'wind',used:false});
    game.move(2,3); assert.equal(game.fuel,plane.fuelDice); assert.equal(game.moves,0); assert.ok(game.tile.used);
    game.phase = 'moving'; game.moves = 4; game.move(2,2); game.move(2,3);
    assert.equal(game.moves,2); assert.equal(game.stats.winds,1);
  }
});

test('normal and zero-fuel emergency landings resolve before airport services', () => {
  for (const fuel of [0,2]) {
    const game = new Game(); airborne(game,5,3); game.fuel = fuel; game.moves = 2; game.phase = 'moving';
    rolls(game,...(fuel ? [1] : [5,4,4])); game.move(5,4);
    assert.ok(game.atAirport && game.canService); assert.equal(game.moves,0);
    assert.equal(game.damage,fuel ? 0 : 2); assert.equal(game.phase,'ready');
  }
});

test('fuel loss permits remaining movement, loses outside airports, and allows emergency arrival', () => {
  const game = new Game(); game.fuel = 1; rolls(game,1); game.beginFlight();
  assert.equal(game.phase,'moving'); game.move(5,1); assert.equal(game.phase,'over');
  assert.match(game.result.reason,/Out of fuel/);
  const atAirport = new Game(); atAirport.damage = 2; atAirport.fuel = 1; rolls(atAirport,1); atAirport.beginFlight();
  assert.equal(atAirport.phase,'ready'); assert.ok(atAirport.canService);
});

test('fatigue begins at 12 flights since rest, escalates, and is disabled in Practice', () => {
  const fatal = new Game(); fatal.sinceRest = 11; rolls(fatal,1,6); fatal.beginFlight();
  assert.equal(fatal.phase,'over'); assert.match(fatal.result.reason,/Fatigue/);
  const safe = new Game(); safe.sinceRest = 17; safe.sleepChecks = 1; rolls(safe,1,4); safe.beginFlight();
  assert.equal(safe.phase,'moving'); assert.equal(safe.sleepChecks,2); assert.equal(safe.unsafeMin,4); assert.equal(safe.nextSleepCheck,6);
  const practice = new Game({mode:'practice'}); practice.sinceRest = 11; rolls(practice,1); practice.beginFlight();
  assert.equal(practice.phase,'moving'); assert.deepEqual(practice.rest(),[]);
  practice.takeDamage(2,'test'); assert.equal(practice.damage,1);
});

test('crossing legs carries the exit airport and preserves airborne movement', () => {
  const airport = new Game(); airborne(airport,5,10); airport.phase = 'moving'; airport.moves = 2;
  const code = airport.board[5][11].code; rolls(airport,1); airport.move(5,11);
  assert.equal(airport.leg,2); assert.equal(airport.col,0); assert.equal(airport.tile.code,code); assert.ok(airport.atAirport);
  const sky = new Game(); airborne(sky,2,10); sky.phase = 'moving'; sky.moves = 3;
  sky.move(2,11); assert.equal(sky.leg,2); assert.equal(sky.moves,2); assert.equal(sky.row,2); assert.equal(sky.col,0);
});

test('final leg wins at both sides of the 360-time boundary', () => {
  for (const time of [359,360]) {
    const game = new Game(); game.leg = 13; game.time = time; airborne(game,2,10); game.moves = 1; game.phase = 'moving';
    game.move(2,11); assert.equal(game.phase,'over'); assert.equal(game.result.won,true);
    assert.equal(game.result.ending,time < 360 ? 'Ahead of the clock' : 'Journey complete');
  }
});

test('same seed and decisions reproduce dice; new games reset every mutable field', () => {
  const a = new Game({seed:'REPLAY',planeId:'buffalo'}), b = new Game({seed:'REPLAY',planeId:'buffalo'});
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(a.beginFlight(),b.beginFlight());
    if (a.phase === 'choice') assert.deepEqual(a.chooseRisk(true),b.chooseRisk(true));
    if (a.phase === 'moving') assert.deepEqual(a.endMovement(),b.endMovement());
  }
  assert.deepEqual(a.summary(),b.summary());
  const fresh = new Game({seed:'REPLAY',planeId:'boeing'});
  assert.equal(fresh.plane.id,'boeing'); assert.equal(fresh.fuel,5); assert.equal(fresh.damage,0);
  assert.equal(fresh.time,0); assert.equal(fresh.sinceRest,0); assert.equal(fresh.lastRoll,null); assert.equal(fresh.pending,null);
  assert.deepEqual(new Game({seed:'REPLAY',planeId:'dc2'}).board,new Game({seed:'REPLAY',planeId:'buffalo'}).board);
});

test('complete 13-leg service-and-movement scenario with every plane in both modes', () => {
  for (const plane of planes) for (const mode of Object.keys(MODES)) {
    const game = new Game({planeId:plane.id,mode});
    // Fixed safe rolls isolate progression and airport-state correctness from luck.
    game.random = () => 0;
    let steps = 0;
    while (game.phase !== 'over' && steps++ < 1500) {
      if (game.canService) {
        if (game.fuel < plane.fuelDice) game.refuel();
        if (game.fatigueEnabled && game.sinceRest >= 5) game.rest();
      }
      if (game.canRoll) game.beginFlight();
      if (game.phase === 'choice') game.chooseRisk(false);
      if (game.phase === 'moving') game.move(5,game.col + 1);
    }
    assert.equal(game.result?.won,true,`${plane.id}/${mode}: ${game.result?.reason}`);
    assert.equal(game.leg,13); assert.equal(game.stats.distance,143);
    assert.ok(game.stats.refuels > 0); assert.ok(steps < 1500);
  }
});

test('damage feedback reports the actual damage, source, total, and Practice protection', () => {
  const standard = new Game();
  standard.takeDamage(2,'Turbulence');
  const damage = standard.events.find(event => event.type === 'damage');
  assert.deepEqual({ amount:damage.amount, total:damage.total, source:damage.source, prevented:damage.prevented },
    { amount:2, total:2, source:'Turbulence', prevented:0 });
  const practice = new Game({mode:'practice'}); practice.takeDamage(1,'Landing damage');
  const protectedDamage = practice.events.find(event => event.type === 'damage');
  assert.equal(protectedDamage.amount,0); assert.equal(protectedDamage.prevented,1); assert.equal(protectedDamage.total,0);
});

test('poor service rolls emit delay feedback in roll order with exact added time', () => {
  const repair = new Game(); repair.damage = 1; const base = repair.tile.repairTime;
  rolls(repair,4); const repairEvents = repair.repair();
  assert.equal(repairEvents[0].type,'roll');
  assert.equal(repairEvents[1].type,'service-delay');
  assert.equal(repairEvents[1].extra,base * 3); assert.equal(repairEvents[1].cost,base * 4);
  assert.equal(repair.time,base * 4); assert.equal(repair.damage,0);

  const refuel = new Game(); refuel.fuel = 1; rolls(refuel,6,6,5);
  const notices = refuel.refuel().filter(event => event.type === 'service-delay');
  assert.deepEqual(notices.map(event => [event.roll,event.extra,event.cost,event.ongoing]),[[6,1,2,true],[6,2,4,true],[5,4,8,false]]);
  assert.equal(refuel.time,8); assert.equal(refuel.fuel,refuel.plane.fuelDice);

  const rest = new Game(); rest.sinceRest = 10; rolls(rest,6,6,2);
  const restNotices = rest.rest().filter(event => event.type === 'service-delay');
  assert.deepEqual(restNotices.map(event => [event.extra,event.cost]),[[2,4],[2,6]]);
  assert.equal(rest.time,6); assert.equal(rest.sinceRest,0);
});

test('good service rolls do not create spurious delay feedback', () => {
  const game = new Game(); game.damage = 1; game.fuel = 1; game.sinceRest = 1;
  for (const service of ['repair','refuel','rest']) {
    rolls(game,1); assert.equal(game[service]().filter(event => event.type === 'service-delay').length,0);
  }
});

test('damage flavor is contextual and reproducible without consuming gameplay dice', () => {
  const first = new Game({seed:'FLAVOR'}), second = new Game({seed:'FLAVOR'});
  for (const game of [first,second]) {
    game.random = () => { throw new Error('Flavor must not consume a gameplay roll'); };
    game.takeDamage(2,'Turbulence');
    const flight = game.events.find(event => event.type === 'damage');
    assert.ok(['Rudder','Aileron','Elevator','Engine mount','Wing root','Engine cowling'].includes(flight.part));
    assert.ok(flight.flavor.length > 10);
    game.beginAction(); game.takeDamage(1,'Landing damage');
    const landing = game.events.find(event => event.type === 'damage');
    assert.ok(['Landing gear','Flaps','Tailwheel','Wingtip','Wheel brake'].includes(landing.part));
    assert.ok(game.log.at(-1).text.includes(landing.flavor));
    assert.equal(game.damage,3);
  }
  assert.deepEqual(first.events,second.events);
});

test('delay stories preserve service costs and are retained in the flight log', () => {
  const game = new Game({seed:'GROUND-CREW'}); game.damage = 1;
  rolls(game,4); const events = game.repair();
  const notice = events.find(event => event.type === 'service-delay');
  assert.ok(notice.title.length > 4); assert.ok(notice.detail.includes(notice.flavor));
  assert.ok(game.log.some(entry => entry.text.includes(notice.flavor)));
  assert.equal(game.time,game.tile.repairTime * 4); assert.equal(game.damage,0);
});
