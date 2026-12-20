import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const setWebUrgencyLeft = vi.fn();
const refreshStoreCache = vi.fn();

vi.mock('../services/supabaseService', () => ({
  setWebUrgencyLeft: (...a: unknown[]) => setWebUrgencyLeft(...a),
  refreshStoreCache: (...a: unknown[]) => refreshStoreCache(...a),
}));

import UrgencyField from '../components/Website/UrgencyField';

const onSaved = vi.fn();
const onError = vi.fn();
const box = () => screen.getByLabelText(/Only this many left/) as HTMLInputElement;

const setup = (value?: number) => render(<UrgencyField groupId="g1" value={value} onSaved={onSaved} onError={onError} />);
const type = (v: string) => { fireEvent.change(box(), { target: { value: v } }); fireEvent.blur(box()); };

beforeEach(() => {
  [setWebUrgencyLeft, refreshStoreCache, onSaved, onError].forEach(m => m.mockReset());
  setWebUrgencyLeft.mockResolvedValue(undefined);
  refreshStoreCache.mockResolvedValue(true);
});

describe('"Only N left" box', () => {
  it('saves the number when you leave the box and refreshes the website', async () => {
    setup();
    type('3');
    await waitFor(() => expect(setWebUrgencyLeft).toHaveBeenCalledWith('g1', 3));
    expect(onSaved).toHaveBeenCalledWith('g1', 3);
    expect(refreshStoreCache).toHaveBeenCalledWith(['catalog']);
    expect(await screen.findByText('Saved')).toBeTruthy();
  });

  it('shows the saved number and clears it when emptied', async () => {
    setup(4);
    expect(box().value).toBe('4');
    type('');
    await waitFor(() => expect(setWebUrgencyLeft).toHaveBeenCalledWith('g1', null));
    expect(onSaved).toHaveBeenCalledWith('g1', null);
  });

  it('does nothing when the number did not change', () => {
    setup(4);
    fireEvent.blur(box());
    expect(setWebUrgencyLeft).not.toHaveBeenCalled();
  });

  it('keeps digits only and refuses 0', () => {
    setup();
    fireEvent.change(box(), { target: { value: 'a1b2' } });
    expect(box().value).toBe('12');
    type('0');
    expect(screen.getByText('1–99')).toBeTruthy();
    expect(setWebUrgencyLeft).not.toHaveBeenCalled();
  });

  it('reports a failed save and does not claim it was saved', async () => {
    setWebUrgencyLeft.mockRejectedValue(new Error('boom'));
    setup();
    type('5');
    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.queryByText('Saved')).toBeNull();
  });
});
