(function (root) {
  'use strict';

  function initialsFromEmail(email) {
    if (typeof email !== 'string' || !email.trim()) return 'RD';
    const local = email.trim().split('@')[0] || '';
    const parts = local.split(/[._+-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    const clean = local.replace(/[^a-zA-Z0-9]/g, '');
    return (clean.slice(0, 2) || 'RD').toUpperCase();
  }

  function formatScanRef(id) {
    if (typeof id !== 'string' || id.length < 6) return 'SCAN-000000';
    return 'SCAN-' + id.replace(/-/g, '').slice(0, 6).toUpperCase();
  }

  function formatRelativeDate(iso, nowMs) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    const now = new Date(typeof nowMs === 'number' ? nowMs : Date.now());
    const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const startOfTarget = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const diffDays = Math.round((startOfToday - startOfTarget) / 86400000);
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function formatExpiresIn(expiresAtIso, nowMs) {
    const exp = new Date(expiresAtIso).getTime();
    if (Number.isNaN(exp)) return '—';
    const diffMs = exp - (typeof nowMs === 'number' ? nowMs : Date.now());
    if (diffMs <= 0) return 'Expired';
    const days = Math.ceil(diffMs / 86400000);
    if (days <= 1) return '1 day';
    return days + ' days';
  }

  function computeCategoryBreakdown(categories, totalFindings) {
    const safeTotal = Number(totalFindings) > 0 ? Number(totalFindings) : 0;
    const keys = ['email', 'phone_in', 'credential'];
    const result = {};
    keys.forEach(function (k) {
      const count = categories && Number.isFinite(Number(categories[k])) ? Number(categories[k]) : 0;
      const pct = safeTotal > 0 ? Math.round((count / safeTotal) * 100) : 0;
      result[k] = { count: count, pct: pct };
    });
    return result;
  }

  function computeChartSeries(dailyActivity, days) {
    const list = Array.isArray(dailyActivity) ? dailyActivity.slice(-days) : [];
    const maxRaw = list.reduce(function (m, d) { return Math.max(m, Number(d.count) || 0); }, 0);
    const yMax = Math.max(4, Math.ceil(maxRaw / 4) * 4);
    const leftX = 48;
    const rightX = 684;
    const topY = 20;
    const bottomY = 155;
    const spanY = bottomY - topY;
    const count = list.length;

    const points = list.map(function (entry, idx) {
      const x = count <= 1 ? leftX : leftX + (idx / (count - 1)) * (rightX - leftX);
      const val = Number(entry.count) || 0;
      const y = bottomY - (val / yMax) * spanY;
      const parsed = new Date(entry.date + 'T00:00:00Z');
      const label = Number.isNaN(parsed.getTime())
        ? String(entry.date || '')
        : parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, val: val, label: label };
    });

    return { yMax: yMax, points: points };
  }

  function formatProcessingStatus(status) {
    if (status === 'succeeded') return { text: '● Completed', cls: 'text-light-on-surface' };
    if (status === 'running') return { text: '◐ Running', cls: 'text-light-accent' };
    if (status === 'failed') return { text: '✕ Failed', cls: 'text-light-error' };
    return { text: '○ Queued', cls: 'text-light-on-surface-variant' };
  }

  function formatReviewStatus(reviewStatus) {
    if (reviewStatus === 'pending') return { text: '◐ Pending', cls: 'text-light-accent' };
    if (reviewStatus === 'complete') return { text: '✓ Complete', cls: 'text-light-on-surface-variant' };
    return { text: '— Unavailable', cls: 'text-light-on-surface-variant' };
  }

  async function scanGet(path) {
    const response = await fetch('/api/scans' + path, {
      method: 'GET',
      credentials: 'same-origin'
    });
    let data = null;
    const type = response.headers.get('content-type') || '';
    if (type.includes('application/json')) {
      try {
        data = await response.json();
      } catch (_) {
        data = null;
      }
    }
    return { ok: response.ok, status: response.status, data: data };
  }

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

  function showPanel(panelId) {
    ['panel-loading', 'panel-empty', 'panel-failed', 'panel-expired', 'dashboard-content'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.hidden = id !== panelId;
    });
  }

  function renderMetrics(summary) {
    const totalScans = Number(summary.totalScans) || 0;
    const totalFindings = Number(summary.totalFindings) || 0;
    const pendingReviews = Number(summary.pendingReviews) || 0;
    const completedReviews = Number(summary.completedReviews) || 0;
    const resolvedTotal = pendingReviews + completedReviews;
    const resolvedPct = resolvedTotal > 0 ? Math.round((completedReviews / resolvedTotal) * 100) : 0;

    const scansEl = document.getElementById('metric-total-scans');
    const findingsEl = document.getElementById('metric-total-findings');
    const pendingEl = document.getElementById('metric-pending-reviews');
    const completedEl = document.getElementById('metric-completed-reviews');
    const pendingNoteEl = document.getElementById('metric-pending-note');
    const resolvedEl = document.getElementById('metric-resolved-rate');

    if (scansEl) scansEl.textContent = String(totalScans);
    if (findingsEl) findingsEl.textContent = String(totalFindings);
    if (pendingEl) pendingEl.textContent = String(pendingReviews).padStart(2, '0');
    if (completedEl) completedEl.textContent = String(completedReviews);
    if (pendingNoteEl) {
      pendingNoteEl.textContent = pendingReviews > 0 ? '● ACTION NEEDED' : '● ALL CLEAR';
      pendingNoteEl.className = 'font-mono text-mono-sm ' + (pendingReviews > 0 ? 'text-light-accent' : 'text-light-success');
    }
    if (resolvedEl) resolvedEl.textContent = resolvedPct + '% RESOLVED';
  }

  function renderCategoryBreakdown(summary) {
    const total = Number(summary.totalFindings) || 0;
    const breakdown = computeCategoryBreakdown(summary.categories, total);

    const sub = document.getElementById('category-subtitle');
    if (sub) sub.textContent = total + ' detection' + (total === 1 ? '' : 's') + ' across supported rules';

    const map = [
      ['email', 'cat-email-count', 'cat-email-bar', 'cat-email-pct'],
      ['phone_in', 'cat-phone-count', 'cat-phone-bar', 'cat-phone-pct'],
      ['credential', 'cat-cred-count', 'cat-cred-bar', 'cat-cred-pct']
    ];
    map.forEach(function (item) {
      const data = breakdown[item[0]];
      const countEl = document.getElementById(item[1]);
      const barEl = document.getElementById(item[2]);
      const pctEl = document.getElementById(item[3]);
      if (countEl) countEl.textContent = String(data.count);
      if (barEl) barEl.style.width = data.pct + '%';
      if (pctEl) pctEl.textContent = data.pct + '% of findings';
    });
  }

  function renderChart(dailyActivity, days) {
    const series = computeChartSeries(dailyActivity, days);
    const pts = series.points;
    if (!pts.length) return;

    const yMaxEl = document.getElementById('chart-y-max');
    const yMid2El = document.getElementById('chart-y-mid2');
    const yMid1El = document.getElementById('chart-y-mid1');
    if (yMaxEl) yMaxEl.textContent = String(series.yMax).padStart(2, '0');
    if (yMid2El) yMid2El.textContent = String(Math.round((series.yMax * 2) / 3)).padStart(2, '0');
    if (yMid1El) yMid1El.textContent = String(Math.round(series.yMax / 3)).padStart(2, '0');

    let dLine = 'M ' + pts[0].x + ' ' + pts[0].y;
    for (let i = 0; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      dLine += ' C ' + mx + ' ' + pts[i].y + ', ' + mx + ' ' + pts[i + 1].y + ', ' + pts[i + 1].x + ' ' + pts[i + 1].y;
    }

    const linePath = document.getElementById('chart-line');
    const areaPath = document.getElementById('chart-area');
    const ptsGroup = document.getElementById('chart-points');
    const lblGroup = document.getElementById('chart-x-labels');
    const tooltip = document.getElementById('chart-tooltip');
    const crosshair = document.getElementById('chart-crosshair');

    if (linePath) linePath.setAttribute('d', dLine);
    if (areaPath) areaPath.setAttribute('d', dLine + ' L ' + pts[pts.length - 1].x + ' 155 L ' + pts[0].x + ' 155 Z');

    if (ptsGroup) ptsGroup.replaceChildren();
    if (lblGroup) lblGroup.replaceChildren();

    const labelStep = pts.length > 10 ? Math.ceil(pts.length / 6) : 1;
    pts.forEach(function (p, idx) {
      if (ptsGroup) {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('cx', String(p.x));
        c.setAttribute('cy', String(p.y));
        c.setAttribute('r', days > 7 ? '2.8' : '4');
        c.setAttribute('fill', '#FFFFFF');
        c.setAttribute('stroke', '#EF3824');
        c.setAttribute('stroke-width', '2');
        c.style.cursor = 'pointer';
        c.addEventListener('mouseenter', function () {
          c.setAttribute('r', '5.5');
          c.setAttribute('fill', '#EF3824');
          if (crosshair) {
            crosshair.setAttribute('x1', String(p.x));
            crosshair.setAttribute('x2', String(p.x));
            crosshair.setAttribute('opacity', '0.5');
          }
          if (tooltip) {
            tooltip.textContent = p.label + ' · ' + String(p.val).padStart(2, '0') + ' scan' + (p.val === 1 ? '' : 's');
            tooltip.hidden = false;
          }
        });
        c.addEventListener('mouseleave', function () {
          c.setAttribute('r', days > 7 ? '2.8' : '4');
          c.setAttribute('fill', '#FFFFFF');
          if (crosshair) crosshair.setAttribute('opacity', '0');
          if (tooltip) tooltip.hidden = true;
        });
        ptsGroup.appendChild(c);
      }

      if (lblGroup && (idx % labelStep === 0 || idx === pts.length - 1)) {
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('x', String(p.x));
        t.setAttribute('y', '180');
        t.setAttribute('text-anchor', 'middle');
        t.setAttribute('fill', '#5E5C56');
        t.setAttribute('font-family', 'Spline Sans Mono, monospace');
        t.setAttribute('font-size', '11');
        t.textContent = p.label;
        lblGroup.appendChild(t);
      }
    });
  }

  function renderRecentReviews(scans) {
    const tbody = document.getElementById('recent-reviews-tbody');
    const mobileList = document.getElementById('recent-reviews-mobile');
    const countEl = document.getElementById('recent-reviews-count');
    if (countEl) countEl.textContent = scans.length + ' RECENT';

    if (tbody) tbody.replaceChildren();
    if (mobileList) mobileList.replaceChildren();

    scans.forEach(function (scan) {
      const ref = formatScanRef(scan.id);
      const dateStr = formatRelativeDate(scan.createdAt);
      const expStr = formatExpiresIn(scan.expiresAt);
      const proc = formatProcessingStatus(scan.status);
      const rev = formatReviewStatus(scan.reviewStatus);

      if (tbody) {
        const tr = document.createElement('tr');
        tr.className = 'review-row group hover:bg-accent-soft/35 transition-colors duration-row-hover';

        const tdRef = document.createElement('td');
        tdRef.className = 'py-4 px-5 font-mono text-mono-md text-light-on-surface tabular-nums';
        tdRef.textContent = ref;

        const tdDate = document.createElement('td');
        tdDate.className = 'py-4 px-5 text-body-md text-light-on-surface-variant';
        tdDate.textContent = dateStr;

        const tdProc = document.createElement('td');
        tdProc.className = 'py-4 px-5 font-mono text-mono-sm ' + proc.cls;
        tdProc.textContent = proc.text;

        const tdRev = document.createElement('td');
        tdRev.className = 'py-4 px-5 font-mono text-mono-sm ' + rev.cls;
        tdRev.textContent = rev.text;

        const tdExp = document.createElement('td');
        tdExp.className = 'py-4 px-5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums';
        tdExp.textContent = expStr;

        tr.append(tdRef, tdDate, tdProc, tdRev, tdExp);
        tbody.appendChild(tr);
      }

      if (mobileList) {
        const row = document.createElement('div');
        row.className = 'p-gutter-md flex items-center justify-between gap-gutter-md';

        const left = document.createElement('div');
        left.className = 'flex flex-col gap-0.5';

        const title = document.createElement('span');
        title.className = 'font-mono text-mono-md text-light-on-surface';
        title.textContent = ref;

        const sub = document.createElement('span');
        sub.className = 'text-body-sm text-light-on-surface-variant';
        sub.textContent = dateStr + ' · ' + proc.text.replace(/^.\s*/, '') + ' · Expires in ' + expStr;

        left.append(title, sub);

        const right = document.createElement('span');
        right.className = 'font-mono text-mono-sm ' + rev.cls;
        right.textContent = rev.text;

        row.append(left, right);
        mobileList.appendChild(row);
      }
    });
  }

  function initDashboardPage() {
    if (!document.getElementById('dashboard-content')) return;

    initDropdownAndDrawer();
    initSculpture3D();
    initEmptyRibbon();

    let currentSummary = null;
    let currentRange = 7;

    async function loadDashboard() {
      const expBar = document.getElementById('session-expired-bar');
      if (expBar) expBar.hidden = true;
      showPanel('panel-loading');

      try {
        const meRes = await root.ReviewDeskAuth.authRequest('me');
        if (meRes.status === 401) {
          if (expBar) expBar.hidden = false;
          showPanel('panel-expired');
          return;
        }
        if (!meRes.ok || !meRes.data || !meRes.data.user) {
          const codeEl = document.getElementById('panel-failed-code');
          if (codeEl) codeEl.textContent = 'HTTP_' + meRes.status;
          showPanel('panel-failed');
          return;
        }

        const user = meRes.data.user;
        const initialsEl = document.getElementById('account-avatar-initials');
        const shortEl = document.getElementById('account-menu-email-short');
        const fullEl = document.getElementById('account-menu-email');
        if (initialsEl) initialsEl.textContent = initialsFromEmail(user.email);
        if (shortEl) shortEl.textContent = user.email;
        if (fullEl) fullEl.textContent = user.email;

        const [summaryRes, listRes] = await Promise.all([
          scanGet('/summary'),
          scanGet('?limit=10&offset=0')
        ]);

        if (summaryRes.status === 401 || listRes.status === 401) {
          if (expBar) expBar.hidden = false;
          showPanel('panel-expired');
          return;
        }
        if (!summaryRes.ok || !listRes.ok || !summaryRes.data || !listRes.data) {
          const codeEl = document.getElementById('panel-failed-code');
          if (codeEl) codeEl.textContent = 'HTTP_' + (!summaryRes.ok ? summaryRes.status : listRes.status);
          showPanel('panel-failed');
          return;
        }

        currentSummary = summaryRes.data;
        const scans = Array.isArray(listRes.data.scans) ? listRes.data.scans : [];

        if (currentSummary.totalScans === 0 && scans.length === 0) {
          showPanel('panel-empty');
          return;
        }

        renderMetrics(currentSummary);
        renderCategoryBreakdown(currentSummary);
        renderChart(currentSummary.dailyActivity, currentRange);
        renderRecentReviews(scans);
        showPanel('dashboard-content');
      } catch (_) {
        const codeEl = document.getElementById('panel-failed-code');
        if (codeEl) codeEl.textContent = 'ERR_NETWORK';
        showPanel('panel-failed');
      }
    }

    document.querySelectorAll('.range-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const days = parseInt(btn.dataset.range || '7', 10);
        currentRange = days === 30 ? 30 : 7;
        document.querySelectorAll('.range-btn').forEach(function (b) {
          b.classList.remove('bg-light-primary', 'text-light-on-primary');
          b.classList.add('text-light-on-surface-variant');
        });
        btn.classList.add('bg-light-primary', 'text-light-on-primary');
        btn.classList.remove('text-light-on-surface-variant');
        if (currentSummary) renderChart(currentSummary.dailyActivity, currentRange);
      });
    });

    const retryBtn = document.getElementById('dashboard-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', loadDashboard);

    const signOutBtn = document.getElementById('menu-signout-btn');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', async function () {
        signOutBtn.disabled = true;
        try {
          await root.ReviewDeskAuth.logoutCurrentSession();
        } finally {
          window.location.assign('/login');
        }
      });
    }

    const signOutAllBtn = document.getElementById('menu-signout-all-btn');
    if (signOutAllBtn) {
      signOutAllBtn.addEventListener('click', async function () {
        signOutAllBtn.disabled = true;
        try {
          await root.ReviewDeskAuth.logoutAllSessions();
        } finally {
          window.location.assign('/login');
        }
      });
    }

    loadDashboard();
  }

  const api = {
    initialsFromEmail: initialsFromEmail,
    formatScanRef: formatScanRef,
    formatRelativeDate: formatRelativeDate,
    formatExpiresIn: formatExpiresIn,
    computeCategoryBreakdown: computeCategoryBreakdown,
    computeChartSeries: computeChartSeries,
    formatProcessingStatus: formatProcessingStatus,
    formatReviewStatus: formatReviewStatus
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.ReviewDeskDashboard = api;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDashboardPage);
    } else {
      initDashboardPage();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
