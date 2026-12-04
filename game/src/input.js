// input.js — one clear job: keyboard and mouse, turned into a control object.
// WASD/arrows fly, Space scans, E interacts, M toggles the big map, H help,
// P pauses. A mouse click sets a nav target; clicking a nearby station docks.
export function createInput() {
  return {
    keys: new Set(),
    mouse: { x: 0, y: 0, clicked: false, worldX: 0, worldY: 0 },
    navTarget: null,
    scanPressed: false,
    interactHeld: false,
    dockPressed: false,
    mapPressed: false,
    helpPressed: false,
    pausePressed: false,
    anyGesture: false,
  };
}

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    input.keys.add(event.code);
    input.anyGesture = true;
    if (event.code === 'Space') {
      input.scanPressed = true;
      event.preventDefault();
    }
    if (event.code === 'KeyE') input.dockPressed = true;
    if (event.code === 'KeyM') input.mapPressed = true;
    if (event.code === 'KeyH') input.helpPressed = true;
    if (event.code === 'KeyP') input.pausePressed = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.code);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
  });
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = event.clientX - rect.left;
    input.mouse.y = event.clientY - rect.top;
  });
  canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = event.clientX - rect.left;
    input.mouse.y = event.clientY - rect.top;
    input.mouse.clicked = true;
    input.anyGesture = true;
  });
}

export function readControls(input) {
  const keys = input.keys;
  const controls = {
    thrust: keys.has('KeyW') || keys.has('ArrowUp'),
    brake: keys.has('KeyS') || keys.has('ArrowDown'),
    left: keys.has('KeyA') || keys.has('ArrowLeft'),
    right: keys.has('KeyD') || keys.has('ArrowRight'),
    interact: keys.has('KeyE'),
    scan: false,
    dock: false,
    map: false,
    help: false,
    pause: false,
  };
  if (input.scanPressed) {
    controls.scan = true;
    input.scanPressed = false;
  }
  if (input.dockPressed) {
    controls.dock = true;
    input.dockPressed = false;
  }
  if (input.mapPressed) {
    controls.map = true;
    input.mapPressed = false;
  }
  if (input.helpPressed) {
    controls.help = true;
    input.helpPressed = false;
  }
  if (input.pausePressed) {
    controls.pause = true;
    input.pausePressed = false;
  }
  return controls;
}

// After main.js has the camera, a click becomes a world-space nav target.
export function consumeClick(input, toWorld) {
  if (!input.mouse.clicked) return null;
  input.mouse.clicked = false;
  const world = toWorld(input.mouse.x, input.mouse.y);
  input.mouse.worldX = world.x;
  input.mouse.worldY = world.y;
  input.navTarget = { x: world.x, y: world.y };
  return input.navTarget;
}

export function clearNavTarget(input) {
  input.navTarget = null;
}
