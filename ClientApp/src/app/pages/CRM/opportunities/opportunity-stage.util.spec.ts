import { DEFAULT_OPPORTUNITY_STAGE, findStageId, stageForId, toPipelineStage } from './opportunity-stage.util';

describe('opportunity stage names', () => {
  const stages = [
    { id: 's-prospect', text: 'Prospecting' },
    { id: 's-qualify', text: 'Qualification' },
    { id: 's-proposal', text: 'Proposal/Price Quote' },
    { id: 's-won', description: 'Closed Won' },
    { id: 's-lost', text: 'Closed Lost' },
  ];

  it('new opportunities start in Qualify', () => {
    expect(DEFAULT_OPPORTUNITY_STAGE).toBe('Qualify');
  });

  it("puts a tenant's stage names into the pipeline's names", () => {
    expect(toPipelineStage('Qualification')).toBe('Qualify');
    expect(toPipelineStage('QUALIFY')).toBe('Qualify');
    expect(toPipelineStage('Proposal/Price Quote')).toBe('Propose');
    expect(toPipelineStage('Negotiation/Review')).toBe('Negotiate');
    expect(toPipelineStage('closed won')).toBe('Closed Won');
    expect(toPipelineStage('Closed Lost')).toBe('Closed Lost');
    // Prospecting is where tenants start a deal: the pipeline's Qualify.
    expect(toPipelineStage('Prospecting')).toBe('Qualify');
    expect(toPipelineStage('Site Visit')).toBe('Site Visit');
    expect(toPipelineStage('')).toBe('');
  });

  it('finds the tenant stage for a pipeline stage, whichever field carries its name', () => {
    expect(findStageId(stages, 'Qualify')).toBe('s-qualify');
    expect(findStageId(stages, 'Closed Won')).toBe('s-won');
    expect(findStageId(stages, 'Negotiate')).toBeUndefined();
  });

  it('saves Meet & Present to the seeded stage, and prefers a stage named for it', () => {
    // The stages the backend seeds every tenant with: none of them is called Meet & Present.
    const seeded = [
      { id: 'act-1', text: 'Prospecting' },
      { id: 'act-2', text: 'Value Proposition' },
      { id: 'act-5', text: 'Perception Analysis' },
      { id: 'act-7', text: 'Proposal/Price Quote' },
      { id: 'act-8', text: 'Negotiation/Review' },
    ];
    expect(findStageId(seeded, 'Meet & Present')).toBe('act-2');
    expect(stageForId(seeded, 'act-5')).toBe('Meet & Present');
    expect(toPipelineStage('Needs Analysis')).toBe('Meet & Present');
    expect(findStageId([...seeded, { id: 'meet', text: 'Meet & Present' }], 'Meet & Present')).toBe('meet');
  });

  it('names the stage behind an id, and nothing for an unknown or missing id', () => {
    expect(stageForId(stages, 's-qualify')).toBe('Qualify');
    expect(stageForId(stages, 's-won')).toBe('Closed Won');
    expect(stageForId(stages, 'unknown')).toBe('');
    expect(stageForId(stages, null)).toBe('');
  });
});
