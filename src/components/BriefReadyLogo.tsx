export type BriefReadyLogoVariant = 'full' | 'icon';
export type BriefReadyLogoSize = 'sm' | 'md' | 'lg';

interface BriefReadyLogoProps {
  variant?: BriefReadyLogoVariant;
  size?: BriefReadyLogoSize;
  className?: string;
}

const FULL_SIZE_CLASSES: Record<BriefReadyLogoSize, string> = {
  sm: 'h-6 w-auto',
  md: 'h-8 sm:h-9 w-auto',
  lg: 'h-10 sm:h-11 w-auto',
};

const ICON_SIZE_CLASSES: Record<BriefReadyLogoSize, string> = {
  sm: 'h-6 w-6',
  md: 'h-8 w-8',
  lg: 'h-10 w-10',
};

export function BriefReadyLogo({
  variant = 'full',
  size = 'md',
  className = '',
}: BriefReadyLogoProps) {
  const src =
    variant === 'icon'
      ? '/assets/briefready-icon.png'
      : '/assets/briefready-logo.png';

  const sizeClass =
    variant === 'icon'
      ? ICON_SIZE_CLASSES[size]
      : FULL_SIZE_CLASSES[size];

  return (
    <img
      src={src}
      alt="BriefReady"
      decoding="async"
      draggable={false}
      className={`${sizeClass} object-contain select-none shrink-0 ${className}`.trim()}
    />
  );
}
