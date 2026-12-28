import { describe, expect, it } from 'vitest';
import {
  categoryProblem, detailsWithRows, displayDetails, duplicateSlugMessage, mediaPositions, mediaProblem, moveMedia,
  pageProblem, parsePrice, slugify, slugProblem, type PageFields, type PageMedia,
} from '../../web/lib/product-page-core';
import { planUpload, uploadFolder } from '../../web/lib/media-core';

const page = (p: Partial<PageFields> = {}): PageFields => ({
  title: 'NT relax pant', slug: 'nt-relax-pant', section: 'CLOTHING', description: '', webPrice: null, compareAtPrice: null,
  sort: 0, isPublished: true, details: [], ...p,
});
const img = (color: string | null, url = 'https://media.example.com/a.webp'): PageMedia => ({ color, kind: 'IMAGE', url, posterUrl: null, alt: '' });

describe('details and care rows', () => {
  it('shows text rows and hides settings like the "Only N left" number', () => {
    expect(displayDetails({ Fabric: 'Linen', urgencyLeft: 3, _x: 'y', Fit: ' ', Weight: 180, Tags: ['a'] })).toEqual([
      { label: 'Fabric', value: 'Linen' }, { label: 'Weight', value: '180' },
    ]);
    expect(displayDetails(null)).toEqual([]);
    expect(displayDetails(['a'])).toEqual([]);
  });

  it('keeps settings when the rows are saved and drops blank rows', () => {
    expect(detailsWithRows({ urgencyLeft: 4, Fabric: 'Old' }, [{ label: ' Fabric ', value: ' Linen ' }, { label: '', value: '' }]))
      .toEqual({ urgencyLeft: 4, Fabric: 'Linen' });
  });
});

describe('page rules', () => {
  it('accepts a normal page', () => {
    expect(pageProblem(page({ webPrice: 5950, compareAtPrice: 6500, details: [{ label: 'Fabric', value: 'Linen' }] }))).toBeNull();
  });

  it('refuses missing names, bad addresses, bad prices and duplicate rows', () => {
    expect(pageProblem(page({ title: ' ' }))).toMatch(/name/);
    expect(pageProblem(page({ slug: 'NT Relax' }))).toMatch(/small letters/);
    expect(pageProblem(page({ webPrice: Number.NaN }))).toMatch(/number/);
    expect(pageProblem(page({ webPrice: 5000, compareAtPrice: 4000 }))).toMatch(/higher/);
    expect(pageProblem(page({ details: [{ label: 'Fabric', value: '' }] }))).toMatch(/both/);
    expect(pageProblem(page({ details: [{ label: 'Fit', value: 'a' }, { label: 'fit', value: 'b' }] }))).toMatch(/twice/);
    expect(pageProblem(page({ details: [{ label: 'urgencyLeft', value: '3' }] }))).toMatch(/can't/);
  });

  it('makes and checks web addresses', () => {
    expect(slugify('NT Relax Pant (Black)')).toBe('nt-relax-pant-black');
    expect(slugify('  Café  Linen!! ')).toBe('cafe-linen');
    expect(slugProblem('nt-relax-pant')).toBeNull();
    expect(slugProblem('')).toMatch(/Add/);
    expect(slugProblem('a--b')).not.toBeNull();
  });

  it('reads prices the way people type them', () => {
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('Rs 5,950')).toBe(5950);
    expect(parsePrice('abc')).toBeNaN();
  });
});

describe('photos', () => {
  it('limits photos per colour and needs https links', () => {
    expect(mediaProblem([img('Black'), img(null)])).toBeNull();
    expect(mediaProblem([img('Black', 'http://x.com/a.jpg')])).toMatch(/https/);
    expect(mediaProblem(Array.from({ length: 9 }, () => img('Black')))).toMatch(/8 photos/);
    const vid = { ...img('Black', 'https://m.example.com/a.mp4'), kind: 'VIDEO' as const };
    expect(mediaProblem([vid, vid])).toMatch(/one video/);
  });

  it('numbers positions within each colour and moves within a colour', () => {
    const list = [img('Black', 'https://a.com/1'), img(null, 'https://a.com/2'), img('Black', 'https://a.com/3')];
    expect(mediaPositions(list)).toEqual([0, 0, 1]);
    const moved = moveMedia(list, 2, -1);
    expect(moved.map(m => m.url)).toEqual(['https://a.com/3', 'https://a.com/2', 'https://a.com/1']);
    expect(moveMedia(list, 0, -1)).toBe(list);
  });

  it('stores product and category uploads in their own folders', () => {
    expect(planUpload({ contentType: 'image/webp', size: 10 }, 'k3j9x2ab', '20261228', 'products')).toMatchObject({ key: 'products/20261228-k3j9x2ab.webp' });
    expect(uploadFolder('../etc')).toBe('hero');
    expect(uploadFolder('categories')).toBe('categories');
  });
});

describe('categories', () => {
  it('checks a category', () => {
    const c = { title: 'Linen pants', slug: 'linen-pants', description: '', imageUrl: null, isPublished: true, showInMenu: true, sort: 0 };
    expect(categoryProblem(c)).toBeNull();
    expect(categoryProblem({ ...c, imageUrl: 'javascript:alert(1)' })).toMatch(/https/);
    expect(categoryProblem({ ...c, title: '' })).toMatch(/name/);
  });

  it('explains a web address that is already taken', () => {
    expect(duplicateSlugMessage({ code: '23505', message: 'duplicate key value violates unique constraint "web_collections_slug_key"' }, 'category')).toMatch(/already uses/);
    expect(duplicateSlugMessage({ code: '23503', message: 'x' }, 'page')).toBeNull();
  });
});
