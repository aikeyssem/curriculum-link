import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { recommendForward, type Combo, type ForwardResult } from '../recommend/forward';
import { recommendReverse } from '../recommend/reverse';
import { LESSON_TYPES, type LessonType } from '../recommend/rules';
import { createProject } from '../store/projects';
import { search } from '../search/engine';
import { topicTags } from '../search/lexicon';
import { StandardCard, SubjectBadge, useUi } from '../components/StandardViews';
import { Badge, Button, Card, Empty, Field, Input, Notice, Select, SystemText, Tabs } from '../components/ui';
import type { Standard } from '../types/curriculum';
import { BAND_LABEL } from '../types/curriculum';
import { track } from '../telemetry/client';

export default function RecommendPage() {
  const [sp, setSp] = useSearchParams();
  const mode = (sp.get('mode') as 'forward' | 'reverse') || 'forward';
  return (
    <div>
      <h1 className="mb-1 text-xl font-bold">교과 융합 추천</h1>
      <p className="mb-4 text-sm text-slate-500">외부 AI 없이, 공식 원문에 실제로 나타나는 낱말과 규칙으로 후보를 찾습니다. 추천 결과의 교육적 타당성은 선생님이 최종 판단합니다.</p>
      <Tabs
        tabs={[
          { id: 'forward', label: '학년·키워드로 조합 찾기' },
          { id: 'reverse', label: '성취기준에서 출발하기(역방향)' },
        ]}
        value={mode}
        onChange={(m) => setSp(new URLSearchParams({ mode: m }))}
      />
      {mode === 'forward' ? <Forward /> : <Reverse />}
    </div>
  );
}

