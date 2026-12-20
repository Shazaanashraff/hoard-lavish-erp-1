const P: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chat: '<path d="M4 19.5 5.3 15A8 8 0 1 1 9 18.7z"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>',
  store: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6z"/><path d="M10 20v-5h4v5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10C19.5 15.4 12 20 12 20Z"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
};

export function Icon({ name, size = 20, stroke = 1.7, fill = 'none', className = '' }: {
  name: keyof typeof P | string; size?: number; stroke?: number; fill?: string; className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className} dangerouslySetInnerHTML={{ __html: P[name] ?? '' }} />
  );
}

export function Arrow() {
  return <Icon name="arrow" size={16} stroke={1.8} />;
}
