#!/usr/bin/env python3
"""교육과정 LINK — 공식 교육과정 데이터 구축 스크립트 (1단계)

입력(원문, 저장소에 포함하지 않음: source/ 폴더)
  - NCIC 원문 인벤토리 HTML (교육부 고시 제2022-33호 웹 원문, 문단·표 구조 보존)
  - NCIC 별책 PDF (현행 정정본, 2022-33호 / 2024-3호 / 2026-1호)
  - 09 성취기준 자체추출 CSV (비공식, 교차 검증용으로만 사용)
  - 자료목록 Excel (파일별 공식 다운로드 URL)

출력
  - public/data/curriculum.json         검색·추천용 핵심 데이터(성취기준, 핵심 아이디어, 내용 체계)
  - public/data/detail/<subject>.json   교과별 성격·목표, 교수·학습 및 평가 원문 문단
  - data-reports/validation-report.json / .md   검증 결과

원칙
  - 공식 문구는 고치지 않는다(공백 정규화만). 문구 출처는 HTML 웹 원문이며,
    현행 공식 PDF와 공백·기호를 무시하고 대조하여 일치 여부와 쪽 번호를 기록한다.
  - 대조에 실패한 항목은 '검증 필요'로 남기며, 추측으로 채우지 않는다.
"""
import csv, json, os, re, sys, datetime, hashlib
from collections import OrderedDict, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from ncic_html import blocks  # noqa: E402
from pdf_index import PdfIndex, norm  # noqa: E402

SRC = os.path.join(ROOT, 'source')
HTML_DIR = os.path.join(SRC, '07_NCIC_원문인벤토리_HTML(2022.12_구조화원문)')
CSV_DIR = os.path.join(SRC, '09_성취기준_데이터(자체추출_비공식)')
OUT = os.path.join(ROOT, 'public', 'data')
REPORT_DIR = os.path.join(ROOT, 'data-reports')

DATA_VERSION = '2026.11.29-1'

# ---------------------------------------------------------------- 고시(버전) 정보
GOSI = OrderedDict([
    ('2022-33', {'id': '2022-33', 'label': '교육부 고시 제2022-33호', 'date': '2022-12-22',
                 'kind': '최초 고시',
                 'elementaryEffective': '2024.3.1. 초1·2 / 2025.3.1. 초3·4 / 2026.3.1. 초5·6',
                 'noticeUrl': 'https://ncic.re.kr/bbs/ncicnotice/view/845.do'}),
    ('2024-3', {'id': '2024-3', 'label': '국가교육위원회 고시 제2024-3호', 'date': '2024-08-16',
                'kind': '일부 개정',
                'elementaryEffective': '2025.3.1. 초1~4 / 2026.3.1. 초5·6',
                'noticeUrl': 'https://ncic.re.kr/bbs/ncicnotice/view/856.do'}),
    ('2026-1', {'id': '2026-1', 'label': '국가교육위원회 고시 제2026-1호', 'date': '2026-01-21',
                'kind': '일부 개정',
                'elementaryEffective': '2028.3.1. 초1·2',
                'noticeUrl': 'https://ncic.re.kr/bbs/ncicnotice/view/1859.do'}),
])

# 버전 프로필: 사용자가 고르는 '교육과정 버전'. 교과별로 어떤 고시본을 쓰는지 정의.
PROFILES = [
    {'id': 'current', 'label': '현행 적용본 (2026.11. 기준)',
     'description': '2026년 11월 현재 초등학교에 적용되는 고시본입니다. 사회·음악·영어는 2024-3호 반영본, 나머지는 2022-33호입니다.',
     'default': True},
    {'id': 'initial', 'label': '2022-33호 최초 고시본',
     'description': '2022.12.22. 최초 고시본(NCIC 현행 정정 파일 기준)입니다.'},
    {'id': 'future2028', 'label': '2026-1호 반영본 (2028.3.1. 초1·2 시행 예정)',
     'description': '1~2학년 통합교과가 개편(건강한 생활 신설, 즐거운 생활 전면 개편)된 고시본입니다. 2028학년도부터 초1·2에 적용됩니다.'},
]

