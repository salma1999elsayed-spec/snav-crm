import { FORECAST_CATEGORIES, PIPELINE_STAGES, forecastCategoryFor } from './opportunity-stage.util';

describe('forecastCategoryFor', () => {
  it('follows the stage: Pipeline, Best Case or Commit while open, Closed or Omitted once closed', () => {
    expect(PIPELINE_STAGES.map(stage => forecastCategoryFor(stage)))
      .toEqual(['Pipeline', 'Pipeline', 'Best Case', 'Commit', 'Closed', 'Omitted']);
    expect(FORECAST_CATEGORIES).toEqual(['Pipeline', 'Best Case', 'Commit', 'Closed', 'Omitted']);
  });

  it("reads a tenant's stage names the way the stage path does, and falls back to Pipeline", () => {
    expect(forecastCategoryFor('Proposal/Price Quote')).toBe('Best Case');
    expect(forecastCategoryFor('Negotiation/Review')).toBe('Commit');
    expect(forecastCategoryFor('Closed Won')).toBe('Closed');
    expect(forecastCategoryFor('Something else')).toBe('Pipeline');
    expect(forecastCategoryFor('')).toBe('Pipeline');
    expect(forecastCategoryFor(undefined)).toBe('Pipeline');
  });
});
