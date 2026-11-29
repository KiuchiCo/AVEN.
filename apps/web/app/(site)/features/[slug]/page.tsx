import Link from 'next/link';
import { notFound } from 'next/navigation';
import { featureBySlug, features } from '../../site-content';
import { Cta, Shot } from '../../site-parts';
import { isSignedIn } from '../../site-auth';
import { pageMeta } from '../../site-meta';
import { Ecosystem } from '../../demos/ecosystem';
import { TaskBoard } from '../../demos/task-board';
import { AiDemo } from '../../demos/ai-demo';
import { AutomationFlow } from '../../demos/automation-flow';
import { ApprovalDemo, CaptureDemo, ClientSpaceDemo, DecisionDemo, KnowledgeConfidenceDemo, MeetingDemo, OfflineDemo, RadarDemo } from '../../demos/capability-demos';
import { AnalyticsDemo, CalendarDemo, DatabaseDemo, DocumentDemo, FilesDemo, KnowledgeDemo, MessagesDemo, ProjectTimeline, RolesDemo, WhiteboardDemo } from '../../demos/feature-demos';

export const dynamicParams = false;
export function generateStaticParams() { return features.map((feature) => ({ slug: feature.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const feature = featureBySlug((await params).slug);
  return feature ? pageMeta(`/features/${feature.slug}`, `${feature.name}: ${feature.title.replace(/\.$/, '')}`, feature.intro) : {};
}

/** The hands-on demo that fits a feature, if there is one. Every demo says on screen that nothing is saved. */
const demos: Record<string, { title: string; body: string; night: boolean; render: () => React.ReactNode }> = {
  tasks: { title: 'Move a task, watch the project follow.', body: 'Progress comes from real tasks. Try the board.', night: true, render: () => <TaskBoard /> },
  projects: { title: 'Change one thing, the plan follows.', body: 'Dependencies connect the work: stretch a phase and everything after it moves; finish one and the next is ready.', night: false, render: () => <ProjectTimeline /> },
  calendar: { title: 'Pick it up. Put it down.', body: 'Move a meeting to another day and undo it if you change your mind.', night: false, render: () => <CalendarDemo /> },
  documents: { title: 'Type / and keep writing.', body: 'Add blocks without leaving the keyboard, while a teammate writes alongside you.', night: false, render: () => <DocumentDemo /> },
  databases: { title: 'One table, many views.', body: 'The same records as a table, a board, a gallery or a chart. Filter them and watch every view follow.', night: false, render: () => <DatabaseDemo /> },
  whiteboards: { title: 'Move ideas around.', body: 'Drag the notes; the task card on the board is a live link, not a copy.', night: false, render: () => <WhiteboardDemo /> },
  knowledge: { title: 'Ask the way you think.', body: 'Questions find the right page by meaning, even when no words match.', night: false, render: () => <KnowledgeDemo /> },
  files: { title: 'Drop a file in.', body: 'See what AVEN. does with a file: upload, read, make searchable, count against your storage.', night: false, render: () => <FilesDemo /> },
  messages: { title: 'Say something.', body: 'Send a message to the demo channel and see how the conversation stays live.', night: false, render: () => <MessagesDemo /> },
  analytics: { title: 'Explore the numbers.', body: 'Switch the range and point at a day. Every number comes from real tasks in your workspace.', night: false, render: () => <AnalyticsDemo /> },
  workspaces: { title: 'Try on a role.', body: 'Pick a role and see what it may do. The same rules are enforced on the server for every request.', night: false, render: () => <RolesDemo /> },
  intelligence: { title: 'Ask it something.', body: 'Answers with sources; changes only when you confirm.', night: false, render: () => <AiDemo /> },
  automations: { title: 'Watch a workflow run.', body: 'Pick a trigger and follow each step.', night: false, render: () => <AutomationFlow /> },
  decisions: { title: 'Change a decision, see what it touches.', body: 'Choose a linked item to see how it is connected, then move the launch and review the work it affects.', night: false, render: () => <DecisionDemo /> },
  meetings: { title: 'From agenda to action.', body: 'Prepare from the calendar, find the actions in your notes, and decide what becomes work.', night: false, render: () => <MeetingDemo /> },
  'project-radar': { title: 'Ask why, not just what.', body: 'Choose a warning to see the facts behind it. Finish the late task and watch the radar follow.', night: false, render: () => <RadarDemo /> },
  capture: { title: 'Capture it, then route it.', body: 'Type a request and see what AVEN. suggests and why, or triage the items already waiting.', night: false, render: () => <CaptureDemo /> },
  'ai-approvals': { title: 'Nothing changes until you say so.', body: 'Edit the proposal, approve it and undo it, or see what happens when the task changed first.', night: false, render: () => <ApprovalDemo /> },
  offline: { title: 'Lose the connection. Keep the work.', body: 'Go offline, make a few changes and reconnect. Add a clashing edit to see how you choose.', night: false, render: () => <OfflineDemo /> },
  'knowledge-confidence': { title: 'Know when to check again.', body: 'See why this item needs a look, compare the conflicting figures and confirm it.', night: false, render: () => <KnowledgeConfidenceDemo /> },
  'client-spaces': { title: 'Two views of one project.', body: 'Choose what to share, then switch to the client’s view and see only that.', night: false, render: () => <ClientSpaceDemo /> },
};

export default async function FeaturePage({ params }: { params: Promise<{ slug: string }> }) {
  const feature = featureBySlug((await params).slug);
  if (!feature) notFound();
  const signedIn = await isSignedIn();
  const number = String(features.indexOf(feature) + 1).padStart(2, '0');
  const demo = demos[feature.slug];

  return (
    <>
      <section className="site-fhero">
        <span className="site-fhero-index" aria-hidden="true">{number}</span>
        <div className="site-wrap">
          <nav className="site-breadcrumb" aria-label="Breadcrumb"><Link href="/product">Product</Link><span aria-hidden="true">/</span><span aria-current="page">{feature.name}</span></nav>
          <p className="site-kicker">{feature.group} · {feature.name}</p>
          <h1 className="site-h1" style={{ marginTop: 18 }}>{feature.title}</h1>
          <p className="site-lead" style={{ marginTop: 24 }}>{feature.intro}</p>
          <div className="site-actions">
            <Link className="site-button site-button-large" href={signedIn ? '/workspace' : '/sign-up'}>{signedIn ? 'Open AVEN.' : 'Start free'} <span className="site-arrow" aria-hidden="true">→</span></Link>
            <Link className="site-button-quiet site-button-large" href="/pricing">See plans</Link>
          </div>
        </div>
      </section>

      {feature.shot ? <section className="site-wrap" data-reveal="scale"><Shot src={feature.shot.src} alt={feature.shot.alt} priority /></section> : null}

      <section className="site-section">
        <div className="site-wrap site-fcaps">
          <div className="site-section-head" data-reveal="left">
            <p className="site-kicker">What you can do</p>
            <h2 className="site-statement">Everything {feature.name} <em>does</em>.</h2>
          </div>
          <ol>{feature.capabilities.map((item) => <li key={item.title} data-reveal><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p></li>)}</ol>
        </div>
      </section>

      {demo ? (
        <section className={`site-section${demo.night ? ' site-night' : ' site-section-sand'}`}>
          <div className="site-wrap site-split">
            <div className="site-section-head" data-reveal="left">
              <p className="site-kicker">Try it</p>
              <h2 className="site-statement">{demo.title}</h2>
              <p className="site-lead">{demo.body}</p>
              {['tasks', 'automations'].includes(feature.slug) ? <span className="site-demo-note">Demo, nothing is saved</span> : null}
            </div>
            {demo.render()}
          </div>
        </section>
      ) : null}

      <section className="site-section">
        <div className="site-wrap site-split">
          <h2 className="site-h2" data-reveal="left">The details</h2>
          <ul className="site-details">{feature.details.map((detail) => <li key={detail} data-reveal>{detail}</li>)}</ul>
        </div>
      </section>

      <section className="site-section site-night">
        <div className="site-wrap">
          <div className="site-section-head" data-reveal>
            <p className="site-kicker">Connected</p>
            <h2 className="site-statement">How {feature.name} <em>connects</em>.</h2>
            <p className="site-lead">Every part of AVEN. shares the same people, permissions and search. Explore the rest from here.</p>
          </div>
          <Ecosystem initial={feature.slug} />
        </div>
      </section>

      <Cta signedIn={signedIn} />
    </>
  );
}
