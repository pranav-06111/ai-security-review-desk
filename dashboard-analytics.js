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

  function formatMetricSummary(summary) {
    const s = summary || {};
    const totalScans = Math.max(0, Number(s.totalScans) || 0);
    const recentWeekScans = Math.max(0, Number(s.recentWeekScans) || 0);
    const totalFindings = Math.max(0, Number(s.totalFindings) || 0);
    const pendingReviews = Math.max(0, Number(s.pendingReviews) || 0);
    const completedReviews = Math.max(0, Number(s.completedReviews) || 0);
    const resolvedTotal = pendingReviews + completedReviews;
    const resolvedPct = resolvedTotal > 0 ? Math.round((completedReviews / resolvedTotal) * 100) : 0;

    return {
      totalScans: totalScans,
      recentWeekScans: recentWeekScans,
      recentWeekLabel: recentWeekScans > 0 ? '+' + recentWeekScans + ' THIS WEEK' : 'NO NEW THIS WEEK',
      totalFindings: totalFindings,
      pendingReviews: pendingReviews,
      pendingLabel: String(pendingReviews).padStart(2, '0'),
      pendingNote: pendingReviews > 0 ? '● ACTION NEEDED' : '● ALL CLEAR',
      pendingTone: pendingReviews > 0 ? 'text-light-accent' : 'text-light-success',
      completedReviews: completedReviews,
      resolvedRateLabel: resolvedPct + '% RESOLVED'
    };
  }

  function computeCategoryBreakdown(categories, totalFindings) {
    const safeTotal = Number(totalFindings) > 0 ? Number(totalFindings) : 0;
    const labels = {
      email: 'Email addresses',
      phone_in: 'Indian mobile numbers',
      credential: 'Labeled credentials'
    };
    const result = {};
    ['email', 'phone_in', 'credential'].forEach(function (k) {
      const count = categories && Number.isFinite(Number(categories[k])) ? Math.max(0, Number(categories[k])) : 0;
      const pct = safeTotal > 0 ? Math.round((count / safeTotal) * 100) : 0;
      result[k] = { count: count, pct: pct, label: labels[k] };
    });
    return result;
  }

  function computeClassificationSummary(decisions, totalFindings) {
    const d = decisions || {};
    const pending = Math.max(0, Number(d.pending) || 0);
    const confirmed = Math.max(0, Number(d.confirmed) || 0);
    const dismissed = Math.max(0, Number(d.dismissed) || 0);
    const total = Math.max(0, Number(totalFindings) || (pending + confirmed + dismissed));
    return {
      pending: pending,
      confirmed: confirmed,
      dismissed: dismissed,
      total: total
    };
  }

  function computeChartSeries(dailyActivity, days) {
    const list = Array.isArray(dailyActivity) ? dailyActivity.slice(-days) : [];
    const maxRaw = list.reduce(function (m, d) { return Math.max(m, Number(d.count) || 0); }, 0);
    const hasActivity = maxRaw > 0;
    const yMax = Math.max(4, Math.ceil(maxRaw / 4) * 4);
    const leftX = 48;
    const rightX = 684;
    const topY = 20;
    const bottomY = 155;
    const spanY = bottomY - topY;
    const count = list.length;

    const points = list.map(function (entry, idx) {
      const x = count <= 1 ? leftX : leftX + (idx / (count - 1)) * (rightX - leftX);
      const val = Math.max(0, Number(entry.count) || 0);
      const y = bottomY - (val / yMax) * spanY;
      const parsed = new Date(entry.date + 'T00:00:00Z');
      const label = Number.isNaN(parsed.getTime())
        ? String(entry.date || '')
        : parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      return {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        val: val,
        label: label,
        date: String(entry.date || '')
      };
    });

    return { yMax: yMax, hasActivity: hasActivity, points: points };
  }

  function buildSmoothPath(points) {
    if (!Array.isArray(points) || !points.length) return '';
    let d = 'M ' + points[0].x + ' ' + points[0].y;
    for (let i = 0; i < points.length - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) / 2;
      d += ' C ' + mx + ' ' + points[i].y + ', ' + mx + ' ' + points[i + 1].y + ', ' + points[i + 1].x + ' ' + points[i + 1].y;
    }
    return d;
  }

  function buildAreaPath(linePath, points, bottomY) {
    if (!linePath || !Array.isArray(points) || !points.length) return '';
    return linePath + ' L ' + points[points.length - 1].x + ' ' + bottomY + ' L ' + points[0].x + ' ' + bottomY + ' Z';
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

  function buildReviewRowModel(scan, nowMs) {
    const count = Number.isFinite(Number(scan.findingCount)) ? Math.max(0, Number(scan.findingCount)) : null;
    const findingCountLabel = count === null
      ? '—'
      : (scan.status === 'succeeded' ? String(count).padStart(2, '0') : '—');
    return {
      id: scan.id,
      ref: formatScanRef(scan.id),
      dateLabel: formatRelativeDate(scan.createdAt, nowMs),
      findingCount: count,
      findingCountLabel: findingCountLabel,
      processing: formatProcessingStatus(scan.status),
      review: formatReviewStatus(scan.reviewStatus),
      expiresLabel: formatExpiresIn(scan.expiresAt, nowMs)
    };
  }

  function filterReviews(scans, filterKey) {
    const list = Array.isArray(scans) ? scans : [];
    if (!filterKey || filterKey === 'all') return list;
    return list.filter(function (s) { return s.reviewStatus === filterKey; });
  }

  const api = {
    initialsFromEmail: initialsFromEmail,
    formatScanRef: formatScanRef,
    formatRelativeDate: formatRelativeDate,
    formatExpiresIn: formatExpiresIn,
    formatMetricSummary: formatMetricSummary,
    computeCategoryBreakdown: computeCategoryBreakdown,
    computeClassificationSummary: computeClassificationSummary,
    computeChartSeries: computeChartSeries,
    buildSmoothPath: buildSmoothPath,
    buildAreaPath: buildAreaPath,
    formatProcessingStatus: formatProcessingStatus,
    formatReviewStatus: formatReviewStatus,
    buildReviewRowModel: buildReviewRowModel,
    filterReviews: filterReviews
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.ReviewDeskAnalytics = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
