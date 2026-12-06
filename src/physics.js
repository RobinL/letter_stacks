import Matter from 'matter-js';

export const WORLD_WIDTH = 520;
export const BLOCK_HEIGHT = 62;
export const BASE_WIDTH = 216;
export const BASE_DEPTH = 22;
export const PATIO_LEVEL = 52;
export const STEP = 1000 / 120;

// Estimate how close the load is to the edge of a support, for the visual cue only.
export function balanceStress(bodies) {
  const ordered = [...bodies].sort((a, b) => a.position.y - b.position.y);
  const base = { min: { x: (WORLD_WIDTH - BASE_WIDTH) / 2 }, max: { x: (WORLD_WIDTH + BASE_WIDTH) / 2 } };
  let totalMass = 0;
  let weightedX = 0;
  let stress = 0;

  for (const [index, body] of ordered.entries()) {
    totalMass += body.mass;
    weightedX += body.position.x * body.mass;
    const support = ordered[index + 1]?.bounds ?? base;
    const left = Math.max(body.bounds.min.x, support.min.x);
    const right = Math.min(body.bounds.max.x, support.max.x);
    const halfWidth = (right - left) / 2;
    if (halfWidth > 0) {
      const distance = Math.abs(weightedX / totalMass - (left + right) / 2);
      stress = Math.max(stress, distance / halfWidth);
    }
  }
  return Math.min(stress, 1);
}

export function createTowerPhysics() {
  const { Bodies, Body, Composite, Engine, Query } = Matter;
  const engine = Engine.create({
    gravity: { x: 0, y: 1, scale: 0.0013 },
    positionIterations: 20,
    velocityIterations: 16,
  });
  const base = Bodies.rectangle(WORLD_WIDTH / 2, BASE_DEPTH / 2, BASE_WIDTH, BASE_DEPTH, {
    isStatic: true,
    friction: 0.8,
    restitution: 0,
  });
  const patio = Bodies.rectangle(WORLD_WIDTH / 2, PATIO_LEVEL + 30, WORLD_WIDTH * 6, 60, {
    isStatic: true,
    friction: 0.82,
    restitution: 0,
  });
  Composite.add(engine.world, [base, patio]);

  function addBlock(x, bottom, width) {
    const block = Bodies.rectangle(x, -bottom - BLOCK_HEIGHT / 2, width, BLOCK_HEIGHT, {
      friction: 0.68,
      frictionStatic: 1.15,
      frictionAir: 0.035,
      restitution: 0.02,
      slop: 0.025,
    });
    Composite.add(engine.world, block);
    return block;
  }

  function clearDropBottom(x, bottom, width) {
    const blocks = Composite.allBodies(engine.world).filter((body) => !body.isStatic);
    const probe = Bodies.rectangle(x, -bottom - BLOCK_HEIGHT / 2, width, BLOCK_HEIGHT);
    let contacts = Query.collides(probe, blocks);
    // Resolve a release inside solid wood without adding artificial collision energy.
    while (contacts.length) {
      for (const { bodyA, bodyB } of contacts) {
        const obstacle = bodyA === probe ? bodyB : bodyA;
        bottom = Math.max(bottom, -obstacle.bounds.min.y + 0.1);
      }
      Body.setPosition(probe, { x, y: -bottom - BLOCK_HEIGHT / 2 });
      contacts = Query.collides(probe, blocks);
    }
    return bottom;
  }

  function clear() {
    Composite.clear(engine.world, true);
    Engine.clear(engine);
  }

  return { addBlock, clear, clearDropBottom, step: () => Engine.update(engine, STEP) };
}
