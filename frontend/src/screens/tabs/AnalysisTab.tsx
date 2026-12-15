import { Chip } from '../../components/Chip';
import { Art } from '../../components/Icon';
import { Reveal } from '../../components/Reveal';
import { TSHORT } from '../../core/scoring';
import { diffLabel, discLabel, itemStats } from '../../core/stats';
import type { Exam } from '../../core/types';
import { useStore } from '../../lib/storage';

export function AnalysisTab({ exam }: { exam: Exam }) {
  const { results } = useStore();
  const examRes = results.filter((r) => r.examId === exam.id);
  const n = examRes.length;

  if (!n) {
    return (
      <Reveal index={3} className="empty">
        <Art name="hourglass" />
        <p className="soft">Item analysis shows up once papers are checked.</p>
      </Reveal>
    );
  }

  const st = itemStats(exam, results);
  const least = st
    .slice()
    .sort((a, b) => a.p - b.p)
    .slice(0, 5)
    .filter((s) => s.p < 0.75);

  return (
    <>
      <Reveal index={3} className="feature">
        <span className="over">
          {least.length ? 'Worth reteaching' : 'Nothing to reteach'}
        </span>
        {least.length ? (
          <>
            <span className="numeral">{least.map((s) => s.i + 1).join(', ')}</span>
            <p className="soft">
              {least.length > 1
                ? 'Your weakest items. Fewer than 75% of the class got each one right.'
                : 'Fewer than 75% of the class got this item right.'}
            </p>
          </>
        ) : (
          <p className="soft">
            Every item was answered right by at least 75% of the class. 🎉
          </p>
        )}
      </Reveal>

      {n < 10 && (
        <div className="note">
          <p>
            Only {n} paper{n > 1 ? 's' : ''} so far. Discrimination gets reliable at 10 or more.
          </p>
        </div>
      )}

      <Reveal as="p" index={4} className="over label">
        Item by item
      </Reveal>

      <ul className="list">
        {st.map((s) => {
          const [dlLabel, dlTone] = diffLabel(s.p);
          const [dsLabel, dsTone] = discLabel(s.D);
          const key = s.it.type === 'mc' || s.it.type === 'tf' ? s.it.key : '';
          const pPercent = Math.round(s.p * 100);
          return (
            <Reveal
              as="li"
              key={s.i}
              index={Math.min(5 + s.i, 16)}
              className="item"
            >
              <div className="ihead">
                <span className="num">{s.i + 1}</span>
                <span className="small" style={{ color: 'var(--ink)' }}>
                  {key ? `Key ${key}` : TSHORT[s.it.type]}
                </span>
                <span className="pts" style={{ color: 'var(--ink)', fontSize: 15 }}>
                  {pPercent}% right
                </span>
              </div>
              <div className={`bar${s.p < 0.5 ? ' low' : ''}`}>
                <i style={{ width: `${pPercent}%` }} />
              </div>
              <div className="adds">
                <Chip tone={dlTone}>{dlLabel}</Chip>
                <Chip tone={dsTone}>
                  {dsLabel} · {s.D.toFixed(2)}
                </Chip>
              </div>
              {s.opts && (
                <span className="small">
                  {Object.entries(s.opts)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([opt, count], idx) => (
                      <span key={opt}>
                        {idx > 0 ? ' · ' : ''}
                        {opt === key ? (
                          <b style={{ color: 'var(--mintI)' }}>
                            {opt} {count}
                          </b>
                        ) : (
                          `${opt} ${count}`
                        )}
                      </span>
                    ))}
                </span>
              )}
            </Reveal>
          );
        })}
      </ul>

      <p className="small" style={{ marginTop: 20 }}>
        Difficulty is the share who got it right. Discrimination compares the top and bottom 27% of
        scorers. If strong students missed an item, check the key or the wording.
      </p>
    </>
  );
}
