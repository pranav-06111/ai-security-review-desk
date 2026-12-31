const byId = id => document.getElementById(id);
const input = byId('input');
const paper = byId('document');
const results = byId('results');
const dialog = document.querySelector('dialog');
const example = [
  'Hi team,',
  'The staging workspace is ready for review. Please send any feedback to maya@example.com before Friday.',
  'For urgent issues, call +91 98765 43210 during office hours.',
  'Use the following test credentials for the demo:\nAPI key: demo_key_7X42sample',
  'Thanks,\nMaya'
].join('\n\n');
let findings = [];
let timer;
let active = 0;

function button(label, action, className = '') {
  const element = document.createElement('button');
  element.className = className;
  element.textContent = label;
  element.onclick = action;
  return element;
}

function updateCount() {
  byId('count').textContent = input.value.length.toLocaleString() + ' characters';
  byId('scan').disabled = !input.value.trim();
}

function edit(value) {
  clearTimeout(timer);
  findings = [];
  input.value = value;
  input.hidden = false;
  paper.hidden = true;
  paper.replaceChildren();
  byId('beam').hidden = true;
  byId('edit').hidden = true;
  byId('preview').disabled = true;
  byId('total').textContent = '0';
  byId('status').textContent = 'Ready';
  results.className = 'empty';
  results.textContent = 'Run a scan to check for email addresses, Indian mobile numbers and labeled credentials.';
  updateCount();
  input.focus();
}

function select(index, destination) {
  active = index;
  results.querySelectorAll('.finding').forEach((row,i) => row.classList.toggle('active', i === index));
  paper.querySelectorAll('.mark').forEach((mark,i) => mark.classList.toggle('active', i === index));
  const target = destination === 'paper' ? paper.querySelectorAll('.mark')[index] : results.children[index]?.firstChild;
  if (target && destination) {
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  }
}

function updateReview() {
  const pending = findings.filter(f => !f.decision).length;
  byId('status').textContent = pending ? pending + ' to review' : 'Complete';
  const marks = paper.querySelectorAll('.mark');
  findings.forEach((finding,i) => {
    marks[i].className = 'mark ' + finding.decision;
    const buttons = results.children[i].querySelectorAll('.row button');
    buttons[0].setAttribute('aria-pressed', finding.decision === 'confirmed');
    buttons[1].setAttribute('aria-pressed', finding.decision === 'dismissed');
  });
  select(active);
}

function render() {
  active = 0;
  const text = input.value;
  findings = detect(text);
  input.hidden = true;
  paper.hidden = false;
  paper.replaceChildren();
  results.replaceChildren();
  results.className = '';
  let cursor = 0;
  findings.forEach((finding,i) => {
    const mark = button(text.slice(finding.start,finding.end), () => select(i,'results'),'mark');
    const number = document.createElement('sup');
    number.textContent = i + 1;
    mark.append(number);
    paper.append(text.slice(cursor,finding.start),mark);
    cursor = finding.end;
    const row = document.createElement('div');
    row.className = 'finding';
    const delay = Math.min(i, 6) * 80 + 'ms';
    row.style.setProperty('--delay', delay);
    mark.style.setProperty('--delay', delay);
    const jump = button(finding.name, () => select(i,'paper'),'jump');
    const badge = document.createElement('span');
    badge.className = 'num';
    badge.textContent = i + 1;
    jump.prepend(badge);
    const explanation = document.createElement('p');
    explanation.textContent = finding.explanation;
    const actions = document.createElement('div');
    actions.className = 'row';
    function decide(value) {
      active = i;
      finding.decision = finding.decision === value ? '' : value;
      updateReview();
    }
    actions.append(button('Confirm', () => decide('confirmed')), button('Dismiss', () => decide('dismissed')));
    row.append(jump,explanation,actions);
    results.append(row);
  });
  paper.append(text.slice(cursor));
  if (!findings.length) {
    results.className = 'empty';
    results.textContent = 'No matches for the three rules. Review the text before sharing.';
  }
  byId('total').textContent = findings.length;
  byId('edit').hidden = false;
  byId('beam').hidden = true;
  byId('preview').disabled = false;
  paper.scrollTop = results.scrollTop = 0;
  updateCount();
  updateReview();
}

byId('scan').onclick = () => {
  if (!input.value.trim()) return;
  input.hidden = true;
  paper.hidden = false;
  paper.textContent = input.value;
  paper.scrollTop = 0;
  byId('edit').hidden = true;
  byId('scan').disabled = byId('preview').disabled = true;
  byId('beam').hidden = false;
  byId('status').textContent = 'Scanning…';
  byId('total').textContent = '–';
  results.className = 'empty';
  results.textContent = 'Checking text for sensitive information…';
  timer = setTimeout(render, paused ? 100 : 1450);
};
byId('edit').onclick = () => edit(input.value);
byId('fresh').onclick = () => edit('');
byId('sample').onclick = () => edit(example);
input.oninput = updateCount;
byId('preview').onclick = () => {
  const pending = findings.filter(f => !f.decision).length;
  byId('output').textContent = redact(input.value, findings);
  byId('note').textContent = pending ? 'Review all findings to download. Only confirmed text is masked.' : 'Dismissed passages stay visible.';
  byId('download').disabled = pending > 0;
  dialog.showModal();
};
byId('download').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([byId('output').textContent], {type:'text/plain;charset=utf-8'}));
  link.download = 'reviewed-response.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
