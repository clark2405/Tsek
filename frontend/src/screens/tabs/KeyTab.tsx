import { useRef, useState } from 'react';
import { Button, IconButton } from '../../components/Button';
import { Fab } from '../../components/Fab';
import { Art, Icon } from '../../components/Icon';
import { Reveal } from '../../components/Reveal';
import { useToast } from '../../components/Toast';
import {
  blankItem,
  enumKeys,
  examMax,
  LET,
  parseKeyPaste,
  TSHORT,
  TYPES,
} from '../../core/scoring';
import { COMPONENT_LABEL, LEVELS } from '../../core/deped';
import { questionnaireHTML, sheetHTML } from '../../core/sheet';
import { fileName, fmt } from '../../core/stats';
import type { CognitiveLevel, Exam, ExamItem, GradeComponent, ItemType } from '../../core/types';
import { useAuth } from '../../lib/auth';
import { saveDownloadFile } from '../../lib/photo';
import { useStore } from '../../lib/storage';

export function KeyTab({
  exam,
  onDeleted,
}: {
  exam: Exam;
  onDeleted: () => void;
}) {
  const { profile } = useAuth();
  const { getExamResults, updateExam, removeExamItem, deleteExam, downloadService } = useStore();
  const { showToast } = useToast();

  const [pasteValue, setPasteValue] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pasteRef = useRef<HTMLInputElement>(null);
  const addLabRef = useRef<HTMLParagraphElement>(null);
  const confirmTimerRef = useRef<number | undefined>(undefined);

  const examResultsCount = getExamResults(exam.id).length;
  const maxPts = examMax(exam);
  const savedSections = profile?.sections || [];
  const questionsEnabled = Boolean(
    exam.hasQuestions ??
      exam.items.some(
        (it) => it.type !== 'essay' && (it.q?.trim() || it.choices?.some(Boolean))
      )
  );

  const competencies = Array.from(
    new Set(exam.items.map((it) => it.competency?.trim()).filter((c): c is string => Boolean(c)))
  );

  const commitExam = (next: Exam, shouldRescore = examResultsCount > 0) => {
    updateExam(next, shouldRescore);
  };

  const updateField = <K extends keyof Exam>(field: K, value: Exam[K], shouldRescore = false) => {
    commitExam({ ...exam, [field]: value }, shouldRescore && examResultsCount > 0);
  };

  const updateItem = (index: number, patch: Partial<ExamItem>, shouldRescore = true) => {
    const items = exam.items.map((it, i) => (i === index ? { ...it, ...patch } : it));
    commitExam({ ...exam, items }, shouldRescore && examResultsCount > 0);
  };

  const changeItemType = (index: number, nextType: ItemType) => {
    const items = exam.items.map((it, i) =>
      i === index ? { ...blankItem(nextType), pts: it.pts } : it
    );
    commitExam({ ...exam, items }, examResultsCount > 0);
  };

  const removeItem = (index: number) => {
    removeExamItem(exam, index);
  };

  const addOneItem = (type: ItemType) => {
    const items = [...exam.items, blankItem(type)];
    commitExam({ ...exam, items }, examResultsCount > 0);
    window.setTimeout(() => {
      document.getElementById(`it${items.length - 1}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 50);
  };

  const handlePasteKey = () => {
    const parsed = parseKeyPaste(pasteValue);
    if (!parsed.length) {
      showToast('Type letters like ABCD, or T and F');
      return;
    }
    commitExam({ ...exam, items: [...exam.items, ...parsed] }, examResultsCount > 0);
    setPasteValue('');
    showToast(`Added ${parsed.length} item${parsed.length > 1 ? 's' : ''}`);
  };

  const handleDownloadSheet = async () => {
    const res = await saveDownloadFile(
      `Answer sheet - ${fileName(exam)}.html`,
      sheetHTML(exam),
      downloadService
    );
    if (res.message) showToast(res.message);
  };

  const handleDownloadQuestionnaire = async () => {
    const html = questionnaireHTML(exam, {
      school: profile?.school,
      teacher: profile?.displayName || profile?.name,
    });
    const res = await saveDownloadFile(
      `Questionnaire - ${fileName(exam)}.html`,
      html,
      downloadService
    );
    if (res.message) showToast(res.message);
  };

  const updateMcChoice = (itemIndex: number, choiceIndex: number, value: string) => {
    const item = exam.items[itemIndex];
    const nextChoices = Array.from(
      { length: Math.max(Number(item.opts) || 4, choiceIndex + 1) },
      (_, idx) => (idx === choiceIndex ? value : item.choices?.[idx] || '')
    );
    updateItem(itemIndex, { choices: nextChoices }, false);
  };

  const handleDeleteExam = () => {
    if (confirmDelete) {
      window.clearTimeout(confirmTimerRef.current);
      deleteExam(exam.id);
      showToast('Exam deleted');
      onDeleted();
    } else {
      setConfirmDelete(true);
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = window.setTimeout(() => setConfirmDelete(false), 4000);
    }
  };

  return (
    <>
      <Reveal index={3} className="card">
        <label className="field">
          <span className="fieldLabel">Title</span>
          <input
            className="in"
            data-f="title"
            value={exam.title}
            placeholder="Quarter 2 Summative Test"
            onChange={(e) => updateField('title', e.target.value, false)}
          />
        </label>
        <div className="grid2">
          <label className="field">
            <span className="fieldLabel">Subject</span>
            <input
              className="in"
              value={exam.subject}
              placeholder="Science 6"
              onChange={(e) => updateField('subject', e.target.value, false)}
            />
          </label>
          <label className="field">
            <span className="fieldLabel">Section</span>
            <input
              className="in"
              list="tsek-teacher-sections"
              value={exam.section}
              placeholder="6 - Sampaguita"
              onChange={(e) => updateField('section', e.target.value, false)}
            />
          </label>
        </div>

        <div className="grid2">
          <label className="field">
            <span className="fieldLabel">Quarter</span>
            <select
              className="in"
              value={exam.quarter ?? ''}
              onChange={(e) =>
                updateField('quarter', e.target.value ? Number(e.target.value) : undefined, false)
              }
            >
              <option value="">Not set</option>
              {[1, 2, 3, 4].map((q) => (
                <option key={q} value={q}>
                  Quarter {q}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="fieldLabel">Counts as</span>
            <select
              className="in"
              value={exam.component ?? ''}
              onChange={(e) =>
                updateField(
                  'component',
                  (e.target.value || undefined) as GradeComponent | undefined,
                  false
                )
              }
            >
              <option value="">Not in the class record</option>
              {(Object.entries(COMPONENT_LABEL) as Array<[GradeComponent, string]>).map(
                ([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                )
              )}
            </select>
          </label>
        </div>

        {savedSections.length > 0 && (
          <datalist id="tsek-teacher-sections">
            {savedSections.map((sec) => (
              <option key={sec} value={sec} />
            ))}
          </datalist>
        )}

        {savedSections.length > 0 && !exam.section && (
          <div className="adds" aria-label="Your saved sections">
            {savedSections.map((sec) => (
              <button
                key={sec}
                type="button"
                className="btn pill press"
                onClick={() => updateField('section', sec, false)}
              >
                {sec}
              </button>
            ))}
          </div>
        )}

        <label className="switch">
          <span>
            <span className="h3" style={{ display: 'block', fontSize: 16 }}>
              Ask about close spellings
            </span>
            <span className="small">
              Typos and spelling variants (k/c, o/u, kuwento/kwento) wait for you to count them
            </span>
          </span>
          <input
            type="checkbox"
            checked={exam.lenient}
            onChange={(e) => updateField('lenient', e.target.checked, true)}
          />
        </label>

        <label className="switch">
          <span>
            <span className="h3" style={{ display: 'block', fontSize: 16 }}>
              Include questionnaire
            </span>
            <span className="small">Write questions &amp; choices to print the test paper too</span>
          </span>
          <input
            type="checkbox"
            checked={questionsEnabled}
            onChange={(e) => updateField('hasQuestions', e.target.checked, false)}
          />
        </label>
      </Reveal>

      <Reveal index={4} className="label">
        <span className="over" id="itCount">
          {exam.items.length} items · {fmt(maxPts)} pts
        </span>
        {exam.items.length > 0 && (
          <div className="adds">
            <Button variant="pill" onClick={handleDownloadQuestionnaire}>
              <Icon name="sheet" size={18} />
              Questionnaire
            </Button>
            <Button variant="pill" onClick={handleDownloadSheet}>
              <Icon name="download" size={18} />
              Answer sheet
            </Button>
          </div>
        )}
      </Reveal>

      {examResultsCount > 0 && (
        <div className="note" style={{ margin: '0 0 12px' }}>
          <p>
            {examResultsCount} paper{examResultsCount > 1 ? 's are' : ' is'} already checked. Fixing
            the key re-marks them. Marks you flipped by hand stay.
          </p>
        </div>
      )}

      <ul className="list">
        {exam.items.map((it, i) => (
          <Reveal
            as="li"
            key={i}
            index={Math.min(5 + i, 14)}
            className="item"
          >
            <div className="ihead" id={`it${i}`}>
              <span className="num">{i + 1}</span>
              <select
                className="chipSel"
                value={it.type}
                aria-label={`Type of item ${i + 1}`}
                onChange={(e) => changeItemType(i, e.target.value as ItemType)}
              >
                {(Object.entries(TYPES) as Array<[ItemType, string]>).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <label className="pts">
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={it.pts}
                  aria-label={`Points for item ${i + 1}`}
                  onChange={(e) =>
                    updateItem(i, {
                      pts: e.target.value === '' ? '' : Number(e.target.value),
                    })
                  }
                />
                {it.type === 'enum' ? 'pts each' : 'pts'}
              </label>
              <IconButton
                flat
                aria-label={`Remove item ${i + 1}`}
                onClick={() => removeItem(i)}
              >
                <Icon name="trash" size={18} />
              </IconButton>
            </div>

            {questionsEnabled && it.type !== 'essay' && (
              <input
                className="in"
                value={it.q}
                placeholder={
                  it.type === 'tf'
                    ? `Statement for item ${i + 1}`
                    : it.type === 'id'
                      ? `Clue or question for item ${i + 1}`
                      : `Question for item ${i + 1}`
                }
                aria-label={`Question for item ${i + 1}`}
                onChange={(e) => updateItem(i, { q: e.target.value }, false)}
              />
            )}

            {it.type === 'mc' && (
              <>
                <div className="letters">
                  {LET.slice(0, Number(it.opts) || 4)
                    .split('')
                    .map((l) => {
                      const selected = it.key === l;
                      return (
                        <button
                          key={l}
                          type="button"
                          className={`lt press${selected ? ' on' : ''}`}
                          aria-pressed={selected}
                          onClick={() => updateItem(i, { key: selected ? '' : l })}
                        >
                          {l}
                        </button>
                      );
                    })}
                  <select
                    className="chipSel"
                    aria-label="Number of choices"
                    value={Number(it.opts) || 4}
                    onChange={(e) => updateItem(i, { opts: Number(e.target.value) })}
                  >
                    {[2, 3, 4, 5, 6].map((c) => (
                      <option key={c} value={c}>
                        {c} choices
                      </option>
                    ))}
                  </select>
                </div>

                {questionsEnabled && (
                  <div className="choiceGrid">
                    {LET.slice(0, Number(it.opts) || 4)
                      .split('')
                      .map((l, choiceIdx) => {
                        const isKey = it.key === l;
                        return (
                          <div className="choiceRow" key={l}>
                            <button
                              type="button"
                              className={`choiceTag press${isKey ? ' on' : ''}`}
                              aria-label={`Set ${l} as key for item ${i + 1}`}
                              aria-pressed={isKey}
                              onClick={() => updateItem(i, { key: isKey ? '' : l })}
                            >
                              {l}
                            </button>
                            <input
                              className="in"
                              value={it.choices?.[choiceIdx] || ''}
                              placeholder={`Choice ${l}`}
                              aria-label={`Choice ${l} for item ${i + 1}`}
                              onChange={(e) => updateMcChoice(i, choiceIdx, e.target.value)}
                            />
                          </div>
                        );
                      })}
                  </div>
                )}
              </>
            )}

            {it.type === 'tf' && (
              <div className="letters">
                {(
                  [
                    ['T', 'True'],
                    ['F', 'False'],
                  ] as const
                ).map(([v, label]) => {
                  const selected = it.key === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      className={`lt wide press${selected ? ' on' : ''}`}
                      aria-pressed={selected}
                      onClick={() => updateItem(i, { key: selected ? '' : v })}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}

            {it.type === 'id' && (
              <input
                className="in"
                value={it.key}
                placeholder="Answer  |  other accepted spelling"
                aria-label={`Answer for item ${i + 1}`}
                onChange={(e) => updateItem(i, { key: e.target.value })}
              />
            )}

            {it.type === 'enum' && (
              <>
                <textarea
                  className="in"
                  value={it.key}
                  placeholder="Every accepted answer, one per line"
                  aria-label={`Accepted answers for item ${i + 1}`}
                  onChange={(e) => updateItem(i, { key: e.target.value })}
                />
                <label className="pts" style={{ margin: 0 }}>
                  Student gives
                  <input
                    type="number"
                    min="1"
                    value={it.need || enumKeys(it).length || ''}
                    onChange={(e) =>
                      updateItem(i, {
                        need: e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                  />
                </label>
              </>
            )}

            {it.type === 'essay' && (
              <>
                <textarea
                  className="in"
                  value={it.q}
                  placeholder="The question (Claude needs it to suggest a score)"
                  aria-label={`Question for item ${i + 1}`}
                  onChange={(e) => updateItem(i, { q: e.target.value }, false)}
                />
                <textarea
                  className="in"
                  value={it.rubric}
                  placeholder="Rubric, e.g. 2 pts idea · 2 pts example · 1 pt clarity"
                  aria-label={`Rubric for item ${i + 1}`}
                  onChange={(e) => updateItem(i, { rubric: e.target.value }, false)}
                />
              </>
            )}

            <div className="itag">
              <input
                className="in"
                list="tsek-exam-competencies"
                value={it.competency ?? ''}
                placeholder="Competency (optional)"
                aria-label={`Learning competency for item ${i + 1}`}
                onChange={(e) =>
                  updateItem(i, { competency: e.target.value || undefined }, false)
                }
              />
              <select
                className="chipSel"
                value={it.level ?? ''}
                aria-label={`Thinking level for item ${i + 1}`}
                onChange={(e) =>
                  updateItem(
                    i,
                    { level: (e.target.value || undefined) as CognitiveLevel | undefined },
                    false
                  )
                }
              >
                <option value="">Level</option>
                {LEVELS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </Reveal>
        ))}
      </ul>

      {competencies.length > 0 && (
        <datalist id="tsek-exam-competencies">
          {competencies.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      )}

      {exam.items.length === 0 && (
        <Reveal index={5} className="empty">
          <Art name="papers" />
          <p className="soft">
            No items yet. Paste the key for your multiple-choice part below. That’s the fastest way
            in.
          </p>
        </Reveal>
      )}

      <p className="over label" id="addLab" ref={addLabRef}>
        Paste a key
      </p>
      <div className="card">
        <input
          ref={pasteRef}
          className="in big"
          id="pasteKey"
          value={pasteValue}
          onChange={(e) => setPasteValue(e.target.value)}
          placeholder="BCADB ACDBA"
          autoCapitalize="characters"
          aria-label="Paste a multiple-choice or true/false key"
        />
        <span className="small">
          Letters become multiple-choice items. All T and F becomes true or false.
        </span>
        <Button variant="ghost" onClick={handlePasteKey}>
          Add these items
        </Button>
      </div>

      <p className="over label">Or add one</p>
      <div className="adds">
        {(Object.entries(TSHORT) as Array<[ItemType, string]>).map(([k, label]) => (
          <Button key={k} variant="pill" onClick={() => addOneItem(k)}>
            <Icon name="plus" size={16} strokeWidth={2.6} />
            {label}
          </Button>
        ))}
      </div>

      <div style={{ marginTop: 40 }}>
        <Button variant="ghost" danger onClick={handleDeleteExam}>
          <Icon name="trash" size={18} />
          {confirmDelete ? 'Tap again to delete it and its papers' : 'Delete this exam'}
        </Button>
      </div>

      <Fab
        icon="plus"
        label="Add an item"
        onClick={() => {
          addLabRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          window.setTimeout(() => pasteRef.current?.focus({ preventScroll: true }), 400);
        }}
      />
    </>
  );
}
