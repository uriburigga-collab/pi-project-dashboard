/* [상단] 종합 현황: KPI 카드 + 차트 4종 */
App.dashboard = (function () {
  const C = App.config, K = App.calc;
  const charts = {};
  const M = 1e6;

  function card(label, value, unit, sub, accent, money) {
    return `<div class="kpi-card ${money ? 'is-money' : ''}" style="--accent:${accent}">
      <div class="kpi-label">${label}</div>
      <div class="kpi-value">${value}${unit ? `<span class="unit">${unit}</span>` : ''}</div>
      <div class="kpi-sub">${sub || '&nbsp;'}</div></div>`;
  }

  function renderCards(s) {
    const n = v => Math.round(v).toLocaleString('ko-KR');
    const rateColor = s.avgRate == null ? '#94a3b8' : s.avgRate >= 100 ? '#16a34a' : s.avgRate >= 80 ? '#ea8a0c' : '#dc2626';
    const progColor = s.avgProgress >= 80 ? '#16a34a' : s.avgProgress >= 50 ? '#ea8a0c' : '#dc2626';
    document.getElementById('kpiCards').innerHTML = [
      card('전체 프로젝트', n(s.count), '건', `계획 ${s.planned} · 보류 ${s.hold}`, '#1b2a4a'),
      card('진행 중', n(s.active), '건', `전체의 ${K.pct(s.count ? s.active / s.count * 100 : 0, 0)}`, '#2563eb'),
      card('완료', n(s.done), '건', `완료율 ${K.pct(s.count ? s.done / s.count * 100 : 0, 0)}`, '#16a34a'),
      card('지연', n(s.delayed), '건', `자동 지연 판정 ${s.autoDelayed}건 포함`, '#dc2626'),
      card('전체 평균 진행률', K.fmtNum(s.avgProgress, 1), '%', C.progressLabel(s.avgProgress), progColor),
      card('KPI 목표 달성률', s.avgRate == null ? '-' : K.fmtNum(s.avgRate, 1), s.avgRate == null ? '' : '%',
        `평균 달성률 · 목표 달성 ${s.achievedCount}/${s.ratedCount}건 (${K.pct(s.achievedPct, 0)})`, rateColor),
      card('누적 발생효과금액', n(s.totalEffect), '원', `${K.wonShort(s.totalEffect)} · 연간 환산 기준 합계`, '#1b2a4a', true),
      card('프로젝트별 평균 효과금액', n(s.avgEffect), '원', `${K.wonShort(s.avgEffect)} · 산출 ${s.effectCount}건 기준 (효과 없음 ${s.noEffect}건 포함)`, '#2563eb', true)
    ].join('');
    document.getElementById('overviewNote').textContent =
      `기준일 ${K.todayStr()} · 효과금액 산출불가(미입력/식 오류) ${s.missingEffect}건은 합계에서 제외`;
  }

  function upsert(key, canvasId, config) {
    if (charts[key]) {
      charts[key].data = config.data;
      if (config.options) charts[key].options = config.options;
      charts[key].update('none');
    } else {
      charts[key] = new Chart(document.getElementById(canvasId), config);
    }
  }

  function render(list) {
    const s = K.summarize(list);
    renderCards(s);
    if (typeof Chart === 'undefined') return;

    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = '#475569';

    // 1) 진행률 게이지 (반원 도넛)
    const prog = Math.round(s.avgProgress * 10) / 10;
    const gColor = prog >= 80 ? '#16a34a' : prog >= 50 ? '#ea8a0c' : '#dc2626';
    document.getElementById('gaugeValue').textContent = K.fmtNum(prog, 1) + '%';
    upsert('gauge', 'chartGauge', {
      type: 'doughnut',
      data: { labels: ['진행', '잔여'], datasets: [{ data: [prog, 100 - prog], backgroundColor: [gColor, '#e7ebf1'], borderWidth: 0 }] },
      options: { rotation: -90, circumference: 180, cutout: '74%', maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } } }
    });

    // 2) 유형별 KPI 목표 대비 실적 (평균 달성률)
    const byType = C.TYPES.map(t => K.summarize(list.filter(p => p.type === t)));
    const rates = byType.map(x => x.avgRate == null ? null : Math.round(x.avgRate * 10) / 10);
    upsert('kpi', 'chartKpi', {
      type: 'bar',
      data: {
        labels: C.TYPES,
        datasets: [
          { type: 'line', label: '목표(100%)', data: C.TYPES.map(() => 100), borderColor: '#dc2626', borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, order: 0 },
          { label: '평균 달성률', data: rates, order: 1, borderRadius: 4,
            backgroundColor: rates.map(r => r == null ? '#cbd5e1' : r >= 100 ? '#16a34a' : r >= 80 ? '#2563eb' : '#ea8a0c') }
        ]
      },
      options: { maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } }, x: { ticks: { autoSkip: false, maxRotation: 40, minRotation: 0, font: { size: 11 } } } },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } },
          tooltip: { callbacks: { label: c => c.dataset.type === 'line' ? '목표 100%' : `평균 달성률 ${K.pct(c.raw)} (목표 달성 ${byType[c.dataIndex].achievedCount}/${byType[c.dataIndex].ratedCount}건)` } } } }
    });

    // 3) 월별 누적 효과금액
    const ms = K.monthlySeries(list);
    upsert('monthly', 'chartMonthly', {
      type: 'bar',
      data: {
        labels: ms.labels.map(m => m.slice(2).replace('-', '.')),
        datasets: [
          { type: 'line', label: '누적 효과금액', data: ms.cumulative.map(v => v / M), borderColor: '#1b2a4a', backgroundColor: 'rgba(27,42,74,.08)', fill: true, tension: .25, pointRadius: 2, yAxisID: 'y' },
          { label: '월 효과금액', data: ms.monthly.map(v => v / M), backgroundColor: '#93b4f5', borderRadius: 3, yAxisID: 'y1' }
        ]
      },
      options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        scales: {
          y: { position: 'left', beginAtZero: true, title: { display: true, text: '누적' }, ticks: { callback: v => v.toLocaleString('ko-KR') } },
          y1: { position: 'right', beginAtZero: true, grid: { display: false }, title: { display: true, text: '월' }, ticks: { callback: v => v.toLocaleString('ko-KR') } }
        },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } },
          tooltip: { callbacks: { label: c => `${c.dataset.label}: ${K.won(c.raw * M)}`, footer: () => '※ 효과금액을 추진기간에 균등 배분한 추정치' } } } }
    });

    // 4) 상태별 도넛
    const stCounts = C.STATUSES.map(st => list.filter(p => p._status === st).length);
    upsert('status', 'chartStatus', {
      type: 'doughnut',
      data: { labels: C.STATUSES, datasets: [{ data: stCounts, backgroundColor: C.STATUSES.map(st => C.STATUS_COLORS[st]), borderWidth: 2, borderColor: '#fff' }] },
      options: { maintainAspectRatio: false, cutout: '58%',
        plugins: { legend: { position: 'right', labels: { boxWidth: 12, generateLabels: ch => ch.data.labels.map((l, i) => ({
            text: `${l}  ${stCounts[i]}건 (${s.count ? Math.round(stCounts[i] / s.count * 100) : 0}%)`, fillStyle: ch.data.datasets[0].backgroundColor[i], strokeStyle: '#fff', index: i })) } },
          tooltip: { callbacks: { label: c => `${c.label}: ${c.raw}건` } } },
        onClick: (e, els) => { if (els.length) App.filterBy({ status: C.STATUSES[els[0].index] }); } }
    });
  }

  return { render };
})();
