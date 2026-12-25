const { randomBytes, createHmac } = require('node:crypto');

function limits(env = process.env, now = Date.now) {
  function number(key, fallback, max) {
    const value = env[key] ?? String(fallback);
    if (!/^[1-9]\d{0,5}$/.test(value) || Number(value) > max) throw new Error('Invalid auth limit');
    return Number(value);
  }
  const duration = number('AUTH_WINDOW_SECONDS', 900, 3600) * 1000;
  const maxIP = number('AUTH_IP_LIMIT', 60, 1000);
  const maxAccount = number('AUTH_ACCOUNT_LIMIT', 10, 100);
  const secret = randomBytes(32);
  const entries = new Map();

  // Fixed-duration buckets expire in insertion order. Never evict a live limit to make room.
  function consume(kind, value, maximum) {
    const time = now();
    for (const [key, entry] of entries) {
      if (entry.end > time) break;
      entries.delete(key);
    }
    const key = createHmac('sha256', secret).update(kind + ':' + value).digest('hex');
    let entry = entries.get(key);
    if (!entry) {
      if (entries.size >= 4096) return Math.max(1, Math.ceil((entries.values().next().value.end - time) / 1000));
      entry = { count: 0, end: time + duration };
      entries.set(key, entry);
    }
    if (entry.count >= maximum) return Math.max(1, Math.ceil((entry.end - time) / 1000));
    entry.count++;
    return 0;
  }
  return {
    ip: address => consume('ip', address, maxIP),
    account: (operation, email) => consume(operation, email, maxAccount)
  };
}

function throttle(res, seconds) {
  res.set('Retry-After', String(seconds));
  return res.status(429).json({ error: 'Try again later.' });
}

module.exports = { limits, throttle };