# ---------------------------------------------------------------- 교과 정의
B = lambda *p: os.path.join(SRC, *p)
SUBJECTS = [
    # id, 이름, 코드 약자, 별책, HTML 폴더, 문서(고시→PDF 경로)
    dict(id='kor', name='국어', abbr='국', book='별책5', html='05_국어', group=None,
         docs={'2022-33': B('05_국어_별책5', '2022.12_최초고시_교육부고시제2022-33호', '[별책5] 국어과 교육과정.pdf')}),
    dict(id='mor', name='도덕', abbr='도', book='별책6', html='06_도덕', group=None,
         docs={'2022-33': B('06_도덕_별책6', '2022.12_최초고시_교육부고시제2022-33호', '[별책6] 도덕과 교육과정.pdf')}),
    dict(id='soc', name='사회', abbr='사', book='별책7', html='07_사회', group=None,
         docs={'2022-33': B('07_사회_별책7', '2022.12_최초고시_교육부고시제2022-33호', '[별책7] 사회과 교육과정.pdf'),
               '2024-3': B('07_사회_별책7', '2024.08_개정_국가교육위원회고시제2024-3호', '(2022개정)초·중등학교교육과정[별책7]사회과_국가교육위원회 고시 제2024-3호(2024.08.16.).pdf')}),
    dict(id='math', name='수학', abbr='수', book='별책8', html='08_수학', group=None,
         docs={'2022-33': B('08_수학_별책8', '2022.12_최초고시_교육부고시제2022-33호', '[별책8] 수학과 교육과정.pdf')}),
    dict(id='sci', name='과학', abbr='과', book='별책9', html='09_과학', group=None,
         docs={'2022-33': B('09_과학_별책9', '2022.12_최초고시_교육부고시제2022-33호', '[별책9] 과학과 교육과정.pdf')}),
    dict(id='prac', name='실과', abbr='실', book='별책10', html='10_실과(기술가정)정보', group=None,
         docs={'2022-33': B('10_실과(기술가정)정보_별책10', '2022.12_최초고시_교육부고시제2022-33호', '[별책10] 실과(기술가정)정보과 교육과정(제2022-33호).pdf')}),
    dict(id='pe', name='체육', abbr='체', book='별책11', html='11_체육', group=None,
         docs={'2022-33': B('11_체육_별책11', '2022.12_최초고시_교육부고시제2022-33호', '[별책11] 체육과 교육과정.pdf')}),
    dict(id='music', name='음악', abbr='음', book='별책12', html='12_음악', group=None,
         docs={'2022-33': B('12_음악_별책12', '2022.12_최초고시_교육부고시제2022-33호', '[별책12] 음악과 교육과정.pdf'),
               '2024-3': B('12_음악_별책12', '2024.08_개정_국가교육위원회고시제2024-3호', '(2022개정) 초·중등학교 교육과정 [별책12] 음악과_ 국가교육위원회 고시 제2024-3호(2024.08.16.).pdf')}),
    dict(id='art', name='미술', abbr='미', book='별책13', html='13_미술', group=None,
         docs={'2022-33': B('13_미술_별책13', '2022.12_최초고시_교육부고시제2022-33호', '[별책13] 미술과 교육과정.pdf')}),
    dict(id='eng', name='영어', abbr='영', book='별책14', html='14_영어', group=None,
         docs={'2022-33': B('14_영어_별책14', '2022.12_최초고시_교육부고시제2022-33호', '[별책14] 영어과 교육과정.pdf'),
               '2024-3': B('14_영어_별책14', '2024.08_개정_국가교육위원회고시제2024-3호', '(2022개정)초·중등학교교육과정[별책14]영어과_국가교육위원회고시제2024-3호(2024.08.16.).pdf')}),
]
INTEG_2022 = B('15_통합교과(바슬즐)_별책15', '2022.12_최초고시_교육부고시제2022-33호', '[별책15] 바른 생활, 슬기로운 생활, 즐거운 생활 교육과정.pdf')
INTEG_2026 = [p for p in [B('15_통합교과(바슬즐)_별책15', '2026.01_개정_국가교육위원회고시제2026-1호', f) for f in
              (os.listdir(B('15_통합교과(바슬즐)_별책15', '2026.01_개정_국가교육위원회고시제2026-1호')) if os.path.isdir(B('15_통합교과(바슬즐)_별책15', '2026.01_개정_국가교육위원회고시제2026-1호')) else [])] if p.endswith('.pdf')]
INTEG_2026 = INTEG_2026[0] if INTEG_2026 else None
SUBJECTS += [
    dict(id='right', name='바른 생활', abbr='바', book='별책15', html='15_통합교과(바슬즐)', group='integrated', htmlPrefix='바른 생활',
         docs={'2022-33': INTEG_2022, '2026-1': INTEG_2026}),
    dict(id='wise', name='슬기로운 생활', abbr='슬', book='별책15', html='15_통합교과(바슬즐)', group='integrated', htmlPrefix='슬기로운 생활',
         docs={'2022-33': INTEG_2022, '2026-1': INTEG_2026}),
    dict(id='joy', name='즐거운 생활', abbr='즐', book='별책15', html='15_통합교과(바슬즐)', group='integrated', htmlPrefix='즐거운 생활',
         docs={'2022-33': INTEG_2022, '2026-1': INTEG_2026}),
    dict(id='health', name='건강한 생활', abbr='건', book='별책15', html=None, group='integrated',
         docs={'2026-1': INTEG_2026}),
]
ABBR2SUBJ = {s['abbr']: s for s in SUBJECTS}
SUBJ = {s['id']: s for s in SUBJECTS}

# 버전 프로필별로 교과가 사용하는 고시본
def profile_gosi(profile, sid):
    docs = SUBJ[sid]['docs']
    if profile == 'initial':
        return '2022-33' if '2022-33' in docs else None
    if profile == 'current':
        if '2024-3' in docs: return '2024-3'
        return '2022-33' if '2022-33' in docs else None
    if profile == 'future2028':
        if '2026-1' in docs: return '2026-1'
        if sid in ('right', 'wise', 'joy', 'health'): return None
        return profile_gosi('current', sid)

CODE_RE = re.compile(r'\[(\d)([가-힣]+)(\d{2})-(\d{2})\]')
LEAD_CODES_RE = re.compile(r'^((?:\[\d[가-힣]+\d{2}-\d{2}\](?:\s*[,~∼]\s*)?)+)')
BAND = {'2': '1-2', '4': '3-4', '6': '5-6'}
CAT_NORMAL = {'지식이해': '지식·이해', '과정기능': '과정·기능', '가치태도': '가치·태도'}


def ncode(s):
    return re.sub(r'\s+', '', s)


def catname(s):
    k = re.sub(r'[\s\[\]⋅·ㆍ/]', '', s)
    return CAT_NORMAL.get(k)


def domain_key(s):
    s = re.sub(r'^\(\d+\)\s*', '', s)
    s = re.sub(r'\([A-Za-z ]+\)', '', s)  # 영어과 '이해(reception)' → '이해'
    return re.sub(r'[\s⋅·ㆍ]', '', s)


def bullets(text):
    """셀/문단 안의 '⋅항목' 목록을 항목 배열로. 원문 문구는 그대로 두고 글머리 기호만 뗀다."""
    items = []
    for line in text.split('\n'):
        line = line.strip()
        if not line: continue
        parts = [p.strip() for p in re.split(r'(?:^|\s)[⋅·•](?=\S)', line) if p.strip()]
        if line[0] in '⋅·•' and parts:
            items.extend(parts)
        elif items and not re.match(r'^[⋅·•]', line) and len(parts) == 1 and items[-1] and not items[-1].endswith(('.', '다')):
            items[-1] = items[-1] + ' ' + line  # 줄바뀜으로 끊긴 항목 이어붙이기
        else:
            items.append(line.lstrip('⋅·• '))
    return items


