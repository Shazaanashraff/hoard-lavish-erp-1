'use client';

import { useRouter } from 'next/navigation';
import { signOutAction } from '@/app/actions/account';

export function SignOutButton() {
  const router = useRouter();
  return (
    <button onClick={async () => { await signOutAction(); router.refresh(); }} className="text-sm underline">Sign out</button>
  );
}
