// Beta has ended: new redemptions are refused, earlier redeemers keep access.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const db = vi.hoisted(() => ({ codes: new Map(), touched: 0 }));

vi.mock('../rateLimit.js', () => ({
  rateLimit: async () => ({ limited: false }),
  checkOrigin: () => ({ rejected: false }),
}));
vi.mock('../_sentry.js', () => ({ withSentry: (h) => h, captureException: () => {} }));

// beta_codes keyed by code_hash; counts every database access.
function fakeSupabase() {
  return {
    from: () => {
      db.touched++;
      let hash = null;
      const q = {
        select: () => q,
        eq: (col, v) => { if (col === 'code_hash') hash = v; return q; },
        maybeSingle: async () => ({ data: db.codes.get(hash) || null, error: null }),
        update: () => q,
        then: (r) => r({ data: null, error: null }),
      };
      return q;
    },
    rpc: async () => { db.touched++; return { data: null, error: null }; },
  };
}
vi.mock('@supabase/supabase-js', () => ({ createClient: () => fakeSupabase() }));
vi.mock('../_clients.js', () => ({ getSupabase: () => fakeSupabase(), getStripe: () => ({}) }));

import { createHash } from 'node:crypto';
const hash = (c) => createHash('sha256').update(c.trim().toUpperCase(), 'utf8').digest('hex');
const post = (body) => ({ httpMethod: 'POST', headers: { origin: 'https://redactid.app' }, body: JSON.stringify(body) });
const get = (qs) => ({ httpMethod: 'GET', headers: { origin: 'https://redactid.app' }, queryStringParameters: qs });

beforeEach(() => {
  db.codes = new Map([[hash('REDACT-BETA1'), { id: 'c1', expires_at: null, revoked: false }]]);
  db.touched = 0;
  delete process.env.BETA_REDEMPTION_OPEN;
});

describe('redeem-beta-code (beta closed)', () => {
  it('refuses a real code with the expired message, without touching the database', async () => {
    const { handler, BETA_CLOSED_MESSAGE } = await import('../redeem-beta-code.js');
    const res = await handler(post({ code: 'REDACT-BETA1' }));
    expect(res.statusCode).toBe(410);
    expect(JSON.parse(res.body)).toEqual({ error: 'beta_closed', message: BETA_CLOSED_MESSAGE });
    expect(db.touched).toBe(0);
  });

  it('gives a made-up code the same answer, so codes cannot be tested', async () => {
    const { handler } = await import('../redeem-beta-code.js');
    const real = await handler(post({ code: 'REDACT-BETA1' }));
    const fake = await handler(post({ code: 'REDACT-NOPE' }));
    expect(fake.statusCode).toBe(real.statusCode);
    expect(fake.body).toBe(real.body);
  });

  it('can be reopened with BETA_REDEMPTION_OPEN=true', async () => {
    process.env.BETA_REDEMPTION_OPEN = 'true';
    const { handler } = await import('../redeem-beta-code.js');
    const res = await handler(post({ code: 'REDACT-BETA1' }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).premium).toBe(true);
  });
});

describe('entitlement for someone who redeemed earlier', () => {
  it('still grants Premium from the code saved in their browser', async () => {
    const { handler } = await import('../entitlement.js');
    const res = await handler(get({ code: 'REDACT-BETA1' }));
    expect(JSON.parse(res.body)).toEqual({ premium: true, expiresAt: null, source: 'beta' });
  });
});
