import { Link } from 'react-router-dom';
import { Art } from '../components/Icon';
import { Reveal, useNavAnim } from '../components/Reveal';
import { ThemeToggle } from '../components/ThemeToggle';

export function NotFoundPage() {
  const navAnim = useNavAnim('404');

  return (
    <main className={`wrap${navAnim ? ' anim' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <ThemeToggle />
      </div>
      <Reveal index={0} className="empty" style={{ marginTop: 24 }}>
        <Art name="papers" />
        <span className="over">404 · Page missing</span>
        <h1 className="title">This paper slipped off the stack.</h1>
        <p className="soft">
          We couldn’t find that page. Head back to the landing page or open your exams list.
        </p>
        <div className="adds" style={{ justifyContent: 'center', marginTop: 8 }}>
          <Link to="/" className="btn pri press">
            Go home
          </Link>
          <Link to="/app" className="btn ghost press">
            Open exams
          </Link>
        </div>
      </Reveal>
    </main>
  );
}
