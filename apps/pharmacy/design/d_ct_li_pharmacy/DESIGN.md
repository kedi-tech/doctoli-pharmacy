---
name: DÔCTÔLI Pharmacy
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#3c4a42'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#6c7a71'
  outline-variant: '#bbcabf'
  surface-tint: '#006c49'
  primary: '#006c49'
  on-primary: '#ffffff'
  primary-container: '#10b981'
  on-primary-container: '#00422b'
  inverse-primary: '#4edea3'
  secondary: '#545f73'
  on-secondary: '#ffffff'
  secondary-container: '#d5e0f8'
  on-secondary-container: '#586377'
  tertiary: '#005ac2'
  on-tertiary: '#ffffff'
  tertiary-container: '#71a1ff'
  on-tertiary-container: '#00367a'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#6ffbbe'
  primary-fixed-dim: '#4edea3'
  on-primary-fixed: '#002113'
  on-primary-fixed-variant: '#005236'
  secondary-fixed: '#d8e3fb'
  secondary-fixed-dim: '#bcc7de'
  on-secondary-fixed: '#111c2d'
  on-secondary-fixed-variant: '#3c475a'
  tertiary-fixed: '#d8e2ff'
  tertiary-fixed-dim: '#adc6ff'
  on-tertiary-fixed: '#001a42'
  on-tertiary-fixed-variant: '#004395'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  title-lg:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  title-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.05em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
  mono-md:
    fontFamily: monospace
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  tablet-margin: 20px
  touch-target-min: 44px
---

## Brand & Style

The design system is engineered for high-stakes pharmacy environments, blending the tactile efficiency of modern POS systems with the sterile precision of healthcare software. The visual language is **Corporate / Modern** with a lean toward **Minimalism** to reduce cognitive load during prescription fulfillment and inventory management.

The interface prioritizes utility and speed. It adopts a "Clinical Utility" aesthetic: high-contrast typography, generous interactive hit targets for tablet use, and a structured information hierarchy that ensures critical medical data is never obscured. The emotional response is one of reliability, cleanliness, and absolute professional control.

## Colors

The palette is anchored by **Medical Green** for primary actions and brand presence, signifying health and "go" states. **Deep Healthcare Blue** provides the structural backbone, used for navigation and deep typographic hierarchy to instill trust.

Surface colors utilize a range of "Crisp Whites" and "Cool Grays" to separate functional zones without the use of heavy lines. Status colors follow global medical standards: Amber for low stock/warnings, Red for drug interactions or urgent errors, and Blue for informational highlights. High-density data tables should use alternating row tints using the `background.subtle` token.

## Typography

The design system relies exclusively on **Inter** to ensure maximum legibility at small sizes, crucial for reading dosage instructions and chemical names. 

- **Numerical Data:** For inventory counts and pricing, use `mono-md` to ensure vertical alignment in tables.
- **Hierarchy:** Use `label-md` in Deep Healthcare Blue for section headers within sidebars.
- **French Language Support:** Ensure line-heights accommodate diacritics (é, à, ô) common in the French pharmaceutical lexicon.
- **Touch Targets:** Any text intended as a link or button label must maintain at least `body-md` for legibility on tablet hardware.

## Layout & Spacing

This design system uses a **Fluid Grid** model optimized for landscape tablet orientation (typically 1024px or 1280px wide). 

- **The Split-View Pattern:** Most workflows should utilize a 2-column or 3-column layout. The left column (narrow) for navigation/categories, center column (wide) for data tables/inventory, and right column (narrow/collapsible) for order details or the "Panier" (basket).
- **Gutter & Margins:** Use a 16px gutter between cards and a 20px outer margin to prevent fingers from clipping the screen edges.
- **Touch-First Spacing:** Elements intended for interaction must have a minimum height of `touch-target-min`. Spacing between interactive elements should never be less than 8px to prevent accidental taps.

## Elevation & Depth

To maintain a clean "clinical" feel, the design system utilizes **Tonal Layers** and **Low-Contrast Outlines** rather than heavy shadows.

- **Level 0 (Canvas):** Background `#f8fafc`. Used for the base of the application.
- **Level 1 (Cards/Surface):** White background with a 1px border of `#e2e8f0`. No shadow. Used for inventory items and list containers.
- **Level 2 (Active/Modals):** White background with a subtle ambient shadow (0px 4px 12px rgba(0,0,0,0.05)) and 1px border of `#cbd5e1`. Used for active medication selection or pop-over menus.
- **Interaction:** On-press, elements should shift slightly in color (darken by 5%) rather than changing elevation, providing a tactile "click" feel without moving the element in z-space.

## Shapes

The shape language is **Soft** but structured. 

- **Components:** Standard buttons and input fields use a 0.25rem (4px) radius to maintain a professional, precise appearance.
- **Containers:** Dashboard cards and modal containers use `rounded-lg` (0.5rem / 8px) to soften the large surface areas.
- **Status Pills:** Badges for "En stock" or "Urgent" should use `rounded-xl` or pill-shapes to distinguish them clearly from interactive buttons.

## Components

### Buttons & Inputs
- **Primary Action:** Solid `primary_color_hex` with white text. Height: 48px for tablet touchability.
- **Secondary Action:** Ghost style with `secondary_color_hex` border and text.
- **Search Bar:** Large field with a trailing "Scanner" icon (QR/Barcode) for rapid inventory lookup.

### Data Tables (Inventaire)
- Use high-density rows (40px height).
- Column headers use `label-md` with `neutral_color_hex`.
- Active rows utilize a `primary` left-border accent (4px) to indicate selection.

### POS-Style Sidebars
- Left-hand navigation uses icons with labels below. 
- The right-hand "Commande" sidebar uses a white surface with a "Sticky Footer" for the "Encaisser" (Checkout) button, which is always large and Medical Green.

### Status Badges (Badges d'état)
- Small, uppercase labels with a background opacity of 15% of the status color and 100% opacity for the text. 
- Example: "Paiement en attente" (Warning) uses an Amber background/text combo.

### Cards (Fiches Produits)
- Used for quick-access medication. Must include: Nom, Dosage (e.g., 500mg), Prix, and a "Stock" indicator in the bottom corner.