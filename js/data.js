// 브랜드 정보: 새 브랜드를 추가하려면 아래 형식의 객체를 하나 더 만들면 돼요.
// 모델(물리 계산)은 브랜드와 상관없이 공통이고, 브랜드별로 달라지는 건 장비 구성 이름·소프트웨어 용어·화면 안내예요.
// 주의: 모델명과 화면 용어는 대표적인 예시예요. 버전과 구성에 따라 다르니 실제 매뉴얼로 확인하세요.

export const BRANDS = {
  agilent: {
    id: 'agilent',
    name: 'Agilent',
    hplc: {
      series: '1260 Infinity 계열 (예시)',
      software: 'OpenLab CDS',
      modules: { pump: '쿼터너리 펌프', sampler: '바이알샘플러', oven: '컬럼 항온조', detector: 'DAD / VWD' },
      sequenceTerm: '시퀀스(Sequence)',
      tips: {
        mobile: '용매 병 라벨과 로트를 기록하고, 병 입구 라인에 필터(프릿)가 꽂혀 있는지 확인해요.',
        purge: '기기 화면에서 Purge를 실행하거나, 펌프의 퍼지 밸브를 열고 높은 유량으로 라인을 비워요.',
        column: '메서드를 불러와 기기를 켠 뒤 상태 표시가 Ready(녹색)가 될 때까지 기다려요.',
        detector: '메서드에서 신호 파장과 오븐 온도를 지정하고, 샘플 위치(바이알 번호)를 확인해요.',
        run: '시퀀스 테이블에 블랭크 → 표준 반복 순서로 넣고 실행해요.',
        quant: '검량선 표준은 소프트웨어의 보정(Calibration) 표에 레벨별 농도를 입력하고 시퀀스로 주입해요. 보통 r², 면적, 환산 농도가 자동으로 계산돼요.',
      },
    },
    gc: {
      series: '8890 GC 계열 (예시)',
      software: 'OpenLab CDS',
      modules: { inlet: '주입구(SSL)·ALS', oven: '컬럼 오븐', fid: 'FID', gas: 'EPC 가스 제어' },
      sequenceTerm: '시퀀스(Sequence)',
      tips: {
        gas: '가스는 EPC로 전자 제어돼요. 메서드에서 캐리어 유량·압력을 지정하고, 공급 압력이 부족하면 기기가 알려줘요.',
        column: '컬럼 설치 후 접속부 누출을 확인하고, 주입구 온도와 스플릿 비를 메서드에 입력해요.',
        oven: '오븐 승온 프로그램과 FID 온도·가스 유량을 메서드에 입력해요. 불꽃이 켜지면 Ready가 돼요.',
        sample: '오토샘플러(ALS)의 시린지 용량과 주입량을 메서드에 맞춰요. 용매 세척 횟수도 지정해요.',
        run: '시퀀스에 블랭크 → 표준 반복 순서로 넣어 실행해요.',
        quant: 'GC도 같은 방식으로 레벨별 표준을 시퀀스에 넣어요. 시료는 검량 범위 안에서 환산되는지 결과 표에서 확인해요.',
      },
    },
  },
  shimadzu: {
    id: 'shimadzu',
    name: 'Shimadzu',
    hplc: {
      series: 'LC-20 (Prominence) · Nexera 계열 (예시)',
      software: 'LabSolutions',
      modules: { pump: 'LC-20AD 펌프', sampler: 'SIL 오토샘플러', oven: 'CTO 컬럼오븐', detector: 'SPD UV 검출기' },
      sequenceTerm: '배치 테이블(Batch Table)',
      tips: {
        mobile: '탈기 유닛(DGU 계열)이 있어도 용매는 미리 여과·탈기해 두는 것이 좋아요. 라인 필터 상태도 확인해요.',
        purge: 'LabSolutions에서 Purge 기능을 쓰거나 드레인(퍼지) 밸브를 열어 새 용매로 라인을 바꿔요.',
        column: '메서드를 전송하면 기기 상태가 Ready로 바뀌어요. 실시간 베이스라인이 안정될 때까지 기다려요.',
        detector: '메서드 파일에 파장·오븐 온도·주입량을 지정해요. 샘플 랙 위치도 함께 확인해요.',
        run: '배치 테이블에 블랭크 → 표준 반복 순서로 넣고 배치를 시작해요.',
        quant: '검량선 표준은 소프트웨어의 검량선(Calibration Curve) 설정에 레벨별 농도를 등록하고 배치로 주입해요. 결과 화면에서 직선성(r²)을 확인해요.',
      },
    },
    gc: {
      series: 'GC-2030 (Nexis) 계열 (예시)',
      software: 'LabSolutions',
      modules: { inlet: 'SPL 주입구·AOC', oven: '컬럼 오븐', fid: 'FID', gas: 'AFC 가스 제어' },
      sequenceTerm: '배치 테이블(Batch Table)',
      tips: {
        gas: '가스는 AFC로 제어돼요. 메서드에서 캐리어 유량·압력을 지정하고 공급 압력을 확인해요.',
        column: '컬럼 설치 후 접속부 누출을 확인하고, 주입구(SPL) 온도와 스플릿 비를 메서드 파일에 입력해요.',
        oven: '컬럼 오븐 승온 프로그램과 FID 온도·가스 유량을 입력해요. 점화 후 상태가 Ready로 바뀌어요.',
        sample: '오토샘플러(AOC)의 시린지 용량과 주입량을 메서드에 맞추고 용매 세척 횟수를 지정해요.',
        run: '배치 테이블에 블랭크 → 표준 반복 순서로 넣어 실행해요.',
        quant: 'GC도 레벨별 표준 농도를 등록한 배치로 검량선을 만들고, 시료가 범위 안에서 환산됐는지 확인해요.',
      },
    },
  },
};

export const DEFAULT_BRAND = 'agilent';
