"""공식 PDF 텍스트 색인: 공백·기호 차이를 무시한 '원문 대조'와 쪽 번호 찾기에 사용한다.

pdftotext(poppler)를 사용하며, 결과는 build-cache/pdf에 캐시한다.

대조 판정(verify)의 단계
  exact            : 정규화한 문장이 PDF 본문에 그대로 있음
  exact-clean      : PDF의 머리말·꼬리말·표 제목 칸('핵심 아이디어')이 문장 중간에 끼어든 것을 제거한 뒤 그대로 있음
  repaired-glyph   : HTML 내보내기 과정에서 깨진 기호('？')를 PDF의 해당 기호로 복원한 뒤 일치
  corrected        : HTML 웹 원문과 현행 정정본 PDF 사이에 3글자 이하 차이가 있어, PDF 문구로 바로잡은 뒤 일치
  table-chunks     : 표 안의 글이 여러 칸과 섞여 추출되어 문장 순서 대조는 못 했지만, 같은 쪽에 모든 조각(8자 단위)이 있음
  not-found        : 위 방법으로 확인하지 못함(검증 필요)
"""
import subprocess, re, json, os, hashlib
from collections import Counter

CACHE = os.path.join(os.path.dirname(__file__), '..', 'build-cache', 'pdf')

# 한컴 기호 글꼴이 PDF에서 사용자 정의 영역(PUA) 문자로 추출되는 경우(수학 별책에서 확인한 대응)
PUA = {'': '-', '': '=', '': '+', '': '<', '': '>'}

_TRANS = {'⋅': '·', 'ㆍ': '·', '∙': '·', '・': '·', '‧': '·', '∼': '~', '〜': '~', '～': '~',
          '‘': "'", '’': "'", '“': '"', '”': '"', '－': '-', '–': '-', '—': '-', '−': '-',
          '•': '', '◦': '', '▪': '', ' ': ' ', '​': ''}
_TRANS.update(PUA)
NOISE_TOKENS = ['핵심아이디어', '공통교육과정', '선택중심교육과정']


DROP = set('『』「」《》〈〉')


def norm_map(s: str):
    """대조용 정규화(공백 제거, 기호 통일)와, 정규화 문자 → 원문 문자 위치 대응표.
    겹낫표·홑낫표 등 괄호류와, PDF 글꼴이 사용자 정의 영역(PUA)으로 내보낸 알 수 없는 기호는 대조에서 제외한다."""
    out, idx = [], []
    for i, ch in enumerate(s):
        ch2 = _TRANS.get(ch, ch)
        if ch2 == '' or ch2.isspace() or ch2 in DROP or ('\ue000' <= ch2 <= '\uf8ff'):
            continue
        out.append(ch2); idx.append(i)
    return ''.join(out), idx


def norm(s: str) -> str:
    return norm_map(s)[0]


