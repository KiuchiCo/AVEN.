import Link from 'next/link';
import { Cta } from '../site-parts';
import { isSignedIn } from '../site-auth';
import { pageMeta } from '../site-meta';

export const metadata = pageMeta('/security', 'Security and privacy', 'How AVEN. keeps your work safe, in plain words: who can see what, what the AI can and cannot do, sign-in and payments, your data, and what we do not claim.');

/**
 * Security and privacy in plain words, for people deciding whether to trust AVEN. with their work. Every statement describes what the
 * product does today (the same facts as the FAQ, the privacy policy and apps/api); nothing here is a certification or a promise.
 */
const sections = [
  {
    title: 'Who can see your work',
    points: [
      'Everything lives in a workspace, and workspaces are kept strictly apart. Nothing is shared between them.',
      'Each person has one role in a workspace: Owner, Administrator, Manager, Member or Guest. The role decides what they can see and change.',
      'AVEN. checks the role on its servers for every request. Hiding a button is never the only protection.',
      'A project can be made team-only, so only its team, its owner and the workspace’s owners and administrators can see it.',
    ],
  },
  {
    title: 'What the AI can and can’t do',
    points: [
      'AVEN Intelligence works as you, with your permissions. It can’t see anything you can’t, and it can’t read messages or team-only projects you aren’t part of.',
      'It suggests changes, such as a new task or a new due date, and shows exactly what would change. Nothing happens until you say yes, and approved changes can be undone for 7 days.',
      'It can never delete, share or change permissions.',
      'Answers are written by Google’s Gemini model: your question and the workspace content needed to answer it are sent to it. A workspace’s AI policy can limit the assistant or turn it off.',
    ],
  },
  {
    title: 'Signing in and paying',
    points: [
      'Sign-in is handled by Clerk, a specialist service. AVEN. never stores your password.',
      'Invitations only work for the email address they were sent to, once that address is verified, and they expire after 7 days.',
      'Payments are handled by Stripe. Your card details are entered on Stripe’s page and never reach AVEN.',
    ],
  },
  {
    title: 'Sharing outside your workspace',
    points: [
      'A share link lets someone read one document without an account. You decide whether they can download it, and you can turn the link off at any time.',
      'A client space shows a client only the milestones, documents and files you pick from one project. Clients never become members of your workspace.',
      'A Guest can read the workspace but can’t change anything, and can’t see team-only projects they are not on. Choose a client space when someone should see less.',
    ],
  },
  {
    title: 'Your data, your choice',
    points: [
      'Download a copy of your data from Settings at any time.',
      'Delete your account from Settings. Moving to a smaller plan never deletes anything.',
      'Important changes are recorded: every task and document keeps its history, and Business adds an audit log.',
      'Work you do offline (task changes, document writing and quick notes) stays on your device until it can be sent.',
      'There are no advertising or third-party analytics cookies, and we do not sell your information.',
    ],
  },
] as const;

export default async function SecurityPage() {
  const signedIn = await isSignedIn();
  return (
    <>
      <section className="site-page-hero">
        <div className="site-wrap site-split">
          <div>
            <p className="site-eyebrow">Security and privacy</p>
            <h1 className="site-h1">How AVEN. keeps your work safe.</h1>
          </div>
          <div>
            <p className="site-lead">In plain words: who can see your work, what the AI is allowed to do, how sign-in and payments work, and what happens to your data. These are things the product does today, not promises.</p>
            <div className="site-actions">
              <Link className="site-button-quiet site-button-large" href="/legal/privacy">Read the privacy policy</Link>
              <Link className="site-arrow-link" href="/contact?topic=privacy">Ask a security question</Link>
            </div>
          </div>
        </div>
      </section>

      {sections.map((section, index) => (
        <section key={section.title} className={`site-section${index % 2 ? ' site-section-sand' : ''}`} aria-labelledby={`security-${index}`}>
          <div className="site-wrap site-split">
            <div className="site-section-head"><h2 className="site-h2" id={`security-${index}`}>{section.title}</h2></div>
            <ul className="site-prose site-security-list">{section.points.map((point) => <li key={point}>{point}</li>)}</ul>
          </div>
        </section>
      ))}

      <section className="site-section" aria-labelledby="security-claims">
        <div className="site-wrap site-split">
          <div className="site-section-head"><h2 className="site-h2" id="security-claims">What we don’t claim</h2></div>
          <div className="site-prose">
            <p>We don’t claim security certifications such as SOC 2 or ISO 27001, and we won’t describe anything the product doesn’t do. If your organisation needs a security questionnaire answered, or details about hosting and where data is stored, <Link href="/contact?topic=privacy">ask us</Link> and we will answer directly.</p>
            <p>Teams can read more on <Link href="/teams">AVEN. for teams</Link>, and larger organisations on <Link href="/enterprise">Enterprise</Link>.</p>
          </div>
        </div>
      </section>

      <Cta signedIn={signedIn} body="Start on the Free plan, no card needed. Your work stays yours." />
    </>
  );
}
