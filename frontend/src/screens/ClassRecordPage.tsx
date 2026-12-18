import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Art } from '../components/Icon';
import { ReportCard } from '../components/ReportCard';
import { Reveal } from '../components/Reveal';
import { classRecord, COMPONENT_LABEL, WEIGHT_PRESETS } from '../core/deped';
import { classRecordTable } from '../core/reports';
import { listFor, matchName } from '../core/roster';
import type { Exam } from '../core/types';
import { useAuth } from '../lib/auth';
import { useStore } from '../lib/storage';
import { AppTopBar } from './AppShell';

const PRESET_KEY = 'tsek.recordWeights.v1';

/** A first guess at the weights from the subject's name; the teacher can change it. */
export function guessPreset(subject: string): string {
  const s = subject.toLowerCase();
  if (/\b(math|mathematics|science|sci)\b/.test(s)) return 'scimath';
  if (/\b(mapeh|music|arts?|p\.?e\.?|health|tle|epp|tvl)\b/.test(s)) return 'mapeh';
  return 'lang';
}

interface Group {
  key: string;
  subject: string;
  section: string;
  quarter: number | null;
  exams: Exam[];
}

function groupsOf(exams: Exam[]): Group[] {
  const map = new Map<string, Group>();
  for (const e of exams) {
    if (!e.component) continue;
    const subject = e.subject.trim();
    const section = e.section.trim();
    const quarter = e.quarter ?? null;
    const key = [subject.toLowerCase(), section.toLowerCase(), quarter ?? ''].join('|');
    const g = map.get(key) ?? { key, subject, section, quarter, exams: [] };
    g.exams.push(e);
    map.set(key, g);
  }
  return [...map.values()].sort(
    (a, b) =>
      a.subject.localeCompare(b.subject) ||
      a.section.localeCompare(b.section, undefined, { numeric: true }) ||
      (a.quarter ?? 9) - (b.quarter ?? 9)
  );
}

function groupLabel(g: Group): string {
  return [
    g.subject || 'No subject',
    g.section || 'No section',
    g.quarter ? `Quarter ${g.quarter}` : 'Quarter not set',
  ].join(' · ');
}

function readPresets(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(PRESET_KEY) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export function ClassRecordPage() {
  const { exams, results } = useStore();
  const { profile } = useAuth();
  const groups = useMemo(() => groupsOf(exams), [exams]);
  const [pick, setPick] = useState<string>('');
  const [presets, setPresets] = useState<Record<string, string>>(readPresets);

  const group = groups.find((g) => g.key === pick) ?? groups[0];
  const presetId = group ? presets[group.key] || guessPreset(group.subject) : 'lang';
  const preset = WEIGHT_PRESETS.find((p) => p.id === presetId) ?? WEIGHT_PRESETS[0]!;

  const setPreset = (id: string) => {
    if (!group) return;
    const next = { ...presets, [group.key]: id };
    setPresets(next);
    try {
      localStorage.setItem(PRESET_KEY, JSON.stringify(next));
    } catch {
      /* Private mode: keep it for this visit. */
    }
  };

  const untagged = exams.filter((e) => !e.component).length;

  return (
    <main className="wrap">
      <AppTopBar />
      <Link to="/app" className="back press">
        <Icon name="chevronLeft" size={20} />
        Exams
      </Link>
      <Reveal as="p" index={0} className="over">
        Quarterly grades
      </Reveal>
      <Reveal index={1} clip className="headRow">
        <h1 className="title">Class record</h1>
      </Reveal>

      {!group ? (
        <Reveal index={2} className="empty">
          <Art name="papers" />
          <p className="soft">
            On an exam’s Key tab, set the quarter and what it counts as (Written Work, Performance
            Tasks or Quarterly Assessment). Its scores then show up here, weighted and transmuted.
          </p>
          <Link to="/app" className="btn ghost press">
            Back to exams
          </Link>
        </Reveal>
      ) : (
        <ClassRecordBody
          group={group}
          groups={groups}
          onPick={setPick}
          presetId={preset.id}
          onPreset={setPreset}
          untagged={untagged}
          details={[profile?.school, profile?.displayName || profile?.name]}
          results={results}
        />
      )}
    </main>
  );
}

function ClassRecordBody({
  group,
  groups,
  onPick,
  presetId,
  onPreset,
  untagged,
  details,
  results,
}: {
  group: Group;
  groups: Group[];
  onPick: (key: string) => void;
  presetId: string;
  onPreset: (id: string) => void;
  untagged: number;
  details: (string | undefined)[];
  results: ReturnType<typeof useStore>['results'];
}) {
  const { classLists } = useStore();
  const preset = WEIGHT_PRESETS.find((p) => p.id === presetId) ?? WEIGHT_PRESETS[0]!;
  const roster = listFor(classLists, group.section);
  // With a class list, each paper goes under the learner's listed name.
  const named = roster
    ? results.map((r) => {
        const m = matchName(r.name, roster.names);
        return m ? { ...r, name: m.name } : r;
      })
    : results;
  const rec = classRecord(group.exams, named, preset.weights, roster?.names);
  const table = classRecordTable(rec);
  const missingPapers = rec.students.reduce((s, st) => s + st.missing, 0);

  return (
    <>
      <Reveal index={2} className="card reportPick">
        <label className="field">
          <span className="fieldLabel">Class and quarter</span>
          <select className="in" value={group.key} onChange={(e) => onPick(e.target.value)}>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {groupLabel(g)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="fieldLabel">Weights</span>
          <select className="in" value={preset.id} onChange={(e) => onPreset(e.target.value)}>
            {WEIGHT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}: {p.weights.ww}/{p.weights.pt}/{p.weights.qa}
              </option>
            ))}
          </select>
        </label>
        <ul className="reportWeights small">
          {rec.components.map((c) => (
            <li key={c.component}>
              {COMPONENT_LABEL[c.component]} {c.weight}%: {c.columns.length} exam
              {c.columns.length === 1 ? '' : 's'}
            </li>
          ))}
        </ul>
      </Reveal>

      {missingPapers > 0 && (
        <div className="note">
          <p>
            {missingPapers} missing paper{missingPapers > 1 ? 's' : ''} count as zero.{' '}
            {roster
              ? 'Names are matched to your class list.'
              : 'A learner whose name is spelled differently on two papers shows up twice: add a class list, or fix the name on the Results tab.'}
          </p>
        </div>
      )}
      {untagged > 0 && (
        <p className="small">
          {untagged} exam{untagged > 1 ? 's are' : ' is'} not in any class record. Set what it
          counts as on its Key tab.
        </p>
      )}

      <ReportCard
        table={table}
        docTitle="Class record"
        details={[
          groupLabel(group),
          `${preset.label} (${preset.weights.ww}/${preset.weights.pt}/${preset.weights.qa})`,
          ...details,
        ].filter((x): x is string => Boolean(x))}
        fileBase={groupLabel(group).replace(/[^\w -]+/g, '')}
        landscape
        maxRows={60}
      />
      <p className="small" style={{ marginTop: 16 }}>
        These follow the common class record layout. Division templates differ, so check a few
        grades against yours the first time.
      </p>
    </>
  );
}
