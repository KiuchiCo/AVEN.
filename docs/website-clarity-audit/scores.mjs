// Persona comprehension scores for the website clarity audit, with the reason for every category score.
// Run `node docs/website-clarity-audit/scores.mjs` to print the totals and the comparison; the totals are computed, never typed.
export const categories = [
  ['what', 'Understanding what AVEN is', 20],
  ['problems', 'Understanding the core problems AVEN solves', 15],
  ['functions', 'Understanding the major functionality', 15],
  ['ai', 'Understanding AVEN Intelligence', 10],
  ['audience', 'Understanding the target audience', 10],
  ['pricing', 'Understanding pricing and plans', 10],
  ['trust', 'Understanding trust, privacy and security', 10],
  ['next', 'Knowing what to do next', 10],
];

export const audits = {
  baseline: {
    id: 'WCA-2026-11-30-B',
    date: '2026-11-30',
    scores: {
      Stacey: {
        what: [7, 'Gets "a place to organise stuff like tasks and a calendar", but the headline "Your entire world, organised" reads as "organise my whole life?", and "workspace", "projects" and "documents" are not explained. Cannot say what kind of thing AVEN is.'],
        problems: [5, 'The problem section ("You become the glue", a plan in one app and notes in another) describes an office worker with many apps; she has one school app and a notes app, so the problem is not hers and the metaphor is lost.'],
        functions: [5, 'Understands tasks (to-dos) and the calendar from the hero picture; documents only vaguely; databases, automations, workspaces, Knowledge Hub, Universal Capture and the rest are unknown words.'],
        ai: [4, 'Understands "a helper that asks before it does something" from the demo card; "AI credits", "agents" and "sources" are not understood.'],
        audience: [2, 'Every example is a company ("press kit", "product launch", "client space"), so she concludes it is for offices and grown-ups; nothing on the first pages says students can use it.'],
        pricing: [4, 'Understands that there is a free plan and that it says "forever"; does not understand "per workspace", "per seat", "members", "A$" in front of prices or "AI credits each month".'],
        trust: [2, '"Checked on the server", "Clerk", "Stripe", "export" and "permissions" mean nothing to her; she only picks up that she can delete her account.'],
        next: [6, 'The big "Start free" button is obvious, but she does not know what happens after she presses it, whether it asks for a card, or what to do first inside.'],
      },
      Caitlyn: {
        what: [14, 'Understands it is an all-in-one organiser for tasks, projects, notes, files and calendar with an AI assistant; the brand headline itself says nothing about that and she needed the subtitle and the demos.'],
        problems: [11, 'The "work in too many apps" problem matches her group assignments (Google Docs, WhatsApp, a calendar); she misses that the decision and request trail is a problem it solves.'],
        functions: [9, 'Understands tasks, projects, calendar, documents and the assistant; the 21 parts in the menu and the "Every part already knows the others" map overwhelm her; databases and automations are understood only as words.'],
        ai: [6, 'Understands that it answers questions about her own work and asks before changing things; does not understand AI credits ("1,000 tokens per model call") or why agents need Pro.'],
        audience: [4, 'Cannot find anything aimed at students on the homepage; every example is a company launch. She only finds "students" inside a collapsed FAQ answer and a "Study Coach" agent on a feature page.'],
        pricing: [6, 'Understands Free and the price ladder; confused that "Plus, more room for individual work" allows 3 members, that Plus and Pro are "per workspace" but Business is "per seat", and what 200 or 2,000 AI credits buy.'],
        trust: [5, 'Likes "Asks before acting" and "Yours to take"; "Checked on the server" and "Specialists for secrets" are unclear; finds no page that explains security or privacy in one place.'],
        next: [8, '"Start free" is clear and the Free plan "doesn\'t expire"; she would like to know what to do on day one, which she only finds in the FAQ.'],
      },
      Kinori: {
        what: [16, 'Gets the positioning: a connected all-in-one workspace with a permission-aware assistant. The headline is brand, not category, so it took the subtitle and the kicker to place it.'],
        problems: [13, 'The scattered-tools problem and the "assistant that knows none of it" angle are clear and credible.'],
        functions: [11, 'Core modules clear; the architecture of 21 parts is hard to hold: overlapping names (Knowledge Hub / Knowledge Confidence, Universal Capture / Intake, Decisions & Commitments), group labels that do not explain much (Plan, Create, Know, Work together), and the homepage explains Tasks again inside the ecosystem panel after the hero listed it.'],
        ai: [8, 'Clear on grounding, approvals, undo and sources; the credit unit is precise but needs the FAQ.'],
        audience: [5, 'No explicit audience anywhere above the fold or in navigation; inferred "small teams and knowledge workers" from examples.'],
        pricing: [8, 'The comparison table is good; mixing flat per-workspace prices (Plus, Pro) with per-seat (Business) needs a sentence he has to dig for.'],
        trust: [7, 'Appreciates "things the product does today, not promises" and the explicit "we do not claim certifications we do not hold"; there is no single security page to link a colleague to.'],
        next: [8, 'Knows to start free; the homepage is 1,266 words across 10 sections, so he stopped reading halfway and jumped to pricing.'],
      },
      Trevor: {
        what: [13, 'From the hero: "tasks, projects, docs and calendar in one app with AI". The headline does not say it; he got it from the subtitle in one skim.'],
        problems: [10, 'Gets "everything in one place" from the problem headline; skipped the explanation.'],
        functions: [8, 'Skimmed: tasks, projects, calendar, documents, AI. The homepage keeps going (interactive map, day story, request trail, task board, AI demo, automations, trust, pricing) and he lost the thread; he did not use the interactive demos.'],
        ai: [6, 'Gets "assistant that asks before acting"; did not read further.'],
        audience: [4, 'No "for whom" anywhere he looked; guessed teams from the examples.'],
        pricing: [7, '"Paid from A$9.99 a month" in the hero answered him fast; the pricing page puts prices below the first screen under "Pay for room, not for the basics", and per workspace vs per seat needed reading.'],
        trust: [4, 'Skipped the trust section entirely; it is near the bottom of a long page.'],
        next: [8, '"Start free" is obvious; he could not find how long setup takes or whether he can bring his existing tasks without opening the FAQ.'],
      },
      Jaden: {
        what: [15, 'Understands a shared workspace for a team\'s tasks, projects, documents and calendar, with an assistant.'],
        problems: [11, 'Recognises the scattered-tools problem for his team; the request-to-decision trail is interesting but hard to follow.'],
        functions: [10, 'Finds roles on the Workspaces feature page (good role table) and client spaces under "Client & Partner Spaces"; team collaboration is spread over Workspaces, Messages, Client Spaces and Enterprise with no single "for teams" page.'],
        ai: [7, 'Understands it works inside each person\'s permissions and asks first; unsure how credits are shared across a team.'],
        audience: [5, 'Teams are implied, never stated as an audience; the Enterprise page is for large organisations, not a 10-person team.'],
        pricing: [6, 'Business per seat is clear and the 10-person example helps; unclear whether a team of 5 can stay on Pro, and that guests are free is only in the table footnote and FAQ.'],
        trust: [6, 'Finds the trust list, the Enterprise "Questions about security?" and the privacy policy; no dedicated security page, nothing on where data is stored or backups in the places he looked.'],
        next: [7, 'Unsure whether to "Start free" or "Talk to us"; onboarding a team (inviting, importing existing work) is only explained in the FAQ and Help.'],
      },
    },
  },
  post: {
    id: 'WCA-2026-11-30-P',
    date: '2026-11-30',
    scores: {
      Stacey: {
        what: [14, 'The subtitle ("One app for your to-do list, projects, notes, files, calendar and team chat...") and step 2 ("A workspace is your private space") tell her what it is; the brand headline alone still misleads for a moment.'],
        problems: [8, '"Everything in one place" is clear, and the Students card makes it hers; the many-apps problem is still framed for adults.'],
        functions: [10, 'All six everyday parts understood from their plain one-liners; databases and the other parts still hard if she clicks "See all 21 parts".'],
        ai: [7, 'A helper that answers about her own work and only acts when she says yes; AI credits still abstract.'],
        audience: [8, 'Students named in the first line and given a concrete example; "freelancers" unknown.'],
        pricing: [6, 'Free, no card, never runs out; "whole workspace" needed step 2 to make sense; credits abstract.'],
        trust: [6, 'Plain trust lines ("Only the right people see your work", "We never see your password or card") understood; Clerk and Stripe still just names.'],
        next: [9, '"Start free" plus four plain steps, including what happens after signing up.'],
      },
      Caitlyn: {
        what: [18, 'Clear from the subtitle in one read; the headline itself is still a slogan.'],
        problems: [13, 'Scattered tools and group work, clearly.'],
        functions: [12, 'The core six are clear and practical; deeper parts known by name only.'],
        ai: [8, 'Behaviour clear; credits now understood in principle (what uses them) but not in quantity.'],
        audience: [9, 'Students named with a real example (group project with up to two classmates on Free); the Study Coach agent is not surfaced for students.'],
        pricing: [9, 'Units printed on every card and a plan-fit line per plan; credits still not quantified.'],
        trust: [8, 'A plain, honest security page.'],
        next: [9, 'Start free plus four steps.'],
      },
      Kinori: {
        what: [18, 'Positioning clear in the first three lines; the largest type is still the brand line.'],
        problems: [13, 'Clear.'],
        functions: [13, 'Core six on the homepage, all 21 grouped and renamed to match the app on /product and in the menu; the full set is still large.'],
        ai: [9, 'Clear, with credits explained in usage terms.'],
        audience: [9, 'Explicit in the kicker and a dedicated section.'],
        pricing: [9, 'Correct units per card and per plan fit.'],
        trust: [9, 'One honest security page; hosting only on request.'],
        next: [9, 'Clear CTA and steps; the homepage is still about 1,250 words.'],
      },
      Trevor: {
        what: [17, 'One skim of the first screen gives what and who.'],
        problems: [11, 'Inferred from the problem heading; detail skipped.'],
        functions: [11, 'Core six skimmed; enough to decide.'],
        ai: [7, 'Asks first and undo; credits not read.'],
        audience: [9, 'In the kicker.'],
        pricing: [9, 'Units on every card; on /pricing the price sits at the edge of the first screen at 1440x900.'],
        trust: [6, 'Knows the Security page exists and saw the plain trust headings; did not read them.'],
        next: [10, 'Start free, no card, four steps that answer calendar sync and importing tasks.'],
      },
      Jaden: {
        what: [18, 'Clear as a shared team workspace.'],
        problems: [12, 'Clear for teams.'],
        functions: [13, 'Team features gathered on /teams with links to detail.'],
        ai: [8, 'Limits clear on /security; credit pooling inferred from "each workspace gets a monthly allowance".'],
        audience: [10, 'Small teams named, with a dedicated page in the header.'],
        pricing: [9, 'Plan by team size table plus per-person Business.'],
        trust: [9, 'Honest /security; hosting and data location only on request.'],
        next: [9, 'Start free or Talk to us, both on /teams.'],
      },
    },
  },
  optimisation: {
    id: 'WCA-2026-11-30-O',
    date: '2026-11-30',
    scores: {
      Stacey: {
        what: [15, 'The subtitle plus a hero demo about a group report she recognises; the brand headline still reads as "tidy my whole life" for a moment.'],
        problems: [10, 'The problem line now starts with deadlines, notes, files and "what your group decided lost in a chat", which is her problem; "your AI chat knows none of it" still assumes an adult who uses AI chats.'],
        functions: [12, 'The six everyday parts, plus Databases now explained as rows and columns with assignments as the example, automations as "a rule", messages as group chats; the Product menu is still long.'],
        ai: [8, 'The hero and AI demo show it asking first about homework she recognises; AI credits are explained as "what the AI helper runs on" and only AI pauses when they run out, but there is still no quantity.'],
        audience: [9, 'Students in the first line, a student example in the hero, the day story and the AI demo; "freelancers" is still an unknown word, though the day story shows Mayu designing menus for a café.'],
        pricing: [7, 'Free, no card, never runs out; credits now say they are shared, refresh monthly and that only the AI pauses when used up; "whole workspace" still relies on step 2.'],
        trust: [6, 'The four plain trust lines are understood; Clerk and Stripe are still just names.'],
        next: [9, 'Start free and four plain steps.'],
      },
      Caitlyn: {
        what: [18, 'Clear from the subtitle and the hero demo; the headline is still a slogan.'],
        problems: [14, 'The day story is her week: three subjects, a group report and a side client, with the scattered-apps problem stated for students.'],
        functions: [13, 'Meeting notes becoming tasks, the shared report plan and project progress show how the parts work together; deeper parts are plain on their pages.'],
        ai: [9, 'Study Coach named on the Students card and the Intelligence page; credits shared and monthly, with the rule in the FAQ; no quantity in questions.'],
        audience: [10, 'Students card with Study Coach, a student hero, and a student who freelances in the day story.'],
        pricing: [9, 'Units on every card and credit rules beside the prices; still no "about this many questions".'],
        trust: [8, 'Plain security page.'],
        next: [9, 'Start free plus four steps.'],
      },
      Kinori: {
        what: [18, 'Positioning clear in the first three lines; the largest type is still the brand line.'],
        problems: [13, 'Clear.'],
        functions: [13, 'Core six on the homepage, all 21 on /product; plain intros on the deeper pages keep the technical term after the plain one.'],
        ai: [9, 'Clear; the counting rule, the six-call limit and the shared pool are now stated.'],
        audience: [10, 'Stated once, and every homepage example now matches it.'],
        pricing: [10, 'Units, per-plan fit, credit pooling on Business and the run-out behaviour are all stated.'],
        trust: [9, 'Honest security page; hosting only on request.'],
        next: [9, 'The day story no longer repeats the hero, and two repeated trust lines and a repeated lead are gone, but the homepage is still about 1,250 words.'],
      },
      Trevor: {
        what: [17, 'One skim of the first screen gives what and who.'],
        problems: [11, 'Inferred from the problem heading; detail skipped.'],
        functions: [11, 'Core six skimmed; enough to decide.'],
        ai: [7, 'Asks first; skimmed the credit facts.'],
        audience: [9, 'In the kicker.'],
        pricing: [10, 'On /pricing at 1440×900 every price and button is on the first screen, with its unit.'],
        trust: [6, 'Knows the Security page exists; did not read it.'],
        next: [10, 'Start free, no card, four steps.'],
      },
      Jaden: {
        what: [18, 'Clear as a shared workspace; the student examples show group work, and the kicker and header still name small teams.'],
        problems: [12, 'Clear for teams.'],
        functions: [13, 'Team features gathered on /teams with links to detail.'],
        ai: [9, 'Credit pooling now stated: one allowance for the workspace, and each Business seat adds to it.'],
        audience: [10, 'Small teams named, with a dedicated page in the header.'],
        pricing: [10, 'Plan by team size, per-person Business and pooled credits.'],
        trust: [9, 'Honest /security; hosting region and backups still only on request.'],
        next: [9, 'Start free or Talk to us, both on /teams.'],
      },
    },
  },
  compression: {
    id: 'WCA-2026-11-30-C',
    date: '2026-11-30',
    scores: {
      Stacey: {
        what: [15, 'The subtitle and the group-report hero; the brand headline still reads as "tidy my whole life" for a moment.'],
        problems: [10, 'Deadlines, notes and group decisions in different places is her problem; "your AI chat knows none of it" still assumes an adult who uses AI chats.'],
        functions: [13, 'The Product menu now opens with "Start here: the parts you’ll use every day", six parts with one plain sentence each; the other fifteen sit quietly under "More, when you need it", so she is not faced with 21 equal choices.'],
        ai: [9, 'Asks first; and now a number she can hold: the Free plan’s 200 credits cover at most about 100 short questions. "Tokens" is still a strange word, but the table does not need it.'],
        audience: [10, 'Students named and shown; the Freelancers card now starts "Working for your own clients?", which tells her what a freelancer is.'],
        pricing: [8, 'Free, no card; the credit table turns credits into questions; "whole workspace" still relies on step 2.'],
        trust: [7, 'The homepage trust line no longer names Clerk and Stripe; "specialist sign-in and payment companies" is a sentence she understands.'],
        next: [9, 'Start free and four plain steps.'],
      },
      Caitlyn: {
        what: [18, 'Clear from the subtitle and the hero; the headline is still a slogan.'],
        problems: [14, 'Her week: subjects, a group report and a side client.'],
        functions: [13, 'The everyday six first in the menu; deeper parts plain on their pages.'],
        ai: [10, 'Study Coach on Pro; credits now in practical terms: Plus covers at most about 1,000 short questions, Pro about 5,000, with the limit explained.'],
        audience: [10, 'Students card with Study Coach, a student hero and day story.'],
        pricing: [10, 'Units, plan fit and what the credits mean in questions, side by side on /pricing.'],
        trust: [8, 'Plain security page.'],
        next: [9, 'Start free plus four steps.'],
      },
      Kinori: {
        what: [18, 'Positioning clear in the first three lines; the largest type is still the brand line.'],
        problems: [13, 'Clear.'],
        functions: [14, 'A two-tier architecture: six everyday parts, fifteen more by purpose, the same split in the desktop menu, the phone menu and the /product intro.'],
        ai: [10, 'The credit rule, the built-in-instruction overhead behind the 2-credit minimum, and per-plan ceilings explicitly labelled as upper limits, not averages.'],
        audience: [10, 'Stated once; examples match.'],
        pricing: [10, 'Units, plan fit, pooling per paid seat, run-out behaviour and practical ceilings.'],
        trust: [9, 'Honest security page; hosting still only on request.'],
        next: [10, 'The homepage is nearly a fifth shorter (1,261 → 1,034 words): the plan cards no longer repeat /pricing’s limit lists, the day story and trust lines are tighter, and every remaining section has a distinct job.'],
      },
      Trevor: {
        what: [17, 'One skim of the first screen gives what and who.'],
        problems: [11, 'Inferred from the problem heading; detail skipped.'],
        functions: [12, 'The six everyday parts in one look in the Product menu; the shorter homepage gets him to the core parts sooner.'],
        ai: [8, 'Skimmed the credit table: "Free, about 100 short questions". Enough to decide.'],
        audience: [9, 'In the kicker.'],
        pricing: [10, 'Prices and buttons on the first screen of /pricing; compact plan cards on the homepage.'],
        trust: [7, 'On the shorter page he reaches the trust headings and takes in the four bold lines without reading the detail.'],
        next: [10, 'Start free, no card, four steps.'],
      },
      Jaden: {
        what: [18, 'Clear as a shared workspace; teams still named in the kicker and header.'],
        problems: [12, 'Clear for teams.'],
        functions: [13, 'Team features on /teams; Workspaces & Roles and Client Spaces findable under "Work with others".'],
        ai: [10, 'Pooling exact: one allowance, each paid Business seat adds 5,000, guests share it but add none, about 2,500 short questions per paid seat at most.'],
        audience: [10, 'Small teams named, with a dedicated page in the header.'],
        pricing: [10, 'Plan by team size, per-person Business and the pooled credit rule.'],
        trust: [9, 'Honest /security; hosting region and backups still only on request.'],
        next: [9, 'Start free or Talk to us, both on /teams.'],
      },
    },
  },
};

