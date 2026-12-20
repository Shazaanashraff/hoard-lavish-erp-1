/** The typed wordmark until the real logo file is supplied. */
export function Logo({ className = '' }: { className?: string }) {
  return <span className={`whitespace-nowrap font-sans font-semibold leading-none tracking-[0.28em] ${className}`}>HOARD&nbsp;LAVISH</span>;
}
