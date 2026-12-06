/**
 * branding.js
 * -----------
 * Central branding configuration. Everything user-facing reads from here so the
 * project can be re-skinned without touching components or email templates.
 *
 * NEXT_PUBLIC_* variables are inlined at build time and are safe to expose to the
 * browser. Change them in .env.local (see .env.example) or via your host's
 * environment settings.
 */

export const BRAND = {
  name: process.env.NEXT_PUBLIC_ORG_NAME || 'Training Center',
  shortName: process.env.NEXT_PUBLIC_ORG_SHORT_NAME || 'TC',
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'info@example.com',
  website: process.env.NEXT_PUBLIC_WEBSITE || 'www.example.com',
  accent: process.env.NEXT_PUBLIC_BRAND_ACCENT || '#F9BA1C',
}
