// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const signInWithCode = vi.fn();
vi.mock('../../context/EntitlementContext', () => ({ useEntitlement: () => ({ signInWithCode }) }));
vi.mock('../../utils/analytics', () => ({ track: () => {} }));
vi.mock('../../utils/platform', () => ({ isNativeApp: () => false }));

import RedeemCodeModal from '../RedeemCodeModal';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); signInWithCode.mockReset(); });

function stubServer(status, body) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })));
}

async function submit(code) {
  fireEvent.change(screen.getByLabelText('Promo code'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Redeem code' }));
}

describe('RedeemCodeModal after the beta has ended', () => {
  it('says the code has expired and offers Premium', async () => {
    stubServer(410, { error: 'beta_closed', message: 'This beta code has expired. The beta has ended.' });
    const onGetPremium = vi.fn();
    render(<RedeemCodeModal onClose={() => {}} onGetPremium={onGetPremium} />);
    await submit('REDACT-BETA1');
    expect(await screen.findByText('Beta code expired')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/has expired/);
    expect(screen.queryByLabelText('Promo code')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Get Premium' }));
    expect(onGetPremium).toHaveBeenCalled();
    expect(signInWithCode).not.toHaveBeenCalled();
  });
});
