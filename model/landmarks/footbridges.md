# footbridges (footbridges-magsaysay, footbridges-abanao, footbridges-governor-pack)

## Scope
The raised footbridges of the centre, with their stairs, railings, legs and roofs. Three files instead of one, because one went over the geometry limit of a landmark. Built by `model/scripts/build_footbridges.py`; the road tiles leave out every way listed there. They carry no exclusion ring: they stand over the streets, not in place of houses.

| Bridge | File | OSM deck ways | Look |
|---|---|---|---|
| Magsaysay, Session and Harrison roads | magsaysay | 100402535 | concrete, roofed |
| Magsaysay Avenue at Malcolm Square | magsaysay | 1482292045 | concrete, roofed |
| Magsaysay Avenue, Baguio Center Mall south | magsaysay | 224041587, 344560637 | concrete, roofed |
| Magsaysay Avenue, Baguio Center Mall north | magsaysay | 224041589, 224610084, 1482289827 | concrete, roofed |
| Abanao Street | abanao | 1484742837 | green steel, roofed |
| Abanao Street at City Hall | abanao | 208969504 | green steel, open |
| Governor Pack Road | governor-pack | 209340223 | concrete, roofed |
| Governor Pack Road, the high school | governor-pack | 1482945064 | green steel, open |

## Sources
- [S1] OpenStreetMap, `model/data/osm/baguio-padded.json`: the line of every deck, landing and stairway, by way id (the full list is `BRIDGES` in the builder). One stair carries a count: 28 steps.
- [S2] KartaView street photos, CC BY-SA 4.0, read 2027-01-02 through `https://api.kartaview.org/2.0/photo/<id>`. References only: none is stored in the repo or shown on the site.
  - Magsaysay, Session and Harrison roads: 1807626153 (2023-09-21), 1785960777.
  - Malcolm Square: 2047919865, 2047921705 (2024-08-18).
  - Center Mall south: 2047919385, 2047922009 (2024-08-18). Center Mall north: 2572289161 (2025-05-29), 2047919225.
  - Abanao Street: 2452110809 (2024-10-06), 2047926361. City Hall: 2572307417 (2025-05-29), 2050867417, 2452109113, 2050867385.
  - Governor Pack Road: 1843275049, 1843296121 (2023-11-13). The high school: 2557249593 (2025-04-13), 1843266249.
- [S3] Wikimedia Commons, `Category:Magsaysay Avenue (Baguio)`: photos by Patrick Roque (CC BY-SA 4.0); "Magsaysay Ave x Session Road, Baguio City, Feb 2025.jpg" by Ralffralff; "WikiNights Baguio Participants at the overpass…" (CC0, January 2026).

What the photos show:
- the concrete ones: a painted band along the deck with plants hanging over it, white posts, a green hip roof with a deep white eave, round green piers; stairs turn down along the pavement;
- the steel ones: a dark green girder, silver rails and braced towers; Abanao Street has a green sheet roof, City Hall and the high school have none.

## Estimates
No height or width is published, so all are ESTIMATE.
- Room under the deck 4.6 m (a truck fits under every one in S2), deck 0.6 m thick. This agrees with the one counted stair: 28 steps of 0.18 m come to 5.0 m.
- Deck 3.8 m wide (concrete) and 2.6 m (steel), stairs 1.9 m, parapet 1.05 m, legs about every 14 m and never on the asphalt. Where a leg stands exactly, and how many, is ours.
- The deck climbs with its street, at most 12 %: the map draws the ground 1.35 times as steep as it is.
- Colours are read by eye from S2 and S3.

## Left out: no photo shows them
- The footbridge at the monument, way 509366025.
- The 24 m arm along the wall of Baguio Center Mall, ways 1482292046 and 344560642.
- Both stay as the road tiles draw them, flat on the ground. So do four flights that are plain ground stairs: 558017735, 558017737, 835434191, 1132079497.

## Not looked into
Four more footbridges are mapped within 700 m of Session Road. They join buildings instead of crossing the street for everyone, no photo of them was looked for, and the road tiles draw them as before: 255982649 (Victory Liner terminal to Microtel), 415585168 and 415585170 (Saint Louis University), 832086335 (the Cuesta buildings).
