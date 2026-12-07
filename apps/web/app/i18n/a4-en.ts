/** A4 agent strings (en). Keys must exist in all four languages. */
export const a4En = {
  'a4.command.multi.pill': 'Several steps',
  'a4.command.multi.button': 'Plan several steps with AI',
  'a4.command.multi.hint': 'AI suggests ordinary commands for you to review. Nothing changes until you confirm.',
  'a4.command.multi.planning': 'Planning…',
  'a4.command.multi.suggested': 'What AI suggested',
  'a4.command.multi.included': 'Included',
  'a4.command.multi.refused': 'Refused',
  'a4.command.multi.none': 'AI did not suggest any step you can run. Rephrase the request, or type a single command.',
  'a4.command.multi.credits': 'AI credits used to plan: {n}',
  'a4.command.undo.yes': 'Can be undone in Approvals',
  'a4.command.undo.no': 'Not undone automatically',
  'a4.command.confirm': 'Confirm and run',
  'a4.command.result.partial': 'Some steps did not run. Steps before the failed one are done and stay as they are; later ones were not attempted.',
  'a4.command.result.failed': 'Nothing was run. The first step failed.',
  'a4.command.result.done': 'All steps ran.',
  'a4.command.steps': 'Steps to run',
} as const;
