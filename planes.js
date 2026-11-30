/* Shared data: classic browser script and CommonJS for the rules tests. */
(function (root) {
  'use strict';
  const OUTCOMES = Object.freeze({ SAFE: 'safe', DAMAGE: 'damage', DAMAGE_STOP: 'damage_stop', DOUBLE_DAMAGE: 'double_damage', SUCCESS: 'success' });
  const table = (...outcomes) => outcomes.map((outcome, i) => ({ range: [i + 1, i + 1], outcome }));
  const { SAFE: S, DAMAGE: D, DAMAGE_STOP: X, DOUBLE_DAMAGE: DD, SUCCESS: OK } = OUTCOMES;
  const planes = [
    {
      id: 'dc2', name: 'Douglas DC-2', shortName: 'DC-2', role: 'The forgiving lander', fuelDice: 5,
      appearance: 'Long-fuselage twin-engine airliner · tapered wings',
      desc: 'A generous tank and gentle landings. Engine trouble makes cruising a calculated risk.',
      takeOffTable: table(OK, OK, OK, OK, D, D), flyLowTable: table(S, S, S, S, X, X),
      inFlightTable: table(S, S, S, D, D, D), landingTable: table(S, S, S, S, S, D),
      crashLandingTable: table(S, D, D, D, DD, DD)
    },
    {
      id: 'boeing', name: 'Boeing 247', shortName: '247', role: 'The steady cruiser', fuelDice: 5,
      appearance: 'Compact twin-engine airliner · close-set radial engines',
      desc: 'Reliable at altitude, with a full-size tank. Leave a little margin for a rough arrival.',
      takeOffTable: table(OK, OK, OK, OK, D, D), flyLowTable: table(S, S, S, S, X, X),
      inFlightTable: table(S, S, S, S, S, D), landingTable: table(S, S, S, D, D, D),
      crashLandingTable: table(D, D, D, DD, DD, DD)
    },
    {
      id: 'buffalo', name: 'Brewster F2A Buffalo', shortName: 'F2A', role: 'The compact all-rounder', fuelDice: 4,
      appearance: 'Single-engine naval fighter · broad wings and barrel-shaped nose',
      desc: 'Balanced flight and dependable landings. Its four-die tank rewards careful airport planning.',
      takeOffTable: table(OK, OK, OK, OK, D, D), flyLowTable: table(S, S, S, S, X, X),
      inFlightTable: table(S, S, S, S, D, D), landingTable: table(S, S, S, S, S, D),
      crashLandingTable: table(S, S, D, D, D, DD)
    }
  ];
  function rollFromTable(entries, roll) {
    return entries.find(entry => roll >= entry.range[0] && roll <= entry.range[1])?.outcome ?? null;
  }
  const data = Object.freeze({ OUTCOMES, planes, rollFromTable });
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  else root.AviatrixData = data;
})(globalThis);
