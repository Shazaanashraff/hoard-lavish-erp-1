# Google Flow prompts for the store's product photos

Seven demo products still show a drawn placeholder instead of a photo. This file has one prompt per missing picture (22 in all). Run each prompt in Google Flow, save the picture under the exact file name given, and drop it into `web/public/flow/products/`. The store picks it up on the next build: `npm run build` runs `npm run flow:scan` first, which lists every picture in `public/flow/` in `lib/flow-manifest.json`. To check locally without a full build, run `npm run flow:scan` in `web/`.

These pictures are for the preview only. On the live store every photo comes from the POS (Products, with up to 4 pictures per colour), and this folder is ignored once the shop is connected to the database.

## Settings for every picture

- **Shape:** portrait 3:4. If Flow offers only 9:16, generate at 9:16 and crop to 3:4 with the garment centred.
- **File:** 1200 x 1600 px. `.webp` is best; `.jpg` and `.png` also work. Keep each file under about 300 KB.
- **Name:** lower case, exactly as listed. The colour part uses hyphens for spaces.
- **Look:** match the shirt photos already on the site: one garment, front view, no model, no hanger, no props, flat even light, soft shadow under the garment only, plain warm cream background #F4F0E9 that fills the whole frame, garment filling about 80% of the height.
- **Same garment, every colour:** generate the first colour, then use it as the reference image for the other colours of that product and change only the colour, so the cut and folds stay the same across the colour picker.

## Style block (paste at the end of every prompt)

> Studio e-commerce product photo, front view, ghost mannequin, no person, no hanger, no props, centred, garment fills 80% of the frame height, flat soft daylight, gentle contact shadow beneath, plain seamless warm cream background #F4F0E9 edge to edge, true-to-life fabric texture, crisp detail, no text, no logo, no watermark, portrait 3:4.

## Prompts

### nt-pant
1. **`nt-pant-black.webp`**: straight-leg smart chino trousers in a crease-resistant polyester blend, slant front pockets, button waistband, zip fly, in near-black #1C1B19. + style block
2. **`nt-pant-navy.webp`**: straight-leg smart chino trousers in a crease-resistant polyester blend, slant front pockets, button waistband, zip fly, in deep navy #1F2A44. + style block
3. **`nt-pant-khaki.webp`**: straight-leg smart chino trousers in a crease-resistant polyester blend, slant front pockets, button waistband, zip fly, in warm khaki #B59E73. + style block

### nt-relax-pant
4. **`nt-relax-pant-black.webp`**: relaxed-fit trousers in a glossy water-resistant PVC twill with a soft sheen, extra room through hip and leg, clean front closure, in near-black #1C1B19. + style block
5. **`nt-relax-pant-olive.webp`**: relaxed-fit trousers in a glossy water-resistant PVC twill with a soft sheen, extra room through hip and leg, clean front closure, in muted olive #5E5F3E. + style block
6. **`nt-relax-pant-stone.webp`**: relaxed-fit trousers in a glossy water-resistant PVC twill with a soft sheen, extra room through hip and leg, clean front closure, in light stone grey-beige #CFC7B8. + style block

### nt-korean-linen-pant
7. **`nt-korean-linen-pant-sand.webp`**: relaxed Korean-style linen trousers in a textured canvas linen, roomy seat and thigh, gently tapered leg, front button closure, in sand beige #D8C6A3. + style block
8. **`nt-korean-linen-pant-black.webp`**: relaxed Korean-style linen trousers in a textured canvas linen, roomy seat and thigh, gently tapered leg, front button closure, in near-black #1C1B19. + style block
9. **`nt-korean-linen-pant-olive.webp`**: relaxed Korean-style linen trousers in a textured canvas linen, roomy seat and thigh, gently tapered leg, front button closure, in muted olive #5E5F3E. + style block

### hoard-chino
10. **`hoard-chino-khaki.webp`**: tailored everyday chino trousers in a premium cotton twill, clean structure, slant pockets, in warm khaki #B59E73. + style block
11. **`hoard-chino-navy.webp`**: tailored everyday chino trousers in a premium cotton twill, clean structure, slant pockets, in deep navy #1F2A44. + style block
12. **`hoard-chino-black.webp`**: tailored everyday chino trousers in a premium cotton twill, clean structure, slant pockets, in near-black #1C1B19. + style block
13. **`hoard-chino-stone.webp`**: tailored everyday chino trousers in a premium cotton twill, clean structure, slant pockets, in light stone grey-beige #CFC7B8. + style block

### heavy-oversized-tee
14. **`heavy-oversized-tee-black.webp`**: heavyweight oversized cotton t-shirt, thick jersey, dropped shoulders, boxy fit, plain with no print or logo, in near-black #1C1B19. + style block
15. **`heavy-oversized-tee-ecru.webp`**: heavyweight oversized cotton t-shirt, thick jersey, dropped shoulders, boxy fit, plain with no print or logo, in ecru off-white #EAE2D0. + style block
16. **`heavy-oversized-tee-navy.webp`**: heavyweight oversized cotton t-shirt, thick jersey, dropped shoulders, boxy fit, plain with no print or logo, in deep navy #1F2A44. + style block
17. **`heavy-oversized-tee-rust.webp`**: heavyweight oversized cotton t-shirt, thick jersey, dropped shoulders, boxy fit, plain with no print or logo, in rust orange-brown #9C4A2B. + style block

### linen-kurta-set
18. **`linen-kurta-set-ecru.webp`**: men's linen kurta set: knee-length linen kurta with a short band collar and a matching pair of straight linen pants, shown together, in ecru off-white #EAE2D0. + style block
19. **`linen-kurta-set-sand.webp`**: men's linen kurta set: knee-length linen kurta with a short band collar and a matching pair of straight linen pants, shown together, in sand beige #D8C6A3. + style block

### base-short
20. **`base-short-stone.webp`**: men's clean shorts with an elastic back waistband and a 7 inch leg, cotton twill, in light stone grey-beige #CFC7B8. + style block
21. **`base-short-olive.webp`**: men's clean shorts with an elastic back waistband and a 7 inch leg, cotton twill, in muted olive #5E5F3E. + style block
22. **`base-short-black.webp`**: men's clean shorts with an elastic back waistband and a 7 inch leg, cotton twill, in near-black #1C1B19. + style block

## After dropping the files in

1. In `web/`, run `npm run flow:scan` and check `lib/flow-manifest.json` lists the new pictures.
2. Commit the pictures and the manifest on the store branch, then redeploy the store preview.
3. Missing files are fine: any colour without a picture keeps its neat placeholder.
