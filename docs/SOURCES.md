# Sources, rights and attribution

This is a mixed collection. Keep the original credits with exported assets. No general public license for the original game code or artwork is asserted in this handoff. The project owner can choose one separately. Third-party terms stay with their respective materials.

## Local software and art

- The game is credited to [Fabio Mariani](https://fabiomariani.github.io/), [Giulio Bonelli](https://github.com/g95g95) and [Andrea Libbi](https://github.com/andlll).
- [cannon-es 0.20.0](https://www.npmjs.com/package/cannon-es/v/0.20.0) is bundled in `public/vendor/cannon-es.min.js` under the [MIT license](../public/vendor/cannon-es.LICENSE.txt). The browser and Node tests use the same local build. Its entry point exports World, Body, Sphere, Plane and Vec3. It was bundled as an IIFE with esbuild 0.25.12, global name CANNON, with a CommonJS export for tests.
- [Three.js r160](https://github.com/mrdoob/three.js/tree/r160) is vendored in public/vendor/three.min.js. MIT, © 2010–2023 Three.js authors. Keep [the license](../public/vendor/three.LICENSE.txt) with the library.
- [ws](https://github.com/websockets/ws) carries the multiplayer rooms on the server. MIT. It is installed by npm and is not part of the published site.
- [Barlow and Barlow Condensed](https://github.com/jpt/barlow) are local TrueType fonts by the Barlow Project Authors, [SIL Open Font License 1.1](../public/assets/fonts/OFL.txt).
- The main menu illustration in `public/assets/grid.png` is an AI-generated adaptation of [Ascoli Piceno piazza del Popolo.PNG](https://commons.wikimedia.org/wiki/File:Ascoli_Piceno_piazza_del_Popolo.PNG) by ITASVE, 31 January 2016. It depicts the square with a race car, new lighting and reflections on wet paving. The reference photograph, this adaptation and the six recoloured WebP versions in `public/assets/covers` are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- The pit crew uses Adobe Mixamo Racer, Walking and Kneeling Down from [Leeoo/mixamo-rigs-clips](https://huggingface.co/datasets/Leeoo/mixamo-rigs-clips/tree/main). Blender reduced the suit to 1,900 triangles. The game uses baked poses with custom tool grips and team colours. Original GLBs, skeletons and textures are excluded. [Mixamo usage terms](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) apply to the source assets.
- The in-game cars, road furniture, materials, trees and sound are authored procedurally. Their editable source lives in src.
- [Italia.it](https://www.italia.it/es/marcas/ascoli-piceno/guia-historia-curiosidades) was used as a visual reference. The game contains no image file copied from that page.

## Map data

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The extracts and adapted OpenStreetMap databases are distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep the attribution and license link visible when using this data. Preserve database share-alike and access obligations on redistribution. Original data, local adaptations and rebuild scripts are included. The photographs have their own licensing.

- [Outer extract](https://api.openstreetmap.org/api/0.6/map?bbox=13.558,42.842,13.595,42.865) and [inner street extract](https://api.openstreetmap.org/api/0.6/map?bbox=13.567,42.849,13.586,42.858) are stored as compressed XML, plus six relation extracts from the OSM API relation/{id}/full endpoint. Contributor account fields, changeset IDs and selected contact/address tags were stripped from these copies.
- [osm.json](../public/geo/osm.json) contains the adapted city. [track.json](../public/geo/track.json) contains the adapted route with terrain-derived elevations. See [geographic notes](GEOGRAPHY.md).

## Terrain

Produced using Copernicus data and information funded by the European Union - EU-DEM layers.

[EU-DEM](https://ec.europa.eu/eurostat/web/gisco/geodata/digital-elevation-model/eu-dem) via [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), [attribution by dataset](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The source is EUDEM n40e010. Terrarium PNGs use zoom 13, columns 4403–4406 and rows 3013–3015 from elevation-tiles-prod on S3. Example [tile](https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/4403/3013.png). The heights were decoded, interpolated and filtered. Retain the Copernicus notice and disclose changes.

## Satellite

Contains modified Copernicus Sentinel data 2025.

[Sentinel-2 L2A COGs](https://registry.opendata.aws/sentinel-2-l2a-cogs/) via Element 84, [scene record](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2A_33TUH_20250809_0_L2A) and [Copernicus Sentinel terms](https://cds.climate.copernicus.eu/licences/ec-sentinel). Acquired 9 August 2025, tile 33TUH, RGB 10 m. The data directory contains the first 32 KiB of the [TCI TIFF](https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/33/T/UH/2025/8/S2A_33TUH_20250809_0_L2A/TCI.tif) in sent.bin and its compressed tile columns 7–8 in row_4.bin and row_5.bin. These are source imagery ranges. The game uses the cropped, reprojected JPEG. The [in-game notice](../public/geo/credits.txt) gives the geographic extent.

## First-sector visual references

The model uses original geometry and procedural materials. The supplied aerial views guided the massing around the two hairpins, the riverbanks, gardens and the district across the Castellano. Additional reference pages and photographs used for visual checks follow below.

- [Musei Civici, Forte Malatesta](https://www.ascolimusei.it/siti-museali/forte-malatesta/) and [Ponte di Cecco](https://visitascoli.it/punti-interesse/gli-antichi-ponti-di-ascoli-piceno-il-ponte-di-cecco/).
- [Comune di Ascoli, Santa Maria Intervineas](https://www.comune.ap.it/flex/cm/pages/ServeBLOB.php/L/IT/IDPagina/1287/UT/systemPrint), [bell tower](https://dynamic-media-cdn.tripadvisor.com/media/photo-o/13/f6/82/05/il-campanile-con-vista.jpg), [Santi Pietro e Paolo](https://www.marcheoutdoor.it/PuntiDiInteresse/Dettagli/chiesa_dei_santi_pietro_e_paolo_) and [San Vittore](https://www.museionline.info/images/chiese/chsanvittoreap.jpg).
- [Santa Maria del Carmine](https://it.wikipedia.org/wiki/Chiesa_di_Santa_Maria_del_Carmine_(Ascoli_Piceno)), [facade](https://dynamic-media-cdn.tripadvisor.com/media/photo-o/18/7e/f3/36/vista-complessiva.jpg), [Porta Tufilla](https://upload.wikimedia.org/wikipedia/commons/1/11/Porta_Tufilla_Ascoli_Piceno.jpg) and [monument to Cecco](https://dynamic-media-cdn.tripadvisor.com/media/photo-o/12/c9/0f/4a/monumento-a-cecco-d-ascoli.jpg).
- [Mulino Santa Chiara](https://www.anticomolinosantachiara.it/dove-siamo/) and [restaurant location on the Corso](https://accademiaitalianadellacucina.it/it/ristoranti/ristorante/30126-ruspante). Commercial signs are illustrative category labels. See the [inventory notes](GEOGRAPHY.md#first-sector-and-roof-generation).

## Second sector

The supplied satellite views guide the streetscape. The side portal of San Pietro Martire follows the supplied August 2018 view from 11 Via delle Donne. The Crocifisso dell’Icona entrance and the garden wall follow the supplied views from 1 Piazza Cecco d’Ascoli and 2 Via Dino Angelini. Building footprints and shop pins come from the local OpenStreetMap extract. The following references informed the new geometry and colours.

- [Auditorium Neroni](https://www.fondazionecarisap.it/fondazione/auditorium/) and [entrance on Rua del Cassero](https://www.italia.it/it/marche/ascoli-piceno/auditorium-emidio-neroni).
- [San Pietro Martire](https://pietreparlanti.comune.ap.it/poi/181), [SS. Vincenzo e Anastasio](https://www.marcheoutdoor.it/PuntiDiInteresse/Dettagli/chiesa_ss_vincenzo_e_anastasio) and [Sant’Onofrio](https://upload.wikimedia.org/wikipedia/commons/8/8a/510AscoliPSOnofrio.JPG).
- [Sant’Agostino facade](https://media-cdn.tripadvisor.com/media/photo-s/0c/46/a3/24/la-facciata-di-cola-dell.jpg), [Palazzo Sgariglia](https://www.picenooggi.it/files/2013/01/Palazzo-Sgariglia-fonte-ItalCantieri.jpg) and [Piazza San Tommaso](https://www.ilrestodelcarlino.it/ascoli/cronaca/la-nuova-piazza-san-tommaso-e394af19).
- [Santa Maria del Buon Consiglio](https://beniabbandonati.cultura.gov.it/beni/chiesa-di-s-maria-del-buon-consiglio/), [Crocifisso dell’Icona](https://www.regione.marche.it/Regione-Utile/Ricostruzione-Marche/News-ed-eventi/post/99718) and [historic washhouses](https://m.cronachepicene.it/2024/12/26/quattro-passi-in-citta-alla-ricerca-di-antichi-lavatoi-e-fontane/504799/).

## Porta Romana, third sector and pit approach

The views supplied by the player and the local OSM extract guide the building footprints and sightlines. These references inform the modelled details.

- [Angelo Custode facade](https://commons.wikimedia.org/wiki/File%3AAscoli_Piceno_-_Chiesa_dell%27Angelo_Custode.jpg) and [municipal description](https://www.comune.ap.it/flex/cm/pages/ServeBLOB.php/L/IT/IDPagina/1264/UT/systemPrint).
- [Santa Croce](https://catalogo.beniculturali.it/detail/ArchitecturalOrLandscapeHeritage/1100221715-bene-componente) and [San Giuliano](https://pietreparlanti.comune.ap.it/poi/179).
- [Piazza Roma](https://www.agenziademanio.it/export/sites/demanio/download/varie/Ascoli-Piceno_07_Piazza-Roma.pdf) and [war memorial](https://catalogo.beniculturali.it/detail/HistoricOrArtisticProperty/1100264225).
- [Piazza Arringo](https://www.agenziademanio.it/export/sites/demanio/download/varie/Ascoli-Piceno_06_Piazza-Arringo.pdf) and [municipal reference](https://www.comune.ap.it/flex/cm/pages/ServeBLOB.php/L/IT/IDPagina/178/UT/systemPrint).

## Sestieri and bridges

The [Federazione Italiana Giochi Storici](https://www.feditgiochistorici.it/ascolipiceno/ita_def.asp) lists the colours of the six sestieri. The liveries and car numbers are original to the game.

The bridge locations use the bundled OpenStreetMap ways. The models interpret the [river spans and road arch of Ponte Nuovo](https://www.habitualtourist.com/ascoli-piceno/ascoli-piceno-citta/campo-parignano/ponte-nuovo), [Ponte Tufillo](https://it.wikipedia.org/wiki/Ponte_Tufillo) and [Ponte Maggiore](https://www.habitualtourist.com/ascoli-piceno/ascoli-piceno-citta/porta-maggiore/ponte-maggiore). Dimensions are approximate.

### Piazza Arringo and the Porta della Musa

The side entrance and street-facing masonry follow the supplied aerial view and street views at 11 and 19 Piazza Arringo and 2 Corso Vittorio Emanuele and the existing monument models credited in STREETVIEW.md. Additional visual references were the simplified views of the [cathedral](https://github.com/g95g95/Gioco_Oca_AScoli/blob/develop/docs/img/caselle/c51.jpg) and [Baptistery](https://github.com/g95g95/Gioco_Oca_AScoli/blob/develop/docs/img/caselle/c56.jpg). The new stone courses and architectural details are generated locally. No reference images were added to the build.

## Team radio

The “Are you OK?” clip is original synthetic speech generated with Piper and
[LibriTTS-R medium](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/libritts_r/medium)
(speaker 0, length scale 1.15). The [LibriTTS-R corpus](https://www.openslr.org/141/)
by Koizumi et al. is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The clip is resampled to mono 24 kHz with compression, radio filtering and synthetic static.

## Commentary and engineer voices

The clips in `public/assets/voice` are original synthetic speech made with
[Qwen3-TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign), licensed under
[Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0). Each voice was designed from a written
description and imitates no real person. The sentences are in `src/ui/lines.js`.
