/* [중단] 유형별 분류 및 성과 분석 */
App.typeAnalysis = (function () {
  const C = App.config, K = App.calc;
  let chart = null;

  function render(list) {
    const active = App.state.filters.type;
    const stats = C.TYPES.map(t => ({ type: t, s: K.summarize(list.filter(p => p.type === t)) }));

    document.getElementById('typeCards').innerHTML = stats.map(({ type, s }, i) => `
      <button class="type-card ${active === type ? 'active' : ''}" data-type="${type}" style="border-top:3px solid ${C.TYPE_COLORS[i]}">
        <div class="t-name"><span>${type}</span><span class="t-count">${s.count}<small>건</small></span></div>
        <div class="pbar-cell" style="margin-top:6px" title="평균 진행률"><div class="pbar" style="flex:1"><i class="${C.progressClass(s.avgProgress)}" style="width:${s.avgProgress}%"></i></div><span>${K.fmtNum(s.avgProgress, 0)}%</span></div>
        <dl>
          <dt>KPI 달성률</dt><dd class="${C.rateClass(s.avgRate)}">${K.pct(s.avgRate)}</dd>
          <dt>목표 달성</dt><dd>${s.achievedCount}/${s.ratedCount}건</dd>
          <dt>완료</dt><dd>${s.done}건</dd>
          <dt>진행 중</dt><dd>${s.active}건</dd>
          <dt>지연</dt><dd class="${s.delayed ? 'rate-bad' : ''}">${s.delayed}건</dd>
        </dl>
        <div class="t-money" title="${K.won(s.totalEffect)}">${K.wonShort(s.totalEffect)}</div>
      </button>`).join('');

    if (typeof Chart === 'undefined') return;
    const data = {
      labels: C.TYPES,
      datasets: [{ label: '발생효과금액', data: stats.map(x => x.s.totalEffect / 1e6), backgroundColor: C.TYPES.map((t, i) => active && active !== t ? '#d7dde8' : C.TYPE_COLORS[i]), borderRadius: 4 }]
    };
    const options = {
      indexAxis: 'y', maintainAspectRatio: false,
      scales: { x: { beginAtZero: true, ticks: { callback: v => v.toLocaleString('ko-KR') } } },
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: c => `${K.won(c.raw * 1e6)} · ${stats[c.dataIndex].s.count}건 · 건당 평균 ${K.wonShort(stats[c.dataIndex].s.avgEffect)}` } } },
      onClick: (e, els) => { if (els.length) toggle(C.TYPES[els[0].index]); }
    };
    if (chart) { chart.data = data; chart.options = options; chart.update('none'); }
    else chart = new Chart(document.getElementById('chartTypeEffect'), { type: 'bar', data, options });
  }

  function toggle(type) {
    App.filterBy({ type: App.state.filters.type === type ? '' : type });
  }

  function init() {
    document.getElementById('typeCards').addEventListener('click', e => {
      const b = e.target.closest('[data-type]'); if (b) toggle(b.dataset.type);
    });
  }

  return { init, render };
})();
