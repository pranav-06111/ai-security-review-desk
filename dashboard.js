(function (root) {
  'use strict';

  const analytics = root.ReviewDeskAnalytics || (typeof require !== 'undefined' ? require('./dashboard-analytics.js') : null);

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

  function animateCounter(el, target, pad) {
    if (!el) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || target === 0) {
      el.textContent = pad ? String(target).padStart(pad, '0') : String(target);
      return;
    }
    const start = performance.now();
    function tick(now) {
      const p = Math.min((now - start) / 600, 1);
      const val = Math.round((1 - Math.pow(1 - p, 3)) * target);
      el.textContent = pad ? String(val).padStart(pad, '0') : String(val);
      if (p < 1) window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  function renderMetrics(summary) {
    const model = analytics.formatMetricSummary(summary);
    const scansNoteEl = document.getElementById('metric-scans-note');
    const pendingNoteEl = document.getElementById('metric-pending-note');
    const resolvedEl = document.getElementById('metric-resolved-rate');

    animateCounter(document.getElementById('metric-total-scans'), model.totalScans, 0);
    animateCounter(document.getElementById('metric-total-findings'), model.totalFindings, 0);
    animateCounter(document.getElementById('metric-pending-reviews'), model.pendingReviews, 2);
    animateCounter(document.getElementById('metric-completed-reviews'), model.completedReviews, 0);

    if (scansNoteEl) scansNoteEl.textContent = model.recentWeekLabel;
    if (pendingNoteEl) {
      pendingNoteEl.textContent = model.pendingNote;
      pendingNoteEl.className = 'font-mono text-mono-sm ' + model.pendingTone;
    }
    if (resolvedEl) resolvedEl.textContent = model.resolvedRateLabel;
  }

  function renderCategoryBreakdown(summary) {
    const total = Number(summary.totalFindings) || 0;
    const breakdown = analytics.computeCategoryBreakdown(summary.categories, total);
    const decisions = analytics.computeClassificationSummary(summary.decisions, total);

    const sub = document.getElementById('category-subtitle');
    if (sub) sub.textContent = total + ' detection' + (total === 1 ? '' : 's') + ' across supported rules';

    [
      ['email', 'cat-email-count', 'cat-email-bar', 'cat-email-pct'],
      ['phone_in', 'cat-phone-count', 'cat-phone-bar', 'cat-phone-pct'],
      ['credential', 'cat-cred-count', 'cat-cred-bar', 'cat-cred-pct']
    ].forEach(function (item) {
      const data = breakdown[item[0]];
      const countEl = document.getElementById(item[1]);
      const barEl = document.getElementById(item[2]);
      const pctEl = document.getElementById(item[3]);
      if (countEl) countEl.textContent = String(data.count);
      if (barEl) barEl.style.width = data.pct + '%';
      if (pctEl) pctEl.textContent = total > 0 ? data.pct + '% of findings' : 'No detections yet';
    });

    const decPending = document.getElementById('dec-pending-count');
    const decConfirmed = document.getElementById('dec-confirmed-count');
    const decDismissed = document.getElementById('dec-dismissed-count');
    if (decPending) decPending.textContent = String(decisions.pending);
    if (decConfirmed) decConfirmed.textContent = String(decisions.confirmed);
    if (decDismissed) decDismissed.textContent = String(decisions.dismissed);
  }

  function renderChart(dailyActivity, days) {
    const series = analytics.computeChartSeries(dailyActivity, days);
    const pts = series.points;
    const emptyNote = document.getElementById('chart-empty-note');
    if (emptyNote) emptyNote.hidden = series.hasActivity;
    if (!pts.length) return;

    const yMaxEl = document.getElementById('chart-y-max');
    const yMid2El = document.getElementById('chart-y-mid2');
    const yMid1El = document.getElementById('chart-y-mid1');
    if (yMaxEl) yMaxEl.textContent = String(series.yMax).padStart(2, '0');
    if (yMid2El) yMid2El.textContent = String(Math.round((series.yMax * 2) / 3)).padStart(2, '0');
    if (yMid1El) yMid1El.textContent = String(Math.round(series.yMax / 3)).padStart(2, '0');

    const dLine = analytics.buildSmoothPath(pts);
    const linePath = document.getElementById('chart-line');
    const areaPath = document.getElementById('chart-area');
    const ptsGroup = document.getElementById('chart-points');
    const lblGroup = document.getElementById('chart-x-labels');
    const tooltip = document.getElementById('chart-tooltip');
    const crosshair = document.getElementById('chart-crosshair');

    if (linePath) linePath.setAttribute('d', dLine);
    if (areaPath) areaPath.setAttribute('d', analytics.buildAreaPath(dLine, pts, 155));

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
        c.setAttribute('tabindex', '0');
        c.setAttribute('aria-label', p.label + ': ' + p.val + ' scans');
        c.style.cursor = 'pointer';

        function showPoint() {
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
        }
        function hidePoint() {
          c.setAttribute('r', days > 7 ? '2.8' : '4');
          c.setAttribute('fill', '#FFFFFF');
          if (crosshair) crosshair.setAttribute('opacity', '0');
          if (tooltip) tooltip.hidden = true;
        }
        c.addEventListener('mouseenter', showPoint);
        c.addEventListener('mouseleave', hidePoint);
        c.addEventListener('focus', showPoint);
        c.addEventListener('blur', hidePoint);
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

  function renderRecentReviews(scans, filterKey, onOpenDetail) {
    const filtered = analytics.filterReviews(scans, filterKey);
    const tbody = document.getElementById('recent-reviews-tbody');
    const mobileList = document.getElementById('recent-reviews-mobile');
    const countEl = document.getElementById('recent-reviews-count');
    const emptyEl = document.getElementById('recent-reviews-empty');
    const tableWrap = document.getElementById('recent-reviews-table-wrap');

    if (countEl) countEl.textContent = filtered.length + ' SHOWN';
    if (emptyEl) emptyEl.hidden = filtered.length > 0;
    if (tableWrap) tableWrap.classList.toggle('md:hidden', filtered.length === 0);
    if (mobileList) mobileList.classList.toggle('hidden', filtered.length === 0);

    if (tbody) tbody.replaceChildren();
    if (mobileList) mobileList.replaceChildren();

    filtered.forEach(function (scan) {
      const rowModel = analytics.buildReviewRowModel(scan);

      if (tbody) {
        const tr = document.createElement('tr');
        tr.className = 'review-row group hover:bg-accent-soft/35 transition-colors duration-row-hover';

        const tdRef = document.createElement('td');
        tdRef.className = 'py-4 px-5 font-mono text-mono-md text-light-on-surface tabular-nums';
        tdRef.textContent = rowModel.ref;

        const tdDate = document.createElement('td');
        tdDate.className = 'py-4 px-5 text-body-md text-light-on-surface-variant';
        tdDate.textContent = rowModel.dateLabel;

        const tdCount = document.createElement('td');
        tdCount.className = 'py-4 px-5 font-mono text-mono-md text-light-on-surface tabular-nums';
        tdCount.textContent = rowModel.findingCountLabel;

        const tdProc = document.createElement('td');
        tdProc.className = 'py-4 px-5 font-mono text-mono-sm ' + rowModel.processing.cls;
        tdProc.textContent = rowModel.processing.text;

        const tdRev = document.createElement('td');
        tdRev.className = 'py-4 px-5 font-mono text-mono-sm ' + rowModel.review.cls;
        tdRev.textContent = rowModel.review.text;

        const tdExp = document.createElement('td');
        tdExp.className = 'py-4 px-5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums';
        tdExp.textContent = rowModel.expiresLabel;

        const tdAction = document.createElement('td');
        tdAction.className = 'py-4 px-5 text-right';
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'font-label text-label-md text-light-on-surface group-hover:text-light-accent underline underline-offset-4';
        openBtn.textContent = 'Open ↗';
        openBtn.addEventListener('click', function () { onOpenDetail(scan.id); });
        tdAction.appendChild(openBtn);

        tr.append(tdRef, tdDate, tdCount, tdProc, tdRev, tdExp, tdAction);
        tbody.appendChild(tr);
      }

      if (mobileList) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'w-full text-left p-gutter-md flex items-center justify-between gap-gutter-md hover:bg-accent-soft/35';

        const left = document.createElement('div');
        left.className = 'flex flex-col gap-0.5';

        const title = document.createElement('span');
        title.className = 'font-mono text-mono-md text-light-on-surface';
        title.textContent = rowModel.ref;

        const sub = document.createElement('span');
        sub.className = 'text-body-sm text-light-on-surface-variant';
        sub.textContent = rowModel.dateLabel + ' · ' + rowModel.findingCountLabel + ' findings · ' + rowModel.expiresLabel;

        left.append(title, sub);

        const right = document.createElement('span');
        right.className = 'font-mono text-mono-sm ' + rowModel.review.cls;
        right.textContent = rowModel.review.text;

        row.append(left, right);
        row.addEventListener('click', function () { onOpenDetail(scan.id); });
        mobileList.appendChild(row);
      }
    });
  }

  function initReviewDetailDialog(onSessionExpired) {
    const dialog = document.getElementById('review-detail-dialog');
    const closeBtn = document.getElementById('review-detail-close');
    const refEl = document.getElementById('review-detail-ref');
    const metaEl = document.getElementById('review-detail-meta');
    const findingsEl = document.getElementById('review-detail-findings');
    if (!dialog) return function () {};

    if (closeBtn) closeBtn.addEventListener('click', function () { dialog.close(); });

    function addMetaCell(label, value) {
      const box = document.createElement('div');
      const k = document.createElement('span');
      k.className = 'block font-mono text-mono-sm text-light-on-surface-variant';
      k.textContent = label;
      const v = document.createElement('span');
      v.className = 'block font-mono text-mono-md text-light-on-surface mt-0.5';
      v.textContent = value;
      box.append(k, v);
      metaEl.appendChild(box);
    }

    return async function openDetail(scanId) {
      if (refEl) refEl.textContent = analytics.formatScanRef(scanId);
      if (metaEl) metaEl.replaceChildren();
      if (findingsEl) {
        findingsEl.replaceChildren();
        const loading = document.createElement('p');
        loading.className = 'font-mono text-mono-sm text-light-on-surface-variant';
        loading.textContent = 'LOADING METADATA…';
        findingsEl.appendChild(loading);
      }
      if (typeof dialog.showModal === 'function') dialog.showModal();

      try {
        const res = await scanGet('/' + encodeURIComponent(scanId) + '/findings');
        if (res.status === 401) {
          dialog.close();
          onSessionExpired();
          return;
        }
        if (!res.ok || !res.data) {
          if (findingsEl) {
            findingsEl.replaceChildren();
            const err = document.createElement('p');
            err.className = 'text-body-sm text-light-error';
            err.textContent = 'Unable to load scan findings metadata.';
            findingsEl.appendChild(err);
          }
          return;
        }

        const data = res.data;
        if (metaEl) {
          metaEl.replaceChildren();
          addMetaCell('PROCESSING', analytics.formatProcessingStatus(data.status).text);
          addMetaCell('REVIEW', analytics.formatReviewStatus(data.reviewStatus).text);
          addMetaCell('EXPIRES IN', analytics.formatExpiresIn(data.expiresAt));
        }
        if (findingsEl) {
          findingsEl.replaceChildren();
          const list = Array.isArray(data.findings) ? data.findings : [];
          if (!list.length) {
            const empty = document.createElement('p');
            empty.className = 'text-body-md text-light-on-surface-variant';
            empty.textContent = data.status === 'succeeded'
              ? 'No sensitive passages matched the detection rules.'
              : 'Findings are not available while processing status is ' + data.status + '.';
            findingsEl.appendChild(empty);
            return;
          }
          const labels = { email: 'Email address', phone_in: 'Indian mobile number', credential: 'Labeled credential' };
          list.forEach(function (f, idx) {
            const item = document.createElement('div');
            item.className = 'p-gutter-sm rounded border border-light-outline-variant bg-light-surface flex items-center justify-between gap-gutter-md';
            const left = document.createElement('span');
            left.className = 'font-body text-body-md text-light-on-surface';
            left.textContent = (idx + 1) + '. ' + (labels[f.category] || f.category) + ' (units ' + f.start + '–' + f.end + ')';
            const right = document.createElement('span');
            right.className = 'font-mono text-mono-sm ' + (f.decision ? 'text-light-on-surface-variant' : 'text-light-accent');
            right.textContent = f.decision ? f.decision.toUpperCase() : 'PENDING';
            item.append(left, right);
            findingsEl.appendChild(item);
          });
        }
      } catch (_) {
        if (findingsEl) {
          findingsEl.replaceChildren();
          const err = document.createElement('p');
          err.className = 'text-body-sm text-light-error';
          err.textContent = 'Network error while loading scan findings metadata.';
          findingsEl.appendChild(err);
        }
      }
    };
  }

  function initDashboardPage() {
    if (!document.getElementById('dashboard-content')) return;

    initDropdownAndDrawer();
    initSculpture3D();
    initEmptyRibbon();

    let currentSummary = null;
    let currentScans = [];
    let currentRange = 7;
    let currentFilter = 'all';
    let inFlight = false;

    function handleSessionExpired() {
      const expBar = document.getElementById('session-expired-bar');
      if (expBar) expBar.hidden = false;
      showPanel('panel-expired');
    }

    const openDetail = initReviewDetailDialog(handleSessionExpired);

    async function loadDashboard() {
      if (inFlight) return;
      inFlight = true;
      const expBar = document.getElementById('session-expired-bar');
      if (expBar) expBar.hidden = true;
      showPanel('panel-loading');

      try {
        const meRes = await root.ReviewDeskAuth.authRequest('me');
        if (meRes.status === 401) {
          handleSessionExpired();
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
        if (initialsEl) initialsEl.textContent = analytics.initialsFromEmail(user.email);
        if (shortEl) shortEl.textContent = user.email;
        if (fullEl) fullEl.textContent = user.email;

        const [summaryRes, listRes] = await Promise.all([
          scanGet('/summary'),
          scanGet('?limit=10&offset=0')
        ]);

        if (summaryRes.status === 401 || listRes.status === 401) {
          handleSessionExpired();
          return;
        }
        if (!summaryRes.ok || !listRes.ok || !summaryRes.data || !listRes.data) {
          const codeEl = document.getElementById('panel-failed-code');
          if (codeEl) codeEl.textContent = 'HTTP_' + (!summaryRes.ok ? summaryRes.status : listRes.status);
          showPanel('panel-failed');
          return;
        }

        currentSummary = summaryRes.data;
        currentScans = Array.isArray(listRes.data.scans) ? listRes.data.scans : [];

        if (currentSummary.totalScans === 0 && currentScans.length === 0) {
          showPanel('panel-empty');
          return;
        }

        renderMetrics(currentSummary);
        renderCategoryBreakdown(currentSummary);
        renderChart(currentSummary.dailyActivity, currentRange);
        renderRecentReviews(currentScans, currentFilter, openDetail);
        showPanel('dashboard-content');
      } catch (_) {
        const codeEl = document.getElementById('panel-failed-code');
        if (codeEl) codeEl.textContent = 'ERR_NETWORK';
        showPanel('panel-failed');
      } finally {
        inFlight = false;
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

    document.querySelectorAll('.review-filter-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        currentFilter = btn.dataset.reviewFilter || 'all';
        document.querySelectorAll('.review-filter-btn').forEach(function (b) {
          const active = b === btn;
          b.setAttribute('aria-pressed', String(active));
          b.classList.toggle('bg-light-primary', active);
          b.classList.toggle('text-light-on-primary', active);
          b.classList.toggle('text-light-on-surface-variant', !active);
        });
        renderRecentReviews(currentScans, currentFilter, openDetail);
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

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = analytics;
  } else {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDashboardPage);
    } else {
      initDashboardPage();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
