import { CrmLookupItem, lookupLabel } from '../crm-lookup.util';

/** The pipeline stages the opportunity pages, filters and Kanban work in. */
export const PIPELINE_STAGES = ['Qualify', 'Meet & Present', 'Propose', 'Negotiate', 'Closed Won', 'Closed Lost'];

/** Where every new opportunity starts, including one created by converting a lead. */
export const DEFAULT_OPPORTUNITY_STAGE = 'Qualify';

/**
 * A tenant's stage name in the app's vocabulary. Tenants name stages their own way
 * ("Qualification", "Proposal/Price Quote", "Negotiation/Review"), and a name the pages
 * do not know leaves the stage path, badges and filters blank.
 */
export function toPipelineStage(label: string | null | undefined): string {
  const name = (label || '').trim();
  const key = name.toLowerCase();
  if (!key) { return ''; }
  const known = PIPELINE_STAGES.find(s => s.toLowerCase() === key);
  if (known) { return known; }
  // Prospecting (and Discovery) is where tenants start a deal: the pipeline's
  // Qualify. Unmapped, a converted lead's opportunity read Prospecting, off the stage path, while
  // the convert dialog had promised Qualify.
  if (key.startsWith('qualif') || key.startsWith('prospect') || key.startsWith('discover')) { return 'Qualify'; }
  // The seeded stages between qualifying and proposing (Value Proposition, Perception
  // Analysis, Needs Analysis, Id. Decision Makers) are Meet & Present: matched to none, a deal moved
  // there was not saved ("This tenant has no Meet & Present stage"). The backend reads
  // the names the same way (PipelineStages.Of).
  if (key.startsWith('meet') || key.startsWith('value prop') || key.startsWith('perception')
    || key.startsWith('needs analysis') || key.startsWith('id. decision')) { return 'Meet & Present'; }
  if (key.startsWith('propos')) { return 'Propose'; }
  if (key.startsWith('negotiat')) { return 'Negotiate'; }
  if (key.includes('won')) { return 'Closed Won'; }
  if (key.includes('lost')) { return 'Closed Lost'; }
  return name;
}

/** The tenant's OpportunityStages id for a pipeline stage, or undefined when it has none. */
export function findStageId(stages: CrmLookupItem[], stage: string): string | undefined {
  const target = toPipelineStage(stage);
  if (!target) { return undefined; }
  const matches = (stages || []).filter(s => toPipelineStage(lookupLabel(s)) === target);
  // A tenant with both Prospecting and Qualification: the one named for the stage wins.
  const prefix = target.toLowerCase().slice(0, 6);
  return (matches.find(s => lookupLabel(s).trim().toLowerCase().startsWith(prefix)) ?? matches[0])?.id;
}

/** The pipeline stage for a record's opportunityStageId, or '' when the id is not in the lookup. */
export function stageForId(stages: CrmLookupItem[], stageId: string | null | undefined): string {
  if (!stageId) { return ''; }
  const match = (stages || []).find(s => s.id === stageId);
  return match ? toPipelineStage(lookupLabel(match)) : '';
}

/** The win probability (%) each pipeline stage gives a deal. */
export const STAGE_PROBABILITY: Record<string, number> = {
  'Qualify': 20,
  'Meet & Present': 40,
  'Propose': 60,
  'Negotiate': 80,
  'Closed Won': 100,
  'Closed Lost': 0,
};

/** A deal's probability from its stage (tenant stage names included); 20 for an unknown stage. */
export function stageProbability(stage: string | null | undefined): number {
  return STAGE_PROBABILITY[toPipelineStage(stage)] ?? 20;
}

/** Forecast categories, from least to most certain, then the lost one. */
export const FORECAST_CATEGORIES = ['Pipeline', 'Best Case', 'Commit', 'Closed', 'Omitted'];

/** The forecast category each pipeline stage puts a deal in. */
export const STAGE_FORECAST_CATEGORY: Record<string, string> = {
  'Qualify': 'Pipeline',
  'Meet & Present': 'Pipeline',
  'Propose': 'Best Case',
  'Negotiate': 'Commit',
  'Closed Won': 'Closed',
  'Closed Lost': 'Omitted',
};

/** A deal's forecast category, from its stage (tenant stage names included); Pipeline for an unknown stage. */
export function forecastCategoryFor(stage: string | null | undefined): string {
  return STAGE_FORECAST_CATEGORY[toPipelineStage(stage)] ?? 'Pipeline';
}

/**
 * An opportunity as the related lists on an account or contact show it. The server sends the
 * stage as opportunityStage (its name), not stage, and the name as description, so those lists
 * read "Stage:" with nothing after it.
 */
export function opportunitySummary(o: any): any {
  const stageText = typeof o?.opportunityStage === 'object' ? lookupLabel(o.opportunityStage) : (o?.opportunityStage || '');
  return {
    ...o,
    name: o?.name || o?.description || '',
    stage: o?.stage || toPipelineStage(stageText),
    amount: typeof o?.amount === 'number' ? o.amount : (o?.amount ? Number(o.amount) : null),
  };
}
