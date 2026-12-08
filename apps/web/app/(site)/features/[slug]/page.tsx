import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';
import { featureBySlug, features, type Feature } from '../../site-content';
import { Cta, ModuleGrid, Shot } from '../../site-parts';
import { isSignedIn } from '../../site-auth';
import { pageMeta } from '../../site-meta';
import { Ecosystem } from '../../demos/ecosystem';
import { TaskBoard } from '../../demos/task-board';
import { AiDemo } from '../../demos/ai-demo';
import { AutomationFlow } from '../../demos/automation-flow';
import { ApprovalDemo, CaptureDemo, ClientSpaceDemo, DecisionDemo, KnowledgeConfidenceDemo, MeetingDemo, OfflineDemo, RadarDemo } from '../../demos/capability-demos';
import { AnalyticsDemo, CalendarDemo, DatabaseDemo, DocumentDemo, FilesDemo, KnowledgeDemo, MessagesDemo, ProjectTimeline, RolesDemo, WhiteboardDemo } from '../../demos/feature-demos';
import { AgentRoster, ApprovalBounds, ConfidenceScale, DecisionRegister, MeetingTimeline, OfflineLedger, RadarStack, SchemaStrip, TaskAnatomy } from '../../demos/feature-signatures';
import '../../site-features.css';
import { getExperience } from '../../../experience/server';
import { featureOfSlug } from '../../../experience/shared';
import { PageViewed } from '../../../experience/site-experience-button';