# ---------------------------------------------------------------- 자료목록 URL
def load_file_urls():
    import openpyxl
    p = os.path.join(SRC, '00_자료목록_및_보고서', 'NCIC_자료목록_및_개정비교.xlsx')
    urls = {}
    if not os.path.exists(p): return urls
    wb = openpyxl.load_workbook(p, read_only=True)
    rows = list(wb['자료목록'].iter_rows(values_only=True))
    head = rows[0]
    for r in rows[1:]:
        d = dict(zip(head, r))
        if d.get('분류') != '교육과정 원문(별책)': continue
        urls[d['파일명']] = {'download': d.get('원문출처_다운로드URL'), 'list': d.get('게시글_목록URL'), 'sha256': d.get('SHA256')}
    return urls


# ---------------------------------------------------------------- 내용 체계 표 파싱
GRADE_RE = re.compile(r'(\d)\s*[~∼\-]\s*(\d)\s*학년')


def parse_content_table(grid, elementary_only=True):
    """일반 교과 내용 체계 표 → {keyIdeas, rows:[{category, subcategory, elements:{band:[...]}}]}"""
    key_ideas, rows = [], []
    gcols = {}
    hdr_row = None
    for ri, row in enumerate(grid):
        txt0 = re.sub(r'\s', '', row[0][0])
        if txt0.startswith('핵심아이') and not key_ideas:
            key_ideas = bullets(row[-1][0])
            continue
        if hdr_row is None:
            found = {}
            for ci, cell in enumerate(row):
                m = GRADE_RE.search(cell[0])
                if m and (m.group(1), m.group(2)) in (('1', '2'), ('3', '4'), ('5', '6')):
                    # 중학교 1~3학년은 (1,3)이므로 제외된다
                    found[ci] = f'{m.group(1)}-{m.group(2)}'
            if found:
                gcols = found; hdr_row = ri
                continue
    if hdr_row is None:
        return None
    first_g = min(gcols)
    seen_origin = set()
    for row in grid[hdr_row + 1:]:
        cat = catname(row[0][0])
        if not cat: continue
        sub_cells = []
        for c in row[1:first_g]:
            t = c[0].replace('\n', ' ').strip()
            if t and catname(t) != cat and t not in sub_cells: sub_cells.append(t)
        sub = ' / '.join(sub_cells) if sub_cells else ''
        el = {}
        for ci, band in gcols.items():
            cell = row[ci]
            origin = (cell[1], cell[2])
            items = bullets(cell[0]) if cell[0].strip() else []
            el[band] = {'items': items, 'origin': origin}
        rows.append({'category': cat, 'subcategory': sub, 'elements': el})
    # 같은 셀이 rowspan으로 여러 행에 펼쳐진 경우(도덕 등) 중복 행 정리
    merged = []
    for r in rows:
        dup = None
        for m in merged:
            if m['category'] == r['category'] and m['subcategory'] == r['subcategory'] and \
               all(m['elements'][b]['origin'] == r['elements'][b]['origin'] for b in r['elements']):
                dup = m; break
        if not dup: merged.append(r)
    out_rows = []
    for r in merged:
        out_rows.append({'category': r['category'], 'subcategory': r['subcategory'],
                         'elements': {b: v['items'] for b, v in r['elements'].items()}})
    # 동일 범주 내에서 셀이 rowspan으로 공유되는 경우 같은 항목이 반복될 수 있음 → 범주·학년군 단위로 중복 제거 정보 제공
    return {'keyIdeas': key_ideas, 'rows': out_rows, 'bands': sorted(set(gcols.values()))}


def parse_integrated_table(grid):
    """통합교과 내용 체계 표 → 교과별 {domain: {keyIdeas, rows}}"""
    hdr = grid[1]
    subj_cols = {}
    for ci, c in enumerate(hdr):
        name = c[0].strip()
        for sid, nm in (('right', '바른 생활'), ('wise', '슬기로운 생활'), ('joy', '즐거운 생활')):
            if name == nm: subj_cols[sid] = ci
    out = {sid: OrderedDict() for sid in subj_cols}
    for row in grid[2:]:
        dom = row[0][0].replace('\n', '').strip()
        dom = re.sub(r'\s+', ' ', dom)
        cat = catname(row[2][0])
        ki = bullets(row[1][0])
        for sid, ci in subj_cols.items():
            d = out[sid].setdefault(dom, {'keyIdeas': ki, 'rows': []})
            d['rows'].append({'category': cat, 'subcategory': '', 'elements': {'1-2': bullets(row[ci][0])}})
    return out


# ---------------------------------------------------------------- 성취기준 절 파싱
def lines_from_blocks(bl):
    for kind, v in bl:
        if kind == 'p':
            yield v
        else:
            seen = set()
            for row in v:
                for cell in row:
                    key = (cell[1], cell[2])
                    if key in seen: continue
                    seen.add(key)
                    for l in cell[0].split('\n'):
                        if l.strip(): yield l.strip()


