import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Image as ImageIcon, Link2, Trash2, Upload, Video } from 'lucide-react';
import { extractDbErrorMessage } from '../../utils/errors';
import * as db from '../../services/supabaseService';
import {
  HERO_MAX_INTERVAL, HERO_MAX_SLIDES, HERO_MIN_INTERVAL, clampInterval, guessKind, isSafeMediaUrl, moveSlide, validateHero,
  type HeroSlide, type HomeHero,
} from '../../web/lib/hero-core';

// Website → Home banner (docs/plans/website-hero-and-urgency.md). Edits the big banner at the top of the website's
// home page: a headline, a line of text, a button, and one or more images/videos (several = a carousel).

const input = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-200';
const btn = 'rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50';
const ghost = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50';
const icon = 'rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30';

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block text-xs font-medium text-slate-500">
    {label}
    <div className="mt-1 text-sm font-normal text-slate-900">{children}</div>
    {hint && <span className="mt-1 block text-[11px] font-normal text-slate-400">{hint}</span>}
  </label>
);

const ACCEPT_ANY = 'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm';
const ACCEPT_IMAGE = 'image/jpeg,image/png,image/webp,image/avif';

const Thumb: React.FC<{ slide: HeroSlide }> = ({ slide }) => (
  <div className="relative h-16 w-24 flex-none overflow-hidden rounded-md bg-slate-100">
    {slide.kind === 'VIDEO' ? (
      // eslint-disable-next-line jsx-a11y/media-has-caption
      <video src={slide.url} poster={slide.posterUrl ?? undefined} muted playsInline preload="metadata" className="h-full w-full object-cover" />
    ) : (
      <img src={slide.url} alt="" className="h-full w-full object-cover" />
    )}
    <span className="absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] font-medium text-white">
      {slide.kind === 'VIDEO' ? 'Video' : 'Image'}
    </span>
  </div>
);

const uploadMessage = (err: unknown, fallback: string): string => (err instanceof Error && err.message ? err.message : fallback);

