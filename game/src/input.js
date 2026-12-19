// Keyboard + mouse controls. Arrow keys / WASD bank and climb; holding the
// mouse button steers toward the pointer; Shift boosts, Space brakes.
// Discrete actions (start, restart, mute, pause) go through callbacks.

export class Input {
  constructor(canvas, actions) {
    this.keys = new Set();
    this.mouse = { down: false, x: 0, y: 0 };
    this.actions = actions;

    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
      if (event.repeat) return;
      this.keys.add(key);
      if (key === 'enter') actions.onStart?.();
      if (key === 'r') actions.onRestart?.();
      if (key === 'm') actions.onMute?.();
      if (key === 'p' || key === 'escape') actions.onPause?.();
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
    });

    canvas.addEventListener('pointerdown', (event) => {
      this.mouse.down = true;
      this.mouse.x = event.clientX;
      this.mouse.y = event.clientY;
      actions.onGesture?.();
    });
    window.addEventListener('pointermove', (event) => {
      this.mouse.x = event.clientX;
      this.mouse.y = event.clientY;
    });
    window.addEventListener('pointerup', () => {
      this.mouse.down = false;
    });
  }

  // Current steering for the flight model, each axis in [-1, 1].
  read(viewWidth, viewHeight) {
    let roll = 0;
    let pitch = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) roll -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) roll += 1;
    if (this.keys.has('arrowup') || this.keys.has('w')) pitch += 1;
    if (this.keys.has('arrowdown') || this.keys.has('s')) pitch -= 1;

    if (this.mouse.down) {
      const dx = (this.mouse.x / viewWidth - 0.5) * 2;
      const dy = (0.5 - this.mouse.y / viewHeight) * 2;
      if (Math.abs(dx) > 0.08) roll = Math.max(-1, Math.min(1, dx * 1.5));
      if (Math.abs(dy) > 0.08) pitch = Math.max(-1, Math.min(1, dy * 1.5));
    }

    return {
      roll,
      pitch,
      boost: this.keys.has('shift'),
      brake: this.keys.has(' '),
    };
  }
}
