// Sky Courier — shared tuning constants for the flight model, course and scoring.

export const COURSE = {
  ringCount: 8,
  ringRadius: 26, // metres; generous so a first flight can thread every ring
  perfectRadius: 9, // centre distance that earns the perfect bonus
  firstRingZ: -520,
  ringSpacingZ: 620,
  startAltitude: 95,
};

export const PLANE = {
  cruiseSpeed: 56, // m/s
  boostSpeed: 88,
  brakeSpeed: 36,
  minSpeed: 24,
  maxSpeed: 112,
  stallSpeed: 29,
  maxRoll: 1.05, // radians of bank
  maxPitch: 0.52, // radians of climb / dive
  turnRate: 0.62, // heading radians per second at full bank, scaled by speed
  ceiling: 430,
};

export const FUEL = {
  capacity: 100,
  cruiseBurn: 0.5, // per second
  boostBurn: 1.7, // extra per second while boosting
};

export const SCORE = {
  ring: 100,
  perfectBonus: 150,
  hullBonus: 200, // per remaining hull point at victory
  fuelBonusPerUnit: 4,
  parTimeSeconds: 150,
  timeBonusPerSecond: 6,
};

export const HULL = {
  max: 3,
  invulnerableSeconds: 1.6,
};
