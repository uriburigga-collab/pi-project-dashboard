/* 엑셀 다운로드, JSON 백업/복원 파일 처리 */
App.io = (function () {
  const C = App.config, K = App.calc;

  function stamp() { return K.todayStr().replace(/-/g, ''); }

  function download(filename, text, mime) { return App.saveFile(filename, text, mime); }

  function effectText(p) {
    const e = p._eff;
    if (e.state === 'ok') return e.amount;
    if (e.state === 'noEffect') return 0;
    return null;
  }
  function effectNote(p) {
    const e = p._eff;
    return { ok: '정상 산출', noEffect: '효과 없음(개선수치≤0)', missing: '산출불가(미입력: ' + (e.missing || []).join(', ') + ')', error: '산출식 오류: ' + e.error }[e.state];
  }

  function exportExcel(list, scopeLabel) {
    if (typeof XLSX === 'undefined') { App.ui.alert('엑셀 라이브러리를 불러오지 못했습니다.'); return; }
    const rows = list.map(p => ({
      '프로젝트 ID': p.id, '데이터 구분': p.isSample ? '샘플' : '실제', '프로젝트명': p.name, '담당팀': p.team,
      '프로젝트 유형': p.type, '담당자': p.owner, '시작일': p.startDate, '완료 예정일': p.endDate,
      'KPI 항목': p.kpiName, 'KPI 단위': p.kpiUnit, 'KPI 유형': p.kpiDirection,
      '개선 전 기준값': p.baseline, 'KPI 목표': p.target, 'KPI 실적': p.actual,
      'KPI 개선수치': p._imp, 'KPI 달성률(%)': p._rate,
      '프로젝트 진행률(%)': p.progress, '입력 상태': p.status, '표시 상태': p._status + (p._autoDelay ? '(자동)' : ''),
      '산출식 유형': (C.FORMULAS[p.formulaType] || {}).name, '산출식': p._eff.expr,
      '단위당 효과금액(원)': p.unitValue, '연간 적용 수량': p.annualQty, '변수1': p.p1, '변수2': p.p2, '변수3': p.p3,
      '발생효과금액(원)': effectText(p), '산출 결과': effectNote(p),
      '산출 기간': p.effectPeriod, '산출 기간 설명': p.periodNote,
      '주요 추진내용': p.activities, '비고': p.remarks
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = Object.keys(rows[0] || { a: 1 }).map(k => ({ wch: Math.min(40, Math.max(10, k.length * 2 + 2)) }));
    // 금액 열 천단위 서식
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
    const headers = Object.keys(rows[0] || {});
    ['단위당 효과금액(원)', '발생효과금액(원)'].forEach(h => {
      const c = headers.indexOf(h); if (c < 0) return;
      for (let r = 1; r <= range.e.r; r++) { const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell && cell.t === 'n') cell.z = '#,##0'; }
    });

    const sumRows = C.TYPES.map(t => {
      const s = K.summarize(list.filter(p => p.type === t));
      return { '프로젝트 유형': t, '건수': s.count, '완료': s.done, '진행 중': s.active, '지연': s.delayed,
        '평균 진행률(%)': round1(s.avgProgress), '평균 KPI 달성률(%)': s.avgRate == null ? null : round1(s.avgRate),
        '목표 달성 건수': s.achievedCount, '발생효과금액 합계(원)': s.totalEffect };
    });
    const tot = K.summarize(list);
    sumRows.push({ '프로젝트 유형': '합계', '건수': tot.count, '완료': tot.done, '진행 중': tot.active, '지연': tot.delayed,
      '평균 진행률(%)': round1(tot.avgProgress), '평균 KPI 달성률(%)': tot.avgRate == null ? null : round1(tot.avgRate),
      '목표 달성 건수': tot.achievedCount, '발생효과금액 합계(원)': tot.totalEffect });
    const ws2 = XLSX.utils.json_to_sheet(sumRows);
    ws2['!cols'] = Object.keys(sumRows[0]).map(() => ({ wch: 18 }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '프로젝트 목록');
    XLSX.utils.book_append_sheet(wb, ws2, '유형별 요약');
    return App.saveWorkbook(wb, `성과개선_프로젝트_${scopeLabel}_${stamp()}.xlsx`);
  }
  const round1 = v => Math.round(v * 10) / 10;

  function backup() {
    download(`성과개선_백업_${stamp()}.json`, App.store.backupJSON(), 'application/json');
  }

  function restoreFromFile(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const canReplace = App.perm ? App.perm.admin : true;
        const btns = [{ label: '취소', value: null }];
        if (canReplace) btns.push({ label: '전체 교체', value: 'replace', danger: true });
        btns.push({ label: '병합', value: 'merge', primary: true });
        const mode = await App.ui.choose('백업 파일을 어떻게 적용할까요?\n\n· 병합: 기존 데이터는 유지하고, 같은 ID는 파일 내용으로 덮어씁니다.\n· 전체 교체: 기존 데이터를 모두 지우고 파일 내용으로 바꿉니다.', btns, 'JSON 백업 복원');
        if (!mode) return;
        if (mode === 'replace' && !await App.ui.confirm(`현재 데이터 ${App.store.all().length}건을 모두 지우고 백업 파일로 바꿉니다. 되돌릴 수 없습니다.`, { ok: '전체 교체', danger: true })) return;
        const n = await App.store.restoreJSON(reader.result, mode);
        App.toast(`${n}건을 ${mode === 'merge' ? '병합' : '복원'}했습니다.`);
      } catch (e) {
        App.ui.alert('복원하지 못했습니다.\n\n' + (e.message || e), '복원 실패');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  return { exportExcel, backup, restoreFromFile };
})();