def parse_standards_section(bl, subject_abbrs):
    """성취기준 절의 문단 흐름을 읽어 영역별 성취기준·해설·고려 사항을 구성한다."""
    domains = []
    cur = None
    mode = None
    school = '초등학교'
    last_expl = None
    for line in lines_from_blocks(bl):
        # 코드 안의 줄표 표기 차이(– — －)만 '-'로 통일 (예: 사회 HTML의 [4사01–01])
        line = re.sub(r'\[(\d[가-힣]+\d{2})[–—－](\d{2})\]', r'[\1-\2]', line)
        if re.match(r'^\[중학교\]', line):
            school = '중학교'; continue
        if re.match(r'^\[초등학교', line):
            school = '초등학교'; continue
        if school != '초등학교':
            continue
        if line in ('나. 성취기준', '가. 내용 체계'):
            continue
        m = re.match(r'^\((\d+)\)\s*(.+)$', line)
        if m and not CODE_RE.match(line) and len(line) < 60:
            cur = {'order': int(m.group(1)), 'title': m.group(2).strip(), 'heading': line, 'standards': [],
                   'explanations': [], 'considerations': [], 'inquiryActivities': [], 'notes': []}
            domains.append(cur); mode = 'std'; last_expl = None
            continue
        if cur is None:
            continue
        if re.match(r'^\(가\)\s*성취기준\s*해설', line):
            mode = 'expl'; last_expl = None; continue
        if re.match(r'^\(나\)\s*성취기준\s*적용\s*시\s*고려\s*사항', line):
            mode = 'cons'; continue
        if re.match(r'^<\s*탐구\s*활동\s*>', line):
            mode = 'inq'; continue
        if mode == 'std':
            mm = re.match(r'^\[(\d)([가-힣]+)(\d{2})-(\d{2})\]\s*(.+)$', line)
            if mm and mm.group(2) in subject_abbrs and any(x['code'] == f'[{mm.group(1)}{mm.group(2)}{mm.group(3)}-{mm.group(4)}]' for x in cur['standards']):
                # 이미 나온 코드가 다시 나오면 '(가) 성취기준 해설' 제목이 빠진 해설 문단으로 본다(수학 [4수04-03] 사례)
                mode = 'expl'
                last_expl = {'codes': [f'[{mm.group(1)}{mm.group(2)}{mm.group(3)}-{mm.group(4)}]'], 'paragraphs': [line]}
                cur['explanations'].append(last_expl)
                cur['notes'].append('원문 HTML에 (가) 성취기준 해설 제목이 없어 코드 반복으로 해설 시작을 판단함')
            elif mm and mm.group(2) in subject_abbrs:
                cur['standards'].append({'code': f'[{mm.group(1)}{mm.group(2)}{mm.group(3)}-{mm.group(4)}]', 'text': mm.group(5).strip()})
            elif cur['standards']:
                cur['notes'].append(line)
            continue
        if mode == 'inq':
            if CODE_RE.match(line):  # 다음 표의 성취기준
                mode = 'std'
                mm = re.match(r'^\[(\d)([가-힣]+)(\d{2})-(\d{2})\]\s*(.+)$', line)
                cur['standards'].append({'code': f'[{mm.group(1)}{mm.group(2)}{mm.group(3)}-{mm.group(4)}]', 'text': mm.group(5).strip()})
            else:
                cur['inquiryActivities'].append(line.lstrip('•⋅· ').strip())
            continue
        if mode == 'expl':
            lm = LEAD_CODES_RE.match(line)
            if lm:
                codes = CODE_RE.findall(lm.group(1))
                codes = [f'[{a}{b}{c}-{d}]' for a, b, c, d in codes]
                last_expl = {'codes': codes, 'paragraphs': [line]}
                cur['explanations'].append(last_expl)
            elif last_expl:
                last_expl['paragraphs'].append(line)
            else:
                cur['explanations'].append({'codes': [], 'paragraphs': [line]})
            continue
        if mode == 'cons':
            lm = LEAD_CODES_RE.match(line)
            codes = []
            if lm:
                codes = [f'[{a}{b}{c}-{d}]' for a, b, c, d in CODE_RE.findall(lm.group(1))]
            cur['considerations'].append({'codes': codes, 'text': line})
    return domains


# ---------------------------------------------------------------- 일반 절(성격·목표, 교수·학습 및 평가)
def section_paragraphs(bl):
    out = []
    for kind, v in bl:
        if kind == 'p':
            out.append({'t': 'p', 'text': v})
        else:
            rows, seen_rows = [], []
            for row in v:
                cells, seen = [], set()
                for cell in row:
                    key = (cell[1], cell[2])
                    if key in seen: continue
                    seen.add(key)
                    cells.append(cell[0])
                rows.append(cells)
            out.append({'t': 'table', 'rows': rows})
    return out


def html_files(sub):
    d = os.path.join(HTML_DIR, sub['html'])
    fs = sorted(os.listdir(d))
    if sub.get('htmlPrefix'):
        fs = [f for f in fs if sub['htmlPrefix'] in f]
    return [os.path.join(d, f) for f in fs]