export const total = (scores) => Object.values(scores).reduce((sum, [points]) => sum + points, 0);
export const band = (score) => (score >= 90 ? 'Excellent comprehension' : score >= 75 ? 'Good comprehension' : score >= 60 ? 'Partial comprehension' : score >= 40 ? 'Poor comprehension' : 'Severe communication failure');

// Sanity checks: every category present, never above its maximum.
for (const [stage, audit] of Object.entries(audits)) {
  for (const [persona, scores] of Object.entries(audit.scores)) {
    for (const [key, , max] of categories) {
      const value = scores[key]?.[0];
      if (typeof value !== 'number' || value < 0 || value > max) throw new Error(`${stage}/${persona}/${key}: ${value} is not between 0 and ${max}`);
    }
  }
}

if (process.argv[1]?.endsWith('scores.mjs')) {
  for (const [stage, audit] of Object.entries(audits)) {
    const totals = Object.entries(audit.scores).map(([persona, scores]) => [persona, total(scores)]);
    console.log(`\n${stage} (${audit.id})`);
    for (const [persona, score] of totals) console.log(`  ${persona.padEnd(8)} ${String(score).padStart(3)}  ${band(score)}`);
    console.log(`  average  ${(totals.reduce((sum, [, score]) => sum + score, 0) / totals.length).toFixed(1)}`);
  }
  // The change between each audit and the one before it, in the order they were added.
  const stages = Object.keys(audits);
  for (let i = 1; i < stages.length; i += 1) {
    const [from, to] = [stages[i - 1], stages[i]];
    console.log(`\nchange ${from} -> ${to}`);
    for (const persona of Object.keys(audits[to].scores)) {
      const before = total(audits[from].scores[persona]); const after = total(audits[to].scores[persona]);
      console.log(`  ${persona.padEnd(8)} ${before} -> ${after}  (${after - before >= 0 ? '+' : ''}${after - before})`);
    }
    for (const [key, label] of categories) {
      const average = (stage) => Object.values(audits[stage].scores).reduce((sum, scores) => sum + scores[key][0], 0) / Object.keys(audits[stage].scores).length;
      console.log(`  ${label.padEnd(46)} ${average(from).toFixed(1)} -> ${average(to).toFixed(1)}`);
    }
  }
}