class PdfIndex:
    def __init__(self, path):
        self.path = path
        os.makedirs(CACHE, exist_ok=True)
        key = hashlib.sha1(path.encode()).hexdigest()[:16]
        cp = os.path.join(CACHE, key + '.json')
        if os.path.exists(cp):
            self.pages = json.load(open(cp))
        else:
            out = subprocess.run(['pdftotext', '-enc', 'UTF-8', path, '-'], capture_output=True, text=True).stdout
            self.pages = out.split('\f')
            if self.pages and not self.pages[-1].strip():
                self.pages.pop()
            json.dump(self.pages, open(cp, 'w'), ensure_ascii=False)
        self._build()

    def _build(self):
        # 머리말·꼬리말 후보: 각 쪽의 맨 위 2줄·맨 아래 3줄에 반복해서 나오는 짧은 줄만.
        # (본문 줄바꿈으로 남은 '한다.' 같은 조각을 지우지 않도록 위치를 제한하고 문장 끝 형태는 제외)
        cnt = Counter()
        for p in self.pages:
            ls = [x.strip() for x in p.split('\n') if x.strip()]
            edge = set(ls[:2] + ls[-3:])
            for l in edge:
                if len(l) < 25 and not re.search(r'(다|요)\.?$', l) and not re.fullmatch(r'-?\s*\d{1,3}\s*-?', l):
                    cnt[l] += 1
        thr = max(8, len(self.pages) * 0.1)
        self.header_lines = {l for l, c in cnt.items() if c >= thr}
        self.printed = []
        raw_parts, clean_parts = [], []
        self.offsets, self.clean_offsets = [], []
        pos = cpos = 0
        for p in self.pages:
            lines = [l.strip() for l in p.split('\n')]
            nums = [l for l in lines if re.fullmatch(r'-?\s*\d{1,3}\s*-?', l)]
            self.printed.append(int(re.sub(r'\D', '', nums[-1])) if nums else None)
            keep = [l for l in lines if l and not re.fullmatch(r'-?\s*\d{1,3}\s*-?', l)]
            edge_idx = set(range(min(2, len(keep)))) | set(range(max(0, len(keep) - 3), len(keep)))
            t = norm(''.join(l for k, l in enumerate(keep) if not (k in edge_idx and l in self.header_lines)))
            c = t
            for tok in NOISE_TOKENS:
                c = c.replace(tok, '')
            self.offsets.append(pos); self.clean_offsets.append(cpos)
            raw_parts.append(t); clean_parts.append(c)
            pos += len(t); cpos += len(c)
        self.full = ''.join(raw_parts)
        self.clean = ''.join(clean_parts)
        self.page_texts = raw_parts

    @staticmethod
    def _page(offsets, offset):
        lo = 0
        for i, o in enumerate(offsets):
            if o <= offset: lo = i
            else: break
        return lo + 1

    def page_of(self, offset):
        return self._page(self.offsets, offset)

    def _loc(self, pg):
        return {'pdfPage': pg, 'printedPage': self.printed[pg - 1]}

    def find(self, text, start=0):
        n = norm(text)
        if not n: return None
        i = self.full.find(n, start)
        if i < 0: return None
        pg = self.page_of(i)
        return {**self._loc(pg), 'offset': i}

    def find_all(self, text):
        n = norm(text); res = []; i = self.full.find(n)
        while i >= 0 and n:
            res.append(i); i = self.full.find(n, i + 1)
        return res

    # ------------------------------------------------------------ 판정
    def verify(self, text, prefix='', allow_correction=True, table=False):
        """prefix(예: 성취기준 코드)+text를 대조. 반환 dict: status, pdfPage, printedPage, text(복원·정정된 표시 문구), changes"""
        res = {'status': 'not-found', 'pdfPage': None, 'printedPage': None, 'text': text, 'changes': []}
        full_txt = prefix + text
        n, idx = norm_map(full_txt)
        if not n: return res
        # 1) 그대로
        i = self.full.find(n)
        if i >= 0:
            res.update(status='exact', **self._loc(self.page_of(i))); return res
        # 2) 머리말·표 제목 칸 제거 후
        nc = n
        for tok in NOISE_TOKENS: nc = nc.replace(tok, '')
        i = self.clean.find(nc)
        if i >= 0 and len(nc) > 6:
            res.update(status='exact-clean', **self._loc(self._page(self.clean_offsets, i))); return res
        # 3) 깨진 기호(？) 복원
        if '？' in n:
            # 문장 맨 앞의 ？는 글머리 기호(앞 문단과 붙여 찾으면 엉뚱한 글자를 잡으므로 대조에서 떼어 냄)
            lead = 0
            while lead < len(n) and n[lead] == '？':
                lead += 1
            core = n[lead:]
            pieces = [re.escape(p) for p in core.split('？')]
            pat = '(.{1,2}?)'.join(pieces) if len(pieces) > 1 else re.escape(core)
            for hay, offs in ((self.full, self.offsets), (self.clean, self.clean_offsets)):
                m = re.search(pat, hay) if core else None
                if m:
                    fixed = list(full_txt)
                    qpos = [idx[k] for k, ch in enumerate(n) if ch == '？']
                    reps = ['•'] * lead + [m.group(g + 1) for g in range(len(pieces) - 1)]
                    for op, rep in zip(qpos, reps):
                        fixed[op] = rep.replace('·', '⋅')
                    new = ''.join(fixed)
                    res.update(status='repaired-glyph', text=new[len(prefix):], **self._loc(self._page(offs, m.start())))
                    res['changes'].append({'type': 'glyph', 'from': '？', 'to': reps})
                    return res
        # 4) 짧은 문구 차이 정정(정정본 반영)
        if allow_correction and len(n) > 15:
            cur = full_txt; changes = []; i0 = None
            for _ in range(3):  # 최대 3군데까지 정정
                nn, ii = norm_map(cur)
                r = self._small_diff(nn, ii, cur)
                if not r: break
                cur, frm, to, i0 = r
                changes.append({'type': 'correction', 'from': frm, 'to': to})
                if self.full.find(norm(cur)) >= 0:
                    res.update(status='corrected', text=cur[len(prefix):], **self._loc(self.page_of(i0)))
                    res['changes'] = changes
                    return res
        # 5) 표 셀 조각 대조
        if table and len(n) >= 8:
            for pi, pt in enumerate(self.page_texts):
                chunks = [n[k:k + 8] for k in range(0, len(n), 8)]
                chunks = [c for c in chunks if len(c) >= 3]
                if chunks and all(c in pt for c in chunks):
                    res.update(status='table-chunks', **self._loc(pi + 1)); return res
        return res

    def _small_diff(self, n, idx, orig):
        lo, hi = 0, len(n)
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if self.full.find(n[:mid]) >= 0: lo = mid
            else: hi = mid - 1
        a = lo
        if a < 8 or a >= len(n): return None
        for i in self._all(n[:a]):
            for k in range(0, 4):        # 우리 쪽에서 버릴 글자 수
                for j in range(0, 4):    # PDF 쪽에서 들어갈 글자 수
                    if k == 0 and j == 0: continue
                    rest = n[a + k:]
                    if len(rest) < 6: continue
                    if self.full.startswith(rest, i + a + j):
                        frm = n[a:a + k]; to = self.full[i + a:i + a + j]
                        if any(c in to for c in '·\'"~'):  # 기호 차이는 정정 대상 아님
                            continue
                        o_start = idx[a]
                        o_end = idx[a + k - 1] + 1 if k else o_start
                        new = orig[:o_start] + to + orig[o_end:]
                        return new, frm, to, i
        return None

    def _all(self, s):
        res = []; i = self.full.find(s)
        while i >= 0 and len(res) < 5:
            res.append(i); i = self.full.find(s, i + 1)
        return res
