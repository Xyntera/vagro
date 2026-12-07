'use strict';
/* #80 safety check for names and chat. Conservative on purpose: whole-word matches only (so "Dickson" and "class" pass), plus contact-sharing patterns in chat. */
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
const WORDS = new Set(['fuck', 'fucker', 'fucking', 'shit', 'bitch', 'cunt', 'asshole', 'whore', 'slut', 'porn', 'nigger', 'nigga', 'faggot', 'retard', 'rapist', 'nazi', 'hitler']);
function tokens(s) {
  const t = String(s || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[0134557@$!]/g, c => LEET[c] || c);
  const raw = t.split(/[^a-z]+/).filter(Boolean), out = []; /* runs of single letters ("f u c k") are joined into one word */
  for (const w of raw) { if (w.length === 1 && out.length && out[out.length - 1].run) { out[out.length - 1].w += w; } else out.push({ w, run: w.length === 1 }); }
  return out.map(x => x.w);
}
function squashed(s) { return tokens(s).join(''); }
function badWords(s) {
  const toks = tokens(s);
  if (toks.some(w => WORDS.has(w))) return true;
  const sq = toks.join('');
  for (const w of ['nigger', 'faggot']) if (sq.includes(w)) return true; /* spaced or joined slurs */
  return false;
}
function contactInfo(s) {
  const t = String(s || '');
  return /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|xyz|me|gg|ly)\b/i.test(t) || /[\w.+-]+@[\w-]+\.[\w.]+/.test(t) || /(?:\d[\s().-]*){9,}/.test(t);
}
module.exports = { badWords, contactInfo, squashed };