export const dynamicParams = false;
export function generateStaticParams() { return features.map((feature) => ({ slug: feature.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const feature = featureBySlug((await params).slug);
  return feature ? pageMeta(`/features/${feature.slug}`, `${feature.name}: ${feature.title.replace(/\.$/, '')}`, feature.intro) : {};
}

/** The hands-on demo that fits a feature. Every demo says on screen that nothing is saved (`note` adds that line for demos that do not). */
type Demo = { title: string; body: string; note?: boolean; render: () => ReactNode };
const demos: Record<string, Demo> = {
  tasks: { title: 'Move a task, watch the project follow.', body: 'Progress comes from real tasks. Try the board.', note: true, render: () => <TaskBoard /> },
  projects: { title: 'Change one thing, the plan follows.', body: 'Stretch a phase and everything after it moves; finish one and the next is ready.', render: () => <ProjectTimeline /> },
  calendar: { title: 'Pick it up. Put it down.', body: 'Move a meeting to another day and undo it if you change your mind.', render: () => <CalendarDemo /> },
  documents: { title: 'Type / and keep writing.', body: 'Add blocks without leaving the keyboard, while a teammate writes alongside you.', render: () => <DocumentDemo /> },
  databases: { title: 'One table, many views.', body: 'Filter by owner and switch the view: every view follows.', render: () => <DatabaseDemo /> },
  whiteboards: { title: 'Move ideas around.', body: 'Drag the notes; the task card on the board is a live link, not a copy.', render: () => <WhiteboardDemo /> },
  knowledge: { title: 'Ask the way you think.', body: 'Questions find the right page by meaning, even when no words match.', render: () => <KnowledgeDemo /> },
  files: { title: 'Drop a file in.', body: 'Upload, read, make searchable, count against your storage.', render: () => <FilesDemo /> },
  messages: { title: 'Say something.', body: 'Send a message to the demo channel and see the conversation stay live.', render: () => <MessagesDemo /> },
  analytics: { title: 'Explore the numbers.', body: 'Switch the range and point at a day.', render: () => <AnalyticsDemo /> },
  workspaces: { title: 'Try on a role.', body: 'Pick a role and see what it may do. The same rules are enforced on the server for every request.', render: () => <RolesDemo /> },
  intelligence: { title: 'Ask it something.', body: 'Answers with sources; changes only when you confirm.', render: () => <AiDemo /> },
  automations: { title: 'Watch a workflow run.', body: 'Pick a trigger and follow each step, or watch one fail.', note: true, render: () => <AutomationFlow /> },
  decisions: { title: 'Change a decision, see what it touches.', body: 'Choose a linked item to see how it is connected, then move the launch and review the work it affects.', render: () => <DecisionDemo /> },
  meetings: { title: 'From agenda to action.', body: 'Prepare from the calendar, find the actions in your notes, and decide what becomes work.', render: () => <MeetingDemo /> },
  'project-radar': { title: 'Ask why, not just what.', body: 'Choose a warning to see the facts behind it. Finish the late task and watch the radar follow.', render: () => <RadarDemo /> },
  capture: { title: 'Capture it, then route it.', body: 'Type a request and see what AVEN. suggests and why, or triage what is waiting.', render: () => <CaptureDemo /> },
  'ai-approvals': { title: 'Nothing changes until you say so.', body: 'Edit the proposal, approve it and undo it, or see what happens when the task changed first.', render: () => <ApprovalDemo /> },
  offline: { title: 'Lose the connection. Keep the work.', body: 'Go offline, make a few changes and reconnect. Add a clashing edit to see how you choose.', render: () => <OfflineDemo /> },
  'knowledge-confidence': { title: 'Know when to check again.', body: 'See why this item needs a look, compare the conflicting figures and confirm it.', render: () => <KnowledgeConfidenceDemo /> },
  'client-spaces': { title: 'Two views of one project.', body: 'Choose what to share, then switch to the client’s view and see only that.', render: () => <ClientSpaceDemo /> },
};

/**
 * How each feature page is composed. The functionality decides the page: where the demo sits (as the hero, beside it, or further down),
 * how its capabilities are told (a numbered ledger, a process rail, large statements, columns or sticky notes), which signature visual
 * it gets, and in what order. Nothing is forced to have the same sections.
 */
type Hero = 'editorial' | 'centred' | 'split' | 'flip' | 'stage' | 'index' | 'timeline' | 'paper';
type Caps = 'ledger' | 'rail' | 'statements' | 'columns' | 'notes' | 'none';
type Section = 'shot' | 'caps' | 'demo' | 'demo-wide' | 'sig' | 'details';
type Layout = { hero: Hero; visual?: 'demo' | 'shot' | 'sig'; heroClass?: string; tone?: 'night' | 'sand'; caps: Caps; sig?: () => ReactNode; order: Section[]; details: 'checks' | 'fine' | 'quote' };
const layouts: Record<string, Layout> = {
  tasks: { hero: 'stage', visual: 'demo', tone: 'night', caps: 'columns', sig: () => <TaskAnatomy />, order: ['sig', 'shot', 'caps', 'details'], details: 'fine' },
  projects: { hero: 'split', visual: 'demo', caps: 'rail', order: ['shot', 'caps', 'details'], details: 'quote' },
  'project-radar': { hero: 'split', visual: 'sig', heroClass: 'is-signal', caps: 'ledger', sig: () => <RadarStack />, order: ['demo-wide', 'caps', 'details'], details: 'checks' },
  calendar: { hero: 'stage', visual: 'shot', caps: 'columns', order: ['demo', 'caps', 'details'], details: 'fine' },
  meetings: { hero: 'timeline', caps: 'columns', sig: () => <MeetingTimeline />, order: ['demo', 'caps', 'details'], details: 'checks' },
  capture: { hero: 'flip', visual: 'demo', caps: 'rail', order: ['caps', 'details'], details: 'checks' },
  documents: { hero: 'paper', caps: 'statements', order: ['demo', 'caps', 'shot', 'details'], details: 'fine' },
  databases: { hero: 'stage', visual: 'demo', caps: 'columns', sig: () => <SchemaStrip />, order: ['sig', 'caps', 'details'], details: 'fine' },
  whiteboards: { hero: 'stage', visual: 'demo', tone: 'sand', caps: 'notes', order: ['caps', 'details'], details: 'fine' },
  offline: { hero: 'split', visual: 'demo', caps: 'none', sig: () => <OfflineLedger />, order: ['sig', 'details'], details: 'checks' },
  knowledge: { hero: 'centred', caps: 'rail', order: ['demo-wide', 'caps', 'details'], details: 'checks' },
  'knowledge-confidence': { hero: 'index', caps: 'ledger', sig: () => <ConfidenceScale />, order: ['sig', 'demo', 'caps', 'details'], details: 'checks' },
  decisions: { hero: 'stage', visual: 'sig', heroClass: 'is-register', caps: 'ledger', sig: () => <DecisionRegister />, order: ['demo', 'caps', 'details'], details: 'quote' },
  files: { hero: 'flip', visual: 'demo', caps: 'columns', order: ['caps', 'details'], details: 'checks' },
  intelligence: { hero: 'split', visual: 'demo', tone: 'night', caps: 'columns', sig: () => <AgentRoster />, order: ['sig', 'caps', 'details'], details: 'fine' },
  'ai-approvals': { hero: 'flip', visual: 'demo', caps: 'rail', sig: () => <ApprovalBounds />, order: ['sig', 'caps'], details: 'fine' },
  pulse: { hero: 'index', caps: 'ledger', order: ['caps', 'details'], details: 'checks' },
  'context-graph': { hero: 'index', caps: 'rail', order: ['caps', 'details'], details: 'checks' },
  'universal-command': { hero: 'index', caps: 'rail', order: ['caps', 'details'], details: 'fine' },
  'mission-control': { hero: 'index', caps: 'columns', order: ['caps', 'details'], details: 'checks' },
  memory: { hero: 'index', caps: 'ledger', order: ['caps', 'details'], details: 'checks' },
  marketplace: { hero: 'index', caps: 'columns', order: ['caps', 'details'], details: 'fine' },
  'adaptive-experience': { hero: 'index', caps: 'statements', order: ['caps', 'details'], details: 'fine' },
  messages: { hero: 'split', visual: 'demo', caps: 'columns', order: ['caps', 'details'], details: 'checks' },
  'client-spaces': { hero: 'index', caps: 'ledger', order: ['demo-wide', 'caps', 'details'], details: 'checks' },
  automations: { hero: 'stage', visual: 'demo', tone: 'sand', caps: 'rail', order: ['caps', 'details'], details: 'fine' },
  analytics: { hero: 'stage', visual: 'demo', caps: 'statements', order: ['caps', 'details'], details: 'quote' },
  workspaces: { hero: 'split', visual: 'demo', caps: 'ledger', order: ['caps', 'details'], details: 'checks' },
};

function DemoCaption({ demo }: { demo: Demo }) {
  return (
    <div className="site-fx-caption">
      <p className="site-kicker">Try it</p>
      <p><strong>{demo.title}</strong> {demo.body}</p>
      {demo.note ? <span className="site-demo-note">Demo, nothing is saved</span> : null}
    </div>
  );
}

function Hero({ feature, layout, demo, signedIn }: { feature: Feature; layout: Layout; demo: Demo; signedIn: boolean }) {
  const crumb = <nav className="site-breadcrumb" aria-label="Breadcrumb"><Link href="/product">Product</Link><span aria-hidden="true">/</span><span aria-current="page">{feature.name}</span></nav>;
  const actions = (
    <div className="site-actions">
      <Link className="site-button site-button-large" href={signedIn ? '/workspace' : '/sign-up'}>{signedIn ? 'Open AVEN.' : 'Start free'} <span className="site-arrow" aria-hidden="true">→</span></Link>
      <Link className="site-button-quiet site-button-large" href="/pricing">See plans</Link>
    </div>
  );
  const kicker = <p className="site-kicker">{feature.group} · {feature.name}</p>;
  // Every hero carries the feature's number, top right, set in the display face.
  const number = String(features.findIndex((item) => item.slug === feature.slug) + 1).padStart(2, '0');
  const top = <div className="site-fx-top">{crumb}<span className="site-fx-index" data-n={number} aria-hidden="true" /></div>;
  const visual = layout.visual === 'demo' ? <div className="site-fx-visual">{layout.hero === 'stage' ? <DemoCaption demo={demo} /> : null}{demo.render()}{layout.hero === 'stage' ? null : <DemoCaption demo={demo} />}</div>
    : layout.visual === 'sig' && layout.sig ? <div className="site-fx-visual">{layout.sig()}</div>
    : layout.visual === 'shot' && feature.shot ? <div className="site-fx-visual"><Shot src={feature.shot.src} alt={feature.shot.alt} priority /></div> : null;
  const tone = `${layout.tone === 'night' ? ' site-night' : layout.tone === 'sand' ? ' site-section-sand' : ''}${layout.heroClass ? ` ${layout.heroClass}` : ''}`;

  if (layout.hero === 'index') {
    return (
      <section className="site-fhero">
        <span className="site-fhero-index" aria-hidden="true">{number}</span>
        <div className="site-wrap">{crumb}{kicker}<h1 className="site-h1" style={{ marginTop: 18 }}>{feature.title}</h1><p className="site-lead" style={{ marginTop: 24 }}>{feature.intro}</p>{actions}</div>
      </section>
    );
  }
  if (layout.hero === 'split' || layout.hero === 'flip') {
    return (
      <section className={`site-fx-hero site-fx-split${layout.hero === 'flip' ? ' is-flip' : ''}${tone}`}>
        <div className="site-wrap">
          {top}
          <div className="site-fx-split-grid">
            <div className="site-fx-copy">{kicker}<h1 className="site-fx-h1">{feature.title}</h1><p className="site-lead">{feature.intro}</p>{actions}</div>
            {visual}
          </div>
        </div>
      </section>
    );
  }
  if (layout.hero === 'stage') {
    return (
      <section className={`site-fx-hero site-fx-stage${tone}`}>
        <div className="site-wrap">
          {top}
          <div className="site-fx-stage-head">
            <div>{kicker}<h1 className="site-fx-h1">{feature.title}</h1></div>
            <div><p className="site-lead">{feature.intro}</p>{actions}</div>
          </div>
          {visual}
        </div>
      </section>
    );
  }
  if (layout.hero === 'timeline') {
    // Meetings: the headline, then the meeting itself laid out across the page, before → during → after.
    return (
      <section className="site-fx-hero site-fx-timeline">
        <div className="site-wrap">
          {top}{kicker}
          <div className="site-fx-timeline-head"><h1 className="site-fx-h1">{feature.title}</h1><div><p className="site-lead">{feature.intro}</p>{actions}</div></div>
          {layout.sig?.()}
        </div>
      </section>
    );
  }
  if (layout.hero === 'paper') {
    // Documents: the hero is itself a document, with its outline, the type of each block, presence and a comment in the margin.
    return (
      <section className="site-fx-hero site-fx-paperhero">
        <div className="site-wrap">
          {top}
          <div className="site-paper site-fx-sheet">
            <aside className="site-paper-outline" aria-label="Outline"><p>Outline</p><ol>{feature.capabilities.map((item, i) => <li key={item.title} className={i === 0 ? 'is-on' : undefined}>{item.title}</li>)}</ol></aside>
            <div className="site-fx-sheet-body">
              <p className="site-paper-meta"><span className="site-doc-presence" aria-hidden="true">S</span> Sam is here · All changes saved</p>
              {kicker}
              <div className="site-paper-block" data-kind="Heading 1"><h1 className="site-fx-h1">{feature.title}</h1></div>
              <div className="site-paper-block" data-kind="Text"><p className="site-lead">{feature.intro}</p></div>
              {actions}
            </div>
            <aside className="site-paper-comment" aria-label="Comment"><p><b>Ana</b> on “at once”</p><p>Comments sit on any passage, like this one. Try writing alongside Sam below.</p></aside>
          </div>
        </div>
      </section>
    );
  }
  // editorial and centred: typography carries the page; no visual above the fold.
  return (
    <section className={`site-fx-hero site-fx-editorial${layout.hero === 'centred' ? ' is-centred' : ''}`}>
      <div className="site-wrap">
        {top}{kicker}
        <h1 className="site-fx-display">{feature.title.replace(/\.$/, '')}<span className="site-dot" /></h1>
        <div className="site-fx-editorial-foot"><p className="site-lead">{feature.intro}</p>{actions}</div>
      </div>
    </section>
  );
}

function Capabilities({ feature, variant }: { feature: Feature; variant: Caps }) {
  const items = feature.capabilities;
  if (variant === 'none') return null;
  if (variant === 'ledger') {
    return (
      <section className="site-section"><div className="site-wrap site-fcaps">
        <h2 className="site-statement site-fx-sticky" data-reveal="left">{feature.line}</h2>
        <ol>{items.map((item) => <li key={item.title} data-reveal><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p></li>)}</ol>
      </div></section>
    );
  }
  if (variant === 'rail') {
    return (
      <section className="site-section"><div className="site-wrap">
        <h2 className="site-fx-rail-title" data-reveal>{feature.line}</h2>
        <ol className={`site-fx-rail${items.length > 4 ? ' is-long' : ''}`}>{items.map((item) => <li key={item.title} data-reveal><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p></li>)}</ol>
      </div></section>
    );
  }
  if (variant === 'statements') {
    return (
      <section className="site-section"><div className="site-wrap">
        <h2 className="site-trap">What {feature.name} does</h2>
        <ul className="site-fx-statements">{items.map((item) => <li key={item.title} data-reveal><h3>{item.title}</h3><p className="site-lead">{item.body}</p></li>)}</ul>
      </div></section>
    );
  }
  if (variant === 'notes') {
    return (
      <section className="site-section"><div className="site-wrap">
        <h2 className="site-trap">What {feature.name} does</h2>
        <ul className="site-fx-notes">{items.map((item) => <li key={item.title} data-reveal><h3 className="site-h3">{item.title}</h3><p>{item.body}</p></li>)}</ul>
      </div></section>
    );
  }
  return (
    <section className="site-section"><div className="site-wrap">
      <h2 className="site-trap">What {feature.name} does</h2>
      <div className={`site-capabilities${items.length % 3 === 0 ? ' is-three' : ''}`}>{items.map((item) => <div key={item.title} data-reveal><h3 className="site-h3">{item.title}</h3><p className="site-body">{item.body}</p></div>)}</div>
    </div></section>
  );
}

function Details({ feature, variant }: { feature: Feature; variant: Layout['details'] }) {
  if (variant === 'quote') {
    const [lead, ...rest] = feature.details;
    return (
      <section className="site-section"><div className="site-wrap site-fx-quote">
        <h2 className="site-trap">Details</h2>
        <p className="site-statement" data-reveal>{lead}<span className="site-dot" /></p>
        {rest.length ? <ul className="site-fx-fine">{rest.map((detail) => <li key={detail}>{detail}</li>)}</ul> : null}
      </div></section>
    );
  }
  if (variant === 'fine') {
    return (
      <section className="site-section site-fx-fine-section"><div className="site-wrap">
        <h2 className="site-kicker">Good to know</h2>
        <ul className="site-fx-fine">{feature.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
      </div></section>
    );
  }
  return (
    <section className="site-section"><div className="site-wrap site-split">
      <h2 className="site-h2" data-reveal="left">The details</h2>
      <ul className="site-details">{feature.details.map((detail) => <li key={detail} data-reveal>{detail}</li>)}</ul>
    </div></section>
  );
}

export default async function FeaturePage({ params }: { params: Promise<{ slug: string }> }) {
  const feature = featureBySlug((await params).slug);
  if (!feature) notFound();
  const slot = `feature.${feature.slug}`;
  const [signedIn, experience] = await Promise.all([isSignedIn(), getExperience([slot], featureOfSlug(feature.slug))]);
  const adapted = experience?.content[slot];
  const shown = adapted ? { ...feature, title: adapted.title ?? feature.title, intro: adapted.intro ?? feature.intro } : feature;
  const demo = demos[feature.slug];
  const layout = layouts[feature.slug];
  const related = feature.related.map(featureBySlug).filter((item): item is Feature => Boolean(item));

  const sections: Record<Section, () => ReactNode> = {
    shot: () => feature.shot ? <section className="site-section"><div className="site-wrap" data-reveal="scale"><Shot src={feature.shot.src} alt={feature.shot.alt} /></div></section> : null,
    caps: () => <Capabilities feature={feature} variant={layout.caps} />,
    sig: () => layout.sig ? <section className="site-section"><div className="site-wrap">{layout.sig()}</div></section> : null,
    details: () => <Details feature={feature} variant={layout.details} />,
    demo: () => (
      <section className="site-section site-section-sand"><div className="site-wrap site-split">
        <div className="site-section-head" data-reveal="left"><p className="site-kicker">Try it</p><h2 className="site-statement">{demo.title}</h2><p className="site-lead">{demo.body}</p></div>
        {demo.render()}
      </div></section>
    ),
    'demo-wide': () => (
      <section className="site-section site-section-sand"><div className="site-wrap site-fx-wide">
        <div className="site-fx-wide-head" data-reveal><h2 className="site-h2">{demo.title}</h2><p className="site-body">{demo.body}</p></div>
        {demo.render()}
      </div></section>
    ),
  };

  return (
    <>
      <Hero feature={shown} layout={layout} demo={demo} signedIn={signedIn} />
      {experience ? <PageViewed audience={experience.config.audience} page={`/features/${feature.slug}`} /> : null}
      {adapted?.points ? <section className="site-section" aria-label="For you"><div className="site-wrap"><h2 className="site-kicker">For you</h2><ul className="site-fx-fine">{adapted.points.split('\n').map((point) => <li key={point}>{point}</li>)}</ul></div></section> : null}
      {layout.order.map((key) => <Fragment key={key}>{sections[key]()}</Fragment>)}
      {feature.slug === 'workspaces' ? (
        <section className="site-section site-night">
          <div className="site-wrap">
            <div className="site-section-head" data-reveal><p className="site-kicker">One workspace</p><h2 className="site-statement">Every part shares <em>the same people</em>.</h2><p className="site-lead">Roles and permissions apply across all of AVEN. Explore the rest from here.</p></div>
            <Ecosystem initial={feature.slug} />
          </div>
        </section>
      ) : (
        <section className="site-section site-fx-related"><div className="site-wrap">
          <h2 className="site-kicker">Works with</h2>
          <ModuleGrid items={related} />
        </div></section>
      )}
      <Cta signedIn={signedIn} />
    </>
  );
}