# ---------------------------------------------------------------- 메인 빌드
def main():
    t0 = datetime.datetime.now()
    urls = load_file_urls()
    issues = []  # {level, subject, code, kind, message}

    def issue(level, sid, kind, msg, code=None, gosi=None):
        issues.append({'level': level, 'subject': sid, 'gosi': gosi, 'code': code, 'kind': kind, 'message': msg})

    # PDF 색인
    pdfs = {}
    def pdf(path):
        if path not in pdfs: pdfs[path] = PdfIndex(path)
        return pdfs[path]

    # 비공식 CSV(교차 검증용)
    csv_rows = {}
    for fname, g in (('성취기준_2022-33호_최초고시.csv', 'initial'), ('성취기준_현행_2026-11기준.csv', 'current'), ('통합교과_2026-1호_2028시행.csv', '2026-1')):
        p = os.path.join(CSV_DIR, fname)
        if os.path.exists(p):
            for r in csv.DictReader(open(p, encoding='utf-8-sig')):
                csv_rows.setdefault(g, {})[ncode(r['성취기준코드'])] = r

    documents = {}
    def doc_id(sid, g):
        return f"{SUBJ[sid]['book']}@{g}"

    def register_doc(sid, g):
        path = SUBJ[sid]['docs'].get(g)
        if not path: return None
        did = doc_id(sid, g)
        if did not in documents:
            fname = os.path.basename(path)
            u = urls.get(fname, {})
            documents[did] = {'id': did, 'book': SUBJ[sid]['book'], 'gosi': g, 'fileName': fname,
                              'hwpFileName': fname[:-4] + '.hwp',
                              'downloadUrl': u.get('download'), 'listUrl': u.get('list') or 'https://ncic.re.kr/inv/org/list.do',
                              'pages': len(pdf(path).pages)}
        return did

    standards = []      # 모든 고시본의 성취기준 레코드
    domains_out = []    # 영역(단원) 레코드
    content_systems = []  # 내용 체계(교과·고시본·영역)
    details = {}

    # ---------- 1) 2022-33 HTML 기반 추출
    integ_tables = None
    for sub in SUBJECTS:
        sid = sub['id']
        if not sub.get('html'):
            continue
        files = html_files(sub)
        detail = {'subject': sid, 'gosi': '2022-33', 'sections': []}
        std_domains = []
        cs_domains = []
        for f in files:
            fname = os.path.basename(f)
            bl, meta = blocks(f)
            title = meta.get('ncic-route', fname)
            if '내용 체계' in fname or ('2. 내용 체계 및 성취기준' in fname):
                if '나. 성취기준' in fname or sub['group'] == 'integrated':
                    if sub['group'] == 'integrated':
                        tbls = [v for k, v in bl if k == 'table']
                        if tbls and integ_tables is None:
                            integ_tables = parse_integrated_table(tbls[0])
                        std_domains += parse_standards_section([b for b in bl if b[0] == 'p'], {sub['abbr']})
                    else:
                        std_domains += parse_standards_section(bl, {sub['abbr']})
                if '가. 내용 체계' in fname:
                    curname = None
                    for k, v in bl:
                        if k == 'p':
                            m = re.match(r'^\((\d+)\)\s*(.+)$', v)
                            if m and len(v) < 60: curname = (int(m.group(1)), m.group(2).strip())
                        elif curname:
                            parsed = parse_content_table(v)
                            if parsed:
                                cs_domains.append({'order': curname[0], 'name': curname[1], **parsed})
                            else:
                                issue('warn', sid, 'content-system', f'내용 체계 표 해석 실패: ({curname[0]}) {curname[1]}')
            else:
                detail['sections'].append({'title': re.sub(r'^\d+_', '', fname[:-5]).replace('&apos;', "'"),
                                           'route': title, 'ncicSeq': meta.get('ncic-seq'),
                                           'blocks': section_paragraphs(bl)})
        if sub['group'] == 'integrated' and integ_tables:
            for i, (dname, d) in enumerate(integ_tables[sid].items(), 1):
                cs_domains.append({'order': i, 'name': dname, 'keyIdeas': d['keyIdeas'], 'rows': d['rows'], 'bands': ['1-2']})
        details[sid] = detail
        sub['_std_domains'] = std_domains
        sub['_cs_domains'] = cs_domains

    # ---------- 1-b) 수동 기호 복원 목록 적용(근거와 함께 기록)
    manual = json.load(open(os.path.join(HERE, 'manual_corrections.json'), encoding='utf-8'))['items']
    def apply_manual(sid, text):
        for m in manual:
            if m['subject'] == sid and m['find'] in text:
                text = text.replace(m['find'], m['replace'])
                issue('info', sid, 'manual-correction', f"수동 기호 복원 '{m['find']}'→'{m['replace']}' ({m['evidence'][:60]}…)")
        return text
    for sub in SUBJECTS:
        for dom in sub.get('_std_domains', []):
            for st in dom['standards']: st['text'] = apply_manual(sub['id'], st['text'])
            for e in dom['explanations']: e['paragraphs'] = [apply_manual(sub['id'], x) for x in e['paragraphs']]
            for c in dom['considerations']: c['text'] = apply_manual(sub['id'], c['text'])
        for d in sub.get('_cs_domains', []):
            d['keyIdeas'] = [apply_manual(sub['id'], k) for k in d['keyIdeas']]
            for r in d['rows']:
                r['elements'] = {b: [apply_manual(sub['id'], it) for it in items] for b, items in r['elements'].items()}

    # ---------- 2) 고시본별 레코드 생성 + 원문 대조
    OK = ('exact', 'exact-clean', 'repaired-glyph', 'corrected')

    def vpara(P, text, sid, g, kind, label, code=None, table=False):
        """문단 하나를 공식 PDF와 대조하고 (표시 문구, 검증 정보)를 돌려준다."""
        r = P.verify(text, table=table)
        v = {'status': r['status'], 'pdfPage': r['pdfPage'], 'printedPage': r['printedPage']}
        if r['changes']: v['changes'] = r['changes']
        if r['status'] == 'not-found':
            issue('warn', sid, kind, f"{label} 원문 대조 실패: {text[:40]}…", code=code, gosi=g)
        elif r['status'] == 'corrected':
            issue('info', sid, kind, f"{label}: 웹 원문과 현행 정정본 PDF 차이 → PDF 문구로 정정 ('{r['changes'][0]['from']}'→'{r['changes'][0]['to']}')", code=code, gosi=g)
        elif r['status'] == 'repaired-glyph':
            issue('info', sid, kind, f"{label}: 깨진 기호(？) 복원", code=code, gosi=g)
        elif r['status'] == 'table-chunks':
            issue('info', sid, kind, f"{label}: 표 셀 조각 단위로만 확인(문장 순서 미확인): {text[:30]}…", code=code, gosi=g)
        return r['text'], v

    for sub in SUBJECTS:
        sid = sub['id']
        for g, path in sub['docs'].items():
            if not path: continue
            did = register_doc(sid, g)
            P = pdf(path)
            if g == '2026-1':
                continue  # 아래에서 별도 처리
            # 2024-3 개정본: 초등 부분은 2022-33 HTML 구조를 쓰되 문구는 개정본 PDF와 대조한다.
            for dom in sub['_std_domains']:
                dom_id = f"{sid}@{g}#{dom['order']}-{dom['title'][:12]}"
                cons_out = []
                for c in dom['considerations']:
                    t, v = vpara(P, c['text'], sid, g, 'consideration', '적용 시 고려 사항 문단')
                    cons_out.append({'codes': c['codes'], 'text': t, 'verification': v})
                expl_by_code = defaultdict(list)
                for e in dom['explanations']:
                    paras = []
                    for ptxt in e['paragraphs']:
                        t, v = vpara(P, ptxt, sid, g, 'explanation', '성취기준 해설 문단', code=(e['codes'] or [None])[0])
                        paras.append({'text': t, 'verification': v})
                    for cd in e['codes']: expl_by_code[cd].extend(paras)
                inq = []
                for ia in dom['inquiryActivities']:
                    t, v = vpara(P, ia, sid, g, 'inquiry', '탐구 활동')
                    inq.append({'text': t, 'verification': v})
                domains_out.append({'id': dom_id, 'subject': sid, 'gosi': g, 'order': dom['order'], 'title': dom['title'],
                                    'heading': dom['heading'], 'considerations': cons_out,
                                    'inquiryActivities': inq, 'structured': True,
                                    'bands': sorted({BAND[s['code'][1]] for s in dom['standards']})})
                for s in dom['standards']:
                    code = s['code']; text = s['text']; source = 'NCIC 원문 인벤토리 웹 원문(2022-33호)'
                    r = P.verify(text, prefix=code)
                    if r['status'] == 'not-found':
                        r = P.verify(text, prefix=code + ' ')
                    csv_ref = csv_rows.get('current' if g != '2022-33' else 'initial', {}).get(code)
                    notes = []
                    if r['status'] not in OK and csv_ref:
                        alt = csv_ref['성취기준원문'].strip()
                        r2 = P.verify(alt, prefix=code, allow_correction=False)
                        if r2['status'] in ('exact', 'exact-clean'):
                            notes.append(f'웹 원문과 공식 PDF 문구가 달라, PDF와 일치하는 HWP 추출 문구를 사용함. 웹 원문 문구: "{text}"')
                            issue('info', sid, 'standard-text', 'HTML과 PDF 문구 차이 → PDF와 일치하는 HWP 추출 문구 채택', code=code, gosi=g)
                            text = alt; r = r2
                            source = ('2024-3호 개정본' if g == '2024-3' else '현행 정정본') + ' HWP 추출 문구(PDF 대조 일치)'
                    elif r['status'] in ('corrected', 'repaired-glyph'):
                        notes.append(f"웹 원문과 현행 PDF의 차이를 PDF 기준으로 바로잡음: {r['changes']}")
                        issue('info', sid, 'standard-text', f"웹 원문 문구 정정: {r['changes']}", code=code, gosi=g)
                        text = r['text']; source += ' + 현행 PDF 기준 정정'
                    status = 'verified' if r['status'] in OK else 'unverified'
                    if status == 'unverified':
                        issue('error', sid, 'standard-text', '성취기준 문구가 공식 PDF에서 확인되지 않음', code=code, gosi=g)
                    csv_agree = None
                    if csv_ref is not None:
                        csv_agree = norm(csv_ref['성취기준원문']) == norm(text)
                        if not csv_agree:
                            issue('warn', sid, 'cross-check', f"자체추출 CSV와 문구 불일치: CSV='{csv_ref['성취기준원문'][:50]}'", code=code, gosi=g)
                    else:
                        issue('warn', sid, 'cross-check', '자체추출 CSV에 없는 코드', code=code, gosi=g)
                    changed_from = None
                    if g != '2022-33':
                        base_txt = next((x['text'] for x in standards if x['code'] == code and x['gosi'] == '2022-33'), None)
                        if base_txt and norm(base_txt) != norm(text):
                            changed_from = base_txt
                    standards.append({
                        'id': f'{code}@{g}', 'code': code, 'subject': sid, 'gosi': g, 'band': BAND[code[1]],
                        'domainId': dom_id, 'domain': dom['title'], 'domainOrder': dom['order'],
                        'text': text, 'textSource': source,
                        'explanations': [p['text'] for p in expl_by_code.get(code, [])],
                        'considerations': [c['text'] for c in cons_out if code in c['codes']],
                        'verification': {'status': status, 'method': r['status'], 'pdfPage': r['pdfPage'],
                                         'printedPage': r['printedPage'], 'crossCheckCsv': csv_agree, 'notes': notes},
                        'documentId': did, 'changedFrom2022': changed_from,
                    })
            # 내용 체계(고시본별) — 항목 단위 PDF 대조
            for d in sub['_cs_domains']:
                total = ok = 0
                ki_ver = []
                for k in d['keyIdeas']:
                    t, v = vpara(P, k, sid, g, 'key-idea', '핵심 아이디어', table=True)
                    ki_ver.append({'text': t, 'verification': v})
                    total += 1; ok += v['status'] != 'not-found'
                rows = []
                for r in d['rows']:
                    el = {}
                    for band, items in r['elements'].items():
                        lst = []
                        for it in items:
                            rr = P.verify(it, table=True, allow_correction=False)
                            lst.append({'text': rr['text'], 'v': rr['status']})
                            total += 1; ok += rr['status'] != 'not-found'
                        el[band] = lst
                    rows.append({'category': r['category'], 'subcategory': r['subcategory'], 'elements': el})
                ratio = round(ok / total, 3) if total else None
                if ratio is not None and ratio < 0.9:
                    issue('warn', sid, 'content-system', f"내용 체계 '{d['name']}' 항목 자동 대조 일치율 {ratio} — 수동 확인 권장", gosi=g)
                content_systems.append({'id': f"{sid}@{g}#cs{d['order']}", 'subject': sid, 'gosi': g, 'order': d['order'],
                                        'domain': d['name'], 'keyIdeas': ki_ver, 'rows': rows, 'bands': d['bands'],
                                        'verifiedRatio': ratio})

    # ---------- 3) 2026-1호 통합교과(2028 시행) — 자체추출 CSV 문구를 공식 PDF와 대조하여 채택
    if INTEG_2026 and csv_rows.get('2026-1'):
        P = pdf(INTEG_2026)
        subj_by_name = {'바른 생활': 'right', '슬기로운 생활': 'wise', '즐거운 생활': 'joy', '건강한 생활': 'health'}
        dom_seen = {}
        for code, r in csv_rows['2026-1'].items():
            sid = subj_by_name.get(r.get('세부과목') or r.get('교과'))
            if not sid:
                m = CODE_RE.match(code); sid = ABBR2SUBJ[m.group(2)]['id'] if m and m.group(2) in ABBR2SUBJ else None
            if not sid: continue
            did = register_doc(sid, '2026-1')
            text = r['성취기준원문'].strip()
            rv = P.verify(text, prefix=code, allow_correction=False)
            loc = rv if rv['status'] in ('exact', 'exact-clean') else None
            dname = re.sub(r'^\(\d+\)\s*', '', r['영역']).strip()
            dorder = int(re.match(r'^\((\d+)\)', r['영역']).group(1)) if re.match(r'^\((\d+)\)', r['영역']) else 0
            dom_id = f"{sid}@2026-1#{dorder}-{dname[:12]}"
            if dom_id not in dom_seen:
                dom_seen[dom_id] = True
                domains_out.append({'id': dom_id, 'subject': sid, 'gosi': '2026-1', 'order': dorder, 'title': dname,
                                    'heading': r['영역'], 'considerations': [], 'inquiryActivities': [], 'bands': ['1-2'],
                                    'structured': False})
            if not loc:
                issue('error', sid, 'standard-text', '2026-1호 성취기준 문구가 공식 PDF에서 확인되지 않음', code=code, gosi='2026-1')
            base_txt = next((x['text'] for x in standards if x['code'] == code and x['gosi'] == '2022-33'), None)
            standards.append({
                'id': f'{code}@2026-1', 'code': code, 'subject': sid, 'gosi': '2026-1', 'band': '1-2',
                'domainId': dom_id, 'domain': dname, 'domainOrder': dorder, 'text': text,
                'textSource': '2026-1호 개정본 HWP 추출 문구(자체추출 CSV) — 공식 PDF와 대조',
                'explanations': [], 'considerations': [],
                'verification': {'status': 'verified' if loc else 'unverified', 'method': rv['status'], 'pdfPage': loc['pdfPage'] if loc else None,
                                 'printedPage': loc['printedPage'] if loc else None, 'crossCheckCsv': None,
                                 'notes': ['2026-1호 개정본은 NCIC 웹 원문(HTML)이 제공되지 않아 성취기준 해설·적용 시 고려 사항·내용 체계를 아직 구조화하지 못했습니다. 원문 PDF 해당 쪽을 확인하세요.']},
                'documentId': did,
                'changedFrom2022': base_txt if base_txt and norm(base_txt) != norm(text) else None,
                'keyIdeasFromCsv': r.get('관련핵심아이디어') or None,
            })
            if r.get('관련핵심아이디어'):
                pass

    # ---------- 4) 성취기준 ↔ 핵심 아이디어 연결(영역명이 공식 내용 체계 영역명과 같은 경우만)
    cs_by = defaultdict(dict)
    for c in content_systems:
        cs_by[(c['subject'], c['gosi'])][domain_key(c['domain'])] = c
    for s in standards:
        m = cs_by.get((s['subject'], s['gosi']), {}).get(domain_key(s['domain']))
        if m:
            s['contentSystemId'] = m['id']; s['keyIdeaLink'] = 'official-domain'
        else:
            s['contentSystemId'] = None
            s['keyIdeaLink'] = 'unit-domain' if s['subject'] in ('soc', 'sci') else ('not-structured' if s['gosi'] == '2026-1' else 'unmatched')
            if s['keyIdeaLink'] == 'unmatched':
                issue('warn', s['subject'], 'key-idea-link', f"성취기준 영역명 '{s['domain']}'과 같은 내용 체계 영역이 없음", code=s['code'], gosi=s['gosi'])

    # ---------- 5) 검증
    by_key = defaultdict(list)
    for s in standards: by_key[(s['code'], s['gosi'])].append(s)
    for (code, g), lst in by_key.items():
        if len(lst) > 1:
            issue('error', lst[0]['subject'], 'duplicate-code', f'같은 고시본 안에서 코드 중복 {len(lst)}건', code=code, gosi=g)
    for s in standards:
        m = CODE_RE.match(s['code'])
        if not m:
            issue('error', s['subject'], 'code-format', '코드 형식 오류', code=s['code'], gosi=s['gosi']); continue
        if ABBR2SUBJ.get(m.group(2), {}).get('id') != s['subject']:
            issue('error', s['subject'], 'subject-mismatch', '코드의 교과 약자와 교과가 다름', code=s['code'], gosi=s['gosi'])
        if s['band'] != BAND.get(m.group(1)):
            issue('error', s['subject'], 'band-mismatch', '코드의 학년군 숫자와 학년군이 다름', code=s['code'], gosi=s['gosi'])
        if not s['domain']:
            issue('error', s['subject'], 'domain-missing', '영역 누락', code=s['code'], gosi=s['gosi'])
        if not s['documentId']:
            issue('error', s['subject'], 'source-missing', '출처 누락', code=s['code'], gosi=s['gosi'])
        # 같은 코드가 다른 PDF 쪽에서도 '코드+문구'로 나오는지(목차·부록 등) — 참고 정보
    # CSV에는 있는데 추출되지 않은 코드
    for g_csv, g in (('initial', '2022-33'),):
        have = {s['code'] for s in standards if s['gosi'] == g}
        for code in csv_rows.get(g_csv, {}):
            if code not in have:
                issue('error', None, 'missing-standard', f'자체추출 CSV에는 있으나 HTML에서 추출되지 않음', code=code, gosi=g)
    # 2024-3 반영 교과 개수 비교
    for sid in ('soc', 'music', 'eng'):
        a = {s['code'] for s in standards if s['subject'] == sid and s['gosi'] == '2022-33'}
        b = {s['code'] for s in standards if s['subject'] == sid and s['gosi'] == '2024-3'}
        if a != b: issue('error', sid, 'version-code-set', f'2022-33호와 2024-3호의 코드 집합이 다름: {sorted(a ^ b)}')

    # ---------- 6) 출력
    os.makedirs(os.path.join(OUT, 'detail'), exist_ok=True)
    os.makedirs(REPORT_DIR, exist_ok=True)
    profiles = []
    for p in PROFILES:
        m = {}
        for sub in SUBJECTS:
            g = profile_gosi(p['id'], sub['id'])
            if g: m[sub['id']] = g
        profiles.append({**p, 'subjectGosi': m})
    subjects_out = []
    for sub in SUBJECTS:
        subjects_out.append({'id': sub['id'], 'name': sub['name'], 'abbr': sub['abbr'], 'book': sub['book'],
                             'group': sub['group'], 'gosiAvailable': [g for g, v in sub['docs'].items() if v],
                             'bands': sorted({s['band'] for s in standards if s['subject'] == sub['id']}),
                             'hasDetail': sub['id'] in details,
                             'keyIdeaLinkNote': ('사회·과학은 성취기준이 학년군별 단원형 영역으로 제시되어, 내용 체계의 영역별 핵심 아이디어와 공식적으로 1:1 대응되지 않습니다. 교과 핵심 아이디어 전체를 참고하세요.' if sub['id'] in ('soc', 'sci') else None)})

    counts = defaultdict(int)
    for s in standards: counts[s['gosi']] += 1
    summary = {
        'builtAt': t0.isoformat(timespec='seconds'),
        'dataVersion': DATA_VERSION,
        'counts': {'standardsByGosi': dict(counts), 'domains': len(domains_out), 'contentSystems': len(content_systems)},
        'standardStatus': dict(sorted(((k, sum(1 for s in standards if s['verification']['status'] == k)) for k in ('verified', 'unverified')))),
        'issues': {lvl: sum(1 for i in issues if i['level'] == lvl) for lvl in ('error', 'warn', 'info')},
        'contentElementVerifiedRatio': round(sum(c['verifiedRatio'] or 0 for c in content_systems) / max(1, len(content_systems)), 3),
    }
    data = {
        'schema': 'curriculum-link/curriculum@1',
        'dataVersion': DATA_VERSION,
        'curriculum': '2022 개정 교육과정',
        'schoolLevel': '초등학교',
        'license': '국가교육과정정보센터(NCIC) 게시물 — 공공누리 제2유형(출처표시+상업적 이용금지). 교육과정 원문 저작권은 교육부·국가교육위원회에 있습니다.',
        'sourceNote': '성취기준·해설·적용 시 고려 사항·내용 체계 문구는 NCIC 원문 인벤토리(웹 원문, 2022-33호)에서 추출하고, NCIC 현행 공식 PDF와 공백·기호를 무시하고 대조하였습니다.',
        'gosi': list(GOSI.values()),
        'profiles': profiles,
        'subjects': subjects_out,
        'documents': list(documents.values()),
        'domains': domains_out,
        'standards': standards,
        'contentSystems': content_systems,
        'summary': summary,
    }
    with open(os.path.join(OUT, 'curriculum.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    for sid, d in details.items():
        with open(os.path.join(OUT, 'detail', f'{sid}.json'), 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
    rep = {'summary': summary, 'issues': issues}
    with open(os.path.join(REPORT_DIR, 'validation-report.json'), 'w', encoding='utf-8') as f:
        json.dump(rep, f, ensure_ascii=False, indent=1)
    # 앱의 '데이터 출처·검증' 화면에서 보여 주기 위해 공개 폴더에도 둔다
    with open(os.path.join(OUT, 'validation-report.json'), 'w', encoding='utf-8') as f:
        json.dump(rep, f, ensure_ascii=False, separators=(',', ':'))
    write_md_report(rep, standards, content_systems)
    print(json.dumps(summary, ensure_ascii=False, indent=1))


def write_md_report(rep, standards, content_systems):
    s = rep['summary']
    L = ['# 교육과정 데이터 검증 보고서', '', f"- 생성: {s['builtAt']} / 데이터 버전 {s['dataVersion']}",
         f"- 성취기준 수(고시본별): {s['counts']['standardsByGosi']}",
         f"- 공식 PDF 원문 대조: {s['standardStatus']}",
         f"- 내용 체계 항목 PDF 자동 대조 평균 일치율: {s['contentElementVerifiedRatio']}",
         f"- 문제: 오류 {s['issues']['error']}건, 경고 {s['issues']['warn']}건, 참고 {s['issues']['info']}건", '',
         '## 판정 기준', '',
         '- **verified(원문 대조 일치)**: 코드와 문구를 이어 붙인 문자열이, 공백·가운뎃점·물결표·따옴표 차이를 무시했을 때 해당 고시본 공식 PDF 본문에 그대로 나타남.',
         '- **unverified(검증 필요)**: 위 조건을 만족하지 못함. 코드 형식만 맞는다고 일치로 판정하지 않음.',
         '- 자체추출 CSV(비공식)는 교차 확인에만 쓰며, CSV와 같다는 이유만으로 일치 판정하지 않음.', '',
         '## 문제 목록', '', '| 수준 | 교과 | 고시 | 코드 | 종류 | 내용 |', '|---|---|---|---|---|---|']
    for i in rep['issues']:
        L.append(f"| {i['level']} | {i['subject'] or ''} | {i['gosi'] or ''} | {i['code'] or ''} | {i['kind']} | {i['message'].replace('|', '/')} |")
    L += ['', '## 내용 체계 표별 자동 대조 일치율', '', '| 교과 | 고시 | 영역 | 일치율 |', '|---|---|---|---|']
    for c in content_systems:
        L.append(f"| {c['subject']} | {c['gosi']} | {c['domain']} | {c['verifiedRatio']} |")
    with open(os.path.join(REPORT_DIR, 'validation-report.md'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(L) + '\n')


if __name__ == '__main__':
    main()
