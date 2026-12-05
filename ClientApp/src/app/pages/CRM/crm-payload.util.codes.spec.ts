import { RECORD_CODE_MAX, codeForUpdate, generatedCode } from './crm-payload.util';

describe('record codes the server takes', () => {
  it('makes a meeting code of 10 characters at most', () => {
    expect(generatedCode('MTG')).toMatch(/^MTG-[0-9A-Z]{6}$/);
    expect(generatedCode('CAL').length).toBeLessThanOrEqual(RECORD_CODE_MAX);
  });

  it('sends a saved code back as it is when it fits, and replaces a 12-character one', () => {
    expect(codeForUpdate('MTG-AB12CD')).toBe('MTG-AB12CD');
    expect(codeForUpdate('  AB  ')).toBe('AB');
    expect(codeForUpdate('')).toBe('');
    expect(codeForUpdate(null)).toBe('');
    const replaced = codeForUpdate('MTG-MGZ1K2AB');
    expect(replaced).toMatch(/^MTG-[0-9A-Z]{6}$/);
  });
});
