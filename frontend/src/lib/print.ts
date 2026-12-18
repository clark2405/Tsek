/**
 * Print a page made in the app. It goes through a hidden frame so no
 * pop-up is needed; where printing is blocked, the page is saved as a
 * file to open and print.
 */
import { saveDownloadFile } from './photo';

export async function printHtml(html: string, filename: string): Promise<{ message: string }> {
  try {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
    document.body.appendChild(frame);
    await new Promise<void>((resolve, reject) => {
      frame.onload = () => resolve();
      frame.onerror = () => reject(new Error('load'));
      frame.srcdoc = html;
    });
    const win = frame.contentWindow;
    if (!win) throw new Error('no window');
    win.focus();
    win.print();
    // Leave the frame long enough for slow print dialogs to read it.
    window.setTimeout(() => frame.remove(), 60_000);
    return { message: '' };
  } catch {
    const res = await saveDownloadFile(filename, html);
    return { message: res.message };
  }
}
