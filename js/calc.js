/* KPI·효과금액·상태 계산 (저장하지 않고 항상 재계산) */
App.calc = (function () {
  const C = App.config;

  const num = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) ? null : Number(v);

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** ① KPI 개선수치 */
  function improvement(p) {
    const b = num(p.baseline), a = num(p.actual);
    if (b == null || a == null) return null;
    return round(p.kpiDirection === '감소형' ? b - a : a - b, 6);
  }

  /** ② KPI 목표 달성률(%) — 100% 초과값도 그대로 */
  function achievement(p) {
    const b = num(p.baseline), a = num(p.actual), t = num(p.target);
    if (b == null || a == null || t == null) return null;
    const denom = p.kpiDirection === '감소형' ? b - t : t - b;
    if (denom === 0) return null;
    const nume = p.kpiDirection === '감소형' ? b - a : a - b;
    return round(nume / denom * 100, 1);
  }

  /** 산출식 문자열(템플릿 or 사용자 정의) */
  function formulaExpr(p) {
    if (p.formulaType === 'custom') return p.customFormula || '';
    return (C.FORMULAS[p.formulaType] || C.FORMULAS.default).expr;
  }

  function scopeOf(p, imp) {
    return {
      '개선수치': imp, '기준값': num(p.baseline), '목표': num(p.target), '실적': num(p.actual),
      '단가': num(p.unitValue), '수량': num(p.annualQty),
      '변수1': num(p.p1), '변수2': num(p.p2), '변수3': num(p.p3)
    };
  }

  /**
   * ③ 발생효과금액
   * state: ok | noEffect(개선수치≤0) | missing(입력값 부족) | error(산출식 오류)
   */
  function effect(p) {
    const imp = improvement(p);
    const expr = formulaExpr(p);
    const scope = scopeOf(p, imp);
    if (imp == null) return { amount: null, state: 'missing', expr, scope, missing: ['개선수치(기준값/실적)'] };
    const r = App.formula.evaluate(expr, scope);
    if (r.error) return { amount: null, state: 'error', expr, scope, error: r.error };
    if (r.missing.length) return { amount: null, state: 'missing', expr, scope, missing: r.missing };
    if (imp <= 0) return { amount: 0, state: 'noEffect', expr, scope, raw: r.value };
    return { amount: Math.round(r.value), state: 'ok', expr, scope };
  }

  /** 완료 예정일 경과 + 미완료 → 자동 지연 */
  function displayStatus(p, today) {
    today = today || todayStr();
    if (p.status !== '완료' && p.status !== '보류' && p.endDate && p.endDate < today) {
      return { status: '지연', auto: p.status !== '지연' };
    }
    return { status: p.status, auto: false };
  }

  /** 화면용 확장 객체 */
  function enrich(p, today) {
    const imp = improvement(p);
    const rate = achievement(p);
    const eff = effect(p);
    const ds = displayStatus(p, today);
    return Object.assign({}, p, {
      _imp: imp, _rate: rate, _eff: eff, _amount: eff.amount,
      _status: ds.status, _autoDelay: ds.auto,
      _under: rate != null && rate < 100
    });
  }

  function round(v, d) { const m = Math.pow(10, d); return Math.round(v * m) / m; }

  /* ---------- 포맷 ---------- */
  function won(v) { return v == null ? '-' : Math.round(v).toLocaleString('ko-KR') + '원'; }
  function fmtNum(v, d) {
    if (v == null) return '-';
    return Number(v).toLocaleString('ko-KR', { maximumFractionDigits: d == null ? 2 : d });
  }
  /** 억/만 단위 보조 표기 */
  function wonShort(v) {
    if (v == null) return '-';
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e8) return s + (a / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '억원';
    if (a >= 1e4) return s + Math.round(a / 1e4).toLocaleString('ko-KR') + '만원';
    return s + Math.round(a).toLocaleString('ko-KR') + '원';
  }
  function pct(v, d) { return v == null ? '-' : fmtNum(v, d == null ? 1 : d) + '%'; }

  /* ---------- 집계 ---------- */
  function summarize(list) {
    const n = list.length;
    const by = s => list.filter(p => p._status === s).length;
    const rated = list.filter(p => p._rate != null);
    const achieved = rated.filter(p => p._rate >= 100).length;
    const amounts = list.filter(p => p._amount != null);
    const total = amounts.reduce((s, p) => s + p._amount, 0);
    return {
      count: n,
      planned: by('계획'), active: by('진행 중'), done: by('완료'), delayed: by('지연'), hold: by('보류'),
      autoDelayed: list.filter(p => p._autoDelay).length,
      avgProgress: n ? list.reduce((s, p) => s + (num(p.progress) || 0), 0) / n : 0,
      avgRate: rated.length ? rated.reduce((s, p) => s + p._rate, 0) / rated.length : null,
      ratedCount: rated.length, achievedCount: achieved,
      achievedPct: rated.length ? achieved / rated.length * 100 : null,
      totalEffect: total,
      avgEffect: amounts.length ? total / amounts.length : 0,
      effectCount: amounts.length,
      noEffect: list.filter(p => p._eff.state === 'noEffect').length,
      missingEffect: list.filter(p => p._eff.state === 'missing' || p._eff.state === 'error').length
    };
  }

  /**
   * 월별 효과금액: 각 프로젝트 효과금액을 시작월~min(완료예정월, 이번 달)에 균등 배분 후 누적.
   * (월별 실적 입력이 없으므로 추정치임을 화면에 명시)
   */
  function monthlySeries(list) {
    const tm = todayStr().slice(0, 7);
    const buckets = {};
    let minM = null;
    list.forEach(p => {
      if (!p._amount || !p.startDate) return;
      const s = p.startDate.slice(0, 7);
      let e = (p.endDate || tm).slice(0, 7);
      if (e > tm) e = tm;
      if (s > e) return;
      const months = monthRange(s, e);
      const share = p._amount / months.length;
      months.forEach(m => { buckets[m] = (buckets[m] || 0) + share; });
      if (!minM || s < minM) minM = s;
    });
    if (!minM) return { labels: [], monthly: [], cumulative: [] };
    let labels = monthRange(minM, tm);
    if (labels.length > 24) labels = labels.slice(-24);
    let acc = Object.keys(buckets).filter(m => m < labels[0]).reduce((s, m) => s + buckets[m], 0);
    const monthly = [], cumulative = [];
    labels.forEach(m => { const v = buckets[m] || 0; acc += v; monthly.push(v); cumulative.push(acc); });
    return { labels, monthly, cumulative };
  }

  function monthRange(s, e) {
    const out = [];
    let [y, m] = s.split('-').map(Number);
    const [ey, em] = e.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      out.push(`${y}-${String(m).padStart(2, '0')}`);
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }

  return { num, todayStr, improvement, achievement, effect, formulaExpr, displayStatus, enrich,
           won, wonShort, fmtNum, pct, summarize, monthlySeries };
})();
