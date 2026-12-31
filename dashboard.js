(function () {
  'use strict';

  function initDropdownAndDrawer() {
    const trigger = document.getElementById('account-menu-trigger');
    const menu = document.getElementById('account-menu-list');
    if (trigger && menu) {
      trigger.addEventListener('click', function (e) {
        e.stopPropagation();
        const isOpen = !menu.hidden;
        menu.hidden = isOpen;
        trigger.setAttribute('aria-expanded', String(!isOpen));
      });
      document.addEventListener('click', function () {
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
      });
    }

    const navBtn = document.getElementById('m-nav-btn');
    const drawer = document.getElementById('m-nav-drawer');
    if (navBtn && drawer) {
      navBtn.addEventListener('click', function () {
        const open = drawer.hidden;
        drawer.hidden = !open;
        navBtn.setAttribute('aria-expanded', String(open));
      });
    }
  }

  function initSculpture3D() {
    const canvas = document.getElementById('hero-3d-sculpture');
    const container = document.getElementById('sculpture-container');
    if (!canvas || !container || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    const angleEl = document.getElementById('sculpture-angle');
    const angleDesktopEl = document.getElementById('sculpture-angle-desktop');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let rot = 0.72;
    let tilt = 0.42;

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    container.addEventListener('mousemove', function (e) {
      const r = canvas.getBoundingClientRect();
      tilt = 0.25 + ((e.clientY - r.top) / Math.max(r.height, 1)) * 0.45;
    });

    function draw3D() {
      if (!w || !h) return;
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const R = Math.min(w, h) * 0.34;
      const rWidth = R * 0.42;
      const strands = w < 420 ? 20 : 24;
      const steps = w < 420 ? 80 : 96;
      const fov = 340;
      const cosY = Math.cos(rot);
      const sinY = Math.sin(rot);
      const cosX = Math.cos(tilt);
      const sinX = Math.sin(tilt);

      for (let s = 0; s < strands; s++) {
        const v = ((s / (strands - 1)) * 2 - 1) * rWidth;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const u = (i / steps) * Math.PI * 2;
          const halfU = u * 0.5 + rot * 0.4;
          const x0 = (R + v * Math.cos(halfU)) * Math.cos(u);
          const y0 = (R + v * Math.cos(halfU)) * Math.sin(u);
          const z0 = v * Math.sin(halfU);

          const x1 = x0 * cosY - z0 * sinY;
          const z1 = x0 * sinY + z0 * cosY;
          const y2 = y0 * cosX - z1 * sinX;
          const z2 = y0 * sinX + z1 * cosX;

          const scale = fov / (fov + z2 + 120);
          const px = cx + x1 * scale;
          const py = cy + y2 * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        const edge = Math.abs((s / (strands - 1)) * 2 - 1);
        ctx.strokeStyle = edge > 0.68 ? 'rgba(146, 5, 0, 0.45)' : 'rgba(239, 56, 36, 0.85)';
        ctx.lineWidth = edge > 0.68 ? 0.85 : 1.15;
        ctx.stroke();
      }

      if (!reducedMotion) {
        const deg = 'θ ' + String(Math.round(((rot * 180) / Math.PI) % 360)).padStart(3, '0') + '°';
        if (angleEl) angleEl.textContent = deg;
        if (angleDesktopEl) angleDesktopEl.textContent = deg;
        rot += 0.008;
        window.requestAnimationFrame(draw3D);
      }
    }

    window.addEventListener('resize', function () {
      resize();
      if (reducedMotion) draw3D();
    });
    resize();
    draw3D();
  }

  function initEmptyRibbon() {
    const canvas = document.getElementById('empty-ribbon-canvas');
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let phase = 0;

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw() {
      if (!w || !h) return;
      ctx.clearRect(0, 0, w, h);
      const strands = 14;
      for (let s = 0; s < strands; s++) {
        const norm = (s / (strands - 1)) * 2 - 1;
        ctx.beginPath();
        for (let i = 0; i <= 70; i++) {
          const t = i / 70;
          const x = t * (w + 20) - 10;
          const y = h * 0.5 + Math.sin(t * Math.PI * 1.5 + phase) * 42 + norm * 28 * Math.cos(t * Math.PI + phase * 0.5);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(239, 56, 36, 0.65)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (!reducedMotion) {
        phase += 0.006;
        window.requestAnimationFrame(draw);
      }
    }

    window.addEventListener('resize', function () {
      resize();
      if (reducedMotion) draw();
    });
    resize();
    draw();
  }

  function init() {
    initDropdownAndDrawer();
    initSculpture3D();
    initEmptyRibbon();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
