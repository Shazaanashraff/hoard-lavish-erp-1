import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';

const fetchWebGroupPage = vi.fn();
const saveWebGroupPage = vi.fn();
const fetchWebCategories = vi.fn();
const saveWebCategory = vi.fn();
const deleteWebCategory = vi.fn();
const uploadWebMedia = vi.fn();
const refreshStoreCache = vi.fn();

vi.mock('../services/supabaseService', () => ({
  fetchWebGroupPage: (...a: unknown[]) => fetchWebGroupPage(...a),
  saveWebGroupPage: (...a: unknown[]) => saveWebGroupPage(...a),
  fetchWebCategories: (...a: unknown[]) => fetchWebCategories(...a),
  saveWebCategory: (...a: unknown[]) => saveWebCategory(...a),
  deleteWebCategory: (...a: unknown[]) => deleteWebCategory(...a),
  uploadWebMedia: (...a: unknown[]) => uploadWebMedia(...a),
  refreshStoreCache: (...a: unknown[]) => refreshStoreCache(...a),
}));

import ProductPageEditor from '../components/Website/ProductPageEditor';
import CategoriesTab from '../components/Website/CategoriesTab';

const page = (over: Record<string, unknown> = {}) => ({
  fields: {
    title: 'Nt Relax Pant', slug: 'nt-relax-pant', section: 'CLOTHING', description: '', webPrice: null, compareAtPrice: null,
    sort: 0, isPublished: false, details: [], ...over,
  },
  media: [] as unknown[],
  categoryIds: [] as string[],
  rawDetails: {},
});
const cat = (id: string, title: string) => ({
  id, title, slug: title.toLowerCase().replace(/\s+/g, '-'), description: '', imageUrl: null, isPublished: true, showInMenu: true, sort: 0, products: 0,
});

const onClose = vi.fn();
const onSaved = vi.fn();
const onError = vi.fn();

async function openEditor(data = page(), cats = [cat('c1', 'Linen pants'), cat('c2', 'Shirts')]) {
  fetchWebGroupPage.mockResolvedValue(data);
  fetchWebCategories.mockResolvedValue(cats);
  render(
    <ProductPageEditor groupId="g1" colours={['Black', 'Olive']} posPrices={{ min: 5900, max: 5900 }} onClose={onClose} onSaved={onSaved} onError={onError} />,
  );
  await screen.findByText('Show this page on the website');
}
const saveBtn = () => screen.getByRole('button', { name: /Save page/ }) as HTMLButtonElement;
const section = (name: string) => screen.getByText(name, { selector: 'p.text-sm.font-semibold' }).parentElement as HTMLElement;

beforeEach(() => {
  [fetchWebGroupPage, saveWebGroupPage, fetchWebCategories, saveWebCategory, deleteWebCategory, uploadWebMedia, refreshStoreCache, onClose, onSaved, onError]
    .forEach(m => m.mockReset());
  saveWebGroupPage.mockResolvedValue(undefined);
  refreshStoreCache.mockResolvedValue(true);
});

