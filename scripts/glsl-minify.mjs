/**
 * Build-time shrinking of the GLSL shaders (DP-13). The shaders live in TypeScript template strings under
 * src/visuals; this removes their comments, indentation and blank lines before the bundle is written. Only
 * template strings that look like GLSL are touched, and `${...}` parts are kept exactly as written. Line breaks
 * stay, because preprocessor lines (#version, #define) must each stand on a line of their own.
 *
 * Used by vite.config.ts for `vite build` only: the dev server serves the shaders as written, so compiler
 * errors there still point at the real line.
 */

const GLSL_HINT = /\b(?:vec[234]|float|uniform|void|mat[234])\b/;

/** Comments and extra spaces out of one shader's text. `\u0000n\u0000` marks stand for its `${...}` parts. */
export function minifyGlslText(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (c === '/' && n === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (c === '/' && n === '*') {
      const end = text.indexOf('*/', i + 2);
      const body = text.slice(i, end < 0 ? text.length : end + 2);
      out += body.includes('\n') ? '\n' : ' ';
      i = end < 0 ? text.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  const lines = out
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0);
  // v4 (V4V-05): spaces around operators and punctuation go, and ordinary lines are joined. Line breaks stay
  // only around preprocessor lines, which must stand alone, and around `${...}` parts, which may expand to one.
  let body = '';
  let keepBreak = true; // nothing to join onto yet
  for (const line of lines) {
    const pre = line.startsWith('#');
    const hole = line.includes('\u0000');
    const tight = pre ? line : squeeze(line);
    if (body === '' ) body = tight;
    else if (keepBreak || pre || hole) body += '\n' + tight;
    else body += (needsSpace(body[body.length - 1], tight[0]) ? ' ' : '') + tight;
    keepBreak = pre || hole;
  }
  return (/^\s*\n/.test(text) ? '\n' : '') + body + (/\n\s*$/.test(text) ? '\n' : '');
}

const WORD = /[A-Za-z0-9_.\u0000]/;
/** Two neighbours that would fuse into another token without a space: names and numbers, or `+ +` / `- -`. */
function needsSpace(a, b) {
  if (a === undefined || b === undefined) return false;
  if (WORD.test(a) && WORD.test(b)) return true;
  return (a === '+' || a === '-') && (b === '+' || b === '-');
}

/** One line without the spaces that GLSL does not need. */
function squeeze(line) {
  let res = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === ' ') {
      const a = res[res.length - 1];
      const b = line[i + 1];
      if (needsSpace(a, b)) res += ' ';
    } else res += c;
  }
  return res;
}

/** Index just past the `}` that closes a `${` opened at `start` (which points at the `{`). */
function skipExpression(src, start) {
  let depth = 0;
  let i = start;
  while (i < src.length) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return i + 1;
    } else if (c === '`') {
      i = skipTemplate(src, i).end;
      continue;
    } else if (c === '"' || c === "'") {
      i = skipQuoted(src, i);
      continue;
    }
    i++;
  }
  throw new Error('glsl-minify: unclosed ${ in a template string');
}

function skipQuoted(src, start) {
  const q = src[start];
  let i = start + 1;
  while (i < src.length && src[i] !== q) i += src[i] === '\\' ? 2 : 1;
  return i + 1;
}

/** A template string from the backtick at `start`: its raw pieces and the index after its closing backtick. */
function skipTemplate(src, start) {
  const texts = [''];
  const exprs = [];
  let i = start + 1;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      texts[texts.length - 1] += c + src[i + 1];
      i += 2;
    } else if (c === '`') {
      return { texts, exprs, end: i + 1 };
    } else if (c === '$' && src[i + 1] === '{') {
      const end = skipExpression(src, i + 1);
      exprs.push(src.slice(i, end));
      texts.push('');
      i = end;
    } else {
      texts[texts.length - 1] += c;
      i++;
    }
  }
  throw new Error('glsl-minify: unclosed template string');
}

/**
 * Every GLSL template string in a TypeScript module, shrunk. Comments, quoted strings and regular-expression
 * literals of the TypeScript itself are stepped over, so a backtick inside them does not start a string.
 */
export function minifyGlslInModule(src) {
  let out = '';
  let i = 0;
  let prev = ''; // last non-space character outside comments, to tell a regex literal from a division
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      const end = src.indexOf('\n', i);
      const stop = end < 0 ? src.length : end;
      out += src.slice(i, stop);
      i = stop;
    } else if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2) + 2;
      out += src.slice(i, end);
      i = end;
    } else if (c === '"' || c === "'") {
      const end = skipQuoted(src, i);
      out += src.slice(i, end);
      i = end;
      prev = c;
    } else if (c === '/' && (prev === '' || /[(,=:[!&|?{};]/.test(prev))) {
      let j = i + 1;
      let cls = false;
      while (j < src.length && (cls || src[j] !== '/')) {
        if (src[j] === '\\') j++;
        else if (src[j] === '[') cls = true;
        else if (src[j] === ']') cls = false;
        j++;
      }
      j++;
      while (/[a-z]/.test(src[j] || '')) j++;
      out += src.slice(i, j);
      i = j;
      prev = '/';
    } else if (c === '`') {
      const t = skipTemplate(src, i);
      const raw = src.slice(i, t.end);
      if (GLSL_HINT.test(t.texts.join(''))) {
        const marked = t.texts.reduce((acc, text, k) => acc + text + (k < t.exprs.length ? `\u0000${k}\u0000` : ''), '');
        const small = minifyGlslText(marked).replace(/\u0000(\d+)\u0000/g, (_m, k) => t.exprs[Number(k)]);
        out += '`' + small + '`';
      } else {
        out += raw;
      }
      i = t.end;
      prev = '`';
    } else {
      out += c;
      if (!/\s/.test(c)) prev = c;
      i++;
    }
  }
  return out;
}
