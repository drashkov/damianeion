(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const CX = 320;
  const CY = 320;

  // Compound 12:1 gear train constants: (z1/z2)*(z3/z4) = (10/30)*(8/32) = 1/12
  const GEAR_DIST = 76;
  const GEAR_ALPHA = 45; // degrees from +X (down-right)
  const GEAR_AX = CX + GEAR_DIST * Math.cos((GEAR_ALPHA * Math.PI) / 180);
  const GEAR_AY = CY + GEAR_DIST * Math.sin((GEAR_ALPHA * Math.PI) / 180);

  const HOUR_WORDS = [
    'twelve', 'one', 'two', 'three', 'four', 'five',
    'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'
  ];

  // DOM Elements
  const clockCard = document.querySelector('.clock-card');
  const clockSvg = document.getElementById('clockSvg');
  const gearsContainer = document.getElementById('gearsContainer');
  const minuteNotchesGroup = document.getElementById('minuteNotches');
  const hourNotchesGroup = document.getElementById('hourNotches');
  const hourHighlight = document.getElementById('hourHighlight');
  const minuteHighlight = document.getElementById('minuteHighlight');
  const hourHandGroup = document.getElementById('hourHandGroup');
  const minuteHandGroup = document.getElementById('minuteHandGroup');

  const hourInput = document.getElementById('hourInput');
  const minuteInput = document.getElementById('minuteInput');
  const hourUpBtn = document.getElementById('hourUp');
  const hourDownBtn = document.getElementById('hourDown');
  const minUpBtn = document.getElementById('minUp');
  const minDownBtn = document.getElementById('minDown');
  const spokenTimeEl = document.getElementById('spokenTime');
  const soundToggle = document.getElementById('soundToggle');

  // State: continuous total minutes (start at 3:15 -> 195)
  let displayMinutes = 195;
  let targetMinutes = 195;
  let animRafId = null;
  let lastFrameTime = 0;

  let dragMode = null; // 'hour' | 'minute' | null
  let prevPointerAngle = 0;
  let lastNotchedMinute = null;
  let lastDisplayedHour = null;
  let lastDisplayedMinute = null;

  let soundEnabled = false;
  let audioCtx = null;

  // Dynamic SVG references
  let gearMinuteEl = null;
  let gearCompoundWheelEl = null;
  let gearCompoundPinionEl = null;
  let gearHourEl = null;
  const minuteTickEls = [];
  const minuteLabelEls = [];
  const hourLabelEls = [];

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, val] of Object.entries(attrs)) {
      el.setAttribute(key, String(val));
    }
    return el;
  }

  /**
   * Builds a spoked gear SVG group centered at (0, 0).
   * Tooth 0 points along +X (0 deg), valleys sit at +-180/teeth deg.
   */
  function createGearPath(teeth, pitchR, addendum, dedendum, rimInnerR) {
    const rTip = pitchR + addendum;
    const rRoot = pitchR - dedendum;
    const step = (Math.PI * 2) / teeth;
    const parts = [];

    for (let i = 0; i < teeth; i++) {
      const a = i * step;
      const a0 = a - 0.5 * step;
      const a1 = a - 0.25 * step;
      const a2 = a - 0.13 * step;
      const a3 = a + 0.13 * step;
      const a4 = a + 0.25 * step;

      const p = (ang, rad) => `${(Math.cos(ang) * rad).toFixed(2)},${(Math.sin(ang) * rad).toFixed(2)}`;
      if (i === 0) {
        parts.push(`M ${p(a0, rRoot)}`);
      } else {
        parts.push(`L ${p(a0, rRoot)}`);
      }
      parts.push(`L ${p(a1, rRoot)}`);
      parts.push(`L ${p(a2, rTip)}`);
      parts.push(`L ${p(a3, rTip)}`);
      parts.push(`L ${p(a4, rRoot)}`);
    }
    parts.push('Z');

    // Cut out central bore or spoked windows via evenodd fill rule
    if (rimInnerR > 0) {
      parts.push(`M ${rimInnerR},0 A ${rimInnerR},${rimInnerR} 0 1,0 ${-rimInnerR},0 A ${rimInnerR},${rimInnerR} 0 1,0 ${rimInnerR},0 Z`);
    }

    return parts.join(' ');
  }

  function buildGearGroup({ teeth, pitchR, addendum, dedendum, fill, stroke, spokeCount, hubR, boreR }) {
    const g = svgEl('g');
    const rimInnerR = spokeCount > 0 ? pitchR - dedendum - 6 : boreR;

    const gearBody = svgEl('path', {
      d: createGearPath(teeth, pitchR, addendum, dedendum, rimInnerR > 6 ? rimInnerR : 0),
      fill,
      stroke,
      'stroke-width': '1.4',
      'fill-rule': 'evenodd',
    });
    g.appendChild(gearBody);

    if (spokeCount > 0 && rimInnerR > hubR + 2) {
      for (let i = 0; i < spokeCount; i++) {
        const ang = (i * Math.PI * 2) / spokeCount;
        const x1 = Math.cos(ang) * (hubR - 1);
        const y1 = Math.sin(ang) * (hubR - 1);
        const x2 = Math.cos(ang) * (rimInnerR + 2);
        const y2 = Math.sin(ang) * (rimInnerR + 2);
        g.appendChild(svgEl('line', {
          x1: x1.toFixed(2),
          y1: y1.toFixed(2),
          x2: x2.toFixed(2),
          y2: y2.toFixed(2),
          stroke: fill,
          'stroke-width': '6',
          'stroke-linecap': 'round',
        }));
        g.appendChild(svgEl('line', {
          x1: x1.toFixed(2),
          y1: y1.toFixed(2),
          x2: x2.toFixed(2),
          y2: y2.toFixed(2),
          stroke,
          'stroke-width': '1',
          opacity: '0.45',
        }));
      }
    }

    if (hubR > 0) {
      g.appendChild(svgEl('circle', {
        cx: 0,
        cy: 0,
        r: hubR,
        fill,
        stroke,
        'stroke-width': '1.4',
      }));
    }

    if (boreR > 0) {
      g.appendChild(svgEl('circle', {
        cx: 0,
        cy: 0,
        r: boreR,
        fill: '#475569',
        stroke: '#1e293b',
        'stroke-width': '1',
      }));
    }

    return g;
  }

  function initGears() {
    // Back plane: Minute Pinion (10T, r=19) + Compound Wheel A (30T, r=57)
    gearCompoundWheelEl = buildGearGroup({
      teeth: 30,
      pitchR: 57,
      addendum: 3.4,
      dedendum: 4.0,
      fill: '#dbe3ee',
      stroke: '#7c8ba1',
      spokeCount: 5,
      hubR: 13,
      boreR: 4,
    });
    gearsContainer.appendChild(gearCompoundWheelEl);

    gearMinuteEl = buildGearGroup({
      teeth: 10,
      pitchR: 19,
      addendum: 3.4,
      dedendum: 4.0,
      fill: '#93c5fd',
      stroke: '#1d4ed8',
      spokeCount: 0,
      hubR: 9,
      boreR: 4,
    });
    gearsContainer.appendChild(gearMinuteEl);

    // Front plane: Compound Pinion B (8T, r=15.2) + Hour Gear (32T, r=60.8)
    gearCompoundPinionEl = buildGearGroup({
      teeth: 8,
      pitchR: 15.2,
      addendum: 3.2,
      dedendum: 3.8,
      fill: '#94a3b8',
      stroke: '#475569',
      spokeCount: 0,
      hubR: 7,
      boreR: 3.5,
    });
    gearsContainer.appendChild(gearCompoundPinionEl);

    gearHourEl = buildGearGroup({
      teeth: 32,
      pitchR: 60.8,
      addendum: 3.2,
      dedendum: 3.8,
      fill: '#f7c1b9',
      stroke: '#c24130',
      spokeCount: 6,
      hubR: 16,
      boreR: 6,
    });
    gearsContainer.appendChild(gearHourEl);

    // Compound axle pin
    gearsContainer.appendChild(svgEl('circle', {
      cx: GEAR_AX.toFixed(2),
      cy: GEAR_AY.toFixed(2),
      r: 4.2,
      fill: '#f59e0b',
      stroke: '#92400e',
      'stroke-width': '1.2',
    }));
  }

  function initDialNotches() {
    // 60 minute ticks and 60 labeled minute numbers (00 - 59)
    for (let m = 0; m < 60; m++) {
      const deg = m * 6;
      const rad = ((deg - 90) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const isFive = m % 5 === 0;

      const rInner = isFive ? 236 : 243;
      const rOuter = isFive ? 253 : 251;
      const tick = svgEl('line', {
        x1: (CX + cos * rInner).toFixed(2),
        y1: (CY + sin * rInner).toFixed(2),
        x2: (CX + cos * rOuter).toFixed(2),
        y2: (CY + sin * rOuter).toFixed(2),
        class: isFive ? 'minute-tick is-five' : 'minute-tick',
      });
      minuteNotchesGroup.appendChild(tick);
      minuteTickEls.push(tick);

      const labelR = 269;
      const lx = CX + cos * labelR;
      const ly = CY + sin * labelR;
      const labelText = isFive ? String(m).padStart(2, '0') : String(m);
      const label = svgEl('text', {
        x: lx.toFixed(2),
        y: ly.toFixed(2),
        class: isFive ? 'minute-label is-five' : 'minute-label',
      });
      label.textContent = labelText;
      label.addEventListener('click', () => animateToMinute(m));
      minuteNotchesGroup.appendChild(label);
      minuteLabelEls.push(label);
    }

    // 12 hour notches and labels (1 - 12)
    for (let h = 1; h <= 12; h++) {
      const deg = h * 30;
      const rad = ((deg - 90) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const tick = svgEl('line', {
        x1: (CX + cos * 214).toFixed(2),
        y1: (CY + sin * 214).toFixed(2),
        x2: (CX + cos * 232).toFixed(2),
        y2: (CY + sin * 232).toFixed(2),
        class: 'hour-tick',
      });
      hourNotchesGroup.appendChild(tick);

      const labelR = 186;
      const lx = CX + cos * labelR;
      const ly = CY + sin * labelR;
      const label = svgEl('text', {
        x: lx.toFixed(2),
        y: ly.toFixed(2),
        class: 'hour-label',
      });
      label.textContent = String(h);
      label.addEventListener('click', () => animateToHour(h));
      hourNotchesGroup.appendChild(label);
      hourLabelEls.push({ hour: h, el: label, x: lx, y: ly });
    }
  }

  /**
   * Normalizes continuous minutes into integer 12-hour clock fields: hour (1..12), minute (0..59).
   */
  function getTimeParts(totalMin) {
    const rounded = Math.round(totalMin);
    const mod720 = ((rounded % 720) + 720) % 720;
    const rawHour = Math.floor(mod720 / 60);
    const hour12 = rawHour === 0 ? 12 : rawHour;
    const minute = mod720 % 60;
    return { hour12, minute, mod720 };
  }

  function formatSpokenTime(hour12, minute) {
    const nextHour = hour12 === 12 ? 1 : hour12 + 1;
    const hWord = HOUR_WORDS[hour12];
    const nextWord = HOUR_WORDS[nextHour];

    if (minute === 0) {
      return `${capitalize(hWord)} o'clock`;
    }
    if (minute === 15) {
      return `Quarter past ${hWord}`;
    }
    if (minute === 30) {
      return `Half past ${hWord}`;
    }
    if (minute === 45) {
      return `Quarter to ${nextWord}`;
    }
    if (minute < 30) {
      return `${minute} ${minute === 1 ? 'minute' : 'minutes'} past ${hWord}`;
    }
    const rem = 60 - minute;
    return `${rem} ${rem === 1 ? 'minute' : 'minutes'} to ${nextWord}`;
  }

  function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function playTickSound() {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.025);

      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.03);
    } catch {
      // Ignore audio errors when autoplay is blocked
    }
  }

  function pulseDigit(inputEl) {
    inputEl.classList.remove('did-tick');
    void inputEl.offsetWidth;
    inputEl.classList.add('did-tick');
    window.setTimeout(() => inputEl.classList.remove('did-tick'), 130);
  }

  function render() {
    const minuteAngle = displayMinutes * 6;
    const hourAngle = displayMinutes * 0.5;

    // Hands
    minuteHandGroup.setAttribute('transform', `rotate(${minuteAngle.toFixed(3)} ${CX} ${CY})`);
    hourHandGroup.setAttribute('transform', `rotate(${hourAngle.toFixed(3)} ${CX} ${CY})`);

    // Meshed 12:1 compound gear train
    const a1 = GEAR_ALPHA + minuteAngle;
    const a2 = GEAR_ALPHA + 180 + 180 / 30 - minuteAngle / 3;
    const a3 = GEAR_ALPHA + 180 - minuteAngle / 3;
    const a4 = GEAR_ALPHA + 180 / 32 + minuteAngle / 12;

    gearMinuteEl.setAttribute('transform', `translate(${CX} ${CY}) rotate(${a1.toFixed(3)})`);
    gearCompoundWheelEl.setAttribute('transform', `translate(${GEAR_AX.toFixed(2)} ${GEAR_AY.toFixed(2)}) rotate(${a2.toFixed(3)})`);
    gearCompoundPinionEl.setAttribute('transform', `translate(${GEAR_AX.toFixed(2)} ${GEAR_AY.toFixed(2)}) rotate(${a3.toFixed(3)})`);
    gearHourEl.setAttribute('transform', `translate(${CX} ${CY}) rotate(${a4.toFixed(3)})`);

    // Discrete time parts for notches & digital display
    const { hour12, minute } = getTimeParts(displayMinutes);

    // Tick sound on minute crossing
    if (lastNotchedMinute !== null && lastNotchedMinute !== minute) {
      playTickSound();
    }
    lastNotchedMinute = minute;

    // Highlight active minute notch & label
    const mRad = ((minute * 6 - 90) * Math.PI) / 180;
    minuteHighlight.setAttribute('cx', (CX + Math.cos(mRad) * 269).toFixed(2));
    minuteHighlight.setAttribute('cy', (CY + Math.sin(mRad) * 269).toFixed(2));
    minuteHighlight.setAttribute('r', minute % 5 === 0 ? '16' : '12.5');

    minuteTickEls.forEach((el, idx) => el.classList.toggle('is-active', idx === minute));
    minuteLabelEls.forEach((el, idx) => el.classList.toggle('is-active', idx === minute));

    // Highlight active hour label
    const activeHourObj = hourLabelEls.find((item) => item.hour === hour12);
    if (activeHourObj) {
      hourHighlight.setAttribute('cx', activeHourObj.x.toFixed(2));
      hourHighlight.setAttribute('cy', activeHourObj.y.toFixed(2));
    }
    hourLabelEls.forEach((item) => item.el.classList.toggle('is-active', item.hour === hour12));

    // Sync digital inputs (unless actively being edited)
    if (document.activeElement !== hourInput) {
      hourInput.value = String(hour12);
    }
    if (document.activeElement !== minuteInput) {
      minuteInput.value = String(minute).padStart(2, '0');
    }

    if (lastDisplayedHour !== null && lastDisplayedHour !== hour12) {
      pulseDigit(hourInput);
    }
    if (lastDisplayedMinute !== null && lastDisplayedMinute !== minute) {
      pulseDigit(minuteInput);
    }
    lastDisplayedHour = hour12;
    lastDisplayedMinute = minute;

    spokenTimeEl.textContent = formatSpokenTime(hour12, minute);
  }

  function startAnimationLoop() {
    if (animRafId !== null) return;
    lastFrameTime = performance.now();

    const step = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      const diff = targetMinutes - displayMinutes;
      if (Math.abs(diff) < 0.015) {
        displayMinutes = targetMinutes;
        render();
        animRafId = null;
        return;
      }

      // Smooth exponential ease that scales naturally with step size
      const speed = Math.abs(diff) > 30 ? 9.5 : 13;
      displayMinutes += diff * (1 - Math.exp(-speed * dt));
      render();
      animRafId = requestAnimationFrame(step);
    };

    animRafId = requestAnimationFrame(step);
  }

  function animateDelta(deltaMinutes) {
    targetMinutes = Math.round(targetMinutes) + deltaMinutes;
    startAnimationLoop();
  }

  /**
   * Animates via shortest 12-hour path to a specific (hour12, minute).
   */
  function animateToClockTime(newHour12, newMinute) {
    const { mod720 } = getTimeParts(targetMinutes);
    const normalizedHour = ((newHour12 % 12) + 12) % 12;
    const normalizedMin = ((newMinute % 60) + 60) % 60;
    const newMod = normalizedHour * 60 + normalizedMin;

    let delta = newMod - mod720;
    if (delta > 360) delta -= 720;
    if (delta < -360) delta += 720;

    targetMinutes = Math.round(targetMinutes) + delta;
    startAnimationLoop();
  }

  function animateToHour(targetHour12) {
    const { minute } = getTimeParts(targetMinutes);
    animateToClockTime(targetHour12, minute);
  }

  function animateToMinute(targetMinute) {
    const { hour12, minute } = getTimeParts(targetMinutes);
    let delta = targetMinute - minute;
    if (delta > 30) delta -= 60;
    if (delta < -30) delta += 60;
    targetMinutes = Math.round(targetMinutes) + delta;
    startAnimationLoop();
    // Ensure hour12 consistency if user clicked minute notch
    void hour12;
  }

  // Pointer geometry helpers
  function getPointerAngle(clientX, clientY) {
    const rect = clockSvg.getBoundingClientRect();
    const svgX = ((clientX - rect.left) / rect.width) * 640;
    const svgY = ((clientY - rect.top) / rect.height) * 640;
    const dx = svgX - CX;
    const dy = svgY - CY;
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
  }

  function beginDrag(mode, event) {
    event.preventDefault();
    if (animRafId !== null) {
      cancelAnimationFrame(animRafId);
      animRafId = null;
    }
    dragMode = mode;
    prevPointerAngle = getPointerAngle(event.clientX, event.clientY);

    const handEl = mode === 'hour' ? hourHandGroup : minuteHandGroup;
    handEl.classList.add('is-dragging');
    if (event.pointerId != null && handEl.setPointerCapture) {
      handEl.setPointerCapture(event.pointerId);
    }
  }

  function moveDrag(event) {
    if (!dragMode) return;
    const angle = getPointerAngle(event.clientX, event.clientY);
    let dAngle = angle - prevPointerAngle;
    if (dAngle > 180) dAngle -= 360;
    if (dAngle < -180) dAngle += 360;
    prevPointerAngle = angle;

    const deltaMin = dragMode === 'minute' ? dAngle / 6 : dAngle * 2;
    displayMinutes += deltaMin;
    targetMinutes = displayMinutes;
    render();
  }

  function endDrag(event) {
    if (!dragMode) return;
    const handEl = dragMode === 'hour' ? hourHandGroup : minuteHandGroup;
    handEl.classList.remove('is-dragging');
    if (event.pointerId != null && handEl.hasPointerCapture && handEl.hasPointerCapture(event.pointerId)) {
      handEl.releasePointerCapture(event.pointerId);
    }
    dragMode = null;

    // Gentle magnetic settle to nearest whole minute
    targetMinutes = Math.round(displayMinutes);
    startAnimationLoop();
  }

  function attachEvents() {
    if (window.PointerEvent) {
      hourHandGroup.addEventListener('pointerdown', (e) => beginDrag('hour', e));
      minuteHandGroup.addEventListener('pointerdown', (e) => beginDrag('minute', e));

      clockSvg.addEventListener('pointermove', moveDrag);
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    } else {
      // iPads before iOS 13 have no pointer events: use touch and mouse events instead
      const fromTouch = (ev) => {
        const t = ev.changedTouches[0];
        return { clientX: t.clientX, clientY: t.clientY, preventDefault: () => ev.preventDefault() };
      };
      const opts = { passive: false };
      hourHandGroup.addEventListener('touchstart', (ev) => beginDrag('hour', fromTouch(ev)), opts);
      minuteHandGroup.addEventListener('touchstart', (ev) => beginDrag('minute', fromTouch(ev)), opts);
      clockSvg.addEventListener('touchmove', (ev) => { if (dragMode) { ev.preventDefault(); moveDrag(fromTouch(ev)); } }, opts);
      window.addEventListener('touchend', (ev) => endDrag(fromTouch(ev)));
      window.addEventListener('touchcancel', (ev) => endDrag(fromTouch(ev)));
      hourHandGroup.addEventListener('mousedown', (e) => beginDrag('hour', e));
      minuteHandGroup.addEventListener('mousedown', (e) => beginDrag('minute', e));
      clockSvg.addEventListener('mousemove', moveDrag);
      window.addEventListener('mouseup', endDrag);
    }

    // Keyboard nudging on focused hands
    hourHandGroup.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        animateDelta(60);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        animateDelta(-60);
      }
    });

    minuteHandGroup.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        animateDelta(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        animateDelta(-1);
      }
    });

    // Digital +/- steppers
    hourUpBtn.addEventListener('click', () => animateDelta(60));
    hourDownBtn.addEventListener('click', () => animateDelta(-60));
    minUpBtn.addEventListener('click', () => animateDelta(1));
    minDownBtn.addEventListener('click', () => animateDelta(-1));

    // Direct numeric editing on Hour and Minute inputs
    function commitHourInput() {
      const parsed = parseInt(hourInput.value, 10);
      const { hour12, minute } = getTimeParts(targetMinutes);
      if (Number.isNaN(parsed) || parsed < 1 || parsed > 12) {
        hourInput.value = String(hour12);
        return;
      }
      animateToClockTime(parsed, minute);
    }

    function commitMinuteInput() {
      const parsed = parseInt(minuteInput.value, 10);
      const { hour12, minute } = getTimeParts(targetMinutes);
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 59) {
        minuteInput.value = String(minute).padStart(2, '0');
        return;
      }
      animateToClockTime(hour12, parsed);
    }

    hourInput.addEventListener('focus', () => hourInput.select());
    minuteInput.addEventListener('focus', () => minuteInput.select());

    hourInput.addEventListener('change', commitHourInput);
    hourInput.addEventListener('blur', commitHourInput);
    hourInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        animateDelta(60);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        animateDelta(-60);
      } else if (e.key === 'Enter') {
        hourInput.blur();
      }
    });

    minuteInput.addEventListener('change', commitMinuteInput);
    minuteInput.addEventListener('blur', commitMinuteInput);
    minuteInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        animateDelta(1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        animateDelta(-1);
      } else if (e.key === 'Enter') {
        minuteInput.blur();
      }
    });

    // Quick step & preset buttons
    document.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        if (action === 'step') {
          animateDelta(parseInt(btn.dataset.delta, 10));
        } else if (action === 'preset') {
          const targetMin = parseInt(btn.dataset.minute, 10);
          const { hour12 } = getTimeParts(targetMinutes);
          animateToClockTime(hour12, targetMin);
        } else if (action === 'random') {
          const randHour = Math.floor(Math.random() * 12) + 1;
          // Bias slightly toward 5-min intervals or any minute for variety
          const randMin = Math.random() < 0.5
            ? Math.floor(Math.random() * 12) * 5
            : Math.floor(Math.random() * 60);
          animateToClockTime(randHour, randMin);
        } else if (action === 'now') {
          const now = new Date();
          const h = now.getHours() % 12 || 12;
          const m = now.getMinutes();
          animateToClockTime(h, m);
        }
      });
    });

    // View mode toggle (Peek Gears / Full Gears / Solid Face)
    clockCard.dataset.view = 'window';
    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        clockCard.dataset.view = btn.dataset.view;
      });
    });

    // Sound toggle
    soundToggle.addEventListener('click', () => {
      soundEnabled = !soundEnabled;
      soundToggle.setAttribute('aria-pressed', String(soundEnabled));
      soundToggle.querySelector('.sound-icon').textContent = soundEnabled ? '🔊' : '🔇';
      soundToggle.querySelector('.sound-label').textContent = soundEnabled ? 'Sound On' : 'Sound Off';
      if (soundEnabled) playTickSound();
    });
  }

  // Initialize
  initGears();
  initDialNotches();
  attachEvents();
  render();
})();
