// Keyboard + touch/pointer arcade input handler with alternating sprint detection.

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA', 'KeyZ']);
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD', 'KeyX']);
const ACTION_KEYS = new Set(['Space', 'ArrowUp', 'KeyW']);
const PREVENT_DEFAULT_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

function isTextInputElement(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function createInput() {
  let attached = false;
  let lastSide = null;
  let tapQueue = [];
  let tapTimestamps = [];
  let tapsPerSec = 0;

  const heldActionKeys = new Set();
  const heldTouchActions = new Set();

  let actionDown = false;
  let actionPressedQueued = false;
  let actionReleasedQueued = false;
  let actionHoldTime = 0;
  let elapsed = 0;

  const touchBindings = [];

  function syncActionState() {
    const nextDown = heldActionKeys.size > 0 || heldTouchActions.has('action');
    if (nextDown && !actionDown) {
      actionPressedQueued = true;
      actionHoldTime = 0;
    } else if (!nextDown && actionDown) {
      actionReleasedQueued = true;
    }
    actionDown = nextDown;
  }

  function recordSideTap(side) {
    const alternate = lastSide === null || lastSide !== side;
    lastSide = side;
    tapQueue.push({ side, alternate });
    tapTimestamps.push(elapsed);
  }

  function handleKeyDown(e) {
    if (isTextInputElement(e.target)) return;

    if (PREVENT_DEFAULT_KEYS.has(e.code)) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (LEFT_KEYS.has(e.code)) {
      recordSideTap('left');
    } else if (RIGHT_KEYS.has(e.code)) {
      recordSideTap('right');
    } else if (ACTION_KEYS.has(e.code)) {
      heldActionKeys.add(e.code);
      syncActionState();
    }
  }

  function handleKeyUp(e) {
    if (ACTION_KEYS.has(e.code)) {
      heldActionKeys.delete(e.code);
      syncActionState();
    }
  }

  function handleBlur() {
    heldActionKeys.clear();
    heldTouchActions.clear();
    for (const b of touchBindings) {
      b.el.classList.remove('is-pressed');
    }
    syncActionState();
  }

  function attach() {
    if (attached || typeof window === 'undefined') return;
    attached = true;
    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
  }

  function detach() {
    if (!attached || typeof window === 'undefined') return;
    attached = false;
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', handleBlur);
    heldActionKeys.clear();
    heldTouchActions.clear();
    actionDown = false;
  }

  function bindTouchButton(el, action) {
    if (!el || !action) return () => {};
    const activePointers = new Set();

    const press = (e) => {
      if (e.cancelable) e.preventDefault();
      try {
        if (el.setPointerCapture && e.pointerId !== undefined) {
          el.setPointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture failure on older browsers.
      }
      if (activePointers.has(e.pointerId ?? 'mouse')) return;
      activePointers.add(e.pointerId ?? 'mouse');
      el.classList.add('is-pressed');

      if (action === 'left' || action === 'right') {
        heldTouchActions.add(action);
        recordSideTap(action);
      } else if (action === 'action') {
        heldTouchActions.add('action');
        syncActionState();
      }
    };

    const release = (e) => {
      const id = e.pointerId ?? 'mouse';
      if (!activePointers.has(id) && e.type !== 'pointercancel') return;
      activePointers.delete(id);
      if (activePointers.size === 0) {
        el.classList.remove('is-pressed');
        if (action === 'left' || action === 'right') {
          heldTouchActions.delete(action);
        } else if (action === 'action') {
          heldTouchActions.delete('action');
          syncActionState();
        }
      }
    };

    el.addEventListener('pointerdown', press, { passive: false });
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    const entry = { el, press, release };
    touchBindings.push(entry);

    return () => {
      el.removeEventListener('pointerdown', press);
      el.removeEventListener('pointerup', release);
      el.removeEventListener('pointercancel', release);
      el.removeEventListener('lostpointercapture', release);
      const idx = touchBindings.indexOf(entry);
      if (idx >= 0) touchBindings.splice(idx, 1);
    };
  }

  function reset() {
    lastSide = null;
    tapQueue = [];
    tapTimestamps = [];
    tapsPerSec = 0;
    actionPressedQueued = false;
    actionReleasedQueued = false;
    actionHoldTime = 0;
    // Keep physical key/touch holds honest on reset? Clear queued edges cleanly.
    syncActionState();
    actionPressedQueued = false;
    actionReleasedQueued = false;
  }

  function update(dt) {
    const safeDt = Math.max(0, Number.isFinite(dt) ? dt : 0);
    elapsed += safeDt;

    if (actionDown) {
      actionHoldTime += safeDt;
    }

    const windowSec = 1.0;
    while (tapTimestamps.length > 0 && elapsed - tapTimestamps[0] > windowSec) {
      tapTimestamps.shift();
    }
    const instantRate = tapTimestamps.length / windowSec;
    tapsPerSec = tapsPerSec + (instantRate - tapsPerSec) * Math.min(1, safeDt * 12);
    if (tapTimestamps.length === 0 && tapsPerSec < 0.05) {
      tapsPerSec = 0;
    }
  }

  function consumeAlternatingTap() {
    if (tapQueue.length === 0) {
      return { tapped: false, alternate: false, side: null };
    }
    const next = tapQueue.shift();
    return { tapped: true, alternate: next.alternate, side: next.side };
  }

  function isActionDown() {
    return actionDown;
  }

  function consumeActionPressed() {
    if (!actionPressedQueued) return false;
    actionPressedQueued = false;
    return true;
  }

  function consumeActionReleased() {
    if (!actionReleasedQueued) return false;
    actionReleasedQueued = false;
    return true;
  }

  function getActionHoldTime() {
    return actionHoldTime;
  }

  return {
    attach,
    detach,
    bindTouchButton,
    reset,
    update,
    consumeAlternatingTap,
    isActionDown,
    consumeActionPressed,
    consumeActionReleased,
    getActionHoldTime,
    get lastSide() {
      return lastSide;
    },
    get tapsPerSec() {
      return tapsPerSec;
    },
    get sprintMultiplier() {
      return 1 + Math.min(1, Math.max(0, tapsPerSec - 2) * 0.12);
    },
  };
}
