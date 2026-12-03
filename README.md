# Mixy: paint color mixer

A beginner-friendly color mixing tool for painters. Start from a split-primary palette
(white, burnt umber, and a warm + cool yellow, red and blue; no black, darks are mixed) and:

- **Mix**: add parts of each paint on a virtual palette and see the result.
- **Find a recipe**: pick any target color and get the closest mixes in simple parts, with steps.
- **Use a reference photo**: click anywhere on your photo, or use its extracted main colors (the photo never leaves your device).
- **Mixing chart**: every paint mixed 1:1 with every other.
- **Learn**: warm vs cool, clean vs muddy secondaries, tints/shades, darkening with complements.

## How the colors are simulated

Screen colors mix like light (RGB), but paint mixes subtractively: averaging blue and yellow on screen
gives a pale in-between color, while real paint gives a deeper green. Mixy describes each paint with a spectral reflectance curve (380–730 nm) and
mixes them with the Kubelka–Munk model, then converts to sRGB with the CIE 1931 observer.
The recipe finder searches combinations of up to 4 paints and ranks them by CIEDE2000 difference.

Results are a starting point: real paints vary by brand, so finish the match by eye.

## Run locally

No build step. Plain HTML, CSS and ES modules.

```bash
python3 -m http.server 5190
```

Then open http://localhost:5190.

## Project structure

```
index.html         page markup, SEO meta and structured data
learn.html         full color mixing lessons page
about.html         about Mixy and how the simulation works
contact.html       contact form (posts to Google Forms, see js/contact.js)
404.html           not-found page
images/            photos as WebP, 640px and 1200px wide
css/styles.css     design tokens and styles
js/spectral.js     color science: CIE observer, Kubelka–Munk, Lab/OKLab, CIEDE2000
js/paints.js       the 8 paints (reflectance curves, strength) and mix()
js/solver.js       recipe finder
js/describe.js     color names in plain words (for labels and screen readers)
js/app.js          UI
```

## Deploy

Works as-is on GitHub Pages: Settings → Pages → Deploy from branch → `main` / root.

## Photo credits

Photos from [Unsplash](https://unsplash.com), used under the [Unsplash License](https://unsplash.com/license):

- Red, blue and yellow paint: [Andres Perez](https://unsplash.com/photos/se0GXEsgtPk) (Learn page)
- Paint palette: [Nick Fewings](https://unsplash.com/photos/4re2O5dXgxc) (Home)
- Sketchbook on a desk: [Rachael Gorjestani](https://unsplash.com/photos/X6CZGpJBi8U) (About)
- Palette and palette knives: [Yimeng Zhao](https://unsplash.com/photos/WwwxAmnsoQ8) (About)
- Brushes in a jar: [Debby Hudson](https://unsplash.com/photos/MzSqFPLo8CE) (Contact)