const HeroTab: React.FC<{ onError: (m: string) => void }> = ({ onError }) => {
  const [hero, setHero] = useState<HomeHero | null>(null);
  const [savedJson, setSavedJson] = useState('');
  const [busy, setBusy] = useState<string | null>(null); // 'save' | 'add' | `poster-<i>`
  const [progress, setProgress] = useState<number | null>(null);
  const [link, setLink] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const posterRef = useRef<HTMLInputElement>(null);
  const posterFor = useRef<number>(-1);

  const load = useCallback(async () => {
    try {
      const h = await db.fetchWebHero();
      setHero(h);
      setSavedJson(JSON.stringify(h));
    } catch (err) {
      onError(extractDbErrorMessage(err, 'Could not load the home banner.'));
    }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);

  if (!hero) return <p className="p-6 text-center text-sm text-slate-500">Loading…</p>;

  const dirty = JSON.stringify(hero) !== savedJson;
  const full = hero.slides.length >= HERO_MAX_SLIDES;
  const patch = (p: Partial<HomeHero>) => { setHero(prev => (prev ? { ...prev, ...p } : prev)); setDone(null); };
  const setSlides = (slides: HeroSlide[]) => patch({ slides });
  const editSlide = (i: number, p: Partial<HeroSlide>) => setSlides(hero.slides.map((s, n) => (n === i ? { ...s, ...p } : s)));

  const addFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (fileRef.current) fileRef.current.value = '';
    if (list.length === 0) return;
    setNote(null);
    setBusy('add');
    let slides = hero.slides;
    try {
      for (const file of list) {
        if (slides.length >= HERO_MAX_SLIDES) { setNote(`A banner can have at most ${HERO_MAX_SLIDES} slides. The rest were skipped.`); break; }
        setProgress(0);
        const up = await db.uploadWebMedia(file, 'BOTH', setProgress);
        slides = [...slides, { kind: up.kind, url: up.url, posterUrl: null, alt: '' }];
        setSlides(slides);
      }
    } catch (err) {
      setNote(uploadMessage(err, 'The upload failed.'));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const addLink = () => {
    const url = link.trim();
    if (!isSafeMediaUrl(url)) { setNote('Paste a link that starts with https://'); return; }
    if (full) { setNote(`A banner can have at most ${HERO_MAX_SLIDES} slides.`); return; }
    setNote(null);
    setSlides([...hero.slides, { kind: guessKind(url), url, posterUrl: null, alt: '' }]);
    setLink('');
  };

  const uploadPoster = async (file: File | undefined) => {
    const i = posterFor.current;
    if (posterRef.current) posterRef.current.value = '';
    if (!file || i < 0) return;
    setNote(null);
    setBusy(`poster-${i}`);
    setProgress(0);
    try {
      const up = await db.uploadWebMedia(file, 'IMAGE', setProgress);
      editSlide(i, { posterUrl: up.url });
    } catch (err) {
      setNote(uploadMessage(err, 'The upload failed.'));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const save = async () => {
    const problem = validateHero(hero);
    if (problem) { setNote(problem); return; }
    setNote(null);
    setBusy('save');
    try {
      await db.saveWebHero(hero);
      setSavedJson(JSON.stringify(hero));
      db.forgetStoreLink();
      const refreshed = await db.refreshStoreCache(['catalog', 'home']);
      setDone(refreshed
        ? 'Saved. The website now shows this banner (give it a minute).'
        : 'Saved. The website will pick it up within the hour. To make it instant, set the website address and secret in Settings.');
    } catch (err) {
      onError(extractDbErrorMessage(err, 'Could not save the banner. Check the connection.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="max-w-3xl space-y-5 pb-10">
      <input ref={fileRef} type="file" accept={ACCEPT_ANY} multiple className="hidden" onChange={e => void addFiles(e.target.files)} />
      <input ref={posterRef} type="file" accept={ACCEPT_IMAGE} className="hidden" onChange={e => void uploadPoster(e.target.files?.[0])} />

      <section className="rounded-xl border border-slate-200 p-4">
        <h3 className="font-semibold text-slate-900">Words on the banner</h3>
        <p className="mb-3 mt-0.5 text-xs text-slate-500">The big heading, the line under it and the button, shown over the pictures on the website's home page.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Heading" hint="Use | to start a new line, e.g. Linen, made | for the heat.">
              <input className={input} value={hero.title} maxLength={300} onChange={e => patch({ title: e.target.value })} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Line under the heading">
              <input className={input} value={hero.body} maxLength={500} onChange={e => patch({ body: e.target.value })} />
            </Field>
          </div>
          <Field label="Button text"><input className={input} value={hero.ctaLabel} maxLength={60} onChange={e => patch({ ctaLabel: e.target.value })} /></Field>
          <Field label="Button goes to" hint="A page on the site like /collections or /offers, or a full https:// link.">
            <input className={input} value={hero.ctaHref} onChange={e => patch({ ctaHref: e.target.value })} />
          </Field>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 p-4">
        <h3 className="font-semibold text-slate-900">Pictures and videos ({hero.slides.length} of {HERO_MAX_SLIDES})</h3>
        <p className="mb-3 mt-0.5 text-xs text-slate-500">
          One slide shows as a plain banner (a video plays on a loop). Two or more become a slideshow that changes by itself; visitors can also tap the dots.
          With none, the website shows its built-in banner. Videos: short, silent loops under 40 MB work best.
        </p>

        {hero.slides.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">No pictures yet: the website is showing its built-in banner.</p>
        ) : (
          <ol className="space-y-2">
            {hero.slides.map((s, i) => (
              <li key={`${i}-${s.url}`} className="rounded-lg border border-slate-200 p-2">
                <div className="flex items-start gap-3">
                  <span className="mt-1 w-4 flex-none text-center text-xs font-semibold text-slate-400">{i + 1}</span>
                  <Thumb slide={s} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="truncate text-xs text-slate-400" title={s.url}>{s.url}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Slide ${i + 1} type`} value={s.kind}
                        onChange={e => editSlide(i, { kind: e.target.value === 'VIDEO' ? 'VIDEO' : 'IMAGE', posterUrl: e.target.value === 'VIDEO' ? s.posterUrl : null })}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                      >
                        <option value="IMAGE">Image</option>
                        <option value="VIDEO">Video</option>
                      </select>
                      <input
                        aria-label={`Slide ${i + 1} description`} className="min-w-[10rem] flex-1 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                        placeholder="Describe the picture (for screen readers)" value={s.alt} maxLength={200}
                        onChange={e => editSlide(i, { alt: e.target.value })}
                      />
                    </div>
                    {s.kind === 'VIDEO' && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {s.posterUrl ? (
                          <>
                            <span className="text-emerald-700">Still image set</span>
                            <button className="text-slate-500 underline" onClick={() => editSlide(i, { posterUrl: null })}>remove</button>
                          </>
                        ) : (
                          <span>Optional still image, shown while the video loads:</span>
                        )}
                        <button
                          className={ghost + ' !px-2 !py-1 text-xs'} disabled={busy !== null}
                          onClick={() => { posterFor.current = i; posterRef.current?.click(); }}
                        >
                          <Upload size={12} /> {busy === `poster-${i}` ? `Uploading ${progress ?? 0}%` : s.posterUrl ? 'Replace' : 'Upload'}
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-none flex-col">
                    <button className={icon} aria-label={`Move slide ${i + 1} up`} disabled={i === 0} onClick={() => setSlides(moveSlide(hero.slides, i, -1))}><ArrowUp size={14} /></button>
                    <button className={icon} aria-label={`Move slide ${i + 1} down`} disabled={i === hero.slides.length - 1} onClick={() => setSlides(moveSlide(hero.slides, i, 1))}><ArrowDown size={14} /></button>
                    <button className={icon + ' hover:!text-red-600'} aria-label={`Remove slide ${i + 1}`} onClick={() => setSlides(hero.slides.filter((_, n) => n !== i))}><Trash2 size={14} /></button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className={btn + ' inline-flex items-center gap-1.5'} disabled={busy !== null || full} onClick={() => fileRef.current?.click()}>
            {busy === 'add' ? <Upload size={14} /> : <ImageIcon size={14} />}
            {busy === 'add' ? `Uploading ${progress ?? 0}%` : 'Upload image or video'}
          </button>
          <span className="text-xs text-slate-400">or</span>
          <div className="flex min-w-[16rem] flex-1 items-center gap-2">
            <Link2 size={14} className="flex-none text-slate-400" />
            <input
              className={input} placeholder="Paste a link to a picture or video (https://…)" value={link} onChange={e => setLink(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') addLink(); }}
            />
            <button className={ghost} disabled={!link.trim() || busy !== null} onClick={addLink}>Add</button>
          </div>
        </div>

        {hero.slides.length > 1 && (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-600">
            <Video size={14} className="text-slate-400" />
            <label className="flex items-center gap-2">
              Each picture stays for
              <input
                type="number" min={HERO_MIN_INTERVAL} max={HERO_MAX_INTERVAL} value={hero.intervalSec}
                onChange={e => patch({ intervalSec: clampInterval(e.target.value) })}
                className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-sm"
              />
              seconds <span className="text-xs text-slate-400">({HERO_MIN_INTERVAL}–{HERO_MAX_INTERVAL}; a video plays to its end)</span>
            </label>
          </div>
        )}
      </section>

      {note && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{note}</p>}
      {done && !dirty && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{done}</p>}

      <div className="flex items-center gap-3">
        <button className={btn} disabled={busy !== null || !dirty} onClick={() => void save()}>
          {busy === 'save' ? 'Saving…' : 'Save and publish'}
        </button>
        {dirty && busy === null && (
          <button className={ghost} onClick={() => { setHero(JSON.parse(savedJson) as HomeHero); setNote(null); }}>Discard changes</button>
        )}
        {dirty && <span className="text-xs text-amber-700">Not published yet</span>}
      </div>
    </div>
  );
};

export default HeroTab;
