export interface ViewportSpec {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly deviceClass: 'mobile' | 'tablet' | 'desktop';
}

/** Standard 6-breakpoint responsive matrix covering portrait, landscape, tablet, and desktop layouts. */
export const RESPONSIVE_VIEWPORTS: readonly ViewportSpec[] = [
  { name: 'mobile-portrait', width: 375, height: 812, deviceClass: 'mobile' },
  { name: 'mobile-landscape', width: 812, height: 375, deviceClass: 'mobile' },
  { name: 'tablet-portrait', width: 768, height: 1024, deviceClass: 'tablet' },
  { name: 'tablet-landscape', width: 1024, height: 768, deviceClass: 'tablet' },
  { name: 'desktop', width: 1280, height: 800, deviceClass: 'desktop' },
  { name: 'desktop-wide', width: 1920, height: 1080, deviceClass: 'desktop' },
] as const;

export function getViewportByName(name: string): ViewportSpec {
  const found = RESPONSIVE_VIEWPORTS.find((v) => v.name === name);
  if (!found) throw new Error(`Unknown viewport preset "${name}"`);
  return found;
}
