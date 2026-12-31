(function (root) {
  'use strict';

  function normalizeEmail(value) {
    if (typeof value !== 'string') return null;
    const email = value.trim();
    if (!email || email.length > 254 || !/^[!-~]+$/.test(email)) return null;
    const parts = email.toLowerCase().split('@');
    if (parts.length !== 2) return null;
    const [local, domain] = parts;
    if (!local || !domain || local.length > 64) return null;
    if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local) ||
        local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
    const labels = domain.split('.');
    if (labels.length < 2 || !/^[a-z]{2,63}$/.test(labels[labels.length - 1])) return null;
    if (!labels.every(function (s) { return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s); })) return null;
    return email.toLowerCase();
  }

  function validateEmail(value) {
    if (typeof value !== 'string' || !value.trim()) {
      return { ok: false, error: 'Enter your email address.' };
    }
    const normalized = normalizeEmail(value);
    if (!normalized) {
      return { ok: false, error: 'Enter a valid email address.' };
    }
    return { ok: true, email: normalized };
  }

  function passwordCodePoints(password) {
    if (typeof password !== 'string') return 0;
    return Array.from(password).length;
  }

  function validatePassword(password) {
    if (typeof password !== 'string' || password.length === 0) {
      return { ok: false, error: 'Enter your password.' };
    }
    if (typeof password.isWellFormed === 'function' && !password.isWellFormed()) {
      return { ok: false, error: 'Password contains invalid characters.' };
    }
    const length = passwordCodePoints(password);
    if (length < 15 || length > 128) {
      return { ok: false, error: 'Password must be between 15 and 128 characters.' };
    }
    return { ok: true, length: length };
  }

  function mapAuthError(status, data, retryAfter) {
    if (status === 401) {
      return (data && data.error) || 'Invalid email or password.';
    }
    if (status === 400 || status === 413 || status === 415) {
      return (data && data.error) || 'Invalid email or password format.';
    }
    if (status === 403) {
      return 'Request blocked. Open Review Desk from its configured origin.';
    }
    if (status === 429) {
      const wait = retryAfter ? ' Try again in ' + retryAfter + ' seconds.' : ' Please wait and try again.';
      return 'Too many attempts.' + wait;
    }
    if (status >= 500) {
      return 'Authentication service is currently unavailable. Anonymous scans still work in your browser.';
    }
    return (data && data.error) || 'Authentication request failed.';
  }

  async function authRequest(action, body) {
    const response = await fetch('/api/auth/' + action, {
      method: body !== undefined ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: body !== undefined
        ? { 'Content-Type': 'application/json', 'X-Review-Desk': '1' }
        : {},
      body: body !== undefined ? JSON.stringify(body) : undefined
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
    return {
      ok: response.ok,
      status: response.status,
      retryAfter: response.headers.get('retry-after'),
      data: data
    };
  }

  async function fetchCurrentUser() {
    try {
      const res = await authRequest('me');
      return res.ok && res.data && res.data.user ? res.data.user : null;
    } catch (_) {
      return null;
    }
  }

  async function logoutCurrentSession() {
    return authRequest('logout', {});
  }

  async function logoutAllSessions() {
    return authRequest('logout-all', {});
  }

  function wirePasswordToggle(input, button, showLabel, hideLabel) {
    if (!input || !button) return;
    const icon = button.querySelector('span');
    button.addEventListener('click', function () {
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      button.setAttribute('aria-label', isHidden ? hideLabel : showLabel);
      button.setAttribute('aria-pressed', String(isHidden));
      if (icon) icon.textContent = isHidden ? 'visibility_off' : 'visibility';
    });
  }

  function initRibbon(canvasId, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    const readout = options.readoutId ? document.getElementById(options.readoutId) : null;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let phase = options.phase || 0.45;
    let scanX = options.scanX || 0.28;
    let targetMouseY = 0.5;
    let mouseY = 0.5;

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    if (options.trackPointer && canvas.parentElement && canvas.parentElement.parentElement) {
      canvas.parentElement.parentElement.addEventListener('mousemove', function (e) {
        const rect = canvas.getBoundingClientRect();
        targetMouseY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(rect.height, 1)));
      });
    }

    function draw() {
      if (!width || !height) return;
      ctx.clearRect(0, 0, width, height);
      mouseY += (targetMouseY - mouseY) * 0.08;
      const isCompact = width < 500;
      const strands = isCompact ? 24 : (options.strands || 30);
      const steps = isCompact ? 80 : 110;
      const baseCy = height * 0.52 + (options.trackPointer ? (mouseY - 0.5) * 18 : 0);

      for (let s = 0; s < strands; s++) {
        const norm = (s / (strands - 1)) * 2 - 1;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = t * (width + 40) - 20;
          let y;
          if (options.mode === 'register') {
            const orderFactor = 1 - Math.pow(t, 1.35);
            const amp = Math.min(height * 0.25, 74);
            const halfThick = Math.min(height * 0.21, 62);
            const wave = Math.sin(t * Math.PI * 2.4 + phase) * amp * orderFactor;
            const twist = Math.cos(t * Math.PI * 1.9 + phase * 0.7) * orderFactor + (1 - orderFactor);
            y = baseCy + wave + norm * halfThick * twist;
          } else {
            const amp = Math.min(height * 0.28, 86);
            const halfThick = Math.min(height * 0.24, 68);
            const wave = Math.sin(t * Math.PI * 2.2 + phase) * amp +
              Math.cos(t * Math.PI * 1.1 - phase * 0.55) * (amp * 0.28);
            const twist = Math.sin(t * Math.PI * 2.6 + phase * 0.8);
            y = baseCy + wave + norm * halfThick * twist;
          }
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        const zDepth = Math.abs(norm);
        ctx.strokeStyle = zDepth > 0.68
          ? 'rgba(146, 5, 0, 0.44)'
          : zDepth > 0.35
            ? 'rgba(200, 35, 21, 0.72)'
            : 'rgba(239, 56, 36, 0.9)';
        ctx.lineWidth = zDepth > 0.68 ? 0.9 : 1.25;
        ctx.stroke();
      }

      const sx = scanX * width;
      const grad = ctx.createLinearGradient(sx - 44, 0, sx + 2, 0);
      grad.addColorStop(0, 'rgba(239, 56, 36, 0)');
      grad.addColorStop(1, 'rgba(239, 56, 36, 0.14)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - 44, 0, 46, height);

      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.strokeStyle = 'rgba(239, 56, 36, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#EF3824';
      ctx.fillRect(sx - 3, 0, 6, 3);
      ctx.fillRect(sx - 3, height - 3, 6, 3);

      if (readout && !reducedMotion) {
        const prefix = 'SCAN_X ' + Math.max(0, Math.min(1, scanX)).toFixed(2);
        readout.textContent = window.innerWidth >= 1024
          ? prefix + ' · AI SECURITY REVIEW DESK'
          : prefix;
      }

      if (!reducedMotion) {
        phase += options.mode === 'register' ? 0.006 : 0.0065;
        scanX += options.mode === 'register' ? 0.002 : 0.0022;
        if (scanX > 1.08) scanX = -0.08;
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

  function initLoginPage() {
    const form = document.getElementById('login-form');
    if (!form) return;

    const emailInput = document.getElementById('login-email');
    const pwInput = document.getElementById('login-password');
    const pwToggle = document.getElementById('toggle-login-password');
    const emailErr = document.getElementById('login-email-error');
    const pwErr = document.getElementById('login-password-error');
    const apiErrBox = document.getElementById('login-api-error');
    const apiErrMsg = document.getElementById('login-api-error-message');
    const progress = document.getElementById('login-scan-progress');
    const successBanner = document.getElementById('login-success-banner');
    const submitBtn = document.getElementById('login-submit-btn');
    const submitLabel = submitBtn ? submitBtn.querySelector('span') : null;

    wirePasswordToggle(pwInput, pwToggle, 'Show password', 'Hide password');

    initRibbon('login-ribbon-canvas', {
      mode: 'login',
      strands: 30,
      phase: 0.45,
      scanX: 0.28,
      trackPointer: true,
      readoutId: 'scan-coord-readout'
    });

    fetchCurrentUser().then(function (user) {
      if (user) window.location.replace('/dashboard');
    });

    function clearApiError() {
      if (apiErrBox) apiErrBox.hidden = true;
      if (apiErrMsg) apiErrMsg.textContent = '';
    }

    function showApiError(message) {
      if (apiErrMsg) apiErrMsg.textContent = message;
      if (apiErrBox) apiErrBox.hidden = false;
    }

    emailInput.addEventListener('input', function () {
      emailErr.hidden = true;
      emailInput.removeAttribute('aria-invalid');
      clearApiError();
    });
    pwInput.addEventListener('input', function () {
      pwErr.hidden = true;
      pwInput.removeAttribute('aria-invalid');
      clearApiError();
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      clearApiError();

      const emailCheck = validateEmail(emailInput.value);
      const pwCheck = validatePassword(pwInput.value);

      emailErr.textContent = emailCheck.ok ? '' : emailCheck.error;
      emailErr.hidden = emailCheck.ok;
      emailInput.setAttribute('aria-invalid', String(!emailCheck.ok));

      pwErr.textContent = pwCheck.ok ? '' : pwCheck.error;
      pwErr.hidden = pwCheck.ok;
      pwInput.setAttribute('aria-invalid', String(!pwCheck.ok));

      if (!emailCheck.ok) {
        emailInput.focus();
        return;
      }
      if (!pwCheck.ok) {
        pwInput.focus();
        return;
      }

      submitBtn.disabled = true;
      if (submitLabel) submitLabel.textContent = 'Signing in…';
      progress.hidden = false;
      successBanner.hidden = true;

      try {
        const res = await authRequest('login', {
          email: emailCheck.email,
          password: pwInput.value
        });
        progress.hidden = true;

        if (res.ok && res.data && res.data.user) {
          successBanner.hidden = false;
          if (submitLabel) submitLabel.textContent = 'Signed in ✓';
          window.setTimeout(function () {
            window.location.assign('/dashboard');
          }, 550);
          return;
        }

        showApiError(mapAuthError(res.status, res.data, res.retryAfter));
        submitBtn.disabled = false;
        if (submitLabel) submitLabel.textContent = 'Sign in ↗';
      } catch (_) {
        progress.hidden = true;
        showApiError('Unable to reach the server. Check your connection and try again.');
        submitBtn.disabled = false;
        if (submitLabel) submitLabel.textContent = 'Sign in ↗';
      }
    });
  }

  function initRegisterPage() {
    const form = document.getElementById('register-form');
    if (!form) return;

    const emailInput = document.getElementById('reg-email');
    const pwInput = document.getElementById('reg-password');
    const confInput = document.getElementById('reg-confirm');
    const emailErr = document.getElementById('reg-email-error');
    const pwErr = document.getElementById('reg-password-error');
    const confErr = document.getElementById('reg-confirm-error');
    const apiErrBox = document.getElementById('reg-api-error');
    const apiErrMsg = document.getElementById('reg-api-error-message');
    const progress = document.getElementById('reg-scan-progress');
    const accepted = document.getElementById('register-accepted');
    const submitBtn = document.getElementById('reg-submit-btn');
    const submitLabel = submitBtn ? submitBtn.querySelector('span') : null;

    const reqMin = document.getElementById('req-min');
    const reqMax = document.getElementById('req-max');
    const reqMatch = document.getElementById('req-match');
    const seg1 = document.getElementById('seg-1');
    const seg2 = document.getElementById('seg-2');
    const seg3 = document.getElementById('seg-3');

    wirePasswordToggle(
      pwInput,
      document.getElementById('toggle-reg-password'),
      'Show password',
      'Hide password'
    );
    wirePasswordToggle(
      confInput,
      document.getElementById('toggle-reg-confirm'),
      'Show confirm password',
      'Hide confirm password'
    );

    initRibbon('register-ribbon-canvas', {
      mode: 'register',
      strands: 28,
      phase: 0.2,
      scanX: 0.35,
      trackPointer: false
    });

    fetchCurrentUser().then(function (user) {
      if (user) window.location.replace('/dashboard');
    });

    function clearApiError() {
      if (apiErrBox) apiErrBox.hidden = true;
      if (apiErrMsg) apiErrMsg.textContent = '';
    }

    function showApiError(message) {
      if (apiErrMsg) apiErrMsg.textContent = message;
      if (apiErrBox) apiErrBox.hidden = false;
    }

    function updateRequirements() {
      const pw = pwInput.value;
      const cf = confInput.value;
      const len = passwordCodePoints(pw);
      const minOk = len >= 15;
      const maxOk = len <= 128;
      const matchOk = len > 0 && pw === cf;

      reqMin.querySelector('span').textContent = minOk ? '●' : '○';
      reqMin.classList.toggle('text-light-accent', minOk);
      reqMax.querySelector('span').textContent = maxOk ? '●' : '○';
      reqMax.classList.toggle('text-light-error', !maxOk);
      reqMatch.querySelector('span').textContent = matchOk ? '●' : '○';
      reqMatch.classList.toggle('text-light-accent', matchOk);

      seg1.className = 'h-0.5 transition-colors duration-state-change ' +
        (len > 0 ? 'bg-ribbon-red' : 'bg-light-outline-variant');
      seg2.className = 'h-0.5 transition-colors duration-state-change ' +
        (minOk && maxOk ? 'bg-ribbon-red' : 'bg-light-outline-variant');
      seg3.className = 'h-0.5 transition-colors duration-state-change ' +
        (minOk && maxOk && matchOk ? 'bg-light-success' : 'bg-light-outline-variant');
    }

    emailInput.addEventListener('input', function () {
      emailErr.hidden = true;
      emailInput.removeAttribute('aria-invalid');
      clearApiError();
    });
    pwInput.addEventListener('input', function () {
      pwErr.hidden = true;
      pwInput.removeAttribute('aria-invalid');
      clearApiError();
      updateRequirements();
    });
    confInput.addEventListener('input', function () {
      confErr.hidden = true;
      confInput.removeAttribute('aria-invalid');
      clearApiError();
      updateRequirements();
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      clearApiError();

      const emailCheck = validateEmail(emailInput.value);
      const pwCheck = validatePassword(pwInput.value);
      const matchOk = pwInput.value === confInput.value && pwInput.value.length > 0;

      emailErr.textContent = emailCheck.ok ? '' : emailCheck.error;
      emailErr.hidden = emailCheck.ok;
      emailInput.setAttribute('aria-invalid', String(!emailCheck.ok));

      pwErr.textContent = pwCheck.ok ? '' : pwCheck.error;
      pwErr.hidden = pwCheck.ok;
      pwInput.setAttribute('aria-invalid', String(!pwCheck.ok));

      confErr.hidden = matchOk;
      confInput.setAttribute('aria-invalid', String(!matchOk));

      if (!emailCheck.ok) {
        emailInput.focus();
        return;
      }
      if (!pwCheck.ok) {
        pwInput.focus();
        return;
      }
      if (!matchOk) {
        confInput.focus();
        return;
      }

      submitBtn.disabled = true;
      if (submitLabel) submitLabel.textContent = 'Creating account…';
      progress.hidden = false;

      try {
        const res = await authRequest('register', {
          email: emailCheck.email,
          password: pwInput.value
        });
        progress.hidden = true;

        if (res.status === 202 || res.ok) {
          form.hidden = true;
          accepted.hidden = false;
          return;
        }

        showApiError(mapAuthError(res.status, res.data, res.retryAfter));
        submitBtn.disabled = false;
        if (submitLabel) submitLabel.textContent = 'Create account ↗';
      } catch (_) {
        progress.hidden = true;
        showApiError('Unable to reach the server. Check your connection and try again.');
        submitBtn.disabled = false;
        if (submitLabel) submitLabel.textContent = 'Create account ↗';
      }
    });
  }

  const api = {
    normalizeEmail: normalizeEmail,
    validateEmail: validateEmail,
    passwordCodePoints: passwordCodePoints,
    validatePassword: validatePassword,
    mapAuthError: mapAuthError,
    authRequest: authRequest,
    fetchCurrentUser: fetchCurrentUser,
    logoutCurrentSession: logoutCurrentSession,
    logoutAllSessions: logoutAllSessions
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.ReviewDeskAuth = api;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        initLoginPage();
        initRegisterPage();
      });
    } else {
      initLoginPage();
      initRegisterPage();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
