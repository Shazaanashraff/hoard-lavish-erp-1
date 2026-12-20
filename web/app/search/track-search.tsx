'use client';

import { useEffect } from 'react';
import { track } from '@/components/track';

/** Counts what people look for (term + how many results). Nothing about the visitor is sent. */
export function TrackSearch({ term, results }: { term: string; results: number }) {
  useEffect(() => { track({ t: 'search', term, results }); }, [term, results]);
  return null;
}
