const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const app = require('./server');
const {
  initialsFromEmail,
  formatScanRef,
  formatRelativeDate,
  formatExpiresIn,
  formatMetricSummary,
  computeCategoryBreakdown,
  computeClassificationSummary,
  computeChartSeries,
  buildSmoothPath,
  buildAreaPath,
  formatProcessingStatus,
  formatReviewStatus,
  buildReviewRowModel,
  filterReviews
} = require('./dashboard-analytics.js');

let server, base;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

test('dashboard formatting helpers derive initials, scan refs, dates, and expiration safely', () => {
  assert.equal(initialsFromEmail('maya.kapoor@reviewdesk.sec'), 'MK');
  assert.equal(initialsFromEmail('reviewer@example.org'), 'RE');
  assert.equal(initialsFromEmail(''), 'RD');

  assert.equal(formatScanRef('11111111-2222-4333-8444-555555555555'), 'SCAN-111111');
  assert.equal(formatScanRef('bad'), 'SCAN-000000');

  const now = Date.UTC(2026, 11, 31, 12, 0, 0);
  assert.equal(formatRelativeDate('2026-12-31T08:00:00Z', now), 'Today');
  assert.equal(formatRelativeDate('2026-12-30T23:00:00Z', now), 'Yesterday');
  assert.equal(formatRelativeDate('2026-12-24T10:00:00Z', now), 'Dec 24');

  assert.equal(formatExpiresIn('2026-12-31T11:00:00Z', now), 'Expired');
  assert.equal(formatExpiresIn('2027-01-01T10:00:00Z', now), '1 day');
  assert.equal(formatExpiresIn('2027-01-07T12:00:00Z', now), '7 days');
});

test('dashboard category breakdown and chart series compute 7d and 30d scales accurately', () => {
  assert.deepEqual(computeCategoryBreakdown({ email: 4, phone_in: 2, credential: 2 }, 8), {
    email: { count: 4, pct: 50, label: 'Email addresses' },
    phone_in: { count: 2, pct: 25, label: 'Indian mobile numbers' },
    credential: { count: 2, pct: 25, label: 'Labeled credentials' }
  });
  assert.deepEqual(computeCategoryBreakdown({ email: 0, phone_in: 0, credential: 0 }, 0), {
    email: { count: 0, pct: 0, label: 'Email addresses' },
    phone_in: { count: 0, pct: 0, label: 'Indian mobile numbers' },
    credential: { count: 0, pct: 0, label: 'Labeled credentials' }
  });

  assert.deepEqual(formatMetricSummary({ totalScans: 0, recentWeekScans: 0, totalFindings: 0, pendingReviews: 0, completedReviews: 0 }), {
    totalScans: 0,
    recentWeekScans: 0,
    recentWeekLabel: 'NO NEW THIS WEEK',
    totalFindings: 0,
    pendingReviews: 0,
    pendingLabel: '00',
    pendingNote: '● ALL CLEAR',
    pendingTone: 'text-light-success',
    completedReviews: 0,
    resolvedRateLabel: '0% RESOLVED'
  });

  assert.deepEqual(computeClassificationSummary({ pending: 3, confirmed: 4, dismissed: 1 }, 8), {
    pending: 3,
    confirmed: 4,
    dismissed: 1,
    total: 8
  });

  const days30 = Array.from({ length: 30 }, (_, i) => ({
    date: '2026-12-' + String(i + 1).padStart(2, '0'),
    count: i === 29 ? 9 : 0
  }));
  const series7 = computeChartSeries(days30, 7);
  assert.equal(series7.points.length, 7);
  assert.equal(series7.hasActivity, true);
  assert.equal(series7.yMax, 12);
  assert.equal(series7.points[0].x, 48);
  assert.equal(series7.points[6].x, 684);
  assert.equal(series7.points[6].val, 9);
  const smooth = buildSmoothPath(series7.points);
  assert.match(smooth, /^M 48 /);
  assert.match(buildAreaPath(smooth, series7.points, 155), /155 Z$/);

  const zeroSeries = computeChartSeries(days30.map(d => ({ ...d, count: 0 })), 7);
  assert.equal(zeroSeries.hasActivity, false);

  const series30 = computeChartSeries(days30, 30);
  assert.equal(series30.points.length, 30);
  assert.equal(series30.points[29].x, 684);
});

test('dashboard status formatters handle all processing and review states', () => {
  assert.equal(formatProcessingStatus('succeeded').text, '● Completed');
  assert.equal(formatProcessingStatus('running').text, '◐ Running');
  assert.equal(formatProcessingStatus('failed').text, '✕ Failed');
  assert.equal(formatProcessingStatus('queued').text, '○ Queued');

  assert.equal(formatReviewStatus('pending').text, '◐ Pending');
  assert.equal(formatReviewStatus('complete').text, '✓ Complete');
  assert.equal(formatReviewStatus('unavailable').text, '— Unavailable');

  const now = Date.UTC(2026, 11, 31, 12, 0, 0);
  const scans = [
    { id: '11111111-1111-4111-8111-111111111111', createdAt: '2026-12-31T10:00:00Z', expiresAt: '2027-01-07T10:00:00Z', status: 'succeeded', reviewStatus: 'pending', findingCount: 4 },
    { id: '22222222-2222-4222-8222-222222222222', createdAt: '2026-12-30T10:00:00Z', expiresAt: '2027-01-06T10:00:00Z', status: 'succeeded', reviewStatus: 'complete', findingCount: 0 }
  ];
  const row = buildReviewRowModel(scans[0], now);
  assert.equal(row.ref, 'SCAN-111111');
  assert.equal(row.findingCountLabel, '04');
  assert.equal(row.dateLabel, 'Today');
  assert.equal(filterReviews(scans, 'all').length, 2);
  assert.equal(filterReviews(scans, 'pending').length, 1);
  assert.equal(filterReviews(scans, 'complete').length, 1);
});

test('serves responsive dashboard HTML and script without unsafe storage or innerHTML', async () => {
  const res = await fetch(base + '/dashboard');
  assert.equal(res.status, 200);
  const html = await res.text();

  for (const id of [
    'panel-loading',
    'panel-empty',
    'panel-failed',
    'panel-expired',
    'dashboard-content',
    'session-expired-bar',
    'account-menu-trigger',
    'account-menu-list',
    'm-nav-btn',
    'm-nav-drawer',
    'hero-3d-sculpture',
    'empty-ribbon-canvas',
    'activity-chart',
    'chart-empty-note',
    'dec-pending-count',
    'dec-confirmed-count',
    'dec-dismissed-count',
    'recent-reviews-empty',
    'recent-reviews-tbody',
    'recent-reviews-mobile',
    'review-detail-dialog'
  ]) {
    assert.match(html, new RegExp('id="' + id + '"'), 'missing element #' + id);
  }

  assert.equal((await fetch(base + '/dashboard-analytics.js')).status, 200);
  const dashJs = fs.readFileSync(path.join(__dirname, 'dashboard.js'), 'utf8');
  assert.doesNotMatch(dashJs, /localStorage|sessionStorage|innerHTML/);
  assert.match(dashJs, /credentials:\s*'same-origin'/);
  assert.match(dashJs, /scanGet\('\/summary'\)/);
});

test('dashboard scan endpoints fail closed when unauthenticated or unconfigured', async () => {
  const summaryRes = await fetch(base + '/api/scans/summary');
  assert.ok([401, 503].includes(summaryRes.status));
  assert.equal(summaryRes.headers.get('cache-control'), 'no-store');
});
