import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Reveal } from '../components/Reveal';
import { SegmentedToggle } from '../components/SegmentedToggle';
import type { Exam, ExamResult } from '../core/types';
import { useStore } from '../lib/storage';
import { AnalysisTab } from './tabs/AnalysisTab';
import { CheckTab } from './tabs/CheckTab';
import { KeyTab } from './tabs/KeyTab';
import { ResultsTab } from './tabs/ResultsTab';

export type ExamTabName = 'key' | 'check' | 'results' | 'analysis';

export function ExamScreen({
  exam,
  initialTab,
  isWideSplit,
  onBack,
  onDeleted,
}: {
  exam: Exam;
  initialTab?: ExamTabName;
  isWideSplit: boolean;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const { getExamResults } = useStore();
  const examResults = getExamResults(exam.id);
  const defaultTab: ExamTabName =
    initialTab || (examResults.length > 0 ? 'results' : 'key');

  const [tab, setTab] = useState<ExamTabName>(defaultTab);
  const [editingResult, setEditingResult] = useState<ExamResult | null>(null);

  // Reset tab when switching exams or receiving an explicit tab from navigation
  useEffect(() => {
    setTab(initialTab || (getExamResults(exam.id).length > 0 ? 'results' : 'key'));
    setEditingResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam.id, initialTab]);

  const subtitle = [exam.subject, exam.section].filter(Boolean).join(' · ') || 'Exam';

  return (
    <div className="examPaneInner">
      <button
        type="button"
        className="back press rv"
        style={{ '--s': 0.9 } as React.CSSProperties}
        onClick={onBack}
      >
        <Icon name="chevronLeft" size={20} />
        Exams
      </button>

      <Reveal as="p" index={0} className="over">
        {subtitle}
      </Reveal>

      <Reveal index={1} clip className="headRow">
        <h1 className="title">{exam.title || 'Untitled exam'}</h1>
      </Reveal>

      <Reveal index={2} className="examTabsWrap">
        <SegmentedToggle<ExamTabName>
          ariaLabel="Exam sections"
          bubbles
          value={tab}
          onChange={setTab}
          options={[
            { value: 'key', label: 'Key' },
            { value: 'check', label: 'Check' },
            {
              value: 'results',
              label: examResults.length ? `Results ${examResults.length}` : 'Results',
            },
            { value: 'analysis', label: 'Analysis' },
          ]}
        />
      </Reveal>

      <div id="tab">
        {tab === 'key' && <KeyTab exam={exam} onDeleted={onDeleted} />}
        {tab === 'check' && (
          <CheckTab
            exam={exam}
            isWideSplit={isWideSplit}
            initialEditResult={editingResult}
            onClearInitialEdit={() => setEditingResult(null)}
            onGoToKey={() => setTab('key')}
            onGoToResults={() => setTab('results')}
          />
        )}
        {tab === 'results' && (
          <ResultsTab
            exam={exam}
            onEditResult={(res) => {
              setEditingResult(res);
              setTab('check');
              window.scrollTo(0, 0);
            }}
            onGoToCheck={() => setTab('check')}
          />
        )}
        {tab === 'analysis' && <AnalysisTab exam={exam} />}
      </div>
    </div>
  );
}
