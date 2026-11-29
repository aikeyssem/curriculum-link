"""NCIC 원문 인벤토리 HTML → 블록(문단/표) 목록 변환기.
HTML은 HWP에서 내보낸 형태로, <p> 하나가 원문 문단 하나이며 <span>으로 잘게 쪼개져 있다.
문구는 바꾸지 않고, 공백 정규화(연속 공백 1칸, nbsp→공백)만 한다.
"""
import re, bs4

def clean(s: str) -> str:
    s = s.replace('\xa0', ' ').replace('​', '')
    s = re.sub(r'[ \t\r\n]+', ' ', s)
    return s.strip()

def para_text(p) -> str:
    # <br>은 문단 안 줄바꿈 → 공백 없이 이어지는 경우가 많아 공백 하나로 처리
    for br in p.find_all('br'):
        br.replace_with(' ')
    return clean(p.get_text(''))

def cell_text(td) -> str:
    ps = td.find_all('p')
    if not ps:
        return clean(td.get_text(' '))
    lines = [para_text(p) for p in ps]
    return '\n'.join(l for l in lines if l)

def table_grid(tbl):
    """rowspan/colspan을 펼친 2차원 격자. 각 칸 = (text, origin_row, origin_col)."""
    rows = tbl.find_all('tr', recursive=False) or tbl.select(':scope > tbody > tr')
    grid = {}
    for r, tr in enumerate(rows):
        c = 0
        for td in tr.find_all(['td', 'th'], recursive=False):
            while (r, c) in grid:
                c += 1
            rs = int(td.get('rowspan', 1) or 1); cs = int(td.get('colspan', 1) or 1)
            txt = cell_text(td)
            for i in range(rs):
                for j in range(cs):
                    grid[(r + i, c + j)] = (txt, r, c)
            c += cs
    if not grid:
        return []
    R = max(k[0] for k in grid) + 1; C = max(k[1] for k in grid) + 1
    return [[grid.get((r, c), ('', r, c)) for c in range(C)] for r in range(R)]

def blocks(path):
    soup = bs4.BeautifulSoup(open(path, encoding='utf-8').read(), 'lxml')
    root = soup.select_one('.boardViewContent')
    out = []
    def walk(node):
        for ch in node.children:
            if not isinstance(ch, bs4.Tag):
                continue
            if ch.name == 'p':
                t = para_text(ch)
                if t: out.append(('p', t))
            elif ch.name == 'table':
                g = table_grid(ch)
                if not g: continue
                ncell = len({(x[1], x[2]) for row in g for x in row})
                if ncell == 1:  # 상자(1칸 표) → 안쪽 문단을 그대로 펼침
                    td = ch.find(['td', 'th'])
                    for p in td.find_all('p'):
                        t = para_text(p)
                        if t: out.append(('p', t))
                else:
                    out.append(('table', g))
            elif ch.name in ('div', 'tbody', 'span'):
                walk(ch)
    walk(root)
    meta = {m.get('name'): m.get('content') for m in soup.find_all('meta') if m.get('name')}
    return out, meta
