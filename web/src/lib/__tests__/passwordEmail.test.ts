import { describe, expect, it } from 'vitest';
import { isPasswordLink, passwordLinkError } from '../passwordEmail';

describe('passordlenke fra e-post', () => {
  it('kjenner igjen recovery-lenke', () => {
    expect(isPasswordLink('#access_token=abc&expires_in=3600&refresh_token=x&token_type=bearer&type=recovery')).toBe(true);
    expect(isPasswordLink('#access_token=abc&type=invite')).toBe(true);
  });
  it('vanlige ruter er ikke passordlenker', () => {
    expect(isPasswordLink('#/avvik/123')).toBe(false);
    expect(isPasswordLink('')).toBe(false);
  });
  it('utløpt lenke gir norsk melding', () => {
    expect(passwordLinkError('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'))
      .toMatch(/utløpt/);
    expect(passwordLinkError('#/kunder')).toBeNull();
  });
});
