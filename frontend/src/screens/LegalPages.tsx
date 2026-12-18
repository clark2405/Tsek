import { HANDWRITING_READING_LIVE } from '../lib/features';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { Reveal, useNavAnim } from '../components/Reveal';
import { ThemeToggle } from '../components/ThemeToggle';

export function PrivacyPage() {
  const navAnim = useNavAnim('privacy');

  return (
    <main className={`legalShell${navAnim ? ' anim' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Link to="/" className="back press">
          <Icon name="chevronLeft" size={20} />
          Back to Tsek
        </Link>
        <ThemeToggle />
      </div>

      <div className="legalGrid">
        <div className="legalSidebar">
          <Reveal as="p" index={0} className="over">
            Legal · Philippines
          </Reveal>
          <Reveal index={1} clip className="headRow">
            <h1 className="title">Privacy Policy</h1>
          </Reveal>
          <p className="small">
            Effective 15 December 2026 · Aligned with the Philippine Data Privacy Act of 2012
            (Republic Act No. 10173)
          </p>
        </div>

        <div className="legalBody">
        <section className="legalSection">
          <h2 className="h3">1. Why this policy exists</h2>
          <p className="soft">
            Tsek helps teachers prepare answer keys, check student answer sheets, and compute class
            mastery (MPS) and item analysis. Because exams contain student names and scores, we
            process personal information strictly in accordance with the Data Privacy Act of 2012
            (Republic Act No. 10173), its Implementing Rules and Regulations, and issuances of the
            National Privacy Commission (NPC).
          </p>
        </section>

        <section className="legalSection">
          <h2 className="h3">2. Roles: Teacher / School and Tsek</h2>
          <p className="soft">
            For student names, sections, answers, and scores you enter or scan, you (or your
            school) act as the <strong>Personal Information Controller (PIC)</strong> determining the
            educational purpose of the assessment. Tsek acts as a{' '}
            <strong>Personal Information Processor (PIP)</strong> for your classroom records and as a
            PIC for your own teacher account details.
          </p>
        </section>

        <section className="legalSection">
          <h2 className="h3">3. Information we collect and store</h2>
          <ul>
            <li>
              <strong>Teacher account data:</strong> Email address, display name (such as “Ma’am
              Reyes”), school name, grade levels, and class sections you provide during sign-in or
              onboarding.
            </li>
            <li>
              <strong>Classroom exam data:</strong> Answer keys, student names, sections, transcribed
              answers, item marks, and computed scores.
            </li>
            <li>
              <strong>Answer-sheet photos:</strong> Shaded bubbles on a printed Tsek sheet are read
              on your phone. That photo <strong>never leaves your device</strong> and is not saved.
              In stack mode, the live camera picture is looked at on your phone to find each
              sheet, and is not sent or saved.
              {HANDWRITING_READING_LIVE
                ? ' When you are signed in, '
                : ' Reading handwriting is not switched on yet. When it is, and you are signed in, '}
              only the pictures of the written answers (or, for a paper that is not a Tsek sheet,
              the photo, made smaller in your browser) are sent securely to Tsek’s server once and
              read by Claude, an AI model made by Anthropic, which acts as our sub-processor. Tsek{' '}
              <strong>does not keep these pictures</strong> after they are read; only the answers
              are saved, each marked as Claude’s suggestion so you can check it. If you ask Claude
              to draft a remedial quiz, only the test’s questions and answer key and the share of
              the class that got each one right are sent; no names or papers.
            </li>
            <li>
              <strong>Signed in:</strong> Your exams, results and class lists are kept on your phone, so Tsek
              works without signal, and are synced to Tsek’s database (hosted by Supabase, our
              sub-processor) whenever you are online, so they are on every device you sign in
              to. When you delete an exam, a paper or a class list, its contents are removed from the database
              at once; a blank marker stays for up to 30 days so your other devices delete it too.
            </li>
            <li>
              <strong>Guest mode:</strong> If you use Tsek without signing in, your exams, scores and class lists
              stay solely in your own browser’s <code>localStorage</code> until you clear them or
              move them into an account.
            </li>
          </ul>
        </section>

        <section className="legalSection">
          <h2 className="h3">4. Security &amp; access control</h2>
          <p className="soft">
            Account records are protected with authenticated access controls and row-level isolation
            so only the signed-in teacher can read, edit, export, or delete their own exams and
            student results. We never sell student or teacher data or use student papers for
            advertising.
          </p>
        </section>

        <section className="legalSection">
          <h2 className="h3">5. Rights of data subjects under RA 10173</h2>
          <p className="soft">
            Under the Data Privacy Act of 2012, teachers, students, and parents/guardians through
            their school have the right to:
          </p>
          <ul>
            <li>Be informed about how personal data is collected and processed;</li>
            <li>Access and obtain a portable copy (CSV/JSON) of stored exam records;</li>
            <li>Rectify inaccurate student names, transcribed answers, or scores at any time;</li>
            <li>Object to processing or request erasure/blocking of exams or entire accounts;</li>
            <li>File a complaint or claim damages under RA 10173 when warranted.</li>
          </ul>
        </section>

        <section className="legalSection">
          <h2 className="h3">6. Retention &amp; deletion</h2>
          <p className="soft">
            Teachers can delete individual checked papers, delete whole exams, or clear browser
            guest data at any time. Deleting an exam immediately removes all student results attached
            to it.
          </p>
        </section>
        </div>
      </div>
    </main>
  );
}

export function TermsPage() {
  const navAnim = useNavAnim('terms');

  return (
    <main className={`legalShell${navAnim ? ' anim' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Link to="/" className="back press">
          <Icon name="chevronLeft" size={20} />
          Back to Tsek
        </Link>
        <ThemeToggle />
      </div>

      <div className="legalGrid">
        <div className="legalSidebar">
          <Reveal as="p" index={0} className="over">
            Legal · Classroom Use
          </Reveal>
          <Reveal index={1} clip className="headRow">
            <h1 className="title">Terms of Use</h1>
          </Reveal>
          <p className="small">Effective 15 December 2026</p>
        </div>

        <div className="legalBody">
        <section className="legalSection">
          <h2 className="h3">1. Teacher confirmation rule</h2>
          <p className="soft">
            Tsek assists with transcription, automatic marking, and item analysis, but{' '}
            <strong>you are the final grader</strong>. You agree to review flagged answers, AI-suggested
            essay scores, and totals before saving or recording official student grades.
          </p>
        </section>

        <section className="legalSection">
          <h2 className="h3">2. Lawful classroom authority</h2>
          <p className="soft">
            You confirm that you are authorized by your school or students/guardians to check and
            store the assessment records you upload or type into Tsek, in compliance with the
            Philippine Data Privacy Act of 2012 (Republic Act No. 10173).
          </p>
        </section>

        <section className="legalSection">
          <h2 className="h3">3. Your content stays yours</h2>
          <p className="soft">
            You retain full ownership of your answer keys, questions, rubrics, and exported grade
            sheets. Tsek grants you a non-exclusive license to use the web application and printable
            answer sheets for your classes.
          </p>
        </section>

        <section className="legalSection">
          <h2 className="h3">4. Fair use &amp; availability</h2>
          <p className="soft">
            Do not attempt to disrupt Tsek, bypass authentication or rate limits, or upload unlawful
            content. Tsek is provided “as is” with offline browser persistence to help protect against
            classroom network drops; teachers should keep exported CSV backups of official records.
          </p>
        </section>

        <section className="legalSection">
          <h2 className="h3">5. Governing law</h2>
          <p className="soft">
            These Terms are governed by the laws of the Republic of the Philippines. Questions about
            these Terms or our <Link to="/privacy">Privacy Policy</Link> can be raised through the
            Tsek repository or support channel.
          </p>
        </section>
        </div>
      </div>
    </main>
  );
}
