/*
 * 안전한 산출식 계산기 (eval 미사용)
 * 문법: 숫자, 허용 변수, + - * / × ÷ ( ), 단항 부호
 */
App.formula = (function () {
  const OPS = { '+': '+', '-': '-', '−': '-', '*': '*', '×': '*', 'x': null, '/': '/', '÷': '/' };

  function tokenize(src) {
    const vars = App.config.FORMULA_VARS.slice().sort((a, b) => b.length - a.length);
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        let j = i;
        while (j < src.length && /[0-9.,]/.test(src[j])) j++;
        const raw = src.slice(i, j).replace(/,/g, '');
        if (!/^\d*\.?\d+$|^\d+\.$/.test(raw)) throw new Error(`숫자 형식 오류: ${src.slice(i, j)}`);
        tokens.push({ t: 'num', v: parseFloat(raw) });
        i = j; continue;
      }
      if (ch === '(' || ch === ')') { tokens.push({ t: ch }); i++; continue; }
      if (OPS[ch]) { tokens.push({ t: 'op', v: OPS[ch] }); i++; continue; }
      const name = vars.find(v => src.startsWith(v, i));
      if (name) { tokens.push({ t: 'var', v: name }); i += name.length; continue; }
      throw new Error(`허용되지 않는 문자/변수: "${src.slice(i, i + 6)}"`);
    }
    return tokens;
  }

  function parse(tokens, scope) {
    let pos = 0;
    const peek = () => tokens[pos];
    const missing = new Set();

    function expr() {
      let v = term();
      while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        const op = tokens[pos++].v; const r = term();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }
    function term() {
      let v = unary();
      while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/')) {
        const op = tokens[pos++].v; const r = unary();
        if (op === '/') { if (r === 0) throw new Error('0으로 나눌 수 없습니다'); v = v / r; }
        else v = v * r;
      }
      return v;
    }
    function unary() {
      if (peek() && peek().t === 'op' && (peek().v === '-' || peek().v === '+')) {
        const op = tokens[pos++].v; const v = unary();
        return op === '-' ? -v : v;
      }
      return primary();
    }
    function primary() {
      const tk = tokens[pos++];
      if (!tk) throw new Error('식이 불완전합니다');
      if (tk.t === 'num') return tk.v;
      if (tk.t === 'var') {
        const val = scope[tk.v];
        if (val == null || Number.isNaN(val)) { missing.add(tk.v); return 0; }
        return val;
      }
      if (tk.t === '(') {
        const v = expr();
        if (!peek() || peek().t !== ')') throw new Error('괄호가 닫히지 않았습니다');
        pos++; return v;
      }
      throw new Error('식 구성 오류');
    }

    const v = expr();
    if (pos < tokens.length) throw new Error('식 끝에 해석할 수 없는 항목이 있습니다');
    return { value: v, missing: [...missing] };
  }

  /** 식 계산 → { value, error, missing[] } */
  function evaluate(src, scope) {
    if (!src || !String(src).trim()) return { value: null, error: '산출식이 비어 있습니다', missing: [] };
    try {
      const r = parse(tokenize(String(src)), scope);
      if (r.missing.length) return { value: null, error: null, missing: r.missing };
      return { value: r.value, error: null, missing: [] };
    } catch (e) {
      return { value: null, error: e.message, missing: [] };
    }
  }

  /** 변수 자리에 실제 값을 넣은 표시용 문자열 */
  function substitute(src, scope, fmt) {
    try {
      return tokenize(String(src)).map(tk => {
        if (tk.t === 'num') return fmt(tk.v);
        if (tk.t === 'var') return scope[tk.v] == null ? `[${tk.v} 미입력]` : fmt(scope[tk.v]);
        if (tk.t === 'op') return { '*': '×', '/': '÷', '+': '+', '-': '−' }[tk.v];
        return tk.t;
      }).join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');
    } catch (e) { return src; }
  }

  function validate(src) {
    try { tokenize(String(src || '')); parse(tokenize(String(src || '')), {}); return null; }
    catch (e) { return e.message; }
  }

  return { evaluate, substitute, validate };
})();
