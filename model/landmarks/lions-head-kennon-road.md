# lions-head-kennon-road

## Scope
The Lion's Head on Kennon Road, a 12 m limestone lion's head facing the road on its stone plinth:
- the combed orange-brown mane;
- the paler face with its amber eyes, the muzzle and nose;
- the open mouth with fangs;
- the two forelegs, one a side, and the wall under the left one that says WELCOME;
- trees on the slope behind.

OSM: `way/109582851` ("Lion's Head", `height=12`, `material=limestone`, `start_date=1972`), 110 m². Exclusion ring = that outline grown by 5 m.

Location: the destination pin (120.606, 16.341) is about 2.9 km south of the sculpture, further down Kennon Road. The registry's `osm_center` is the OSM way. The pin was moved onto the model on 2026-10-06 (owner decision, `model/scripts/move_pins.py`).

## Sources
- [S1] Wikipedia, "Lion's Head (Benguet)", read 2026-10-05: https://en.wikipedia.org/wiki/Lion%27s_Head_(Benguet).
  - 40 ft (12 m) tall.
  - Begun in 1968 for the Lions Club of Baguio and unveiled in 1972. The Ifugao artist Reynaldo Lopez Nanyac carved the initial form; the sculptor Anselmo B. Day-ag carved the face.
  - Limestone. Painted at times white and brown or yellow, and since restored to its traditional gold and black.
- [S2] OpenStreetMap, Overpass 2026-10-05: `way/109582851`, about 14 × 11 m, `height=12`. Kennon Road runs past its east side, so the lion faces east.
- [S3] The infobox photo [File:Lion's Head in Kennon Road.jpg](https://commons.wikimedia.org/wiki/File:Lion%27s_Head_in_Kennon_Road.jpg) (2015; licence on its file page), and `s1-enwiki.jpg` in `model/data/refs/lions-head-kennon-road/`. They show a gold mane with combed carving, a darker brown face, white eyes with dark pupils, an open mouth with white fangs, and a forepaw with white claws at the lion's left, on a stone base by the road.
- [S4] Six photos of November 2026 on Wikimedia Commons (CC BY-SA 4.0; looked at, not copied): [Lion's Head, Baguio City, Nov 2026 (1)](https://commons.wikimedia.org/wiki/File:Lion%27s_Head,_Baguio_City,_Nov_2026_(1).jpg), (2) and (3) from the south, and [Kennon Road along Lion's Head, Baguio City, Nov 2026 (1)](https://commons.wikimedia.org/wiki/File:Kennon_Road_along_Lion%27s_Head,_Baguio_City,_Nov_2026_(1).jpg), (2) and (3); its (1) shows the north side. Read 2026-12-31.
- [Assets] Kenney Nature Kit (CC0), via `model/scripts/fetch_assets.py`: `tree_default` at 10 m and `tree_pineTallA_detailed` at 15 m.

## Estimates
S2 and S1 give the height (12 m). The carving's proportions are an ESTIMATE from S3. Confidence: medium.
- **Plinth:** 0.8 m above the highest map terrain under the outline (contract C2).
- **Mane:** a seeded lumpy dome 7 m deep and 10 m wide, cut flat at the front. One texture: combed gold.
- **Face:** 5.4 m wide and 7.6 m tall, tapered.
  - Eyes are 1.1 m across.
  - The muzzle stands 1.6 m proud, with a 1.4 m nose.
  - The mouth is 3 × 1.2 m with four 0.7 m fangs.
- **Paw:** 3.2 × 2.2 m with four claws.

## Review (2026-10-05)
Render: `model/data/renders/landmarks/lions-head-kennon-road-front.png`, on the map's terrain.
- Triangles: 1,372 in the scene, 876 in the exported file.
- Packed: 17.9 KB.

The first pass put the paw on the lion's right; S3 has it on the lion's left.

Simplified: a carved-in-the-round head is approximated by blocks. It reads at map range as S3's lion, but not up close.

## Hero pass (2026-12-31)
6,188 triangles, 40,508 bytes packed; ships normals. The blocks are gone: the head is one sculpted form, ellipsoids blended together and covered by a grid of four-sided faces, about 0.25 m apart on the face and wider at the back.
- **From S3:** the mane's combed locks and rounded ears, the brow, the sunken eyes, the two-part tan muzzle under a dark nose, the open mouth with four fangs, the wide chin, and **two** brown paws with white claws at the lion's left (the first pass had one, in gold).
- Colours come from the corners of the faces and are darker in hollows, because the app casts no shadow on a model.
- Every proportion but the 12 m height is an ESTIMATE by eye from S3's one photo. The back isn't in S3.
- The paint shop's advertising board in S3 is left out.

## Correction (2026-12-31, reported by the owner)
Both paws were on the lion's left. S3 is taken from the lion's right, so the right paw, lying far forward under the chin, looks as if it were on the other side. S4 shows both sides. 7,492 triangles, 47,816 bytes.
- **Right foreleg:** low on the stone wall, out past the muzzle.
- **Left foreleg:** on a dark wall beside the head, its paw raised to the mouth. The wall says WELCOME in yellow towards the road from the city. The Lions emblem on it is left out.
- **Colours** follow S4, because the lion has been repainted since S3: orange-brown, paler on the face, purple-brown under the jaw, amber eyes.
- The legs' lengths, the wall's size and the lettering's height are ESTIMATES by eye from S4.
