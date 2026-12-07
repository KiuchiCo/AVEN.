import Link from 'next/link';
import { LegalPage } from '../legal-page';
import { pageMeta } from '../../site-meta';

export const metadata = pageMeta('/legal/privacy', 'Privacy policy', 'What AVEN. collects, why, which services help run it, and the choices you have.');

/** Describes what the code does (see AVEN_GUIDE.txt, Part B9). Change this page when the data AVEN. handles changes. */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="7 December 2026">
      <p>This policy explains what information AVEN. handles when you use the website and the app, why, and what you can do about it. We have written it in plain language.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your name, email address and the settings you choose, such as language, time zone, appearance and where the navigation dock sits.</li>
        <li><strong>Your content:</strong> everything you and your workspace create or upload: tasks, projects, documents, databases, events, files, knowledge, messages, whiteboards, automations and AI conversations.</li>
        <li><strong>Billing details:</strong> your plan, number of seats and payment status. Card details are entered on Stripe’s page and never reach AVEN.</li>
        <li><strong>Technical information:</strong> the minimum needed to keep the service running and secure, such as error reports from your browser (with addresses reduced to a page pattern) and request logs.</li>
        <li><strong>Messages to us:</strong> what you send through the contact form, which is delivered to our inbox by email and not stored in the app.</li>
      </ul>

      <h2>How we use it</h2>
      <p>To provide AVEN. to you and your workspace, to keep it secure, to bill paid plans, to send the notifications you have chosen, and to answer you when you contact us. We do not sell your information and we do not use it for advertising.</p>

      <h2>Services that help run AVEN.</h2>
      <p>Some parts of AVEN. are provided by specialist services. They receive only what they need for their part:</p>
      <ul>
        <li><strong>Clerk</strong> handles sign-in and account security.</li>
        <li><strong>Stripe</strong> handles payments for paid plans.</li>
        <li><strong>Google (Gemini)</strong> generates AVEN Intelligence answers. When you use the assistant, your question and the workspace content it needs to answer are sent to it.</li>
        <li><strong>Tavily</strong> runs web searches when the assistant needs current information. Only the search query is sent.</li>
        <li><strong>Resend</strong> delivers emails such as invitations, notifications and contact-form messages.</li>
        <li><strong>Google Calendar or Microsoft Outlook</strong>, only if you connect them, to bring your events into AVEN. and, only if you turn it on, to send events made in AVEN. to that calendar. You can disconnect at any time.</li>
        <li><strong>An embeddings service</strong>, where search by meaning is turned on, receives the text of workspace items so they can be found by meaning.</li>
        <li><strong>Apple and browser push services</strong> deliver the push notifications you have turned on.</li>
        <li><strong>An error-monitoring service</strong> may receive error reports, with personal details and addresses removed first.</li>
      </ul>

      <h2>Cookies and storage in your browser</h2>
      <p>AVEN. uses only what it needs to work. There are no advertising or third-party analytics cookies.</p>
      <ul>
        <li>Sign-in cookies set by Clerk, which keep you signed in.</li>
        <li><code>aven-lang</code>, which remembers your language, <code>aven-tz</code>, which remembers the time zone you chose, and <code>aven-workspace-id</code>, which remembers the workspace you last opened.</li>
        <li><code>aven-experience</code> (and <code>aven-experience-preview</code> when an audience is previewed), which keep the choices you make on the website so it can adapt to you. They stay in your browser; the choices are sent to AVEN. without your name or account to pick what to show, and AVEN. counts which pages and options are used, also without identifying you.</li>
        <li>Browser storage for your appearance preference, and for work saved while offline until it can be sent.</li>
      </ul>

      <h2>Who can see your content</h2>
      <p>Content belongs to the workspace it was created in. People see it according to their role in that workspace, and every request is checked on our servers. A document is visible outside the workspace only if someone with permission creates a share link, which can be turned off at any time.</p>

      <h2>Your choices</h2>
      <ul>
        <li>Change your details, language and notification preferences in Settings.</li>
        <li>Download a copy of your data from Settings at any time.</li>
        <li>Delete your account from Settings. Workspaces you own that have other members or a paid plan must be handed over or deleted first. Workspaces you own alone are deleted with their files. In shared workspaces, what you wrote stays for the other members and is shown as from “Deleted user”. Your sign-in account at Clerk is removed only if you ask for that.</li>
        <li>Disconnect a calendar from Settings → Connected apps.</li>
      </ul>

      <h2>Questions</h2>
      <p>For anything about privacy, including requests about your information, <Link href="/contact?topic=privacy">contact us</Link> and choose “Privacy and data”.</p>
    </LegalPage>
  );
}
