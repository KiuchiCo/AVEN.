import Link from 'next/link';
import { LegalPage } from '../legal-page';
import { pageMeta } from '../../site-meta';

export const metadata = pageMeta('/legal/terms', 'Terms of service', 'The terms for using AVEN., its plans and its AI features.');

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="29 November 2026">
      <p>These terms apply when you create an account or use AVEN. By using AVEN. you agree to them. If you use AVEN. for an organisation, you agree on its behalf.</p>

      <h2>Your account</h2>
      <p>Keep your sign-in details safe and tell us if you think someone else has used your account. You are responsible for what happens in workspaces you own, including who you invite and the role you give them.</p>

      <h2>Your content</h2>
      <p>What you create in AVEN. remains yours. You give us permission to store, process and display it only as needed to run AVEN. for you and the people you share it with, including sending it to the services listed in the <Link href="/legal/privacy">privacy policy</Link> when you use the features they provide.</p>

      <h2>Acceptable use</h2>
      <ul>
        <li>Do not use AVEN. for anything unlawful, or to store or share content you do not have the right to.</li>
        <li>Do not try to access workspaces or data you have not been given access to, or to disrupt the service.</li>
        <li>Do not use automations or webhooks to send spam or to attack other systems.</li>
      </ul>

      <h2>Plans and payment</h2>
      <p>Paid plans are billed monthly in Australian dollars through Stripe, in advance, until cancelled. Business is billed per seat. The workspace owner can change or cancel the plan from the workspace’s billing settings. Moving to a lower plan never deletes content; it only limits adding more beyond the new plan’s limits. Enterprise plans are governed by the agreement made for them.</p>

      <h2>AVEN Intelligence</h2>
      <p>AI answers can be incomplete or wrong. Check important information before you rely on it. The assistant only makes changes you confirm, and you remain responsible for what you confirm. AI use is measured in credits, with a monthly allowance that depends on your plan.</p>

      <h2>Availability and changes</h2>
      <p>We work to keep AVEN. available and your data safe, but we cannot promise that it will never be interrupted. We may improve or change features over time; if a change significantly reduces what a paid plan includes, we will tell you in advance.</p>

      <h2>Ending your use</h2>
      <p>You can stop using AVEN. and delete your account at any time, and download your data first. We may suspend accounts that seriously or repeatedly break these terms, and will tell you why where we can.</p>

      <h2>Changes to these terms</h2>
      <p>If we change these terms in a meaningful way, we will let you know before the change applies. Questions? <Link href="/contact">Contact us</Link>.</p>
    </LegalPage>
  );
}
