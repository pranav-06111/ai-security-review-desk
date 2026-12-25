const rules = [
  ['Possible credential', /(?:\b(?:api[_ -]?key|password|access[_ -]?token|secret)\s*[:=]\s*["']?)([a-z0-9_./+=!@#$%-]{6,})/gi, 'A value follows a credential label.'],
  // Consume a failed local part in one step instead of retrying at every character.
  ['Email address', /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b|(?<skip>[a-z0-9._%+-]+)/gi, 'This address could identify a person.'],
  ['Phone number', /(?<![\w+])(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\w)/g, 'Matches a common Indian mobile format.']
];

function detect(text) {
  const matches = [];
  for (const [name, pattern, explanation] of rules) {
    for (const match of text.matchAll(pattern)) {
      if (match.groups?.skip) continue;
      const end = match.index + match[0].length;
      const start = end - (match[1] ?? match[0]).length;
      matches.push({start, end, name, explanation, decision: ''});
    }
  }
  matches.sort((a,b) => a.start - b.start || b.end - a.end);
  const findings = [];
  for (const match of matches) {
    const last = findings.at(-1);
    if (last && match.start < last.end) last.end = Math.max(last.end, match.end);
    else findings.push(match);
  }
  return findings;
}

function redact(text, findings) {
  let result = '';
  let cursor = 0;
  for (const finding of findings) {
    if (finding.decision !== 'confirmed') continue;
    result += text.slice(cursor, finding.start) + '████████';
    cursor = finding.end;
  }
  return result + text.slice(cursor);
}

if (typeof module !== 'undefined') {
  module.exports = { detect, redact };
}
