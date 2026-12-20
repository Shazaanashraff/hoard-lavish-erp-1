'use client';

/** Posts the signed payment details to PayHere. Built on the server, so the amount can't be changed in the browser. */
export function PayhereForm({ action, fields }: { action: string; fields: Record<string, string> }) {
  return (
    <form action={action} method="post">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className="w-full bg-neutral-900 px-6 py-3 text-sm font-medium text-white sm:w-auto">Pay now with PayHere</button>
    </form>
  );
}