describe('Website → Products → Edit page', () => {
  it('opens with what is stored, shows a photo section per colour and keeps Save off until something changes', async () => {
    await openEditor();
    expect(screen.getByDisplayValue('Nt Relax Pant')).toBeTruthy();
    expect(section('All colours')).toBeTruthy();
    expect(section('Black')).toBeTruthy();
    expect(section('Olive')).toBeTruthy();
    expect(screen.getByText(/Empty = the POS price \(.*5,900/)).toBeTruthy();
    expect(saveBtn().disabled).toBe(true);
  });

  it('saves text, prices, a detail row, a pasted photo for one colour and a category, then refreshes the store', async () => {
    await openEditor();
    fireEvent.click(screen.getByRole('checkbox', { name: /Show this page on the website/ }));
    fireEvent.change(screen.getByDisplayValue('Nt Relax Pant'), { target: { value: 'NT relax pant' } });
    fireEvent.change(screen.getByPlaceholderText('Same as POS'), { target: { value: '5,950' } });
    fireEvent.click(screen.getByRole('button', { name: /Add a row/ }));
    fireEvent.change(screen.getByPlaceholderText('Fabric'), { target: { value: 'Fabric' } });
    fireEvent.change(screen.getByPlaceholderText('55% linen, 45% cotton'), { target: { value: 'Linen' } });
    const black = section('Black');
    fireEvent.change(within(black).getByPlaceholderText(/paste a link/), { target: { value: 'https://m.example.com/black-1.webp' } });
    fireEvent.click(within(black).getByRole('button', { name: /Add/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Linen pants' }));

    fetchWebGroupPage.mockResolvedValue(page({ title: 'NT relax pant', isPublished: true, webPrice: 5950 }));
    expect(saveBtn().disabled).toBe(false);
    fireEvent.click(saveBtn());
    await waitFor(() => expect(saveWebGroupPage).toHaveBeenCalledTimes(1));
    const [gid, arg] = saveWebGroupPage.mock.calls[0];
    expect(gid).toBe('g1');
    expect(arg.fields).toMatchObject({ title: 'NT relax pant', webPrice: 5950, isPublished: true, details: [{ label: 'Fabric', value: 'Linen' }] });
    expect(arg.media).toEqual([{ color: 'Black', kind: 'IMAGE', url: 'https://m.example.com/black-1.webp', posterUrl: null, alt: '' }]);
    expect(arg.categoryIds).toEqual(['c1']);
    await screen.findByText(/Saved\. The website shows it now/);
    expect(refreshStoreCache).toHaveBeenCalledWith(['catalog', 'product:nt-relax-pant']);
    expect(onSaved).toHaveBeenCalled();
  });

  it('refuses a link that is not https and a bad old price, without saving', async () => {
    await openEditor();
    const all = section('All colours');
    fireEvent.change(within(all).getByPlaceholderText(/paste a link/), { target: { value: 'http://x.com/a.jpg' } });
    fireEvent.click(within(all).getByRole('button', { name: /Add/ }));
    expect(screen.getByRole('status').textContent).toMatch(/https/);
    fireEvent.change(screen.getByPlaceholderText('Same as POS'), { target: { value: '6000' } });
    fireEvent.change(screen.getByText(/Old price/).closest('label')!.querySelector('input')!, { target: { value: '5000' } });
    fireEvent.click(saveBtn());
    expect(screen.getByRole('status').textContent).toMatch(/higher/);
    expect(saveWebGroupPage).not.toHaveBeenCalled();
  });

  it('uploads a photo into the products folder and says so plainly when uploads are not set up', async () => {
    await openEditor();
    uploadWebMedia.mockResolvedValueOnce({ url: 'https://media.example.com/products/1.webp', kind: 'IMAGE' });
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.click(within(section('Olive')).getByRole('button', { name: /Upload/ }));
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(uploadWebMedia).toHaveBeenCalled());
    expect(uploadWebMedia.mock.calls[0][3]).toBe('products');
    await waitFor(() => expect(within(section('Olive')).getByText('· 1')).toBeTruthy());

    uploadWebMedia.mockRejectedValueOnce(new Error('Uploads are not set up on the website yet. You can paste a link to a file instead.'));
    fireEvent.click(within(section('Black')).getByRole('button', { name: /Upload/ }));
    fireEvent.change(input, { target: { files: [new File(['x'], 'b.jpg', { type: 'image/jpeg' })] } });
    await screen.findByText(/not set up on the website yet/);
  });

  it('reorders and removes photos within a colour', async () => {
    const data = page();
    data.media = [
      { id: 'm1', color: 'Black', kind: 'IMAGE', url: 'https://m.example.com/1.jpg', posterUrl: null, alt: 'one' },
      { id: 'm2', color: 'Black', kind: 'IMAGE', url: 'https://m.example.com/2.jpg', posterUrl: null, alt: 'two' },
    ];
    await openEditor(data);
    const black = section('Black');
    fireEvent.click(within(black).getAllByRole('button', { name: 'Move down' })[0]);
    const alts = () => (within(section('Black')).getAllByPlaceholderText(/Describe the photo/) as HTMLInputElement[]).map(i => i.value);
    expect(alts()).toEqual(['two', 'one']);
    fireEvent.click(within(section('Black')).getAllByRole('button', { name: 'Remove photo' })[0]);
    expect(alts()).toEqual(['one']);
    expect(saveBtn().disabled).toBe(false);
  });
});

describe('Website → Categories', () => {
  it('lists categories, adds one with an address made from its name, and refreshes the store', async () => {
    fetchWebCategories.mockResolvedValueOnce([{ ...cat('c1', 'Shirts'), products: 3 }]).mockResolvedValue([cat('c1', 'Shirts'), cat('c2', 'Linen pants')]);
    saveWebCategory.mockResolvedValue('c2');
    render(<CategoriesTab onError={onError} />);
    await screen.findByText('Shirts');
    expect(screen.getByText(/3 products · On the website and in the menu/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add a category/ }));
    const name = screen.getByText('Name').parentElement!.querySelector('input')!;
    fireEvent.change(name, { target: { value: 'Linen Pants' } });
    expect(screen.getByDisplayValue('linen-pants')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Save category/ }));
    await waitFor(() => expect(saveWebCategory).toHaveBeenCalledWith(expect.objectContaining({ title: 'Linen Pants', slug: 'linen-pants', showInMenu: true })));
    await screen.findByText('Linen pants');
    expect(refreshStoreCache).toHaveBeenCalledWith(['catalog']);
  });

  it('asks before deleting and keeps the category when the owner says no', async () => {
    fetchWebCategories.mockResolvedValue([cat('c1', 'Shirts')]);
    render(<CategoriesTab onError={onError} />);
    await screen.findByText('Shirts');
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal('confirm', confirm);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Shirts' }));
    expect(deleteWebCategory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Shirts' }));
    await waitFor(() => expect(deleteWebCategory).toHaveBeenCalledWith('c1'));
    expect(confirm).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