input.value = example;
render();

if (window.ReviewDeskAuth) {
  const signInLink = byId('auth-signin');
  const dashboardLink = byId('auth-dashboard');
  const userLabel = byId('auth-user');
  const signOutBtn = byId('auth-signout');

  function renderAuthState(user) {
    if (user && user.email) {
      if (signInLink) signInLink.hidden = true;
      if (dashboardLink) dashboardLink.hidden = false;
      if (userLabel) {
        userLabel.textContent = user.email;
        userLabel.hidden = false;
      }
      if (signOutBtn) signOutBtn.hidden = false;
    } else {
      if (signInLink) signInLink.hidden = false;
      if (dashboardLink) dashboardLink.hidden = true;
      if (userLabel) {
        userLabel.textContent = '';
        userLabel.hidden = true;
      }
      if (signOutBtn) signOutBtn.hidden = true;
    }
  }

  window.ReviewDeskAuth.fetchCurrentUser().then(renderAuthState);
  if (signOutBtn) {
    signOutBtn.onclick = async () => {
      signOutBtn.disabled = true;
      try {
        await window.ReviewDeskAuth.logoutCurrentSession();
      } finally {
        signOutBtn.disabled = false;
        renderAuthState(null);
      }
    };
  }
}

// Project a twisting band of parallel red lines across the masthead.
const canvas = document.querySelector('canvas');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const motion = byId('motion');
const hero = canvas.parentElement;
const ctx = canvas.getContext('2d');
let phase = 0;
let lastFrame = 0;
let frame;
let pointer = 0;
let sway = 0;
let paused = reducedMotion.matches;
let visible = true;

function drawRibbon() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = Math.max(1.3, h / 105);
  ctx.strokeStyle = '#ed2c1d';
  const scanning = !byId('beam').hidden && !paused;
  const bend = Math.sin(phase) * 0.64 + sway;
  const points = [];
  for (let x = 0; x <= w + 2; x += 2) {
    const t = x / w;
    const wave = Math.sin(t * 7.7 - 1.1 + bend);
    const twist = Math.cos(t * 8.7 + 0.4 + Math.sin(phase * 1.5) + sway);
    points.push([x, h * (0.51 - 0.235 * wave), h * 0.017 * twist]);
  }
  for (let line = -13; line <= 13; line++) {
    ctx.beginPath();
    for (const [x, center, gap] of points) ctx.lineTo(x, center + line * gap);
    ctx.stroke();
  }
  if (scanning) {
    ctx.globalCompositeOperation = 'source-atop';
    const x = w * (phase % 1);
    const shine = ctx.createLinearGradient(x - 80, 0, x + 80, 0);
    shine.addColorStop(0, 'transparent');
    shine.addColorStop(0.5, '#ffbe92');
    shine.addColorStop(1, 'transparent');
    ctx.fillStyle = shine;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
}

function animate(time) {
  frame = requestAnimationFrame(animate);
  const elapsed = time - lastFrame;
  if (elapsed < 32) return;
  lastFrame = time;
  phase += Math.min(elapsed, 65) * (byId('beam').hidden ? 0.00068 : 0.0015);
  sway += (pointer - sway) * 0.12;
  drawRibbon();
}

function syncMotion() {
  cancelAnimationFrame(frame);
  document.body.classList.toggle('paused', paused);
  motion.textContent = paused ? '▶' : 'Ⅱ';
  motion.title = paused ? 'Play motion' : 'Pause motion';
  motion.setAttribute('aria-label', motion.title);
  drawRibbon();
  if (!paused && visible && !document.hidden) frame = requestAnimationFrame(animate);
}

motion.onclick = () => {
  paused = !paused;
  syncMotion();
};
hero.addEventListener('pointermove', event => {
  const bounds = hero.getBoundingClientRect();
  pointer = ((event.clientX - bounds.left) / bounds.width - 0.5) * 1.6;
});
hero.addEventListener('pointerleave', () => { pointer = 0; });
reducedMotion.onchange = () => {
  paused = reducedMotion.matches;
  syncMotion();
};
document.addEventListener('visibilitychange', syncMotion);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  syncMotion();
}).observe(hero);
new ResizeObserver(() => {
  canvas.width = canvas.clientWidth * 2;
  canvas.height = canvas.clientHeight * 2;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  drawRibbon();
}).observe(canvas);
syncMotion();
