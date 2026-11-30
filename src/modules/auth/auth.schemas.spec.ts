import { loginSchema, registerSchema } from './auth.schemas.js';

const valid = {
  email: '  Ana@Example.COM ',
  password: 'secreto123',
  firstName: 'Ana',
  lastName: 'Gómez',
  role: 'client',
  phoneWhatsapp: '+573001234567',
  whatsappOptIn: true,
  dataConsent: true,
};

describe('registerSchema', () => {
  it('lowercases and trims the email', () => {
    expect(registerSchema.parse(valid).email).toBe('ana@example.com');
  });

  it.each([
    ['too short', 'abc1234'],
    ['no digit', 'solamenteletras'],
    ['no letter', '1234567890'],
    ['too long', 'a1'.repeat(37)],
  ])('rejects a password that is %s', (_label, password) => {
    expect(registerSchema.safeParse({ ...valid, password }).success).toBe(
      false,
    );
  });

  it('accepts 8 and 72 character passwords', () => {
    expect(
      registerSchema.safeParse({ ...valid, password: 'abcdefg1' }).success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({ ...valid, password: 'a1'.repeat(36) }).success,
    ).toBe(true);
  });

  it.each([false, 'true', undefined])(
    'requires dataConsent to be literally true (got %s)',
    (dataConsent) => {
      const result = registerSchema.safeParse({ ...valid, dataConsent });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(['dataConsent']);
    },
  );

  it('does not allow self-registering as admin', () => {
    expect(registerSchema.safeParse({ ...valid, role: 'admin' }).success).toBe(
      false,
    );
  });

  it('requires an E.164 phone when provided and allows omitting it', () => {
    expect(
      registerSchema.safeParse({ ...valid, phoneWhatsapp: '3001234567' })
        .success,
    ).toBe(false);
    const { phoneWhatsapp: _omit, ...withoutPhone } = valid;
    expect(registerSchema.safeParse(withoutPhone).success).toBe(true);
  });

  it('requires whatsappOptIn as a boolean', () => {
    const { whatsappOptIn: _omit, ...rest } = valid;
    expect(registerSchema.safeParse(rest).success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('normalizes the email', () => {
    expect(loginSchema.parse({ email: ' A@B.CO ', password: 'x' }).email).toBe(
      'a@b.co',
    );
  });
});