// ---------------------------------------------------------------- 정방향
function Forward() {
  const { cur, profile, addToCart, toast } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [grade, setGrade] = useState(Number(sp.get('grade') ?? 5) || 5);
  const [keyword, setKeyword] = useState(sp.get('q') ?? '');
  const [center, setCenter] = useState('');
  const [count, setCount] = useState(3);
  const [ltype, setLtype] = useState<LessonType>('전체');
  const [result, setResult] = useState<ForwardResult | null>(null);
  const [lastKw, setLastKw] = useState('');

  const run = () => {
    if (!cur || !keyword.trim()) return;
    const r = recommendForward(cur, { grade, keyword: keyword.trim(), centerSubject: center || undefined, subjectCount: count, lessonType: ltype, profile });
    setResult(r);
    setLastKw(keyword.trim());
    track('recommend_forward', { band: r.band, subjects: center ? [center] : [], resultCount: r.combos.length, success: r.combos.length > 0, topicTags: topicTags(keyword), query: keyword, searchType: ltype });
  };
  useEffect(() => {
    if (sp.get('run') && keyword) run();
  }, []); // eslint-disable-line

  if (!cur) return null;
  const subs = cur.subjectsIn(profile);
  return (
    <div className="space-y-5">
      <Card>
        <form
          className="grid gap-3 md:grid-cols-[110px_1fr_160px_120px_150px_auto] md:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          <Field label="대상 학년">
            <Select value={grade} onChange={(e) => setGrade(Number(e.target.value))} aria-label="대상 학년">
              {[1, 2, 3, 4, 5, 6].map((g) => (
                <option key={g} value={g}>
                  {g}학년
                </option>
              ))}
            </Select>
          </Field>
          <Field label="프로젝트 키워드·주제">
            <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="예: 기후 위기" data-testid="fw-keyword" />
          </Field>
          <Field label="중심 교과(선택)">
            <Select value={center} onChange={(e) => setCenter(e.target.value)} aria-label="중심 교과">
              <option value="">지정 안 함</option>
              {subs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="융합 교과 수">
            <Select value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="융합 교과 수">
              {[2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}개
                </option>
              ))}
            </Select>
          </Field>
          <Field label="수업 유형">
            <Select value={ltype} onChange={(e) => setLtype(e.target.value as LessonType)} aria-label="수업 유형">
              {LESSON_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="primary" disabled={!keyword.trim()} data-testid="fw-run">
            추천 받기
          </Button>
        </form>
      </Card>

      {result && (
        <>
          <Notice>
            <b>학년군 적합 / 학년·학기 편성 확인 필요</b> — {result.gradeNote}
          </Notice>
          {result.message && <Notice kind="warn">{result.message}</Notice>}
          {result.combos.length > 0 && (
            <div className="space-y-4" data-testid="combo-list">
              {result.combos.map((c) => (
                <ComboCard
                  key={c.id}
                  combo={c}
                  keyword={lastKw}
                  onCreate={async (stds) => {
                    const p = await createProject(cur, profile, {
                      name: `${lastKw} 프로젝트 (${c.subjects.map((s) => cur.subjectName(s)).join('·')})`,
                      standards: stds,
                      grade,
                      topic: lastKw,
                      origin: { type: 'forward', keyword: lastKw, comboName: c.name },
                    });
                    track('combo_select', { comboSubjects: c.subjects, comboType: c.name.split(': ')[1], standardCodes: stds.map((s) => s.code), band: result.band });
                    toast('추천 조합으로 프로젝트를 만들었습니다.');
                    nav(`/design/${p.id}`);
                  }}
                  onCart={(stds) => (addToCart(stds.map((s) => s.id)), toast(`${stds.length}개를 장바구니에 담았습니다.`))}
                />
              ))}
            </div>
          )}
          {Object.keys(result.bySubject).length > 0 && (
            <details className="rounded-xl border border-slate-200 p-4">
              <summary className="cursor-pointer font-semibold">교과별 전체 후보 보기 ({result.candidates.length}개)</summary>
              <div className="mt-3 space-y-4">
                {Object.entries(result.bySubject).map(([sid, arr]) => (
                  <div key={sid}>
                    <div className="mb-2 flex items-center gap-2">
                      <SubjectBadge subject={sid} /> <span className="text-sm text-slate-500">{arr.length}개</span>
                    </div>
                    <div className="space-y-2">
                      {arr.map((c) => (
                        <StandardCard key={c.std.id} s={c.std} compact terms={result.terms.map((t) => t.term)} reasons={c.reasons} extra={<LevelLine score={c.score} level={c.level} />} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
      {!result && (
        <Empty>
          학년과 키워드를 입력하고 <b>추천 받기</b>를 누르세요. 예: 5학년 · 기후 위기 · 3개 교과
        </Empty>
      )}
    </div>
  );
}

function LevelLine({ score, level }: { score: number; level: string }) {
  return (
    <div className="mt-2 text-xs text-slate-600">
      관련성 수준 <Badge color={level === '높음' ? 'green' : level === '보통' ? 'blue' : 'slate'}>{level}</Badge> <span className="text-slate-400">(검색 우선순위 점수 {score} — 교육적 적합성 확률이 아님)</span>
    </div>
  );
}

function ComboCard({ combo, keyword, onCreate, onCart }: { combo: Combo; keyword: string; onCreate: (s: Standard[]) => void; onCart: (s: Standard[]) => void }) {
  const { cur } = useApp();
  // 교과별 선택 상태(교체·제외·추가)
  const [chosen, setChosen] = useState<Record<string, string[]>>(() => Object.fromEntries(combo.picks.map((p) => [p.std.subject, [p.std.id]])));
  const all = useMemo(() => Object.values(chosen).flat(), [chosen]);
  if (!cur) return null;
  const stds = all.map((id) => cur.byId(id)!).filter(Boolean);
  return (
    <Card className="border-brand-100" >
      <div className="flex flex-wrap items-center gap-2" data-testid="combo-card">
        <h3 className="text-lg font-bold text-slate-800">{combo.name}</h3>
        <Badge color="slate" title="조합명은 시스템이 학습 기능 흐름으로 붙인 이름입니다">시스템 생성 이름</Badge>
        <div className="flex gap-1">
          {combo.subjects.map((s) => (
            <SubjectBadge key={s} subject={s} />
          ))}
        </div>
        <span className="ml-auto text-xs text-slate-500">조합 점수 {combo.score} (정렬용 참고값)</span>
      </div>
      <div className="mt-3 space-y-3">
        {combo.subjects.map((sid) => {
          const alts = combo.alternatives[sid];
          const sel = chosen[sid] ?? [];
          return (
            <div key={sid} className="rounded-lg bg-slate-50 p-2">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
                <SubjectBadge subject={sid} />
                <label className="flex items-center gap-1 text-xs text-slate-600">
                  성취기준 교체/추가:
                  <Select
                    className="!w-auto !py-1 text-sm"
                    value=""
                    aria-label={`${cur.subjectName(sid)} 성취기준 교체`}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) return;
                      const [act, id] = v.split(':');
                      setChosen((c) => ({ ...c, [sid]: act === 'replace' ? [id] : [...new Set([...(c[sid] ?? []), id])] }));
                    }}
                  >
                    <option value="">선택…</option>
                    {alts
                      .filter((a) => !sel.includes(a.std.id))
                      .map((a) => (
                        <optgroup key={a.std.id} label={`${a.std.code} (관련성 ${a.level})`}>
                          <option value={`replace:${a.std.id}`}>{a.std.code}로 교체</option>
                          <option value={`add:${a.std.id}`}>{a.std.code} 추가</option>
                        </optgroup>
                      ))}
                  </Select>
                </label>
              </div>
              {sel.length === 0 && <div className="px-2 py-1 text-sm text-slate-500">이 교과를 조합에서 제외했습니다.</div>}
              {sel.map((id) => {
                const cand = alts.find((a) => a.std.id === id);
                const s = cur.byId(id)!;
                return (
                  <div key={id} className="mb-2">
                    <StandardCard
                      s={s}
                      compact
                      terms={cand?.evidence.map((e) => e.term)}
                      reasons={cand?.reasons}
                      extra={
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {cand && <LevelLine score={cand.score} level={cand.level} />}
                          {cand?.fns.length ? <span className="text-xs text-slate-500">학습 기능(자동 분류): {cand.fns.join('·')}</span> : null}
                          <Button size="sm" variant="danger" className="ml-auto" onClick={() => setChosen((c) => ({ ...c, [sid]: (c[sid] ?? []).filter((x) => x !== id) }))}>
                            조합에서 제외
                          </Button>
                        </div>
                      }
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-3 text-sm">
          <div className="mb-1 text-xs font-semibold text-slate-500">성취기준 간 연결 근거 (공식 원문 일치 사실)</div>
          <ul className="ml-4 list-disc text-slate-700">
            {combo.links.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
        <SystemText>
          <div>
            <b>수업 활동 방향:</b> {combo.flow || '—'}
          </div>
          <div className="mt-1">
            <b>프로젝트 탐구 질문 예시:</b>
          </div>
          <ul className="ml-4 list-disc">
            {combo.questions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </SystemText>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <span className="mr-auto self-center text-xs text-slate-500">선택된 성취기준 {stds.length}개 · 주제 '{keyword}'</span>
        <Button disabled={!stds.length} onClick={() => onCart(stds)}>
          장바구니에 담기
        </Button>
        <Button variant="primary" disabled={!stds.length} onClick={() => onCreate(stds)} data-testid="combo-create">
          이 조합으로 프로젝트 만들기
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- 역방향
function Reverse() {
  const { cur, profile, addToCart, toast } = useApp();
  const ui = useUi();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const stdParam = sp.get('std') ?? '';
  const [pick, setPick] = useState('');
  const [adj, setAdj] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  // 프로필이 바뀌면 같은 코드의 해당 고시본으로 맞춘다
  const center = cur ? (cur.byId(stdParam) ? cur.byCode(cur.byId(stdParam)!.code, profile) : undefined) : undefined;
  const res = useMemo(() => (cur && center ? recommendReverse(cur, center.id, profile, { includeAdjacentBands: adj }) : null), [cur, center?.id, profile, adj]); // eslint-disable-line
  useEffect(() => {
    if (res && center) {
      setSel([]);
      track('recommend_reverse', { standardCodes: [center.code], subjects: [center.subject], band: center.band, resultCount: res.total, success: res.total > 0 });
    }
  }, [res]); // eslint-disable-line
  if (!cur) return null;
  const pickRes = pick.trim() ? search(cur, { q: pick, bands: [], subjects: [], domains: [], target: 'standard', profile, useLexicon: false }).hits.slice(0, 8) : [];

  return (
    <div className="space-y-5">
      <Card>
        <Field label="중심 성취기준 선택" hint="코드(예: 6사12-02)나 낱말로 찾은 뒤 고르세요. 검색 결과 카드의 [상세] → [함께 융합할 성취기준 찾기]로도 올 수 있습니다.">
          <Input value={pick} onChange={(e) => setPick(e.target.value)} placeholder="성취기준 코드 또는 낱말" data-testid="rv-pick" />
        </Field>
        {pickRes.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {pickRes.map((h) =>
              h.kind === 'standard' ? (
                <li key={h.std.id}>
                  <button className="w-full px-3 py-2 text-left text-sm hover:bg-brand-50" onClick={() => (setSp(new URLSearchParams({ mode: 'reverse', std: h.std.id })), setPick(''))}>
                    <b>{h.std.code}</b> {h.std.text}
                  </button>
                </li>
              ) : null,
            )}
          </ul>
        )}
      </Card>

      {center && res ? (
        <>
          <div>
            <div className="mb-2 text-sm font-semibold text-slate-600">중심 성취기준</div>
            <StandardCard s={center} />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-1">
              <input type="checkbox" className="accent-brand-600" checked={adj} onChange={(e) => setAdj(e.target.checked)} /> 인접 학년군도 포함
            </label>
            <span className="text-slate-500">
              찾은 내용어(희소한 순): {res.terms.map((t) => t.term).join(', ') || '없음'}
            </span>
          </div>
          {res.message ? (
            <Notice kind="warn">{res.message}</Notice>
          ) : (
            <>
              <SystemText label="추천 융합 방향 · 시스템 생성 예시">{res.direction}</SystemText>
              <div className="space-y-4" data-testid="reverse-results">
                {Object.entries(res.bySubject).map(([sid, arr]) => (
                  <div key={sid}>
                    <div className="mb-2 flex items-center gap-2">
                      <SubjectBadge subject={sid} />
                      <span className="text-xs text-slate-500">관련 성취기준 {arr.length}개 (최대 3개 표시)</span>
                    </div>
                    <div className="space-y-2">
                      {arr.map((c) => (
                        <StandardCard
                          key={c.std.id}
                          s={c.std}
                          compact
                          terms={c.shared.map((x) => x.term)}
                          reasons={c.reasons}
                          selectable
                          selected={sel.includes(c.std.id)}
                          onSelect={(v) => setSel((s) => (v ? [...s, c.std.id] : s.filter((x) => x !== c.std.id)))}
                          extra={
                            <div className="mt-1 space-y-1">
                              <LevelLine score={c.score} level={c.level} />
                              <div className="text-xs text-slate-500">
                                가능한 학습 활동(시스템 예시): {c.activityHint} · {c.std.band !== center.band ? `다른 학년군(${BAND_LABEL[c.std.band]})` : '같은 학년군'}
                              </div>
                            </div>
                          }
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="sticky bottom-3 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-white/95 p-3 shadow-lg">
            <span className="text-sm">
              조합: <b>{center.code}</b> + 선택 {sel.length}개
            </span>
            <span className="ml-auto" />
            <Button disabled={!sel.length} onClick={() => (addToCart([center.id, ...sel]), nav('/cart?compare=1'))} data-testid="rv-compare">
              비교하기
            </Button>
            <Button disabled={!sel.length} onClick={() => (addToCart([center.id, ...sel]), toast('장바구니에 담았습니다.'))}>
              장바구니
            </Button>
            <Button
              variant="primary"
              disabled={!sel.length}
              data-testid="rv-create"
              onClick={async () => {
                const stds = [center, ...sel.map((id) => cur.byId(id)!)];
                const p = await createProject(cur, profile, { name: `${center.code} 중심 융합 프로젝트`, standards: stds, grade: Number(center.code[1]) - 1 || 5, origin: { type: 'reverse', centerCode: center.code } });
                track('combo_select', { comboSubjects: [...new Set(stds.map((s) => s.subject))], comboType: '역방향', standardCodes: stds.map((s) => s.code), band: center.band });
                toast('선택한 조합으로 프로젝트를 만들었습니다.');
                nav(`/design/${p.id}`);
              }}
            >
              프로젝트로 가져오기
            </Button>
            <Button variant="ghost" onClick={() => ui.openDetail(center.id)}>
              중심 성취기준 상세
            </Button>
          </div>
        </>
      ) : (
        <Empty>중심 성취기준을 먼저 고르세요.</Empty>
      )}
    </div>
  );
}
