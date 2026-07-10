# Design System Documentation

## Emotional Target
**Premium AI Assistant** - A sophisticated, trustworthy interface with subtle tech-forward aesthetics (Space Grotesk font) and deep violet brand colors for a premium feel.

## Core Design Decisions
1. **Color System**:
   - Base hue: 262 (deep violet)
   - Dark mode-first approach with carefully graded surface levels
   - Semantic text hierarchy with 96%/65%/40% brightness levels

2. **Typography**:
   - **Headings/UI**: Space Grotesk (tech-forward, premium)
   - **Body**: Inter (maximum readability)

3. **Layout Principles**:
   - 8pt spacing grid
   - Mobile-first responsive design
   - Flexbox-based message container that fills available space

4. **Interactive Elements**:
   - Gradient buttons with hover elevation
   - Focus states with glow effects
   - Smooth transitions for all interactive states

5. **Shadows**:
   - Layered shadows for depth
   - Brand-colored glow effects for interactive elements

## Implementation Notes
- All values derive from design tokens in `:root`
- CSS organized according to the strict output discipline
- No inline styles - everything flows through the design system
- Animation-ready with transition variables

## Obsidian Backlinks
- Author: [[prompts/designer.md|Designer Agent]]
- System Hub: [[SWARM_MAP.md]]
- Input Spec: [[architecture.md]]