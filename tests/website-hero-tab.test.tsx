import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { normalizeHero } from '../web/lib/hero-core';

const fetchWebHero = vi.fn();
const saveWebHero = vi.fn();
const uploadWebMedia = vi.fn();
const refreshStoreCache = vi.fn();
const forgetStoreLink = vi.fn();

vi.mock('../services/supabaseService', () => ({
  fetchWebHero: (...a: unknown[]) => fetchWebHero(...a),
  saveWebHero: (...a: unknown[]) => saveWebHero(...a),
  uploadWebMedia: (...a: unknown[]) => uploadWebMedia(...a),
  refreshStoreCache: (...a: unknown[]) => refreshStoreCache(...a),
  forgetStoreLink: () => forgetStoreLink(),
}));

import HeroTab from '../components/Website/HeroTab';

const onError = vi.fn();
const img = (n: number) => ({ kind: 'IMAGE', url: `https://m.example.com/${n}.jpg` });

async function open(data: unknown = {}) {
  fetchWebHero.mockResolvedValue(normalizeHero(data));
  const view = render(<HeroTab onError={onError} />);
  await screen.findByText('Words on the banner');
  return view;
}
const addLink = (url: string) => {
  fireEvent.change(screen.getByPlaceholderText(/Paste a link/), { target: { value: url } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
};
const urls = () => screen.queryAllByTitle(/^https:/).map(e => e.getAttribute('title'));

beforeEach(() => {
  [fetchWebHero, saveWebHero, uploadWebMedia, refreshStoreCache, forgetStoreLink, onError].forEach(m => m.mockReset());
  saveWebHero.mockResolvedValue(undefined);
  refreshStoreCache.mockResolvedValue(true);
});

describe('Website → Home banner', () => {
  it('shows what is on the website now and keeps Save off until something changes', async () => {
    await open({ title: 'Eid | edit', slides: [img(1), img(2)] });
    expect((screen.getByDisplayValue('Eid | edit') as HTMLInputElement).value).toBe('Eid | edit');
    expect(urls()).toEqual(['https://m.example.com/1.jpg', 'https://m.example.com/2.jpg']);
    expect((screen.getByRole('button', { name: 'Save and publish' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('adds a pasted link as an image, or a video when it ends in .mp4, and refuses anything not https', async () => {
    await open();
    addLink('http://insecure.example.com/a.jpg');
    expect(screen.getByRole('alert').textContent).toMatch(/https/);
    expect(urls()).toEqual([]);
    addLink('https://m.example.com/loop.mp4?v=2');
    addLink('https://m.example.com/a.jpg');
    const types = screen.getAllByLabelText(/type$/) as HTMLSelectElement[];
    expect(types.map(t => t.value)).toEqual(['VIDEO', 'IMAGE']);
  });

  it('reorders and removes slides', async () => {
    await open({ slides: [img(1), img(2), img(3)] });
    fireEvent.click(screen.getByLabelText('Move slide 1 down'));
    expect(urls()).toEqual(['https://m.example.com/2.jpg', 'https://m.example.com/1.jpg', 'https://m.example.com/3.jpg']);
    fireEvent.click(screen.getByLabelText('Remove slide 2'));
    expect(urls()).toEqual(['https://m.example.com/2.jpg', 'https://m.example.com/3.jpg']);
  });

  it('uploads a file from the POS and adds it as a slide', async () => {
    const { container } = await open();
    uploadWebMedia.mockResolvedValue({ url: 'https://media.example.com/hero/20261220-aaaa.mp4', kind: 'VIDEO' });
    const file = new File(['x'], 'loop.mp4', { type: 'video/mp4' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(urls()).toEqual(['https://media.example.com/hero/20261220-aaaa.mp4']));
    expect(uploadWebMedia).toHaveBeenCalledWith(file, 'BOTH', expect.any(Function));
    expect((screen.getByLabelText('Slide 1 type') as HTMLSelectElement).value).toBe('VIDEO');
  });

  it('shows the reason when an upload fails and adds nothing', async () => {
    const { container } = await open();
    uploadWebMedia.mockRejectedValue(new Error('Uploads are not set up on the website yet. You can paste a link to a file instead.'));
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/paste a link/));
    expect(urls()).toEqual([]);
  });

  it('stops at six slides', async () => {
    await open({ slides: [1, 2, 3, 4, 5, 6].map(img) });
    expect((screen.getByRole('button', { name: /Upload image or video/ }) as HTMLButtonElement).disabled).toBe(true);
    addLink('https://m.example.com/7.jpg');
    expect(screen.getByRole('alert').textContent).toMatch(/at most 6/);
    expect(urls()).toHaveLength(6);
  });

  it('saves the banner and tells the website to refresh', async () => {
    await open({ title: 'Linen', slides: [img(1)] });
    addLink('https://m.example.com/2.jpg');
    fireEvent.change(screen.getByLabelText(/Each picture stays for/i, { selector: 'input' }), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and publish' }));
    await waitFor(() => expect(saveWebHero).toHaveBeenCalledTimes(1));
    const saved = saveWebHero.mock.calls[0][0];
    expect(saved.slides.map((s: { url: string }) => s.url)).toEqual(['https://m.example.com/1.jpg', 'https://m.example.com/2.jpg']);
    expect(saved.intervalSec).toBe(9);
    await waitFor(() => expect(refreshStoreCache).toHaveBeenCalledWith(['catalog', 'home']));
    expect((await screen.findByRole('status')).textContent).toMatch(/Saved/);
    expect((screen.getByRole('button', { name: 'Save and publish' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('does not save a banner with no heading', async () => {
    await open({ slides: [img(1)] });
    fireEvent.change(screen.getByDisplayValue(/Linen, made/), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and publish' }));
    expect(screen.getByRole('alert').textContent).toMatch(/headline/);
    expect(saveWebHero).not.toHaveBeenCalled();
  });

  it('says so when the website could not be told to refresh, instead of claiming it is live', async () => {
    refreshStoreCache.mockResolvedValue(false);
    await open();
    fireEvent.change(screen.getByDisplayValue(/Linen, made/), { target: { value: 'New heading' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and publish' }));
    expect((await screen.findByRole('status')).textContent).toMatch(/within the hour/);
  });

  it('can throw away unsaved edits', async () => {
    await open({ slides: [img(1)] });
    fireEvent.click(screen.getByLabelText('Remove slide 1'));
    expect(urls()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(urls()).toEqual(['https://m.example.com/1.jpg']);
  });
});
