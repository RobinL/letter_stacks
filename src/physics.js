import Matter from 'matter-js';

export const WORLD_WIDTH = 520;
export const BLOCK_HEIGHT = 62;
export const STEP = 1000 / 120;

export function createTowerPhysics() {
  const { Bodies, Body, Composite, Engine, Query } = Matter;
  const engine = Engine.create({
    gravity: { x: 0, y: 1, scale: 0.0013 },
    positionIterations: 20,
    velocityIterations: 16,
  });
  const patio = Bodies.rectangle(WORLD_WIDTH / 2, 60, 20000, 120, {
    isStatic: true,
    friction: 0.8,
    restitution: 0,
  });
  Composite.add(engine.world, patio);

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
    const blocks = Composite.allBodies(engine.world).filter((body) => body !== patio);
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
