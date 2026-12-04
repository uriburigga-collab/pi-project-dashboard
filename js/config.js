/* 공통 설정: 유형·상태·산출식 템플릿·색상 기준 */
window.App = window.App || {};

App.config = {
  STORAGE_KEY: 'pi-projects-v1',
  SCHEMA_VERSION: 1,
  PAGE_SIZE: 20,

  TYPES: ['생산성 향상', '품질 개선', '원가 절감', '에너지 절감', '설비 효율 개선', '안전 및 환경 개선', '기타'],
  STATUSES: ['계획', '진행 중', '완료', '지연', '보류'],
  DIRECTIONS: ['증가형', '감소형'],
  PERIODS: ['연간 환산', '실적 기간'],

  /* 진행률 색상 구간 */
  progressClass(p) {
    if (p == null) return 'c-red';
    if (p >= 80) return 'c-green';
    if (p >= 50) return 'c-orange';
    return 'c-red';
  },
  progressLabel(p) {
    if (p >= 80) return '정상 진행';
    if (p >= 50) return '중간 진행';
    return '초기 진행';
  },
  /* 달성률 색상: 100% 이상 정상, 50~99 주의, 50 미만 위험 */
  rateClass(r) {
    if (r == null) return '';
    if (r >= 100) return 'rate-ok';
    if (r >= 50) return 'rate-warn';
    return 'rate-bad';
  },

  /*
   * 효과금액 산출식 템플릿.
   * 사용 가능한 변수: 개선수치, 기준값, 목표, 실적, 단가, 수량, 변수1, 변수2, 변수3
   * labels: 폼에서 '단가'·'수량'·'변수n' 입력칸에 표시할 의미
   */
  FORMULAS: {
    default: {
      name: '기본식',
      expr: '개선수치 × 단가 × 수량',
      desc: 'KPI 개선수치 × 단위당 효과금액 × 연간 적용 수량',
      labels: { 단가: '단위당 효과금액(원)', 수량: '연간 적용 수량' }
    },
    cost: {
      name: '원가 절감',
      expr: '개선수치 × 수량',
      desc: '절감 단가(=KPI 개선수치, 원/개) × 연간 생산량',
      labels: { 수량: '연간 생산량' }
    },
    energy: {
      name: '에너지 절감',
      expr: '개선수치 × 단가 × 수량',
      desc: '에너지 절감량(=KPI 개선수치) × 에너지 단가 × 연간 적용 횟수',
      labels: { 단가: '에너지 단가(원/단위)', 수량: '연간 적용 횟수' }
    },
    productivity: {
      name: '생산성 향상',
      expr: '개선수치 × 단가 × 수량',
      desc: '생산성 개선수치 × 시간당 가치 × 연간 적용 시간',
      labels: { 단가: '시간당 가치(원)', 수량: '연간 적용 시간' }
    },
    defect: {
      name: '불량률 개선',
      expr: '개선수치 ÷ 100 × 수량 × 단가',
      desc: '불량률 개선수치(%p→비율) × 연간 생산량 × 불량 1건당 손실금액',
      labels: { 단가: '불량 1건당 손실금액(원)', 수량: '연간 생산량' }
    },
    custom: {
      name: '사용자 정의',
      expr: '',
      desc: '변수와 + − × ÷ ( ) 를 조합해 직접 입력',
      labels: { 단가: '단가', 수량: '수량' }
    }
  },
  FORMULA_VARS: ['개선수치', '기준값', '목표', '실적', '단가', '수량', '변수1', '변수2', '변수3'],

  /* 차트/유형 색상 (유형 순서와 동일) */
  TYPE_COLORS: ['#2563eb', '#0ea5e9', '#1b2a4a', '#16a34a', '#7c3aed', '#ea8a0c', '#94a3b8'],
  STATUS_COLORS: { '계획': '#94a3b8', '진행 중': '#2563eb', '완료': '#16a34a', '지연': '#dc2626', '보류': '#cbd5e1' }
};
