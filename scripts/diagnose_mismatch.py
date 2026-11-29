"""원문 대조 실패 문단의 '어디서부터 달라지는지'를 보여 주는 진단 도구.
사용: python3 scripts/diagnose_mismatch.py <PDF경로> "<문단>" """
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pdf_index import PdfIndex, norm

def diagnose(P, text, ctx=25):
    n = norm(text)
    lo, hi = 0, len(n)
    # 원문에 존재하는 가장 긴 앞부분(이분 탐색)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if P.full.find(n[:mid]) >= 0: lo = mid
        else: hi = mid - 1
    i = P.full.find(n[:lo]) if lo else -1
    return {'matchedPrefix': lo, 'total': len(n),
            'oursNext': n[max(0, lo - 8):lo + ctx],
            'pdfNext': P.full[i + lo - 8:i + lo + ctx] if i >= 0 else None,
            'pdfPage': P.page_of(i) if i >= 0 else None}

if __name__ == '__main__':
    print(diagnose(PdfIndex(sys.argv[1]), sys.argv[2]))
