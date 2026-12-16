/** The price list, read from the API's public catalogue (GET /plans): the same one the app bills by, so the website can never quote a different price. */
export type PublicPlan = {
  key: 'FREE' | 'PLUS' | 'PRO' | 'BUSINESS' | 'ENTERPRISE';
  name: string; tagline: string; priceCents: number | null;
  /** Twelve months, billed once a year (ten months' price). Optional while an older API without it is still running. */
  yearlyPriceCents: number | null; currency: 'aud'; perSeat: boolean; selfServe: boolean;
  limits: Record<'projects' | 'databases' | 'workflows' | 'customAgents' | 'members' | 'storageBytes' | 'aiCredits', number | null> & { workspaces?: number | null };
  perSeatLimits: { storageBytes?: number; aiCredits?: number } | null;
  features: ('advancedAutomation' | 'aiAgents' | 'analytics' | 'auditLog' | 'rolePermissions')[];
};

/** Null when the API cannot be reached; pages then say so instead of showing a price that might be wrong. */
export async function loadPlans(): Promise<PublicPlan[] | null> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
  if (!base) return null;
  try {
    const response = await fetch(`${base}/plans`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(4000) });
    return response.ok ? ((await response.json()) as { plans: PublicPlan[] }).plans : null;
  } catch { return null; }
}

export const formatPrice = (cents: number) => `A$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
export const formatBytes = (bytes: number) => (bytes >= 1024 ** 3 ? `${Math.round(bytes / 1024 ** 3)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);
export const formatLimit = (value: number | null) => (value === null ? 'Unlimited' : value.toLocaleString('en-AU'));
export const featureNames: Record<PublicPlan['features'][number], string> = {
  advancedAutomation: 'Webhook and AI steps in automations',
  aiAgents: 'Specialist and custom AI agents, search by meaning',
  analytics: 'Analytics',
  auditLog: 'Audit log',
  rolePermissions: 'Custom role permissions',
};

/** Who each plan suits, in plain words (the website's own guidance; limits and prices still come from the live catalogue). */
export const planFit: Record<string, string> = {
  FREE: 'For trying AVEN. or a small group project: up to 3 people.',
  PLUS: 'For one person, or up to 3 people, who need more room.',
  PRO: 'For up to 5 people who want AI agents, analytics and smarter automations.',
  BUSINESS: 'For teams of any size, priced per person. Guests are free.',
};
/** What a price covers: the whole workspace, or each member. */
export const planUnit = (plan: PublicPlan): string => (plan.priceCents === 0 ? 'forever, no card needed' : plan.perSeat ? 'per person, per month' : 'per month, whole workspace');
