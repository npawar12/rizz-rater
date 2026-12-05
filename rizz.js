// The (extremely scientific) rizz scoring engine.
// Deterministic: the same line always gets the same score, so re-submitting can't re-roll.
const crypto = require("node:crypto");

const RULES = [
  { label: "Compliment game", pts: 10, re: /\b(eyes|smile|beautiful|gorgeous|stunning|cute|pretty|handsome|laugh|vibe)\b/i },
  { label: "Pickup-line structure", pts: 12, re: /\b(are you a|must be|because|if you were|do you believe|is your name|did it hurt|you must)\b/i },
  { label: "Wordplay energy", pts: 8, re: /\b(wifi|google|parking ticket|bank loan|magician|camera|library|dictionary|map|keyboard|oven|star|sun|angel)\b/i },
  { label: "Asks a question", pts: 5, re: /\?/ },
  { label: "Confident opener", pts: 6, re: /^(hey|hi|excuse me|so),?\s/i },
  { label: "Cringe detected", pts: -20, re: /\b(m'?lady|baby girl|thicc|daddy|send pics|rate me|hey sexy|u up)\b/i },
  { label: "Desperation", pts: -15, re: /\b(please|pls|plz|begging|anyone|lonely)\b/i },
  { label: "Keyboard shouting", pts: -10, test: (s) => s.length > 8 && s === s.toUpperCase() && /[A-Z]/.test(s) },
  { label: "Too short to rizz", pts: -15, test: (s) => s.length < 15 },
  { label: "Wrote an essay", pts: -10, test: (s) => s.length > 150 },
  { label: "Emoji seasoning", pts: 4, test: (s) => { const n = countEmoji(s); return n >= 1 && n <= 2; } },
  { label: "Emoji overdose", pts: -12, test: (s) => countEmoji(s) > 4 },
  { label: "Excessive punctuation!!!", pts: -6, re: /[!?]{3,}/ },
];

const TIERS = [
  { min: 95, name: "Unspoken Rizz", verdicts: ["Didn't even need to talk. Legendary.", "Scientists will study this line.", "This line has its own fan club."] },
  { min: 80, name: "Rizz God", verdicts: ["Phone number secured.", "Smooth like butter on a hot pan.", "They're already planning the wedding."] },
  { min: 60, name: "W Rizz", verdicts: ["Solid. Might get a laugh AND a reply.", "Respectable. Mom would be proud.", "Certified W."] },
  { min: 40, name: "Mid", verdicts: ["They left you on read, politely.", "Not bad, not good. Just... there.", "A 'haha' reply at best."] },
  { min: 20, name: "Down Bad", verdicts: ["They showed this to their group chat. Not in a good way.", "Blocked AND reported.", "Bro was NOT cooking."] },
  { min: 0, name: "Negative Rizz", verdicts: ["You owe them an apology.", "This line moved them to another city.", "Rizz bankruptcy declared."] },
];

function countEmoji(s) {
  return (s.match(/\p{Extended_Pictographic}/gu) || []).length;
}

function rateLine(line) {
  const norm = line.toLowerCase().replace(/\s+/g, " ").trim();
  const hash = crypto.createHash("sha256").update(norm).digest();
  const base = 30 + (hash[0] % 31); // 30..60: the "intangibles"

  const breakdown = [{ label: "Raw aura", pts: base }];
  for (const rule of RULES) {
    if (rule.re ? rule.re.test(line) : rule.test(line)) breakdown.push({ label: rule.label, pts: rule.pts });
  }
  const score = Math.max(0, Math.min(100, breakdown.reduce((sum, b) => sum + b.pts, 0)));
  const tier = TIERS.find((t) => score >= t.min);
  const verdict = tier.verdicts[hash[1] % tier.verdicts.length];
  return { score, tier: tier.name, verdict, breakdown };
}

module.exports = { rateLine };
