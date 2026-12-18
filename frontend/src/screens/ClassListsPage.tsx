import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Reveal } from '../components/Reveal';
import { useToast } from '../components/Toast';
import { listFor, parseClassList } from '../core/roster';
import { useAuth } from '../lib/auth';
import { useStore } from '../lib/storage';
import { AppTopBar } from './AppShell';

export function ClassListsPage() {
  const { exams, classLists, saveClassList, deleteClassList } = useStore();
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [section, setSection] = useState('');
  const [text, setText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const knownSections = useMemo(() => {
    const all = [
      ...(profile?.sections ?? []),
      ...exams.map((e) => e.section),
      ...classLists.map((c) => c.section),
    ]
      .map((s) => s.trim())
      .filter(Boolean);
    const seen = new Set<string>();
    return all.filter((s) => {
      const k = s.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [profile?.sections, exams, classLists]);

  const names = parseClassList(text);
  const existing = listFor(classLists, section);

  const edit = (sec: string) => {
    const list = listFor(classLists, sec);
    setSection(sec);
    setText(list ? list.names.join('\n') : '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const save = () => {
    if (!section.trim() || !names.length) return;
    saveClassList(section, names);
    showToast(`Saved ${names.length} learner${names.length > 1 ? 's' : ''} for ${section.trim()}`);
    setText('');
    setSection('');
  };

  return (
    <main className="wrap">
      <AppTopBar />
      <Link to="/app" className="back press">
        <Icon name="chevronLeft" size={20} />
        Exams
      </Link>
      <Reveal as="p" index={0} className="over">
        Names on papers
      </Reveal>
      <Reveal index={1} clip className="headRow">
        <h1 className="title">Class lists</h1>
      </Reveal>

      <Reveal index={2} className="card reportPick">
        <p className="small">
          Paste each section’s names, one per line. You can copy the name column straight from
          your SF1 or class record: numbers, LRNs and the Boys and Girls headings are left out.
          Tsek then matches the name on each paper to the list, and shows who has no paper yet.
        </p>
        <label className="field">
          <span className="fieldLabel">Section</span>
          <input
            className="in"
            list="tsek-known-sections"
            value={section}
            placeholder="6 - Sampaguita"
            onChange={(e) => setSection(e.target.value)}
          />
        </label>
        <datalist id="tsek-known-sections">
          {knownSections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <label className="field">
          <span className="fieldLabel">Names</span>
          <textarea
            className="in"
            rows={8}
            value={text}
            placeholder={'Dela Cruz, Juan M.\nSantos, Ana Marie\n…'}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <p className="small" role="status">
          {names.length
            ? `${names.length} learner${names.length > 1 ? 's' : ''}${existing ? `, replacing the ${existing.names.length} saved for this section` : ''}.`
            : 'No names yet.'}
        </p>
        <div className="adds">
          <Button variant="pri" onClick={save} disabled={!section.trim() || !names.length}>
            <Icon name="check" size={18} strokeWidth={2.6} />
            Save list
          </Button>
        </div>
      </Reveal>

      <Reveal as="p" index={3} className="over label">
        Saved lists
      </Reveal>
      {classLists.length ? (
        <ul className="list">
          {classLists
            .slice()
            .sort((a, b) => a.section.localeCompare(b.section, undefined, { numeric: true }))
            .map((c) => (
              <li key={c.id} className="card classListRow">
                <span>
                  <span className="h3" style={{ display: 'block', fontSize: 16 }}>
                    {c.section || 'No section'}
                  </span>
                  <span className="small">
                    {c.names.length} learner{c.names.length === 1 ? '' : 's'}
                  </span>
                </span>
                <span className="adds">
                  <Button variant="pill" onClick={() => edit(c.section)}>
                    <Icon name="edit" size={16} />
                    Edit
                  </Button>
                  <Button
                    variant="pill"
                    danger={confirmDelete === c.id}
                    onClick={() => {
                      if (confirmDelete !== c.id) {
                        setConfirmDelete(c.id);
                        return;
                      }
                      deleteClassList(c.id);
                      setConfirmDelete(null);
                      showToast(`Deleted the list for ${c.section}`);
                    }}
                  >
                    <Icon name="trash" size={16} />
                    {confirmDelete === c.id ? 'Tap again to delete' : 'Delete'}
                  </Button>
                </span>
              </li>
            ))}
        </ul>
      ) : (
        <p className="soft">No class lists yet.</p>
      )}
    </main>
  );
}
