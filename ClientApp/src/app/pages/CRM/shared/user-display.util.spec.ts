import { currentUserId, currentUserName, isCurrentUser, rememberSignedInUser, tokenClaims, userDisplayName } from './user-display.util';

const USER_ID = 'ff8a8010-c722-46c6-b9d5-733b9be2ecdf';
const OTHER_ID = '0b1c2d3e-4f50-4617-8829-3a4b5c6d7e8f';

function jwt(claims: Record<string, unknown>): string {
  const encode = (o: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return [encode({ alg: 'none' }), encode(claims), 'sig'].join('.');
}

describe('userDisplayName', () => {
  it("shows the signed-in user's name for their own id", () => {
    expect(userDisplayName(USER_ID, jwt({ sub: USER_ID, name: 'Salma Elsayed' }))).toBe('Salma Elsayed');
    expect(userDisplayName(USER_ID.toUpperCase(), jwt({ sub: USER_ID, given_name: 'Salma', family_name: 'Elsayed' }))).toBe('Salma Elsayed');
    expect(userDisplayName(USER_ID, jwt({ nameid: USER_ID, preferred_username: 'salma' }))).toBe('salma');
  });

  it('reads names written in any script', () => {
    expect(userDisplayName(USER_ID, jwt({ sub: USER_ID, name: 'سلمى السيد' }))).toBe('سلمى السيد');
  });

  it("shortens anyone else's id instead of showing the whole Guid", () => {
    expect(userDisplayName(OTHER_ID, jwt({ sub: USER_ID, name: 'Salma Elsayed' }))).toBe('User 0b1c2d3e');
    expect(userDisplayName(USER_ID, null)).toBe('User ff8a8010');
    expect(userDisplayName(USER_ID, jwt({ sub: USER_ID }))).toBe('User ff8a8010');
  });

  it('keeps a value that is already a name, and shows nothing for no owner', () => {
    expect(userDisplayName('Ammar Taha', null)).toBe('Ammar Taha');
    expect(userDisplayName('', null)).toBe('');
    expect(userDisplayName(undefined, null)).toBe('');
  });

  it('ignores a token that is not a JWT', () => {
    expect(tokenClaims('nope')).toBeNull();
    expect(tokenClaims('a.%%%.c')).toBeNull();
  });
});

// Dev auto sign-in: requests carry no token, so the signed-in user is the one /api/auth/me named (AuthService.profile).
describe('the signed-in user without a token (dev auto sign-in)', () => {
  afterEach(() => rememberSignedInUser(null));

  it('is the user /api/auth/me named: their id, their name, their own records', () => {
    expect(currentUserId(null)).toBe('');
    rememberSignedInUser({ id: USER_ID, name: 'Dev Sales Manager' });
    expect(currentUserId(null)).toBe(USER_ID);
    expect(currentUserName(null)).toBe('Dev Sales Manager');
    expect(isCurrentUser(USER_ID.toUpperCase(), null)).toBeTrue();
    expect(isCurrentUser(OTHER_ID, null)).toBeFalse();
    expect(userDisplayName(USER_ID, null)).toBe('Dev Sales Manager');
  });

  it('never overrides a token: the token says who is signed in', () => {
    rememberSignedInUser({ id: USER_ID, name: 'Dev Sales Manager' });
    const token = jwt({ sub: OTHER_ID, name: 'Mary' });
    expect(currentUserId(token)).toBe(OTHER_ID);
    expect(currentUserName(token)).toBe('Mary');
    expect(isCurrentUser(USER_ID, token)).toBeFalse();
  });

  it('is forgotten on sign out', () => {
    rememberSignedInUser({ id: USER_ID, name: 'Dev Sales Manager' });
    rememberSignedInUser(null);
    expect(currentUserId(null)).toBe('');
  });
});