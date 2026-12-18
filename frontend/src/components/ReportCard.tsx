import { useId } from 'react';
import { reportHTML, tableTSV, type ReportTable } from '../core/reports';
import { printHtml } from '../lib/print';
import { Button } from './Button';
import { Icon } from './Icon';
import { useToast } from './Toast';

/** A report table with Copy for Excel and Print. */
export function ReportCard({
  table,
  docTitle,
  details,
  fileBase,
  landscape,
  maxRows = 8,
}: {
  table: ReportTable;
  /** Heading on the printed page. */
  docTitle: string;
  details: string[];
  fileBase: string;
  landscape?: boolean;
  /** Rows shown on screen; the copy and print have all of them. */
  maxRows?: number;
}) {
  const { showToast } = useToast();
  const headId = useId();
  const num = new Set(table.numeric ?? []);
  const shown = table.rows.slice(0, maxRows);
  const hidden = table.rows.length - shown.length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(tableTSV(table));
      showToast('Copied · paste it into Excel or Sheets');
    } catch {
      showToast('Couldn’t copy here');
    }
  };

  const print = async () => {
    const html = reportHTML(docTitle, details, [table], { landscape });
    const res = await printHtml(html, `${table.title} - ${fileBase}.html`);
    if (res.message) showToast(res.message);
  };

  return (
    <section className="card report" aria-labelledby={headId}>
      <h3 className="h3" id={headId}>
        {table.title}
      </h3>
      {table.rows.length ? (
        <div className="reportScroll" tabIndex={0} aria-label={`${table.title} table`}>
          <table className="reportTable">
            <thead>
              <tr>
                {table.head.map((h, i) => (
                  <th key={i} scope="col" className={num.has(i) ? 'n' : undefined}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r, k) => (
                <tr key={k}>
                  {r.map((c, i) => (
                    <td key={i} className={num.has(i) ? 'n' : undefined}>
                      {c ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
              {table.foot && (
                <tr className="foot">
                  {table.foot.map((c, i) => (
                    <td key={i} className={num.has(i) ? 'n' : undefined}>
                      {c ?? ''}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="soft">Nothing to show yet.</p>
      )}
      {hidden > 0 && (
        <p className="small">
          {hidden} more row{hidden > 1 ? 's' : ''} in the copy and the printout.
        </p>
      )}
      {table.note && <p className="small">{table.note}</p>}
      <div className="adds">
        <Button variant="pill" onClick={copy} disabled={!table.rows.length}>
          <Icon name="copy" size={16} />
          Copy for Excel
        </Button>
        <Button variant="pill" onClick={print} disabled={!table.rows.length}>
          <Icon name="print" size={16} />
          Print
        </Button>
      </div>
    </section>
  );
}
