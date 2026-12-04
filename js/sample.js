/*
 * 샘플 데이터 100건 생성 (시드 고정 → 매번 같은 구성, 날짜는 오늘 기준 상대값)
 * 모든 샘플은 isSample: true 로 실제 데이터와 구분된다.
 */
App.sample = (function () {
  function rng(seed) { // mulberry32
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const LINES = ['냉연 1라인', '냉연 2라인', '도금 1라인', '압연 2공장', '조립 A라인', '가공 B동', '포장라인', '열처리로 3호기', '용접 셀', '정정라인', '유틸리티동', '물류센터'];
  const OWNERS = ['김민수', '이서연', '박지훈', '최유진', '정다은', '강도윤', '조은비', '윤성호', '장예린', '임재현', '한지우', '송태경'];

  /* 유형별 KPI 템플릿: [KPI명, 단위, 방향, 기준값 범위, 소수자리, 산출식, 단가 범위, 수량 범위, 이름, 팀, 추진내용, (사용자정의식)] */
  const KPIS = {
    '생산성 향상': [
      ['시간당 생산량', 'EA/h', '증가형', [80, 220], 0, 'productivity', [500, 2000], [4000, 6000], '{line} 시간당 생산량 향상', '공정기술팀', '병목공정 분석 및 라인밸런싱, 공정 간 대기시간 축소'],
      ['사이클타임', '초', '감소형', [40, 120], 1, 'default', [5, 20], [300000, 1200000], '{line} 사이클타임 단축', '생산1팀', '작업동작 분석(MOST), 지그 개선 및 자동 투입장치 설치'],
      ['인당 생산성', '톤/인·일', '증가형', [8, 20], 1, 'productivity', [200000, 400000], [250, 300], '{line} 인당 생산성 향상', '생산2팀', '다공정 담당제 도입 및 작업표준서 재정립']
    ],
    '품질 개선': [
      ['불량률', '%', '감소형', [1.5, 6], 2, 'defect', [5000, 30000], [200000, 1000000], '{line} 불량률 저감', '품질보증팀', '불량 유형 파레토 분석, 원인별 대책 수립 및 검사기준 강화'],
      ['고객 클레임', '건/년', '감소형', [20, 60], 0, 'default', [1000000, 5000000], [1, 1], '{line} 고객 클레임 감소', '품질보증팀', '클레임 재발방지 8D 운영 및 출하검사 체크리스트 개선'],
      ['재작업 시간', '시간/월', '감소형', [80, 300], 0, 'custom', [35000, 50000], [1, 1], '{line} 재작업 시간 단축', '생산1팀', '초품 검사 강화 및 공정 내 품질 확인 포인트 추가', '개선수치 × 12 × 단가']
    ],
    '원가 절감': [
      ['제품 단위당 원가', '원/개', '감소형', [1500, 12000], 0, 'cost', [0, 0], [50000, 400000], '{line} 제품 단위원가 절감', '원가기획팀', 'VE 활동 및 부자재 사양 최적화, 공급사 단가 재협상'],
      ['원재료 투입 단가', '원/kg', '감소형', [800, 3000], 0, 'cost', [0, 0], [100000, 500000], '{line} 원재료 투입단가 절감', '원가기획팀', '대체 원료 검증 및 수율 개선으로 투입량 절감'],
      ['소모품 사용 비용', '원/톤', '감소형', [3000, 9000], 0, 'cost', [0, 0], [20000, 80000], '{line} 소모품 비용 절감', '생산2팀', '소모품 수명관리 체계 구축 및 재생 사용']
    ],
    '에너지 절감': [
      ['월 전력 사용량', 'MWh/월', '감소형', [300, 1500], 0, 'energy', [120000, 160000], [12, 12], '{line} 전력 사용량 절감', '에너지환경팀', '고효율 모터·인버터 교체, 비가동 시간 대기전력 차단'],
      ['LNG 사용량', '천㎥/월', '감소형', [50, 300], 1, 'energy', [600000, 900000], [12, 12], '{line} LNG 사용량 절감', '에너지환경팀', '버너 공연비 최적화 및 폐열 회수 설비 적용'],
      ['스팀 사용량', '톤/월', '감소형', [400, 2000], 0, 'energy', [25000, 40000], [12, 12], '{line} 스팀 사용량 절감', '설비기술팀', '스팀트랩 점검 및 배관 보온 보강']
    ],
    '설비 효율 개선': [
      ['설비종합효율(OEE)', '%', '증가형', [55, 75], 1, 'default', [2000000, 8000000], [1, 1], '{line} 설비종합효율 향상', '설비기술팀', '6대 로스 분석, 순간정지 원인 제거 및 셋업시간 단축'],
      ['설비 고장시간', '시간/월', '감소형', [20, 80], 1, 'custom', [300000, 1000000], [1, 1], '{line} 설비 고장시간 감소', '설비기술팀', '예지보전 센서 설치 및 PM 주기 재설정', '개선수치 × 12 × 단가'],
      ['평균고장간격(MTBF)', '시간', '증가형', [100, 400], 0, 'default', [50000, 200000], [1, 1], '{line} MTBF 향상', '설비기술팀', '고장 이력 분석 기반 취약부품 개선']
    ],
    '안전 및 환경 개선': [
      ['폐기물 발생량', '톤/월', '감소형', [30, 200], 1, 'default', [150000, 300000], [12, 12], '{line} 폐기물 발생량 감축', '안전환경팀', '분리배출 체계 개선 및 스크랩 재활용 확대'],
      ['산업재해 건수', '건/년', '감소형', [3, 12], 0, 'default', [10000000, 30000000], [1, 1], '{line} 산업재해 예방', '안전환경팀', '위험성평가 재실시, 끼임 방지 인터록 설치'],
      ['용수 사용량', '톤/월', '감소형', [2000, 10000], 0, 'default', [1000, 2000], [12, 12], '{line} 용수 사용량 절감', '안전환경팀', '냉각수 재순환 및 누수 개소 정비']
    ],
    '기타': [
      ['업무처리 리드타임', '일', '감소형', [5, 20], 1, 'default', [200000, 1000000], [50, 300], '{line} 업무처리 리드타임 단축', '경영혁신팀', '결재·보고 프로세스 간소화 및 RPA 적용'],
      ['재고 회전일수', '일', '감소형', [30, 90], 0, 'default', [500000, 2000000], [1, 1], '{line} 재고 회전일수 단축', '물류팀', '안전재고 기준 재설정 및 FIFO 관리 강화']
    ]
  };
  const COUNTS = { '생산성 향상': 18, '품질 개선': 17, '원가 절감': 17, '에너지 절감': 14, '설비 효율 개선': 14, '안전 및 환경 개선': 12, '기타': 8 };

  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  function generate() {
    const r = rng(20261203);
    const between = (a, b) => a + (b - a) * r();
    const int = (a, b) => Math.floor(between(a, b + 1));
    const pick = arr => arr[Math.floor(r() * arr.length)];
    const roundTo = (v, d) => { const m = Math.pow(10, d); return Math.round(v * m) / m; };
    const roundNice = v => { if (v <= 0) return 0; const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / mag) * mag; };

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const now = new Date().toISOString();
    const list = [];
    let seq = 1;

    App.config.TYPES.forEach(type => {
      for (let k = 0; k < COUNTS[type]; k++) {
        const tpl = KPIS[type][k % KPIS[type].length];
        const [kpiName, unit, dir, bRange, dec, fType, uRange, qRange, nameTpl, team, act, custom] = tpl;

        const baseline = roundTo(between(bRange[0], bRange[1]), dec);
        const gain = between(0.08, 0.3);
        let target = dir === '증가형' ? baseline * (1 + gain) : baseline * (1 - gain);
        target = roundTo(target, dec);
        if (target === baseline) target = dir === '증가형' ? baseline + Math.pow(10, -dec) : baseline - Math.pow(10, -dec);

        // 일정·상태
        let start, end, status, progress;
        const roll = r();
        if (roll < 0.07) {
          start = addDays(today, int(10, 70)); end = addDays(start, int(150, 300));
          status = '계획'; progress = 0;
        } else {
          start = addDays(today, -int(40, 430)); end = addDays(start, int(120, 360));
          const elapsed = Math.min(1, (today - start) / (end - start));
          if (end < today) {
            const s = r();
            if (s < 0.78) { status = '완료'; progress = 100; }
            else if (s < 0.9) { status = '진행 중'; progress = int(82, 96); }  // → 자동 지연 표시
            else { status = '지연'; progress = int(55, 88); }
          } else {
            const s = r();
            if (s < 0.07) { status = '보류'; progress = int(15, 45); }
            else if (s < 0.12) { status = '지연'; progress = Math.max(5, Math.round(elapsed * 100) - int(20, 35)); }
            else { status = '진행 중'; progress = Math.min(95, Math.max(5, Math.round(elapsed * 100 + between(-12, 10)))); }
          }
        }

        // 실적
        let actual = null;
        if (status !== '계획') {
          let ratio;
          if (status === '완료') ratio = between(0.55, 1.35);
          else if (status === '보류') ratio = between(0.05, 0.4);
          else ratio = (progress / 100) * between(0.6, 1.3);
          actual = roundTo(baseline + (target - baseline) * ratio, dec);
        }

        const unitValue = uRange[1] === 0 ? null : roundNice(between(uRange[0], uRange[1]));
        const annualQty = qRange[0] === qRange[1] ? qRange[0] : roundNice(between(qRange[0], qRange[1]));

        list.push({
          id: 'PRJ-' + String(seq).padStart(3, '0'),
          name: nameTpl.replace('{line}', pick(LINES)),
          team, type, owner: pick(OWNERS),
          startDate: ymd(start), endDate: ymd(end),
          kpiName, kpiUnit: unit, kpiDirection: dir,
          baseline, target, actual,
          unitValue, annualQty,
          formulaType: fType, customFormula: custom || '',
          p1: null, p2: null, p3: null,
          effectPeriod: '연간 환산',
          periodNote: status === '완료' ? '완료 후 12개월 기준' : '현재 실적 기준 연간 환산',
          progress, status,
          activities: act, remarks: '',
          isSample: true, createdAt: now, updatedAt: now
        });
        seq++;
      }
    });

    // 검증용 특이 케이스 주입: 개선수치 ≤ 0, KPI 미입력, 단가 미입력
    const active = list.filter(p => p.status === '진행 중' || p.status === '완료');
    [3, 21, 47].forEach(i => {
      const p = active[i % active.length];
      const step = Math.abs(p.target - p.baseline) * 0.1 || 1;
      const dec = String(p.baseline).split('.')[1] ? String(p.baseline).split('.')[1].length : 0;
      p.actual = Number((p.kpiDirection === '증가형' ? p.baseline - step : p.baseline + step).toFixed(dec));
      p.remarks = '실적 악화 — 원인 분석 중';
    });
    [9, 33].forEach(i => { const p = active[i % active.length]; p.actual = null; p.remarks = 'KPI 실적 측정 대기'; });
    const withUnit = active.filter(p => p.unitValue != null);
    [5].forEach(i => { const p = withUnit[i % withUnit.length]; p.unitValue = null; p.remarks = '단가 산정 협의 중'; });

    return list;
  }

  /** 실제 데이터와 ID가 겹치면 샘플 ID를 실제 데이터 최대 번호 다음부터 다시 매긴다 */
  function generateAvoiding(realIds) {
    const list = generate();
    const taken = new Set(realIds || []);
    if (!list.some(p => taken.has(p.id))) return list;
    let n = (realIds || []).reduce((m, id) => { const k = parseInt(String(id).replace(/\D/g, ''), 10); return isNaN(k) ? m : Math.max(m, k); }, 0);
    list.forEach(p => {
      do { n++; p.id = 'PRJ-' + String(n).padStart(3, '0'); } while (taken.has(p.id));
    });
    return list;
  }

  return { generate, generateAvoiding };
})();
