/* =========================================================
   PITWALL — DRIVE: circuit environments
   Every circuit gets surroundings drawn from the F1 Circuit Geography
   Atlas (Reference/F1_Circuit_Geography_Atlas_2026.docx): the setting,
   terrain, water, vegetation and built environment of each venue, and
   the landmarks that make it recognisable. Where the atlas warns about
   a common mistake (Shanghai is not downtown, Miami's marina is fake,
   Lusail's marina is not beside the track, Interlagos' water is a
   reservoir) the scene follows the atlas.
   Everything is generated in code (no downloads).
   Compass: track maps are drawn north-up, so  N = -z, S = +z, E = +x, W = -x.
   ========================================================= */
(() => {
'use strict';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = t => t * t * (3 - 2 * t);
const pick = a => a[(Math.random() * a.length) | 0];

/* ---------- sky presets ---------- */
const SKY = {
  clear:    { top: 0x2a68cc, hor: 0xcfe3f6, sun: 0xfff0d8, sunI: 2.8, hemi: [0xe6f2ff, 1.05], fog: [320, 1900], exp: 1.0, clouds: 14, cloudCol: '#ffffff' },
  tropical: { top: 0x1f6ad6, hor: 0xd8ecf8, sun: 0xfff4e0, sunI: 3.0, hemi: [0xeaf6ff, 1.1], fog: [340, 2000], exp: 1.0, clouds: 24, cloudCol: '#ffffff' },
  alpine:   { top: 0x2362c8, hor: 0xd2e4f4, sun: 0xfff3e2, sunI: 2.9, hemi: [0xe4f0ff, 1.05], fog: [420, 2700], exp: 1.0, clouds: 20, cloudCol: '#ffffff' },
  altitude: { top: 0x1c58c2, hor: 0xdcdcd6, sun: 0xfff2da, sunI: 3.0, hemi: [0xe8eef6, 1.05], fog: [300, 2300], exp: 1.0, clouds: 10, cloudCol: '#ffffff' },
  hazy:     { top: 0x5a8ed2, hor: 0xeae2cc, sun: 0xffe7c2, sunI: 2.6, hemi: [0xf2ead8, 1.05], fog: [260, 1600], exp: 1.0, clouds: 8, cloudCol: '#fff8ec' },
  overcast: { top: 0x7f8b98, hor: 0xc7cdd4, sun: 0xeef2f6, sunI: 1.5, hemi: [0xdfe6ee, 1.45], fog: [200, 1250], exp: 1.05, clouds: 40, cloudCol: '#d7dbe0' },
  dusk:     { top: 0x1d2d63, hor: 0xd9a487, sun: 0xffb070, sunI: 2.0, hemi: [0xe8d2c4, 1.0], fog: [450, 2300], exp: 1.0, clouds: 12, cloudCol: '#ffb88a' },
  night:    { top: 0x02030a, hor: 0x1a1c33, sun: 0xe8efff, sunI: 2.0, hemi: [0x6677aa, .9], fog: [300, 1100], exp: 1.15, clouds: 0, cloudCol: '#000' },
  desertNight: { top: 0x03040c, hor: 0x2a2433, sun: 0xeef0ff, sunI: 2.2, hemi: [0x9a96b4, 1.2], fog: [420, 2300], exp: 1.15, clouds: 0, cloudCol: '#000' },
  humidNight:  { top: 0x05060f, hor: 0x2b2640, sun: 0xe8efff, sunI: 2.0, hemi: [0x7a78aa, .95], fog: [260, 1300], exp: 1.15, clouds: 0, cloudCol: '#000' },
  neonNight:   { top: 0x04030c, hor: 0x2a1838, sun: 0xeee8ff, sunI: 2.0, hemi: [0x8a70b0, .95], fog: [340, 1700], exp: 1.15, clouds: 0, cloudCol: '#000' },
};

/* =========================================================
   PER-CIRCUIT DESIGN (from the atlas)

   Positions ("POS"), used by water, landmarks, lots and zones:
     { side:'N', d:300, lat:0 }       d metres beyond the track's furthest point that way, shifted lat metres sideways
     { at:k, off:60, along:0 }        beside map control point k: off > 0 outside the lap, < 0 inside;
                                      or { at:k, stand:60 } / { at:k, pit:60 } = grandstand side / pit-lane side
     { inner:true }                   the point inside the lap furthest from the track
   Zones (where many things are scattered):
     { ring:[a,b] }  between a and b metres from the track      { side, d:[a,b], lat }  a band beyond one side
     { pos:POS, r }  a disc                                      { inner:true }  inside the lap
   water:  sea (beyond one side, legacy straight shoreline) | lake (fills the infield) | island (water all round)
           blob (lake / bay / reservoir / pond)  | rect (basin) | channel (river) | land (cuts water away)
           edge: beach | bank | quay | stone ;  look: water | vinyl (painted, Miami) ; boats, promenade (palms on the shore)
   terrain: list of layers { type: hills | alps | dunes | hillside | ridge, h, gap, side, biome }
   ========================================================= */
const ENV = {
  /* 01 Melbourne — lake + public park + distant CBD skyline; not forest, not marina */
  aus: { sky: 'clear', ground: 'park',
    water: [{ type: 'lake', edge: 'bank', margin: 55 }],
    trees: ['eucalyptus', 260],
    forest: [{ zone: { ring: [40, 260] }, n: 520, kind: 'eucalyptus' }, { zone: { ring: [60, 300] }, n: 160, kind: 'broad' }],
    sports: { zone: { ring: [45, 240] }, n: 7 },
    houses: [{ zone: { side: 'E', d: [130, 520], lat: 700 }, n: 420, style: 'aus', even: true }, { zone: { side: 'W', d: [130, 480], lat: 700 }, n: 380, style: 'aus', even: true },
             { zone: { side: 'S', d: [140, 480], lat: 700 }, n: 340, style: 'aus', even: true }],
    fill: { style: 'modern', zone: { side: 'N', d: [200, 520], lat: 420 }, n: 80, h: [14, 46] },             // St Kilda Road offices
    sky_line: { style: 'glass', zone: { side: 'N', d: [700, 1100], lat: 520 }, n: 90, h: [70, 290] },        // Melbourne CBD, ~3 km north
  },
  /* 02 Shanghai — huge purpose-built campus in Jiading: grandstands, artificial ponds, planted belts. NOT downtown */
  chn: { sky: 'hazy', ground: 'grass',
    water: [{ type: 'rect', name: 'paddockLake', at: { at: 0, along: 170, pit: 115 }, w: 70, l: 230, edge: 'stone' },
            { type: 'blob', at: { inner: true }, r: 55, sx: 1.5, sz: .8, edge: 'stone' },
            { type: 'blob', at: { at: 12, off: -70 }, r: 34, edge: 'stone' }],
    trees: ['broad', 120],
    forest: [{ zone: { ring: [45, 120] }, n: 520, kind: 'poplar' }, { zone: { ring: [120, 420] }, n: 300, kind: 'broad' }],
    lots: [{ at: { at: 1, along: -40, pit: 210 }, w: 160, d: 110 }, { at: { at: 15, off: 120 }, w: 180, d: 90 }, { at: { at: 8, off: 120 }, w: 140, d: 100 }],
    fields: { palette: 'cn', zone: { ring: [300, 640] }, cell: [70, 46], hedge: false },
    sheds: { zone: { ring: [260, 750] }, n: 40 },
    fill: { style: 'modern', zone: { ring: [300, 760] }, n: 120, h: [18, 66], grid: true },                     // Jiading residential blocks
    sky_line: { style: 'modern', zone: { ring: [700, 1100] }, n: 110, h: [25, 95] },                         // Jiading new-town towers, hazy
    ownStands: true, landmarks: [['shanghaiStands']],
  },
  /* 03 Suzuka — figure-eight, crossover bridge, amusement park + Ferris wheel; suburban/rural fringe, not mountains */
  jpn: { sky: 'clear', ground: 'grass',
    terrain: [{ type: 'hills', h: 70, gap: 200, biome: 'forest' }, { type: 'ridge', h: 420, gap: 1300, side: 'W', biome: 'forest' }],
    trees: ['pine', 340],
    woods: [{ ring: [30, 260], cover: .35, n: 1200, kind: 'pine' }],
    forest: [{ zone: { ring: [200, 1600] }, n: 1400, kind: 'pine', onHills: true }],
    fields: { palette: 'paddy', zone: { ring: [170, 650] }, cell: [44, 30] },
    houses: [{ zone: { side: 'E', d: [120, 520], lat: 700 }, n: 320, style: 'japan' }, { zone: { side: 'S', d: [140, 480], lat: 600 }, n: 220, style: 'japan' }],
    lots: [{ at: { at: 13, off: 110 }, w: 150, d: 90 }],
    landmarks: [['amusement', { at: 0, along: 40, stand: 150 }]],
  },
  /* 04 Bahrain — engineered island of asphalt in pale desert; floodlights; no water, no city */
  bhr: { sky: 'desertNight', ground: 'desert', floods: 110,
    terrain: [{ type: 'dunes', h: 26 }, { type: 'ridge', h: 70, gap: 1100, side: 'S', biome: 'sand' }],
    lawns: [{ at: { at: 0, along: 120, pit: 60 }, r: 160 }, { at: { at: 0, along: 60, stand: 110 }, r: 110 }],
    trees: ['palm', 40],
    forest: [{ zone: { pos: { at: 0, along: 120, pit: 70 }, r: 150 }, n: 90, kind: 'palm' }, { zone: { ring: [40, 700] }, n: 1300, kind: 'shrub', clumps: true }],
    sheds: { zone: { ring: [160, 520] }, n: 14 },
    lots: [{ at: { at: 1, along: -60, pit: 170 }, w: 170, d: 90 }],
    landmarks: [['desertTower', { at: 0, along: 110, pit: 95 }]],
  },
  /* 05 Jeddah — Red Sea waterfront street circuit: corniche, palms, hotels and apartments */
  sau: { sky: 'night', ground: 'urban', fence: true,
    water: [{ type: 'sea', side: 'W', margin: 34, quay: true, promenade: 'palm', boats: 8 }],
    trees: ['palm', 140],
    line: { style: 'modern', h: [10, 30], gap: .45, sides: 'E' },
    parks: 260, fill: { style: 'modern', zone: { side: 'E', d: [20, 380], lat: 900 }, n: 260, h: [14, 60] },
    sky_line: { style: 'glass', zone: { side: 'E', d: [420, 800], lat: 900 }, n: 90, h: [60, 230] },
  },
  /* 06 Miami — stadium campus, parking, palms, and the ARTIFICIAL marina (painted, no real water) */
  mia: { sky: 'tropical', ground: 'grass', fence: true,
    water: [{ type: 'rect', look: 'vinyl', at: { at: 12, off: 70 }, w: 46, l: 160, edge: 'stone', boats: 9 }],
    trees: ['palm', 260],
    lots: [{ at: { at: 1, off: 110 }, w: 160, d: 110 }, { at: { at: 7, off: 110 }, w: 170, d: 110 }, { at: { at: 9, off: 120 }, w: 160, d: 100 },
           { at: { at: 3, off: -60 }, w: 90, d: 60 }, { at: { at: 13, off: 120 }, w: 120, d: 90 }],
    houses: [{ zone: { ring: [130, 640] }, n: 1700, style: 'florida', even: true }],
    landmarks: [['stadium', { inner: true }, { name: 'hardRock' }]],
  },
  /* 07 Montréal — island park in the Saint Lawrence, bridges, skyline across the water */
  can: { sky: 'clear', ground: 'park',
    water: [{ type: 'land', side: 'N', d: 300, wob: 60 }, { type: 'land', side: 'S', d: 720, wob: 80 },
            { type: 'land', blob: { at: { side: 'E', d: 80, lat: -260 }, r: 190, sx: 1.6, sz: .8, rot: -.4 } },
            { type: 'island', margin: 135, edge: 'bank' },
            { type: 'rect', name: 'basin', alongStraight: { from: 7, to: 12, out: 16 }, w: 52, edge: 'stone' }],    // Olympic rowing basin
    trees: ['broad', 300],
    forest: [{ zone: { ring: [30, 80] }, n: 420, kind: 'broad' }, { zone: { side: 'E', d: [-40, 260], lat: 500 }, n: 380, kind: 'broad' }],
    fill: { style: 'mixed', zone: { side: 'N', d: [330, 560], lat: 1100 }, n: 150, h: [12, 40] },
    sky_line: { style: 'glass', zone: { side: 'N', d: [520, 800], lat: 500 }, n: 80, h: [70, 230] },
    houses: [{ zone: { side: 'S', d: [760, 1000], lat: 1100 }, n: 260, style: 'quebec' }],
    landmarks: [['biosphere', { side: 'E', d: 60, lat: -250 }], ['bridge', { at: 0, off: 20 }, { dir: 'N', kind: 'deck' }], ['bridge', { side: 'E', d: 200, lat: -330 }, { dir: 'N', kind: 'truss' }]],
  },
  /* 08 Monaco — harbour of superyachts, steep apartment blocks, Casino Square, the Rock */
  mco: { sky: 'clear', ground: 'urban', fence: true, tunnel: 'S', slopeStyle: 'riviera',
    water: [{ type: 'sea', side: 'S', margin: 24, quay: true, boats: 56, yachts: true }],
    trees: ['palm', 60],
    line: { style: 'riviera', h: [16, 46], gap: .06, sides: 'both' }, terrain: [{ type: 'hillside', side: 'N', h: 300 }],
    fill: { style: 'riviera', zone: { side: 'S', d: [-420, 10], lat: 1400 }, n: 420, h: [14, 48] },        // the whole shore is built up to the water
    sky_line: { style: 'modern', zone: { side: 'NE', d: [40, 260], lat: 300 }, n: 26, h: [60, 170] },        // Monte Carlo towers
    landmarks: [['casino', { at: 4, off: 52 }], ['rock', { side: 'SW', d: 90, lat: 60 }]],
  },
  /* 09 Barcelona-Catalunya — Montmeló: towns, industrial estates, open parcels; low rolling, not forest */
  esp: { sky: 'hazy', ground: 'dry',
    terrain: [{ type: 'hills', h: 120, side: 'N', biome: 'dry' }, { type: 'ridge', h: 260, gap: 1500, side: 'NW', biome: 'forest' }],
    trees: ['umbrella', 240],
    forest: [{ zone: { ring: [60, 420] }, n: 420, kind: 'umbrella', clumps: true }, { zone: { ring: [200, 1400] }, n: 1100, kind: 'umbrella', onHills: true }],
    fields: { palette: 'es', zone: { ring: [100, 620] }, cell: [80, 55] },
    sheds: { zone: { side: 'S', d: [100, 460], lat: 800 }, n: 40 },
    houses: [{ zone: { side: 'W', d: [140, 520], lat: 500 }, n: 340, style: 'spain' }, { zone: { side: 'E', d: [260, 620], lat: 500 }, n: 220, style: 'spain' }],
    lots: [{ at: { at: 0, along: 60, stand: 140 }, w: 180, d: 100 }, { at: { at: 7, off: 110 }, w: 140, d: 90 }],
  },
  /* 10 Red Bull Ring — Alpine foothill valley: green slopes, forest, farms, mountains on the horizon */
  aut: { sky: 'alpine', ground: 'grass',
    terrain: [{ type: 'alps', h: 950, gap: 180, biome: 'alpine' }],
    trees: ['spruce', 220],
    forest: [{ zone: { ring: [120, 700] }, n: 2600, kind: 'spruce', onHills: true, band: [4, 520], clumps: true }, { zone: { ring: [300, 2000] }, n: 3600, kind: 'spruce', onHills: true, band: [12, 560] }],
    fields: { palette: 'at', zone: { ring: [70, 330] }, cell: [90, 60], hedge: false },
    houses: [{ zone: { side: 'S', d: [90, 360], lat: 500 }, n: 120, style: 'alpine' }, { zone: { ring: [120, 900] }, n: 90, style: 'alpine', scatter: true }],
    lots: [{ at: { at: 0, along: 40, stand: 120 }, w: 150, d: 90 }],
  },
  /* 11 Silverstone — former airfield in open farmland: hedgerows, villages, broad horizon */
  gbr: { sky: 'overcast', ground: 'grass',
    terrain: [{ type: 'hills', h: 38, gap: 260, biome: 'farm' }],
    trees: ['oak', 120],
    fields: { palette: 'uk', zone: { ring: [70, 900] }, cell: [110, 75], hedge: true, hedgeTrees: 'oak' },
    houses: [{ zone: { side: 'NW', d: [160, 420], lat: 260 }, n: 150, style: 'uk' }, { zone: { side: 'S', d: [320, 620], lat: 260 }, n: 110, style: 'uk' },
             { zone: { side: 'E', d: [420, 700], lat: 220 }, n: 80, style: 'uk' }],
    lots: [{ at: { at: 0, along: -30, stand: 150 }, w: 200, d: 120 }, { at: { at: 9, off: 120 }, w: 160, d: 100 }, { at: { at: 4, off: 110 }, w: 150, d: 90 }],
    landmarks: [['runways']],
  },
  /* 12 Spa — the archetypal forest-and-hills circuit in the Ardennes */
  bel: { sky: 'overcast', ground: 'grass', fog: [140, 950],
    terrain: [{ type: 'hills', h: 240, gap: 110, biome: 'forest' }],
    water: [{ type: 'channel', path: [{ at: 3, off: -40 }, { at: 4, off: -60 }, { at: 5, off: -40 }, { at: 5, off: -40, along: 400 }], w: 7, edge: 'bank' }],   // the Eau Rouge stream
    trees: ['spruce', 500],
    woods: [{ ring: [26, 900], cover: .8, n: 8500, kinds: ['spruce', 'spruce', 'spruce', 'broad'], scale: 260 }],
    forest: [{ zone: { ring: [300, 2000] }, n: 3000, kind: 'spruce', onHills: true }],
    houses: [{ zone: { side: 'N', d: [60, 260], lat: 250 }, n: 90, style: 'ardennes' }, { zone: { side: 'SE', d: [120, 360], lat: 220 }, n: 70, style: 'ardennes' }],
    lots: [{ at: { at: 0, along: 30, stand: 120 }, w: 120, d: 80 }],
  },
  /* 13 Hungaroring — compact track in a shallow green bowl outside Budapest */
  hun: { sky: 'hazy', ground: 'grass',
    terrain: [{ type: 'hills', h: 120, gap: 70, ramp: 420, biome: 'meadow' }],
    trees: ['broad', 220],
    woods: [{ ring: [40, 560], cover: .5, n: 4600, kind: 'broad', floor: 0x44672f }],
    forest: [{ zone: { ring: [150, 1500] }, n: 1500, kind: 'broad', onHills: true, cover: .55 }],
    fields: { palette: 'hu', zone: { ring: [60, 220] }, cell: [80, 60] },
    houses: [{ zone: { side: 'NE', d: [180, 520], lat: 400 }, n: 260, style: 'hungary' }],
    lots: [{ at: { at: 0, along: 30, stand: 130 }, w: 170, d: 100 }],
  },
  /* 14 Zandvoort — North Sea dunes, dune grass, coastal woodland, low-rise seaside town */
  ned: { sky: 'overcast', ground: 'dunes',
    terrain: [{ type: 'dunes', h: 34, gap: -2000, ramp: 60, extent: 3000 }],
    water: [{ type: 'sea', side: 'W', margin: 170, beach: 95 }],
    trees: ['pine', 60],
    forest: [{ zone: { side: 'E', d: [60, 600], lat: 700 }, n: 900, kind: 'pine' }, { zone: { ring: [25, 520] }, n: 5200, kind: 'marram' }, { zone: { ring: [40, 500] }, n: 500, kind: 'shrub' }],
    houses: [{ zone: { side: 'N', d: [60, 380], lat: 380 }, n: 300, style: 'dutch' }],
    fill: { style: 'modern', zone: { side: 'NW', d: [40, 160], lat: 220 }, n: 12, h: [15, 27] },        // seafront apartment blocks
  },
  /* Portimão — rolling, dry Algarve hills: umbrella pines, scrub, a few white houses, the Monchique range to the north */
  por: { sky: 'clear', ground: 'dry',
    terrain: [{ type: 'hills', h: 85, gap: 110, biome: 'dry' }, { type: 'ridge', h: 420, gap: 1700, side: 'N', biome: 'forest' }],
    trees: ['umbrella', 140],
    forest: [{ zone: { ring: [50, 500] }, n: 520, kind: 'umbrella', clumps: true }, { zone: { ring: [200, 1400] }, n: 900, kind: 'umbrella', onHills: true }, { zone: { ring: [30, 520] }, n: 1500, kind: 'shrub', clumps: true }],
    fields: { palette: 'es', zone: { ring: [160, 700] }, cell: [90, 60], hedge: false },
    houses: [{ zone: { side: 'S', d: [260, 760], lat: 700 }, n: 120, style: 'spain', scatter: true }, { zone: { ring: [180, 800] }, n: 50, style: 'spain', scatter: true }],
    lots: [{ at: { at: 0, along: 40, stand: 140 }, w: 180, d: 100 }],
  },
  /* Istanbul Park — green hills and woods on the Asian side; new suburbs and towers beyond, no Bosphorus */
  tur: { sky: 'hazy', ground: 'grass',
    terrain: [{ type: 'hills', h: 80, gap: 130, biome: 'meadow' }],
    trees: ['broad', 160],
    woods: [{ ring: [60, 600], cover: .3, n: 2400, kinds: ['broad', 'pine'], floor: 0x44672f }],
    forest: [{ zone: { ring: [200, 1400] }, n: 1100, kind: 'pine', onHills: true, cover: .4 }],
    fields: { palette: 'hu', zone: { ring: [90, 500] }, cell: [90, 60] },
    houses: [{ zone: { side: 'S', d: [320, 800], lat: 700 }, n: 260, style: 'spain' }],
    lots: [{ at: { at: 0, along: 40, stand: 140 }, w: 190, d: 110 }],
    sky_line: { style: 'modern', zone: { side: 'SW', d: [900, 1250], lat: 600 }, n: 60, h: [30, 110] },
  },
  /* 15 Monza — inside the historic Parco di Monza: mature woodland, avenues, villa, old banking */
  ita: { sky: 'clear', ground: 'park',
    water: [{ type: 'channel', path: [{ side: 'N', d: 300, lat: 380 }, { at: 9, off: 140 }, { at: 10, off: 160 }, { side: 'S', d: 400, lat: 300 }], w: 14, edge: 'bank' }],   // the Lambro
    trees: ['oak', 700],
    woods: [{ ring: [24, 650], cover: .82, n: 7000, kinds: ['oak', 'oak', 'broad'], scale: 200, floor: 0x2f5226 }],
    forest: [{ zone: { inner: true }, n: 400, kind: 'broad' }],
    houses: [{ zone: { side: 'S', d: [620, 1000], lat: 700 }, n: 360, style: 'italy' }],
    landmarks: [['banking'], ['villa', { side: 'S', d: 300 }]],
  },
  /* 16 Madring — modern urban edge: IFEMA halls, Valdebebas blocks, broad roads, open parcels */
  mad: { sky: 'clear', ground: 'dry', fence: true,
    trees: ['broad', 140],
    fields: { palette: 'es', zone: { ring: [70, 620] }, cell: [120, 80], hedge: false },
    forest: [{ zone: { ring: [25, 300] }, n: 520, kind: 'umbrella', clumps: true }, { zone: { ring: [30, 500] }, n: 500, kind: 'shrub' }],
    fill: [{ style: 'modern', zone: { side: 'N', d: [20, 520], lat: 800 }, n: 230, h: [18, 50] }, { style: 'modern', zone: { side: 'W', d: [30, 330], lat: 400 }, n: 70, h: [14, 34] }],
    lots: [{ at: { at: 2, off: 110 }, w: 160, d: 100 }],
    sky_line: { style: 'glass', zone: { side: 'SW', d: [900, 1150], lat: 300 }, n: 30, h: [40, 120] },
    landmarks: [['ifema', { side: 'S', d: 60 }], ['fourTowers', { side: 'SW', d: 950 }]],
  },
  /* 17 Baku — walled Old City, Caspian seafront boulevard, Flame Towers, modern towers */
  aze: { sky: 'clear', ground: 'urban', fence: true,
    water: [{ type: 'sea', side: 'S', margin: 46, quay: true, boats: 10, promenade: 'palm' }],
    terrain: [{ type: 'hillside', side: 'NW', h: 130 }],
    trees: ['palm', 80],
    line: { style: 'mixed', h: [14, 34], gap: .25, sides: 'N' },
    parks: 420, fill: [{ style: 'mixed', zone: { side: 'N', d: [-60, 420], lat: 900 }, n: 300, h: [14, 50] }, { style: 'mixed', zone: { inner: true }, n: 260, h: [12, 36] }, { style: 'mixed', zone: { ring: [20, 240] }, n: 160, h: [12, 34] }],
    sky_line: { style: 'glass', zone: { side: 'NE', d: [260, 600], lat: 500 }, n: 60, h: [60, 190] },
    landmarks: [['oldCity', { from: .388, to: .655 }], ['flameTowers', { side: 'NW', d: 220 }]],   // the wall runs along the castle section: from and to are shares of the lap
  },
  /* 18 Singapore — Marina Bay: skyline, Marina Bay Sands, the Flyer, Gardens by the Bay, tropical planting */
  sgp: { sky: 'humidNight', ground: 'urban', fence: true,
    water: [{ type: 'blob', name: 'bay', at: { side: 'E', d: 260 }, r: 270, sx: .95, sz: 1.25, edge: 'quay', promenade: 'broad' },
            { type: 'channel', path: [{ side: 'W', d: 260, lat: 40 }, { at: 1, off: 30 }, { at: 3, off: -40 }, { at: 6, off: -10 }, { side: 'E', d: 220 }], w: 30, edge: 'quay' }],   // Singapore River into the bay
    trees: ['broad', 200],
    parks: 300, line: { style: 'glass', h: [30, 120], gap: .3, sides: 'both', open: 'E' },
    fill: [{ style: 'glass', zone: { side: 'W', d: [-120, 330], lat: 600 }, n: 120, h: [40, 170] }, { style: 'glass', zone: { side: 'N', d: [30, 300], lat: 420 }, n: 60, h: [40, 150] }],
    sky_line: { style: 'glass', zone: { side: 'W', d: [250, 600], lat: 700 }, n: 110, h: [100, 280] },
    landmarks: [['bayTowers', { side: 'E', d: 590 }], ['supertrees', { side: 'SE', d: 520 }], ['ferrisWheel', { side: 'NE', d: 130 }, { r: 56 }], ['esplanade', { at: 7, off: 60 }]],
  },
  /* 19 COTA — rolling semi-rural Texas: dry grass, scattered live oaks, the observation tower */
  usa: { sky: 'clear', ground: 'dry',
    terrain: [{ type: 'hills', h: 55, gap: 160, biome: 'dry' }],
    trees: ['oak', 120],
    fields: { palette: 'tx', zone: { ring: [110, 900] }, cell: [150, 100], hedge: false },
    forest: [{ zone: { ring: [35, 420] }, n: 1100, kind: 'oak', clumps: true }, { zone: { ring: [200, 1400] }, n: 1300, kind: 'oak', clumps: true, onHills: true }, { zone: { ring: [28, 420] }, n: 1500, kind: 'shrub', clumps: true }],
    lots: [{ at: { at: 0, along: 60, stand: 150 }, w: 200, d: 110 }, { at: { at: 12, off: 120 }, w: 200, d: 120 }, { at: { at: 4, off: 120 }, w: 160, d: 100 }, { at: { at: 9, off: 120 }, w: 150, d: 100 }],
    houses: [{ zone: { side: 'NW', d: [700, 1100], lat: 700 }, n: 260, style: 'texas' }, { zone: { ring: [140, 800] }, n: 60, style: 'texas', scatter: true }],
    landmarks: [['obsTower', { inner: true }]],
  },
  /* 20 Mexico City — sports complex inside a dense city: the Foro Sol stadium section */
  mex: { sky: 'altitude', ground: 'dry',
    terrain: [{ type: 'ridge', h: 520, gap: 1900, biome: 'dry' }],
    trees: ['broad', 260],
    forest: [{ zone: { ring: [30, 180] }, n: 700, kind: 'broad' }],
    sports: { zone: { ring: [50, 200] }, n: 8 },
    houses: [{ zone: { ring: [200, 950] }, n: 6500, style: 'mexico', even: true }],
    fill: { style: 'mixed', zone: { ring: [300, 1100] }, n: 160, h: [18, 60] },
    landmarks: [['foroSol', [{ front: [[13.2, 20.3], [7.6, 20], [6.8, 22.4]] }, { front: [[4.5, 24.2], [4.3, 27.4], [11.5, 29.25]], roof: .5 }]], ['peak', { side: 'SE', d: 2100 }]],   // the bank inside the lap, then the one outside
  },
  /* 21 Interlagos — dense southern district of São Paulo, green slopes, Guarapiranga Reservoir nearby */
  bra: { sky: 'hazy', ground: 'grass',
    water: [{ type: 'blob', at: { side: 'SW', d: 420 }, r: 420, sx: 1.4, sz: .8, rot: .6, edge: 'bank' }],
    terrain: [{ type: 'hills', h: 95, gap: 110, biome: 'urban' }],
    trees: ['broad', 260],
    forest: [{ zone: { ring: [40, 200] }, n: 500, kind: 'broad' }],
    houses: [{ zone: { ring: [120, 900] }, n: 4200, style: 'brazil', even: true }],
    fill: { style: 'mixed', zone: { ring: [260, 900] }, n: 110, h: [30, 80] },
  },
  /* 22 Las Vegas — neon resort boulevard in a desert valley ringed by arid mountains */
  lvg: { sky: 'neonNight', ground: 'urban', fence: true,
    water: [{ type: 'blob', name: 'fountains', at: { at: 4, off: 120 }, r: 70, sx: 1.7, sz: .55, edge: 'stone' }],
    terrain: [{ type: 'ridge', h: 650, gap: 1400, biome: 'arid' }],
    trees: ['palm', 120],
    line: { style: 'strip', h: [50, 160], gap: .55, sides: 'N' },
    parks: 200, fill: { style: 'modern', zone: { ring: [40, 480] }, n: 260, h: [10, 32] },
    sky_line: { style: 'strip', zone: { side: 'N', d: [200, 520], lat: 900 }, n: 70, h: [80, 230] },
    lots: [{ at: { at: 9, off: 110 }, w: 160, d: 110 }, { at: { at: 1, off: 110 }, w: 140, d: 100 }],
    landmarks: [['giantSphere', { inner: true }], ['bellagio', 'fountains'], ['stripIcons']],
  },
  /* 23 Lusail — floodlit circuit in flat arid land; Lusail city (and its marina) only in the wider distance */
  qat: { sky: 'desertNight', ground: 'desert', floods: 95,
    terrain: [{ type: 'dunes', h: 14 }],
    lawns: [{ at: { at: 0, along: 100, pit: 60 }, r: 150 }],
    trees: ['palm', 50],
    forest: [{ zone: { ring: [40, 700] }, n: 1200, kind: 'shrub', clumps: true }, { zone: { pos: { at: 0, along: 100, pit: 70 }, r: 150 }, n: 80, kind: 'palm' }],
    lots: [{ at: { at: 1, along: -60, pit: 170 }, w: 180, d: 100 }],
    sky_line: { style: 'glass', zone: { side: 'S', d: [700, 1100], lat: 800 }, n: 90, h: [60, 220] },
    sheds: { zone: { side: 'E', d: [200, 600], lat: 500 }, n: 20 },
  },
  /* 24 Yas Marina — a real marina: yachts, the W hotel spanning the track, resort landscaping */
  abu: { sky: 'dusk', ground: 'desert',
    water: [{ type: 'sea', side: 'S', margin: 30, quay: true, boats: 40, yachts: true, promenade: 'palm' }],
    lawns: [{ ring: 95 }],
    trees: ['palm', 260],
    forest: [{ zone: { ring: [20, 100] }, n: 300, kind: 'palm' }],
    fill: { style: 'modern', zone: { side: 'E', d: [60, 400], lat: 600 }, n: 60, h: [12, 40] },
    sky_line: { style: 'glass', zone: { side: 'E', d: [500, 900], lat: 500 }, n: 50, h: [50, 180] },
    landmarks: [['hotelBridge', 'track'], ['redRoof', { side: 'N', d: 200 }]],
  },
};

/* house styles: walls, roofs, footprint and height ranges, roof pitch (0 = flat) */
const HOUSE = {
  aus:     { walls: [0xe8dccb, 0xb96d4e, 0xd8cbb8, 0xf2ece2], roofs: [0x8c3b2c, 0x5a5a60, 0x9a4a32], w: [9, 14], d: [10, 16], h: [4.5, 7], roof: .35 },
  uk:      { walls: [0xa8593e, 0xb5654a, 0x9a4f38, 0xd8c3a0, 0xe8dfcf], roofs: [0x45464c, 0x5a3a30, 0x3a3b40], w: [7, 11], d: [7, 10], h: [5.5, 7.5], roof: .5 },
  alpine:  { walls: [0xf4f1e8, 0xeee6d2, 0xf6f3ea, 0xe2d2b0], roofs: [0x5a3b26, 0x6e4a2e, 0x3d3d42, 0x7a2e22], w: [11, 17], d: [10, 14], h: [6, 9], roof: .42 },
  ardennes:{ walls: [0x8d8a84, 0x9c958a, 0xb8b0a2, 0xe8e2d6, 0x7c7468], roofs: [0x35373d, 0x2e3035, 0x45474d], w: [8, 13], d: [8, 11], h: [5.5, 8], roof: .55 },
  dutch:   { walls: [0x8c4a3a, 0x9b5543, 0x6e3b30, 0xe8e4da, 0xb9b2a5], roofs: [0x3b3b3f, 0x7a3a28, 0x5c3428], w: [7, 11], d: [8, 12], h: [6, 9], roof: .55 },
  japan:   { walls: [0xeeeae2, 0xd9d4c8, 0xc8c2b4, 0xb7b9b4], roofs: [0x4a5866, 0x3c4650, 0x6b6f73, 0x2f3a46], w: [8, 12], d: [8, 11], h: [5, 7], roof: .3 },
  hungary: { walls: [0xf1e3c0, 0xe8d6b0, 0xf5efe0, 0xe4cfa4], roofs: [0xb0502f, 0x9c4528, 0x8a3e25], w: [8, 13], d: [9, 14], h: [4.5, 6.5], roof: .45 },
  spain:   { walls: [0xf3ede0, 0xe7d3b0, 0xd9c29a, 0xf6f2ea], roofs: [0xb5603a, 0xa8552f, 0xc06a40], w: [9, 15], d: [9, 15], h: [6, 12], roof: .22 },
  italy:   { walls: [0xe9c99a, 0xdcae7c, 0xf0dcb8, 0xd6a070, 0xe8e0cc], roofs: [0xa9553a, 0x9a4a30], w: [12, 20], d: [12, 18], h: [10, 18], roof: .2 },
  quebec:  { walls: [0xb7a48c, 0xa8573e, 0xd8d2c4, 0x8f8a80], roofs: [0x3d3f45, 0x55575e], w: [10, 16], d: [10, 16], h: [7, 12], roof: .2 },
  florida: { walls: [0xf2efe6, 0xf4e3c8, 0xe0ece8, 0xf6e0d0, 0xdfe8f0], roofs: [0xc9a07a, 0x8f8a84, 0xb88a64], w: [10, 15], d: [10, 15], h: [3.6, 4.6], roof: .22 },
  texas:   { walls: [0xd8cbb3, 0xcdb08a, 0xe8e0d0, 0xb89a7a], roofs: [0x5a5550, 0x6e6660, 0x7a5a40], w: [12, 18], d: [11, 16], h: [3.8, 5], roof: .25 },
  mexico:  { walls: [0xd9c7a6, 0xc48a6a, 0xe6d9bd, 0x9fb0b8, 0xd4b0a0, 0xe8c86a, 0xc9d0c8, 0xb85c48], roofs: [0], w: [10, 20], d: [10, 20], h: [5, 13], roof: 0 },
  brazil:  { walls: [0xd8cbb3, 0xc96f4a, 0xe3d6a8, 0x9db0a3, 0xd2a56b, 0xbfbfbf, 0xa85a3a, 0xe6e2da], roofs: [0], w: [7, 14], d: [7, 14], h: [4, 10], roof: 0 },
};
/* farmland palettes (parcel colours) */
const FIELD_PAL = {
  uk:    ['#6f9a45', '#7fa850', '#c9b26a', '#a8a65a', '#5f8a3c', '#8a7a52', '#88ad55'],
  es:    ['#c8b07a', '#b09a62', '#8f8a4e', '#d6c08a', '#9a7f5a', '#a8a070'],
  paddy: ['#6f9e4a', '#86ab58', '#9fb46a', '#7a9a88', '#5f8f45', '#8fb15e'],
  hu:    ['#c9b25e', '#8fa24c', '#b59d55', '#6f8f3e', '#a8b45a'],
  at:    ['#6f9e3e', '#5f8f36', '#88a94c', '#79a443'],
  tx:    ['#a8a860', '#b5ad6a', '#98a054', '#8f9a50', '#bcae72'],
  cn:    ['#6f9a4a', '#88a858', '#9aa86a', '#7a9a50'],
};

/* ---------- world builder ---------- */
function build(G) {
  const T = G.T, sc = G.scene, env = G.env || {}, { N, px, pz, nx, nz, halfW } = G;
  const { minX, maxX, minZ, maxZ } = G.bbox;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  let R = 0; for (let i = 0; i < N; i++) R = Math.max(R, Math.hypot(px[i] - cx, pz[i] - cz));
  const night = G.night, ticks = [];
  const m4 = new T.Matrix4(), q = new T.Quaternion(), v3 = new T.Vector3(), s3 = new T.Vector3(1, 1, 1), up = new T.Vector3(0, 1, 0);
  const DIR = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0], NE: [.7071, -.7071], NW: [-.7071, -.7071], SE: [.7071, .7071], SW: [-.7071, .7071] };
  const wrap = i => ((i % N) + N) % N;

  /* =================== NOISE =================== */
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), ux), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), ux), uy);
  };
  const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1, y * 2.1) * .28 + vnoise(x * 4.3, y * 4.3) * .17;

  /* =================== DISTANCE TO THE TRACK =================== */
  // exact (near the track) ...
  const distTrack = (x, z, maxR = 400) => {
    const c = G.cell, gx = Math.floor(x / c), gz = Math.floor(z / c), r = Math.ceil(maxR / c);
    let best = maxR;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const arr = G.grid.get(`${gx + a},${gz + b}`); if (!arr) continue;
      for (const j of arr) { const d = Math.hypot(px[j] - x, pz[j] - z); if (d < best) best = d; }
    }
    return best;
  };
  // ... and a fast field for everything further out (10 m grid, bilinear)
  const DS = 10, PAD = 3300, CAP = 520;
  const dX0 = minX - PAD, dZ0 = minZ - PAD, dW = Math.ceil((maxX - minX + 2 * PAD) / DS) + 1, dH = Math.ceil((maxZ - minZ + 2 * PAD) / DS) + 1;
  const DF = new Float32Array(dW * dH).fill(CAP);
  {
    const rc = Math.ceil(CAP / DS);
    for (let i = 0; i < N; i += 2) {
      const gx = Math.round((px[i] - dX0) / DS), gz = Math.round((pz[i] - dZ0) / DS);
      for (let b = Math.max(0, gz - rc); b <= Math.min(dH - 1, gz + rc); b++) {
        const zz = dZ0 + b * DS - pz[i], row = b * dW;
        for (let a = Math.max(0, gx - rc); a <= Math.min(dW - 1, gx + rc); a++) {
          const d = Math.hypot(dX0 + a * DS - px[i], zz); if (d < DF[row + a]) DF[row + a] = d;
        }
      }
    }
  }
  const bboxDist = (x, z) => Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ));
  const df = (x, z) => {
    const fx = (x - dX0) / DS, fz = (z - dZ0) / DS;
    if (fx < 0 || fz < 0 || fx >= dW - 1 || fz >= dH - 1) return Math.max(CAP, bboxDist(x, z));
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, o = iz * dW + ix;
    const v = lerp(lerp(DF[o], DF[o + 1], tx), lerp(DF[o + dW], DF[o + dW + 1], tx), tz);
    return v >= CAP - 1 ? Math.max(CAP, bboxDist(x, z)) : v;   // far away: distance to the track's box (a close lower bound)
  };
  const inside = (x, z) => {
    let c = false;
    for (let i = 0, j = N - 1; i < N; j = i++) {
      if ((pz[i] > z) !== (pz[j] > z) && x < (px[j] - px[i]) * (z - pz[i]) / (pz[j] - pz[i]) + px[i]) c = !c;
    }
    return c;
  };

  /* =================== POSITIONS (anchored to the map) =================== */
  const S = G.S || 1, CP = ((G.track && G.track.pts) || []).map(([x, y]) => [(x - 50) * S, (y - 50) * S]);
  const nearIdx = (x, z) => { let b = 0, bd = Infinity; for (let i = 0; i < N; i++) { const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  const anchorIdx = k => CP.length ? nearIdx(...CP[((k % CP.length) + CP.length) % CP.length]) : 0;
  const outSign = i => (inside(px[i] + nx[i] * (halfW + 6), pz[i] + nz[i] * (halfW + 6)) ? -1 : 1);   // normal sign that points out of the lap
  const unit = d => { const l = Math.hypot(d[0], d[1]) || 1; return [d[0] / l, d[1] / l]; };
  const extent = (dx, dz) => { let e = -Infinity; for (let i = 0; i < N; i += 2) e = Math.max(e, (px[i] - cx) * dx + (pz[i] - cz) * dz); return e; };
  const waterTests = [];
  const isWater = (x, z, pad = 0) => { for (const f of waterTests) if (f(x, z, pad)) return true; return false; };
  let innerCache = null;
  const innerSpot = () => {   // the point inside the lap that's furthest from the track
    if (innerCache) return innerCache;
    let best = null, bd = 0;
    for (let x = minX; x <= maxX; x += 10) for (let z = minZ; z <= maxZ; z += 10) {
      if (!inside(x, z) || isWater(x, z, 10) || reserved(x, z, 20)) continue;
      const d = distTrack(x, z, 400); if (d > bd) { bd = d; best = [x, z]; }
    }
    return (innerCache = best ? { x: best[0], z: best[1], r: bd } : { x: cx, z: cz, r: 40 });
  };
  /** resolve a POS spec to { x, z, i? (track index), h (track heading) } */
  function where(p) {
    if (!p) return innerSpot();
    if (Array.isArray(p)) return { x: p[0], z: p[1] };
    if (p.inner) { const s = innerSpot(); innerCache = null; return s; }
    if (p.at != null) {
      const i = wrap(anchorIdx(p.at) + Math.round((p.along || 0) / G.ds));
      const sg = p.stand != null ? 1 : p.pit != null ? -1 : outSign(i) * Math.sign(p.off || 1);
      const o = p.stand != null ? p.stand : p.pit != null ? p.pit : Math.abs(p.off || 0);
      return { x: px[i] + nx[i] * sg * o, z: pz[i] + nz[i] * sg * o, i, sg, h: Math.atan2(G.tx[i], G.tz[i]) };
    }
    if (p.side) {
      const [dx, dz] = unit(DIR[p.side]), e = extent(dx, dz), lat = p.lat || 0;
      return { x: cx + dx * (e + (p.d || 0)) - dz * lat, z: cz + dz * (e + (p.d || 0)) + dx * lat };
    }
    return { x: cx, z: cz };
  }
  /** the nearest point to p with room for a disc of radius r clear of the track (and of water, if dry) */
  function clearSpot(p, r, dry = false) {
    const lim = r + G.wallOff + 6, ok = (x, z) => distTrack(x, z, lim + 1) >= lim && !(dry && isWater(x, z, r * .8)) && !reserved(x, z, r * .8);
    for (let d = 0; d < 900; d += 12) for (let k = 0, n = Math.max(1, Math.round(d / 6)); k < n; k++) {
      const a = k / n * Math.PI * 2, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (ok(x, z)) return { ...p, x, z };
    }
    return null;
  }
  /** zone → sampler returning [x, z] or null */
  function zone(zn) {
    zn = zn || { ring: [60, 500] };
    if (zn.ring) { const [a, b] = zn.ring; return () => { const x = rnd(minX - b, maxX + b), z = rnd(minZ - b, maxZ + b), d = df(x, z); return d >= a && d <= b ? [x, z] : null; }; }
    if (zn.side) {
      const [dx, dz] = unit(DIR[zn.side]), e = extent(dx, dz), [d0, d1] = zn.d, L = zn.lat == null ? R : zn.lat;
      return () => { const d = rnd(d0, d1), l = rnd(-L, L); return [cx + dx * (e + d) - dz * l, cz + dz * (e + d) + dx * l]; };
    }
    if (zn.pos) { const p = where(zn.pos), r = zn.r || 100; return () => { const a = rnd(0, 6.2832), d = r * Math.sqrt(Math.random()); return [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d]; }; }
    if (zn.inner) return () => { const x = rnd(minX, maxX), z = rnd(minZ, maxZ); return inside(x, z) ? [x, z] : null; };
    return () => null;
  }

  /** is (x, z) inside a zone? */
  function inZone(zn, x, z) {
    if (!zn) return true;
    if (zn.ring) { const d = df(x, z); return d >= zn.ring[0] && d <= zn.ring[1]; }
    if (zn.side) { const [dx, dz] = unit(DIR[zn.side]), e = extent(dx, dz), d = (x - cx) * dx + (z - cz) * dz - e, l = -(x - cx) * dz + (z - cz) * dx, L = zn.lat == null ? R : zn.lat; return d >= zn.d[0] && d <= zn.d[1] && Math.abs(l) <= L; }
    if (zn.pos) { const p = where(zn.pos); return Math.hypot(x - p.x, z - p.z) <= (zn.r || 100); }
    if (zn.inner) return inside(x, z);
    return true;
  }

  /* =================== RESERVED GROUND (so nothing overlaps) =================== */
  const RES = new Map(), RC = 40;
  const reserve = (x, z, r) => {
    for (let a = Math.floor((x - r) / RC); a <= Math.floor((x + r) / RC); a++) for (let b = Math.floor((z - r) / RC); b <= Math.floor((z + r) / RC); b++) {
      const k = a * 100003 + b; if (!RES.has(k)) RES.set(k, []); RES.get(k).push([x, z, r]);
    }
  };
  function reserved(x, z, r) {
    const arr = RES.get(Math.floor(x / RC) * 100003 + Math.floor(z / RC));
    if (arr) for (const [a, b, rr] of arr) if (Math.hypot(a - x, b - z) < r + rr) return true;
    if (r > RC / 2) {   // big objects: look at the neighbouring cells too
      for (let a = Math.floor((x - r) / RC); a <= Math.floor((x + r) / RC); a++) for (let b = Math.floor((z - r) / RC); b <= Math.floor((z + r) / RC); b++) {
        const l = RES.get(a * 100003 + b); if (l) for (const [u, w, rr] of l) if (Math.hypot(u - x, w - z) < r + rr) return true;
      }
    }
    return false;
  }
  (G.built || []).forEach(b => reserve(...b));   // stands and pit buildings are already there
  const tex = (w, h, draw, rx = 1, ry = 1) => G.tex(w, h, draw, rx, ry);
  /** a stretch of fans, 40 m long and one row (1.7 m) high */
  const crowdTex = cols => tex(1024, 64, (c, w, h) => {
    c.fillStyle = '#3a3d46'; c.fillRect(0, 0, w, h); c.fillStyle = '#8d9098'; c.fillRect(0, h - 10, w, 10);
    const skin = ['#e8b996', '#c98f68', '#8d5a3b', '#f1cdb0', '#5f3d28'];
    for (let x = 0; x < w; x += 14) { if (Math.random() < .1) continue; const y = rnd(16, 24), X = x + rnd(0, 3);
      c.fillStyle = pick(cols); c.fillRect(X, y + 9, 12, h - y - 17); c.fillStyle = pick(skin); c.beginPath(); c.arc(X + 6, y + 4, 4.6, 0, 7); c.fill();
      if (Math.random() < .3) { c.fillStyle = pick(cols); c.fillRect(X + 1, y - 2, 10, 4); } }
  });

  /* --- shared environment map: sky reflections on car paint and water --- */
  let envTex = null;
  try {
    const pm = new T.PMREMGenerator(G.renderer), es = new T.Scene();
    es.add(G.sky.clone());
    envTex = pm.fromScene(es, .02).texture; pm.dispose();
    G.carGroup && G.carGroup.traverse(o => { if (o.isMesh && (o.material.isMeshPhysicalMaterial || o.material.metalness > .3)) { o.material.envMap = envTex; o.material.envMapIntensity = night ? .35 : .9; o.material.needsUpdate = true; } });
  } catch (e) { /* environment map is a nice-to-have */ }
  const std = (c, extra = {}) => new T.MeshStandardMaterial({ color: c, roughness: .6, ...extra });
  const glow = (c, i = 2) => new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i });

  /* =================== SKY EXTRAS =================== */
  const preset = SKY[env.sky] || SKY.clear;
  if (preset.clouds) {
    const cloudTex = new T.CanvasTexture((() => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
      for (let i = 0; i < 26; i++) {
        const gx = rnd(50, 206), gy = rnd(50, 90), r = rnd(18, 42);
        const g = x.createRadialGradient(gx, gy, 0, gx, gy, r);
        g.addColorStop(0, preset.cloudCol); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.globalAlpha = .55; x.fillStyle = g; x.beginPath(); x.arc(gx, gy, r, 0, 7); x.fill();
      }
      return c;
    })());
    cloudTex.colorSpace = T.SRGBColorSpace;
    const cm = new T.SpriteMaterial({ map: cloudTex, fog: false, depthWrite: false, transparent: true, opacity: env.sky === 'overcast' ? .85 : .95 });
    for (let i = 0; i < preset.clouds; i++) {
      const sp = new T.Sprite(cm), a = rnd(0, Math.PI * 2), d = rnd(900, 1900);
      sp.position.set(cx + Math.cos(a) * d, rnd(430, 860), cz + Math.sin(a) * d);
      const k = rnd(380, 820); sp.scale.set(k, k * .45, 1); sp.renderOrder = -1;
      sc.add(sp);
    }
  }
  if (!night) { // sun disc
    const sd = new T.Mesh(new T.CircleGeometry(60, 24), new T.MeshBasicMaterial({ color: env.sky === 'dusk' ? 0xffb066 : 0xfff6dc, fog: false }));
    const dir = new T.Vector3(.55, env.sky === 'dusk' ? .08 : .45, .35).normalize();
    sd.position.copy(dir).multiplyScalar(2300); sd.lookAt(0, 0, 0); G.sky.add(sd);
  } else { // moon
    const mn = new T.Mesh(new T.CircleGeometry(38, 24), new T.MeshBasicMaterial({ color: 0xe9eefc, fog: false }));
    mn.position.set(-1200, 900, -1500); mn.lookAt(0, 0, 0); G.sky.add(mn);
  }

  /* =================== CONTOUR MESHES (shorelines, lawns) =================== */
  /** flat mesh of the region lo < F(x,z) <= hi, by marching triangles: smooth outlines from any field */
  function isoGeo(F, box, step, y, lo = 0, hi = Infinity) {
    const [x0, z0, x1, z1] = box, nX = Math.max(1, Math.ceil((x1 - x0) / step)), nZ = Math.max(1, Math.ceil((z1 - z0) / step)), W1 = nX + 1;
    const V = new Float32Array(W1 * (nZ + 1));
    for (let j = 0; j <= nZ; j++) for (let i = 0; i <= nX; i++) V[j * W1 + i] = F(x0 + i * step, z0 + j * step);
    const pos = [];
    const clip = (poly, sgn, lim) => {
      const out = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length], fa = sgn * (a[2] - lim), fb = sgn * (b[2] - lim);
        if (fa >= 0) out.push(a);
        if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
      }
      return out;
    };
    const emit = p => { for (let k = 1; k < p.length - 1; k++) pos.push(p[0][0], y, p[0][1], p[k + 1][0], y, p[k + 1][1], p[k][0], y, p[k][1]); };
    for (let j = 0; j < nZ; j++) for (let i = 0; i < nX; i++) {
      const va = V[j * W1 + i], vb = V[j * W1 + i + 1], vc = V[(j + 1) * W1 + i + 1], vd = V[(j + 1) * W1 + i];
      const mn = Math.min(va, vb, vc, vd), mx = Math.max(va, vb, vc, vd);
      if (mx <= lo || mn > hi) continue;
      const xa = x0 + i * step, za = z0 + j * step, xb = xa + step, zb = za + step;
      const A = [xa, za, va], B = [xb, za, vb], C = [xb, zb, vc], D = [xa, zb, vd];
      if (mn > lo && mx <= hi) { emit([A, B, C, D]); continue; }
      for (const tri of [[A, B, C], [A, C, D]]) { let p = clip(tri, 1, lo); if (hi < Infinity && p.length) p = clip(p, -1, hi); if (p.length >= 3) emit(p); }
    }
    if (!pos.length) return null;
    return flatGeo(pos);
  }
  /** horizontal triangles → geometry with every face turned up, world-space uvs (70 m) */
  function flatGeo(pos) {
    for (let i = 0; i < pos.length; i += 9) {
      const ax = pos[i + 3] - pos[i], az = pos[i + 5] - pos[i + 2], bx = pos[i + 6] - pos[i], bz = pos[i + 8] - pos[i + 2];
      if (az * bx - ax * bz < 0) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    const uv = [], nrm = []; for (let i = 0; i < pos.length; i += 3) { uv.push(pos[i] / 70, pos[i + 2] / 70); nrm.push(0, 1, 0); }
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
    return g;
  }
  /** pre-sample a field on a grid → fast bilinear lookups (outside the box: `outside`) */
  function bake(F, box, step, outside = -1e3) {
    const [x0, z0, x1, z1] = box, nX = Math.ceil((x1 - x0) / step) + 1, nZ = Math.ceil((z1 - z0) / step) + 1, V = new Float32Array(nX * nZ);
    for (let j = 0; j < nZ; j++) for (let i = 0; i < nX; i++) V[j * nX + i] = F(x0 + i * step, z0 + j * step);
    return (x, z) => {
      const fx = (x - x0) / step, fz = (z - z0) / step;
      if (fx < 0 || fz < 0 || fx >= nX - 1 || fz >= nZ - 1) return outside;
      const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, o = iz * nX + ix;
      return lerp(lerp(V[o], V[o + 1], tx), lerp(V[o + nX], V[o + nX + 1], tx), tz);
    };
  }
  const isoMesh = (F, box, step, y, mat, lo, hi) => { const g = isoGeo(F, box, step, y, lo, hi); if (!g) return null; const m = new T.Mesh(g, mat); m.receiveShadow = true; sc.add(m); return m; };

  /* =================== WATER =================== */
  const waterNormal = (() => {
    const Sz = 256, c = document.createElement('canvas'); c.width = c.height = Sz; const x = c.getContext('2d');
    const h = new Float32Array(Sz * Sz);
    for (let k = 0; k < 90; k++) { const bx = Math.random() * Sz, by = Math.random() * Sz, br = rnd(6, 26), a = rnd(-1, 1);
      for (let yy = -br; yy <= br; yy++) for (let xx = -br; xx <= br; xx++) { const d = Math.hypot(xx, yy) / br; if (d > 1) continue;
        const ix = ((Math.floor(bx + xx) % Sz) + Sz) % Sz, iy = ((Math.floor(by + yy) % Sz) + Sz) % Sz; h[iy * Sz + ix] += a * (1 - d * d); } }
    const img = x.createImageData(Sz, Sz);
    for (let yy = 0; yy < Sz; yy++) for (let xx = 0; xx < Sz; xx++) {
      const hx = h[yy * Sz + (xx + 1) % Sz] - h[yy * Sz + (xx - 1 + Sz) % Sz], hy = h[((yy + 1) % Sz) * Sz + xx] - h[((yy - 1 + Sz) % Sz) * Sz + xx];
      const o = (yy * Sz + xx) * 4; img.data[o] = 128 - hx * 60; img.data[o + 1] = 128 - hy * 60; img.data[o + 2] = 255; img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1, 1); return t;   // uvs are already world/70 m
  })();
  const dusk = env.sky === 'dusk', waterCol = dusk ? 0x4a7d9e : night ? 0x1f4a70 : env.sky === 'overcast' ? 0x3d5867 : 0x1d5f86;
  const waterMat = new T.MeshStandardMaterial({
    color: waterCol, roughness: .1, metalness: .15, normalMap: waterNormal, normalScale: new T.Vector2(.45, .45),
    envMap: envTex, envMapIntensity: night ? 1.4 : 1.1, side: T.DoubleSide,
    emissive: night ? 0xffffff : 0x000000, emissiveIntensity: night ? (dusk ? .35 : .8) : 0,
    emissiveMap: night ? tex(256, 256, (c, w, h) => {   // the lights of the shore broken up on the ripples
      c.fillStyle = dusk ? '#5a3d38' : '#0b1c34'; c.fillRect(0, 0, w, h);
      for (let k = 0; k < 300; k++) { c.fillStyle = pick(dusk ? ['#e8a07a', '#f2c09a', '#a8707a'] : ['#ffd79a', '#ffe9c4', '#8fc8ff', '#5b86b8', '#3b5f8c']); c.globalAlpha = rnd(.06, .34); c.fillRect(Math.random() * w, Math.random() * h, rnd(6, 26), rnd(1, 2.2)); }
    }) : null,
  });
  ticks.push(dt => { waterNormal.offset.x += dt * .006; waterNormal.offset.y += dt * .004; });
  const vinylMat = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .55, map: tex(256, 256, (c, w, h) => {   // Miami: printed "water"
    c.fillStyle = '#2f9fcc'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { c.strokeStyle = `rgba(255,255,255,${rnd(.12, .3)})`; c.lineWidth = rnd(1, 3); const y = rnd(0, h), x = rnd(0, w); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 18, y - 5, x + 36, y); c.stroke(); }
  }) });
  const sandMat = new T.MeshStandardMaterial({ color: 0xd9c49a, roughness: 1, side: T.DoubleSide });
  const bankMat = new T.MeshStandardMaterial({ color: env.ground === 'desert' ? 0xbfa77a : 0x6f7a48, roughness: 1, side: T.DoubleSide });
  const quayMat = new T.MeshStandardMaterial({ color: 0xbfb8aa, roughness: .9, side: T.DoubleSide });
  const stoneMat = new T.MeshStandardMaterial({ color: 0xd2cfc6, roughness: .85, side: T.DoubleSide });
  const bodies = {}, shoreFns = [], boatJobs = [];

  /** sea beyond one side: shoreline follows the track's outer edge, then open water to the horizon */
  function sideWater(w) {
    const [dx, dz] = DIR[w.side]; const horiz = dx !== 0;           // E/W: shoreline varies along z
    const sgn = horiz ? dx : dz;
    const lo = (horiz ? minZ : minX) - 2600, hi = (horiz ? maxZ : maxX) + 2600, step = 12;
    const cols = [];
    for (let u = lo; u <= hi; u += step) {
      let ext = -Infinity;
      for (let i = 0; i < N; i++) {
        const tu = horiz ? pz[i] : px[i]; if (Math.abs(tu - u) > 60) continue;
        ext = Math.max(ext, (horiz ? px[i] : pz[i]) * sgn);
      }
      cols.push(ext);
    }
    let glob = -Infinity; for (let i = 0; i < N; i++) glob = Math.max(glob, (horiz ? px[i] : pz[i]) * sgn);
    let shore = cols.map(e => Math.max(e === -Infinity ? glob - 60 : e, glob - 140) + w.margin);
    const need = shore.slice(), reach = w.yachts ? 4 : 14, beachW = w.beach || 40;       // a harbour keeps its shape; open coast is one long curve
    shore = shore.map((s, i) => { let m = s; for (let d = -reach; d <= reach; d++) m = Math.max(m, shore[i + d] ?? s); return m; });
    for (let pass = 0; pass < (w.yachts ? 8 : 60); pass++) shore = shore.map((s, i) => ((shore[i - 1] ?? s) + s + (shore[i + 1] ?? s)) / 3);
    shore = shore.map((s, i) => Math.max(s, cols[i] === -Infinity ? -Infinity : need[i] - 6) + (w.quay ? 0 : (vnoise(i / 9, 3) - .5) * 26));
    const near = u => { const k = clamp(Math.round((u - lo) / step), 0, shore.length - 1); return shore[k]; };
    const P = (u, o) => horiz ? [o * sgn, u] : [u, o * sgn];
    const strip = (o0f, o1f, y, mat) => {
      const pos = [];
      for (let k = 0; k < shore.length - 1; k++) {
        const u0 = lo + k * step, u1 = u0 + step;
        const A = P(u0, o0f(k)), B = P(u1, o0f(k + 1)), C = P(u0, o1f(k)), D = P(u1, o1f(k + 1));
        pos.push(A[0], y, A[1], C[0], y, C[1], B[0], y, B[1], B[0], y, B[1], C[0], y, C[1], D[0], y, D[1]);
      }
      const m = new T.Mesh(flatGeo(pos), mat); m.receiveShadow = true; sc.add(m); return m;
    };
    [0, 60, 250, 800, 2000, 4200].reduce((a, b) => { strip(k => shore[k] + a, k => shore[k] + b, .03, waterMat); return b; });
    if (w.quay) strip(k => shore[k] - 6, k => shore[k] + .4, .25, quayMat);
    else { strip(k => shore[k] - beachW, k => shore[k] + 2, .012, sandMat); strip(k => shore[k] - 9, k => shore[k] + 2, .02, new T.MeshStandardMaterial({ color: 0xa8946c, roughness: .5, side: T.DoubleSide }));   // dry sand, then wet sand
      const foamM = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .9, transparent: true, opacity: .8, side: T.DoubleSide });
      [[1, 2.6], [15, 2], [32, 1.6], [52, 1.2]].forEach(([o, fw], n) => { const wob = k => o + (vnoise(k / 2.3, n * 7) - .5) * (4 + n * 5); strip(k => shore[k] + wob(k), k => shore[k] + wob(k) + fw * (.3 + vnoise(k / 1.7, n * 3 + 1)), .045, foamM); }); strip(k => shore[k] + 2, k => shore[k] + 40, -.01, new T.MeshStandardMaterial({ color: 0x5d8a8f, roughness: .3, transparent: true, opacity: .55 })); }
    waterTests.push((x, z, pad) => { const u = horiz ? z : x, o = (horiz ? x : z) * sgn; return o > near(u) - pad - (w.quay ? 4 : beachW); });
    if (w.promenade) shoreFns.push({ kind: w.promenade, pts: () => { const out = []; for (let u = (horiz ? minZ : minX) - 600; u < (horiz ? maxZ : maxX) + 600; u += 15) out.push(P(u, near(u) - (w.quay ? 11 : beachW + 6))); return out; } });
    if (w.boats) boatJobs.push(() => {
      const list = [];
      for (let b = 0, tries = 0; b < w.boats && tries < w.boats * 20; tries++) {
        const u = lerp(horiz ? minZ - 80 : minX - 80, horiz ? maxZ + 80 : maxX + 80, Math.random()), s = near(u);
        const L = w.yachts ? (Math.random() < .25 ? rnd(48, 75) : rnd(20, 42)) : rnd(10, 26);
        const o = s + 8 + L * .12 + (b % 4) * rnd(14, 24);
        const [x, z] = P(u, o);
        if (reserved(x, z, L * .5) || list.some(p => Math.hypot(p[0] - x, p[1] - z) < (p[3] + L) * .5)) continue;
        list.push([x, z, (horiz ? Math.PI / 2 : 0) + (Math.random() < .5 ? 0 : Math.PI), L]); b++;
      }
      boats(list);
    });
  }
  /** lake inside the lap: overlapping discs make a natural, wobbly shoreline */
  function lake(w) {
    const discs = [];
    for (let x = minX; x <= maxX; x += 16) for (let z = minZ; z <= maxZ; z += 16) {
      if (!inside(x, z)) continue;
      const d = distTrack(x, z, 300), r = Math.min(80, d - G.wallOff - (w.margin || 26));
      if (r > 10) discs.push([x + rnd(-4, 4), z + rnd(-4, 4), r]);
    }
    if (!discs.length) return;
    const box = [minX - 20, minZ - 20, maxX + 20, maxZ + 20];
    // stamp the discs onto a grid (max of r - distance), then add a little noise
    const st = 4, nX = Math.ceil((box[2] - box[0]) / st) + 1, nZ = Math.ceil((box[3] - box[1]) / st) + 1, V = new Float32Array(nX * nZ).fill(-60);
    for (const [a, c, r] of discs) {
      const i0 = Math.max(0, Math.floor((a - r - 60 - box[0]) / st)), i1 = Math.min(nX - 1, Math.ceil((a + r + 60 - box[0]) / st));
      const j0 = Math.max(0, Math.floor((c - r - 60 - box[1]) / st)), j1 = Math.min(nZ - 1, Math.ceil((c + r + 60 - box[1]) / st));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = r - Math.hypot(box[0] + i * st - a, box[1] + j * st - c); if (v > V[j * nX + i]) V[j * nX + i] = v; }
    }
    const F = bake((x, z) => { const i = Math.round((x - box[0]) / st), j = Math.round((z - box[1]) / st); return V[j * nX + i] + (fbm(x / 60, z / 60) - .5) * 10; }, box, st, -60);
    isoMesh(F, box, 6, .03, waterMat, 0);
    isoMesh(F, box, 6, .01, w.edge === 'bank' ? bankMat : sandMat, -6, 0);
    waterTests.push((x, z, pad) => F(x, z) > -8 - pad);
  }
  /* field-based water bodies */
  const lands = (env.water || []).filter(w => w.type === 'land').map(w => {
    if (w.blob) { const f = blobField(w.blob); return f.f; }
    const [dx, dz] = unit(DIR[w.side]), e = extent(dx, dz), wob = w.wob || 0;
    return (x, z) => (x - cx) * dx + (z - cz) * dz - (e + w.d) + (fbm(x / 260, z / 260) - .5) * 2 * wob;
  });
  function blobField(w) {
    const p = where(w.at), r = w.r, sx = w.sx || 1, sz = w.sz || 1, rot = w.rot || 0, c = Math.cos(rot), s = Math.sin(rot);
    const f = (x, z) => {
      const lx = (x - p.x) * c + (z - p.z) * s, lz = -(x - p.x) * s + (z - p.z) * c;
      const d = Math.hypot(lx / sx, lz / sz);
      return (r - d) * Math.min(sx, sz) + (fbm(x / (r * .9), z / (r * .9)) - .5) * r * .35;
    };
    const ext = r * Math.max(sx, sz) * 1.35 + 30;
    return { f, box: [p.x - ext, p.z - ext, p.x + ext, p.z + ext], step: clamp(r / 22, 3, 12), p };
  }
  function rectField(w) {
    let p, ang, len = w.l;
    if (w.alongStraight) {   // a long basin beside the straight between control points from..to
      const a = where({ at: w.alongStraight.from }), b = where({ at: w.alongStraight.to });
      const mid = wrap(a.i + Math.round(wrap(b.i - a.i) / 2)), sg = outSign(mid), o = G.wallOff + w.alongStraight.out + w.w / 2;
      const ax = px[a.i] + nx[a.i] * sg * o, az = pz[a.i] + nz[a.i] * sg * o, bx = px[b.i] + nx[b.i] * sg * o, bz = pz[b.i] + nz[b.i] * sg * o;
      p = { x: (ax + bx) / 2, z: (az + bz) / 2 }; ang = Math.atan2(bx - ax, bz - az); len = Math.hypot(bx - ax, bz - az) * .92;
      for (let t = -.5; t <= .5; t += .02) for (let k = 6; k < w.alongStraight.out; k += 10) { const u = lerp(ax, bx, t + .5), v = lerp(az, bz, t + .5), g = nx[mid] * sg, h = nz[mid] * sg; reserve(u - g * (w.w / 2 + k), v - h * (w.w / 2 + k), 6); }   // an open view of the water from the track
    } else { p = where(w.at); ang = p.h != null ? p.h : (w.rot || 0); }
    const c = Math.cos(ang), s = Math.sin(ang), hw = w.w / 2, hl = len / 2, rr = Math.min(hw, 14);
    const f = (x, z) => {   // rounded rectangle, long axis along the heading
      const lz = (x - p.x) * s + (z - p.z) * c, lx = (x - p.x) * c - (z - p.z) * s;
      const qx = Math.abs(lx) - hw + rr, qz = Math.abs(lz) - hl + rr;
      return -(Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rr);
    };
    const ext = Math.max(hw, hl) + 20;
    return { f, box: [p.x - ext, p.z - ext, p.x + ext, p.z + ext], step: 3, p, ang, len };
  }
  function channelField(w) {
    const pts = w.path.map(where);
    // smooth the path a little (Chaikin) so rivers curve
    let P = pts.map(p => [p.x, p.z]);
    for (let it = 0; it < 3; it++) { const o = [P[0]]; for (let k = 0; k < P.length - 1; k++) { const [a, b] = [P[k], P[k + 1]]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } o.push(P[P.length - 1]); P = o; }
    const f = (x, z) => {
      let best = Infinity;
      for (let k = 0; k < P.length - 1; k++) {
        const [ax, az] = P[k], [bx, bz] = P[k + 1], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
        const t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1), d = Math.hypot(x - ax - ex * t, z - az - ez * t);
        if (d < best) best = d;
      }
      return w.w / 2 - best + (fbm(x / 40, z / 40) - .5) * w.w * .55;
    };
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; P.forEach(([x, z]) => { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); });
    const e = w.w + 20;
    return { f, box: [x0 - e, z0 - e, x1 + e, z1 + e], step: clamp(w.w / 4, 2, 8) };
  }
  function fieldWater(w) {
    let F;
    if (w.type === 'island') {
      const m = w.margin;
      F = { f: (x, z) => df(x, z) - m + (fbm(x / 140, z / 140) - .5) * 40, box: [cx - 3300, cz - 3300, cx + 3300, cz + 3300], step: 12 };
    } else if (w.type === 'blob') F = blobField(w);
    else if (w.type === 'rect') F = rectField(w);
    else if (w.type === 'channel') F = channelField(w);
    else return;
    const base = F.f;
    // nothing floods the track: water stops short of the barriers; land cuts it away
    const clear = G.wallOff + 8;
    const FF = (x, z) => {
      let v = base(x, z);
      if (v > -30) { const d = df(x, z); if (d < 60) v = Math.min(v, d - clear); }
      for (const l of lands) { const lv = l(x, z); if (-lv < v) v = -lv; }
      return v;
    };
    const FB = bake(FF, F.box, F.step, -1e3), FX = FF;
    const look = w.look === 'vinyl' ? vinylMat : waterMat;
    isoMesh(FB, F.box, F.step, .03, look, 0);
    const edge = w.edge || 'beach';
    const edgeW = edge === 'beach' ? 18 : edge === 'quay' ? 6 : edge === 'stone' ? 2.5 : 8;
    if (edge === 'quay' || edge === 'stone') isoMesh(FB, F.box, F.step, edge === 'quay' ? .3 : .16, edge === 'quay' ? quayMat : stoneMat, -edgeW, 0);
    else isoMesh(FB, F.box, F.step, .01, edge === 'beach' ? sandMat : bankMat, -edgeW, 0);
    // beyond the baked box, island water continues to the horizon
    const far = w.type === 'island';
    waterTests.push((x, z, pad) => { const v = FB(x, z); return v === -1e3 ? far : v > -pad - edgeW; });
    void FX;
    const body = { F: FB, box: F.box, w, p: F.p, ang: F.ang, len: F.len };
    if (w.name) bodies[w.name] = body;
    if (w.promenade) shoreFns.push({ kind: w.promenade, pts: () => sampleBand(FB, F.box, -edgeW - 9, -edgeW - 5, 14) });
    if (w.boats) boatJobs.push(() => {
      const list = [];
      for (let tries = 0; tries < w.boats * 40 && list.length < w.boats; tries++) {
        const x = rnd(F.box[0], F.box[2]), z = rnd(F.box[1], F.box[3]), v = FB(x, z);
        const L = rnd(16, 30); if (v < L * .28 + 3 || v > L * .28 + 14) continue;
        if (list.some(p => Math.hypot(p[0] - x, p[1] - z) < (p[3] + L) * .55)) continue;
        const gx = FB(x + 2, z) - FB(x - 2, z), gz = FB(x, z + 2) - FB(x, z - 2);
        list.push([x, z, Math.atan2(gx, gz) + Math.PI / 2, L]);
      }
      boats(list);
    });
    return body;
  }
  /** points where lo < F < hi (a band along a shoreline), roughly `gap` apart */
  function sampleBand(F, box, lo, hi, gap) {
    const out = [];
    for (let x = box[0]; x < box[2]; x += gap * .5) for (let z = box[1]; z < box[3]; z += gap * .5) {
      const v = F(x, z); if (v <= lo || v >= hi) continue;
      if (out.length && out.some(p => Math.abs(p[0] - x) < gap && Math.abs(p[1] - z) < gap)) continue;
      out.push([x, z]);
    }
    return out;
  }
  function boats(list) {
    if (!list.length) return;
    const n = list.length;
    const hullG = new T.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI); hullG.rotateZ(Math.PI / 2); hullG.rotateX(Math.PI);   // keel down, length along x
    const hulls = new T.InstancedMesh(hullG, std(0xf7f7f5, { roughness: .35 }), n);
    const deck1 = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), std(0xeef0f2, { roughness: .3, metalness: .2 }), n);
    const deck2 = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), std(0xe6e9ec, { roughness: .3, metalness: .2 }), n);
    const glass = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), night ? glow(0xffd9a0, .8) : std(0x101820, { roughness: .1, metalness: .8 }), n * 2);
    const col = new T.Color();
    list.forEach(([x, z, r, L], b) => {
      const W = L * .2, big = L > 40;
      q.setFromAxisAngle(up, r + Math.PI / 2);
      m4.compose(v3.set(x, .6, z), q, s3.set(L, 2.4, W)); hulls.setMatrixAt(b, m4);
      hulls.setColorAt(b, col.setHex(Math.random() < .15 ? 0x1c2433 : 0xf7f7f5));
      m4.compose(v3.set(x, 2.3, z), q, s3.set(L * .62, 2.4, W * .78)); deck1.setMatrixAt(b, m4);
      m4.compose(v3.set(x - 0, big ? 4.6 : 3.4, z), q, s3.set(L * (big ? .42 : .3), big ? 2.2 : .3, W * .62)); deck2.setMatrixAt(b, m4);
      m4.compose(v3.set(x, 2.6, z), q, s3.set(L * .6, .8, W * .8)); glass.setMatrixAt(b * 2, m4);
      m4.compose(v3.set(x, big ? 4.8 : 3.5, z), q, s3.set(L * (big ? .4 : .01), big ? .7 : .01, W * .64)); glass.setMatrixAt(b * 2 + 1, m4);
      reserve(x, z, L * .45);
    });
    hulls.castShadow = deck1.castShadow = true;
    sc.add(hulls, deck1, deck2, glass);
  }
  (env.water || []).forEach(w => {
    if (w.type === 'lake') lake(w);
    else if (w.type === 'sea') sideWater(w);
    else if (w.type !== 'land') fieldWater(w);
  });

  /* =================== TERRAIN =================== */
  const nightTint = G.groundTint || 0xffffff;   // matches the ground plane's night shading
  const layers = (env.terrain || []).map(t => {
    const type = t.type, H = t.h;
    const alps = type === 'alps', dunes = type === 'dunes', slope = type === 'hillside', ridge = type === 'ridge';
    const gap = t.gap != null ? t.gap : slope ? -R * .45 : dunes ? 70 : alps ? 160 : 140;
    const R0 = R + gap, R1 = R0 + (t.extent || (alps ? 2400 : dunes ? 900 : 2000));
    const ramp = t.ramp || (slope ? 380 : alps ? 700 : ridge ? 450 : 500);
    const [sdx, sdz] = t.side ? unit(DIR[t.side]) : [0, 0];
    const biome = t.biome || (dunes ? 'sand' : slope ? 'urban' : alps ? 'alpine' : env.ground === 'dry' ? 'dry' : 'meadow');
    const hf = (x, z) => {
      const dx = x - cx, dz = z - cz, rr = Math.hypot(dx, dz); if (rr < R0) return 0;
      const ca = dx / rr, sa = dz / rr, rise = clamp((rr - R0) / ramp, 0, 1), sm = smooth(rise);
      let h;
      if (dunes) { const n = fbm(x / 62, z / 62); h = H * (1 - Math.abs(2 * n - 1)) ** 2 * (.45 + .75 * fbm(x / 240 + 9, z / 240)) * rise; }   // crested, irregular dunes
      else if (ridge) h = H * sm * (.3 + .7 * Math.pow(fbm(x / 430 + 5, z / 430), 1.6) * 1.4);
      else {
        h = H * (fbm(ca * 3 + 11, sa * 3 + rr / 900) * .9 + .1) * sm;
        if (alps) h *= .5 + .95 * Math.pow(fbm(x / 520 + 3, z / 520), 1.7);
      }
      if (t.side) { const facing = ca * sdx + sa * sdz; h *= clamp((facing - (slope ? .15 : -.2)) / .5, 0, 1); }
      return h;
    };
    return { t, hf, R0, R1, H, biome, alps, dunes, slope };
  });
  /** ground height anywhere: terrain layers, flattened near the track and under water */
  const hAt = (x, z) => {
    if (!layers.length) return 0;
    let h = 0; for (const L of layers) h += L.hf(x, z);
    if (h <= .01) return 0;
    const d = df(x, z); const e = clamp((d - G.wallOff - 26) / 75, 0, 1); if (!e) return 0; h *= smooth(e);
    if (h > .3 && waterTests.length) {   // shores slope gently down to the water instead of ending in a cliff
      if (isWater(x, z, 25)) return 0;
      if (isWater(x, z, 80)) h *= .25; else if (isWater(x, z, 160)) h *= .6;
    }
    return h;
  };
  let terrMesh = null;
  if (layers.length) {
    const R0 = Math.min(...layers.map(L => L.R0)), R1 = Math.max(...layers.map(L => L.R1));
    const fine = layers.some(l => l.alps || l.dunes), AS = fine ? 380 : 280, RS = fine ? 90 : 60, pos = [], col = [], idx = [];
    const tmp = new T.Color(), cA = new T.Color(), cB = new T.Color();
    const BIO = {
      meadow: [0x5a8a3a, 0x3f6e2c, 0x7d7768], forest: [0x2f5426, 0x264a1f, 0x6f6a5c], dry: [0x9b9a5a, 0x8c7a55, 0x8a7d66],
      arid: [0xa9825a, 0x8a6446, 0x6e5240], sand: [0xd8c08c, 0xe6d3a6, 0xc8ab78], urban: [0x6f8a52, 0x8a8a7e, 0x8a847a],
      alpine: [0x5f9040, 0x3f6e2c, 0x8a8478], farm: [0x6f9a45, 0x88a858, 0x7d7768],
    };
    const farmPal = FIELD_PAL.uk.map(c => new T.Color(c)), snow = new T.Color(0xf4f6f8), forestC = new T.Color(0x234a1d);
    const groundC = new T.Color({ park: 0x4c7d32, grass: 0x45732d, dry: 0x8a8c4e, desert: 0xc9a56c, dunes: 0xd9c69a, urban: 0x85868a }[env.ground] || 0x45732d);
    for (let r = 0; r <= RS; r++) for (let a = 0; a <= AS; a++) {
      const ang = a / AS * Math.PI * 2, rr = lerp(R0, R1, Math.pow(r / RS, 1.7)), x = cx + Math.cos(ang) * rr, z = cz + Math.sin(ang) * rr;
      let h = hAt(x, z);
      pos.push(x, h - .3, z);
      // colour: biome of the layer that contributes most here
      let L = layers[0], best = -1; for (const l of layers) { const v = l.hf(x, z); if (v > best) { best = v; L = l; } }
      const B = BIO[L.biome] || BIO.meadow, hn = h / Math.max(1, L.H);
      cA.setHex(B[0]); cB.setHex(B[1]); tmp.copy(cA).lerp(cB, fbm(x / 90, z / 90));
      if (L.biome === 'farm') { const fx = Math.floor((x * .8 + z * .6) / 110), fz = Math.floor((-x * .6 + z * .8) / 80); tmp.copy(farmPal[(hash(fx, fz) * farmPal.length) | 0]); }
      if (L.biome === 'urban' && fbm(x / 70, z / 70) > .45) tmp.lerp(new T.Color(0x9a9286), .6);
      if (L.dunes || L.biome === 'sand') tmp.lerp(new T.Color(0x8f9a5a), clamp((fbm(x / 40, z / 40) - .55) * 3, 0, .5));
      else if (L.alps) {
        if (hn > .12 && hn < .5) tmp.lerp(forestC, clamp(1 - Math.abs(hn - .3) / .2, 0, 1) * .85);
        if (hn > .45) tmp.lerp(cA.setHex(B[2]), clamp((hn - .45) / .15, 0, 1));
        if (hn > .66) tmp.lerp(snow, clamp((hn - .66) / .08, 0, 1));
      } else if (hn > .55 && L.biome !== 'urban') tmp.lerp(cA.setHex(B[2]), clamp((hn - .55) / .3, 0, .8));
      tmp.lerp(groundC, 1 - smooth(clamp(h / 10, 0, 1)));
      col.push(tmp.r, tmp.g, tmp.b);
    }
    for (let r = 0; r < RS; r++) for (let a = 0; a < AS; a++) {
      const i0 = r * (AS + 1) + a, i1 = i0 + 1, i2 = i0 + AS + 1, i3 = i2 + 1;
      // where the land is flat the ground sheet does the job: hill triangles never span the road
      for (const t of [[i0, i1, i2], [i1, i3, i2]]) if (t.some(k => pos[k * 3 + 1] > -.29) && t.every(k => df(pos[k * 3], pos[k * 3 + 2]) > G.wallOff + 12)) idx.push(...t);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    terrMesh = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: nightTint, flatShading: !layers.every(l => l.dunes), side: T.DoubleSide }));
    terrMesh.receiveShadow = true; sc.add(terrMesh);
    const tall = Math.max(...layers.map(l => l.H));
    if (tall > 200) sc.fog.far = Math.max(sc.fog.far, layers.some(l => l.alps) ? 3400 : 2700);
  }
  if (env.fog) { sc.fog.near = env.fog[0]; sc.fog.far = env.fog[1]; }

  /* =================== LAWNS (irrigated green in arid places) =================== */
  if (env.lawns) {
    const lawnMat = new T.MeshStandardMaterial({ color: new T.Color(0x5f8f3a).multiply(new T.Color(nightTint)), roughness: 1, side: T.DoubleSide, map: tex(128, 128, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.06)'; c.fillRect(0, 0, w, h / 2); }) });
    env.lawns.forEach(l => {
      if (l.ring) {
        const F = (x, z) => Math.min(l.ring - df(x, z) + (fbm(x / 80, z / 80) - .5) * 50, df(x, z) - G.wallOff - 3);
        isoMesh(F, [minX - l.ring - 60, minZ - l.ring - 60, maxX + l.ring + 60, maxZ + l.ring + 60], 8, -.035, lawnMat, 0);
      } else {
        const p = where(l.at);
        const F = (x, z) => Math.min(l.r - Math.hypot(x - p.x, z - p.z) + (fbm(x / 60, z / 60) - .5) * l.r * .5, df(x, z) - G.wallOff - 3);
        isoMesh(F, [p.x - l.r * 1.4, p.z - l.r * 1.4, p.x + l.r * 1.4, p.z + l.r * 1.4], 6, -.035, lawnMat, 0);
      }
    });
  }

  /* =================== BUILDINGS =================== */
  const STYLES = {
    glass:  { tints: [0x7f93a8, 0x5f7690, 0x9db3c4, 0x445a70, 0xb7c3cc], win: night ? ['#ffd98a', '#9fdcff'] : ['#bcd3e6', '#8fb0cc'], frame: night ? '#0a0d16' : '#56657a', rows: 26, cols: 8, lit: .5 },
    modern: { tints: [0xd6d2c8, 0xbfc5cb, 0xe8e4dc, 0x9aa3ab], win: night ? ['#ffd98a', '#fff2c8'] : ['#6f8597', '#8ea2b2'], frame: night ? '#121218' : '#d0ccc4', rows: 10, cols: 8, lit: .55 },
    old:    { tints: [0xf0dcb4, 0xe9c79c, 0xf2e6d0, 0xe8b98f, 0xf4d6a2, 0xdccdb6, 0xf6efe2], win: night ? ['#ffcf7a', '#ffe3a8'] : ['#4d5a63', '#5d4a3a'], frame: '#f1e4cc', rows: 8, cols: 6, lit: .6, roof: 0xb4553a },
    mixed:  { tints: [0xd9d2c3, 0xa9b4bf, 0xe2c9a8, 0x8d98a6, 0xc4b59a], win: night ? ['#ffd98a'] : ['#7d8c99', '#62717f'], frame: night ? '#101015' : '#c8c0b2', rows: 14, cols: 7, lit: .5 },
    strip:  { tints: [0xf4e8d8, 0xd4af6a, 0x9fb8d0, 0xe8d0f0, 0xc8e0d8], win: ['#ffd98a', '#fff2c8', '#ffe2a8', '#ffcf8a', '#a8dcff'], frame: '#0b0b12', rows: 24, cols: 10, lit: .5 },
    shed:   { tints: [0xd8dadc, 0xbfc4c8, 0xa9b4be, 0xe6e2da, 0x8f9aa6], win: night ? ['#ffe2a0'] : ['#5f6b76'], frame: '#e4e4e4', rows: 3, cols: 5, lit: .3, shed: true },
    riviera:{ tints: [0xf2e6d0, 0xf0d9b5, 0xe8e2d8, 0xf6efe2, 0xdcd0bf, 0xf3dccf, 0xe9d2b4], win: night ? ['#ffcf7a', '#ffe3a8'] : ['#55606a', '#6a737b', '#3f4a54'], frame: '#f4ece0', rows: 12, cols: 6, lit: .6, balcony: true, roof: 0xb8694a, roofP: .45 },
    stone:  { tints: [0xd8c49a, 0xcdb68a, 0xe2d2ac, 0xc4ab80], win: night ? ['#ffcf7a'] : ['#4a4236', '#5a4c3a'], frame: '#dccaa0', rows: 4, cols: 4, lit: .5 },
    hotel:  { tints: [0xffffff], win: ['#ffdca0', '#bfe6ff', '#ffeccb'], frame: '#dfe3e6', rows: 8, cols: 7, lit: .6 },
    villa:  { tints: [0xffffff], win: ['#5b5a50', '#6b6a5e'], frame: '#e9d3a6', rows: 4, cols: 6, lit: .5 },
    mbs:    { tints: [0xffffff], win: ['#fff0cc', '#ffdf9e', '#cfeaff'], frame: '#59606c', rows: 20, cols: 8, lit: .8 },
  };
  STYLES.gold = { tints: [0xffffff], win: ['#ffcf6a', '#ffe0a0', '#e8a83a'], frame: '#a8802e', rows: 20, cols: 7, lit: .7 };
  const facades = new Map();
  /** wall texture for a style; at night .em holds the lit windows only (walls don't glow) */
  const facade = st => {
    if (facades.has(st)) return facades.get(st);
    const lit = []; for (let k = 0; k < st.rows * st.cols; k++) lit.push(Math.random() < st.lit ? pick(st.win) : null);
    const draw = em => tex(256, 512, (c, w, h) => {
      c.fillStyle = em ? '#000' : dusk ? '#cfc6bf' : night ? '#6d6f78' : st.frame; c.fillRect(0, 0, w, h);
      if (st.shed && !em) { c.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 2); }
      const cw = w / st.cols, rh = h / st.rows;
      for (let r = 0; r < st.rows; r++) for (let k = 0; k < st.cols; k++) {
        if (st.shed && r !== 1) continue;
        const on = lit[r * st.cols + k];
        c.fillStyle = em ? on || '#000' : dusk ? on || '#59606e' : night ? on || '#161a24' : on || st.win[0];
        c.fillRect(k * cw + cw * .18, r * rh + rh * .22, cw * .64, rh * .56);
        if (em) continue;
        if (st.balcony && !night) { c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(k * cw + cw * .08, r * rh + rh * .74, cw * .84, rh * .1); }
        if (st === STYLES.old && !night) { c.fillStyle = '#6b8a5e'; c.fillRect(k * cw + cw * .08, r * rh + rh * .22, cw * .1, rh * .56); c.fillRect(k * cw + cw * .82, r * rh + rh * .22, cw * .1, rh * .56); }
      }
    });
    const t = draw(false); t.em = night ? draw(true) : null; facades.set(st, t); return t;
  };
  const cellOf = st => st.shed ? [7, 4.5] : [3.3, 3.4];   // metres per window bay and storey
  const litMat = (st, extra = {}) => { const ft = facade(st); return new T.MeshStandardMaterial({ map: ft, emissive: night ? 0xffffff : 0x000000, emissiveMap: ft.em, emissiveIntensity: night ? (dusk ? .45 : .75) : 0, ...extra }); };
  /** single box with the same window grid as the instanced ones */
  function towerBox(w, h, d, st) {
    const g = new T.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal, [cw, ch] = cellOf(st);
    const ru = Math.max(1, Math.round(w / cw)) / st.cols, rd = Math.max(1, Math.round(d / cw)) / st.cols, rv = Math.max(1, Math.round(h / ch)) / st.rows;
    for (let i = 0; i < uv.count; i++) Math.abs(n.getY(i)) > .5 ? uv.setXY(i, .004, .004) : uv.setXY(i, uv.getX(i) * (Math.abs(n.getX(i)) > .5 ? rd : ru), uv.getY(i) * rv);
    return g;
  }
  /** instanced box buildings: list of [x, z, w, d, h, rotY, baseY] */
  function blocks(list, styleName, shadows = true) {
    if (!list.length) return;
    const st = STYLES[styleName] || STYLES.modern, glassy = styleName === 'glass', [cw, ch] = cellOf(st);
    const mat = litMat(st, { roughness: glassy ? .25 : .75, metalness: glassy ? .4 : 0, envMap: glassy ? envTex : null });
    mat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iDim;').replace('#include <uv_vertex>', `#include <uv_vertex>
vec2 bUv = abs(normal.y) > .5 ? vec2(.004) : uv * vec2(abs(normal.x) > .5 ? iDim.y : iDim.x, iDim.z) + vec2(iDim.w, 0.);
#ifdef USE_MAP
vMapUv = bUv;
#endif
#ifdef USE_EMISSIVEMAP
vEmissiveMapUv = bUv;
#endif`); };
    const bg = new T.BoxGeometry(1, 1, 1); bg.translate(0, .5, 0);
    const dim = new Float32Array(list.length * 4), im = new T.InstancedMesh(bg, mat, list.length), col = new T.Color(), roofs = [], tops = [];
    list.forEach(([x, z, w, d, h, ry, by = 0], k) => {
      q.setFromAxisAngle(up, ry);
      m4.compose(v3.set(x, by, z), q, s3.set(w, h, d)); im.setMatrixAt(k, m4);
      im.setColorAt(k, col.setHex(st.tints[(Math.random() * st.tints.length) | 0]));
      dim.set([Math.max(1, Math.round(w / cw)) / st.cols, Math.max(1, Math.round(d / cw)) / st.cols, Math.max(1, Math.round(h / ch)) / st.rows, ((Math.random() * st.cols) | 0) / st.cols], k * 4);
      if (st.roof && Math.random() < (st.roofP || 1)) roofs.push([x, by + h, z, w * 1.04, Math.min(w, d) * .3, d * 1.04, ry]);
      else if (!st.shed) tops.push([x, by + h, z, w * rnd(.3, .5), rnd(2, 4), d * rnd(.3, .5), ry]);   // lift and plant rooms
    });
    bg.setAttribute('iDim', new T.InstancedBufferAttribute(dim, 4));
    im.castShadow = shadows; im.receiveShadow = true; sc.add(im);
    const put = (geo, m, L) => { if (!L.length) return; const o = new T.InstancedMesh(geo, m, L.length); L.forEach(([x, y, z, a, b, c, ry], k) => { q.setFromAxisAngle(up, ry); m4.compose(v3.set(x, y, z), q, s3.set(a, b, c)); o.setMatrixAt(k, m4); }); o.castShadow = shadows; o.receiveShadow = true; sc.add(o); };
    const rg = new T.ConeGeometry(.7072, 1, 4, 1); rg.rotateY(Math.PI / 4); rg.translate(0, .5, 0);
    put(rg, std(st.roof || 0xffffff, { roughness: .9, flatShading: true }), roofs);
    put(bg.clone().deleteAttribute('iDim'), std(night ? 0x4a4c54 : 0xa3a5a8, { roughness: .9 }), tops);
  }

  /* --- flat things laid on the ground: streets, plots, terraces (one mesh, follows the slopes) --- */
  const pave = { pos: [], col: [] }, lamps = [], tmpC = new T.Color();
  const rough = G.hilly || layers.length > 0;
  /** rectangle at (x, z): L metres along (ux, uz), W metres across */
  function slab(x, z, ux, uz, L, W, hex, y = .03) {
    const nL = rough ? Math.max(1, Math.ceil(L / 9)) : 1, nW = rough ? Math.max(1, Math.ceil(W / 9)) : 1; tmpC.set(hex);
    const P = (a, b) => { const X = x + ux * a - uz * b, Z = z + uz * a + ux * b; return [X, hAt(X, Z) + y + (rough ? .16 : 0), Z]; };
    for (let i = 0; i < nL; i++) for (let j = 0; j < nW; j++) {
      const a0 = -L / 2 + L * i / nL, a1 = a0 + L / nL, b0 = -W / 2 + W * j / nW, b1 = b0 + W / nW, A = P(a0, b0), B = P(a1, b0), C = P(a0, b1), D = P(a1, b1);
      pave.pos.push(...A, ...C, ...B, ...B, ...C, ...D);
      for (let k = 0; k < 6; k++) pave.col.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }
  function renderPave() {
    if (pave.pos.length) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pave.pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(pave.col, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(pave.pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
      const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: nightTint, side: T.DoubleSide })); m.receiveShadow = true; sc.add(m);
    }
    if (night && lamps.length) {   // street lamps
      const L = lamps.map(p => [df(...p), p]).sort((a, b) => a[0] - b[0]).slice(0, 420).map(p => p[1]);   // the ones nearest the track
      const pg = new T.BoxGeometry(.16, 7, .16); pg.translate(0, 3.5, 0); const hg = new T.BoxGeometry(1.5, .35, .7); hg.translate(0, 7, 0);
      const pool = new T.CircleGeometry(9, 14); pool.rotateX(-Math.PI / 2);
      const pt = tex(64, 64, (c, w) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, w, w); });
      [[pg, std(0x3a3d44)], [hg, glow(0xffd79a, 2.4)], [pool, new T.MeshBasicMaterial({ map: pt, color: 0xffc27a, transparent: true, opacity: .3, depthWrite: false, blending: T.AdditiveBlending })]].forEach(([g, m], n) => {
        const o = new T.InstancedMesh(g, m, L.length); L.forEach(([x, z], k) => { m4.makeTranslation(x, hAt(x, z) + (n === 2 ? .12 : 0), z); o.setMatrixAt(k, m4); }); sc.add(o); });
    }
  }
  const zoneReach = zn => !zn ? 500 : zn.ring ? R + zn.ring[1] : zn.side ? Math.hypot(R + zn.d[1], zn.lat || R) : R;
  const ROAD = 0x54565b;
  /** city blocks on a street grid */
  function cityGrid(spec, styleName) {
    const [w0, w1] = spec.w || [16, 32], cell = w1 + 15, a0 = spec.ang != null ? spec.ang : Math.round(Math.atan2(G.tz[0], G.tx[0]) * 100) / 100, ca = Math.cos(a0), sa = Math.sin(a0), E = Math.ceil(zoneReach(spec.zone) / cell), cand = [];
    for (let i = -E; i <= E; i++) for (let j = -E; j <= E; j++) {
      const u = i * cell, v = j * cell, x = cx + u * ca - v * sa, z = cz + u * sa + v * ca;
      if (!inZone(spec.zone, x, z)) continue;
      const w = rnd(w0, w1), d = rnd(w0, w1), r = Math.max(w, d) * .62;
      if (df(x, z) < G.wallOff + r + 9 || isWater(x, z, r) || reserved(x, z, r)) continue;
      cand.push([fbm(x / 240 + 4, z / 240) + rnd(0, .16), x, z, w, d, r, i, j]);
    }
    cand.sort((a, b) => b[0] - a[0]);
    const take = cand.slice(0, spec.n), list = [], done = new Set();
    const street = (x, z, ux, uz, key) => { if (done.has(key)) return; done.add(key);
      for (const t of [-.4, 0, .4]) { const X = x + ux * t * cell, Z = z + uz * t * cell; if (df(X, Z) < G.wallOff + 5 || isWater(X, Z, 5) || reserved(X, Z, 3)) return; }
      slab(x, z, ux, uz, cell + 9, 9, ROAD); slab(x, z, ux, uz, cell, .3, 0xc9c9c4, .05); if (night && Math.random() < .7) lamps.push([x - uz * 5.4, z + ux * 5.4]); };
    take.forEach(([, x, z, , , , i, j]) => { const h = cell / 2;
      street(x - sa * h, z + ca * h, ca, sa, `u${i},${j}`); street(x + sa * h, z - ca * h, ca, sa, `u${i},${j - 1}`); street(x + ca * h, z + sa * h, -sa, ca, `v${i},${j}`); street(x - ca * h, z - sa * h, -sa, ca, `v${i - 1},${j}`);
      slab(x, z, ca, sa, cell - 9, cell - 9, env.ground === 'urban' ? 0xa9a7a0 : 0x9c9f8e, .02); });
    take.forEach(([, x, z, w, d, r]) => { reserve(x, z, r); const y = hAt(x, z); list.push([x, z, w, d, rnd(spec.h[0], spec.h[1]), -a0, y - (rough ? 2 : 0)]); });
    blocks(list, styleName, list.length < 260);
  }
  /** scatter boxes in a zone, avoiding the track, water and anything already placed */
  function scatterBlocks(spec, styleName, wr, dr, minGap = 8, shadows = false) {
    const smp = zone(spec.zone), list = [], n = spec.n;
    const ga = rnd(0, Math.PI / 2);
    for (let tries = 0; tries < n * 14 && list.length < n; tries++) {
      const p = smp(); if (!p) continue;
      const [x, z] = p, w = rnd(wr[0], wr[1]), d = rnd(dr[0], dr[1]), r = Math.max(w, d) * .62;
      if (df(x, z) < G.wallOff + r + minGap || isWater(x, z, r) || reserved(x, z, r)) continue;
      reserve(x, z, r);
      const y = hAt(x, z), ry = spec.grid ? ga : ga + fbm(x / 500, z / 500) * 1.4 + (Math.random() < .3 ? rnd(-.2, .2) : 0);
      list.push([x, z, w, d, rnd(spec.h[0], spec.h[1]), ry, y - (y > 0 ? 2 : 0)]);
    }
    blocks(list, styleName, shadows);
  }
  /** street circuits: blocks right behind the barriers */
  if (env.line) {
    const L = env.line, list = [];
    for (let i = 0; i < N; i += 2) {
      for (const sg of [1, -1]) {
        if (L.sides !== 'both') { const [dx, dz] = DIR[L.sides]; if ((nx[i] * sg) * dx + (nz[i] * sg) * dz < .2) continue; }
        if (L.open && (nx[i] * sg) * DIR[L.open][0] + (nz[i] * sg) * DIR[L.open][1] > .35) continue;   // keep the view of the water
        if (Math.random() < L.gap) continue;
        const w = rnd(14, 26), d = rnd(14, 26), h = rnd(L.h[0], L.h[1]);
        const off = sg * (G.wallOffA[i] + 5 + d / 2);
        const x = px[i] + nx[i] * off, z = pz[i] + nz[i] * off;
        if (distTrack(x, z, 60) < G.wallOffA[i] + Math.max(w, d) * .62 || isWater(x, z, 8) || reserved(x, z, Math.max(w, d) * .5)) continue;
        if (G.py[i] > .25 || list.some(b => Math.hypot(b[0] - x, b[1] - z) < (b[2] + w) * .45)) continue;
        list.push([x, z, w, d, h, Math.atan2(G.tx[i], G.tz[i]), hAt(x, z)]);
      }
    }
    list.forEach(b => reserve(b[0], b[1], Math.max(b[2], b[3]) * .5));
    blocks(list, L.style);
  }

  /* --- houses with pitched roofs (villages, suburbs, favelas) --- */
  const prismG = (() => {   // unit gable roof: ridge along z, eaves at y 0, ridge at y 1
    const p = [-.5, 0, -.5, .5, 0, -.5, 0, 1, -.5, .5, 0, .5, -.5, 0, .5, 0, 1, .5,
      -.5, 0, -.5, 0, 1, -.5, 0, 1, .5, -.5, 0, -.5, 0, 1, .5, -.5, 0, .5,
      .5, 0, -.5, .5, 0, .5, 0, 1, .5, .5, 0, -.5, 0, 1, .5, 0, 1, -.5];
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  })();
  const houseTex = tex(64, 64, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = night ? '#ffd27a' : '#3c4550';
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) c.fillRect(6 + k * 20, 10 + r * 28, 10, 12);
    c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, h - 4, w, 4);
  });
  const houseEm = night ? tex(64, 64, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) c.fillRect(6 + k * 20, 10 + r * 28, 10, 12); }) : null;
  const houseLists = {};
  const PLOT = { mexico: 0x8f8a80, brazil: 0x8c8274, japan: 0x8f9186, spain: 0xa89a72, italy: 0x8f9a62, florida: 0x64953f, texas: 0x949a55, uk: 0x5c8f3c, aus: 0x5f933d, dutch: 0x7f9450, quebec: 0x5c8a3e };
  const GARDEN = { aus: 'eucalyptus', uk: 'oak', florida: 'palm', quebec: 'broad', hungary: 'broad', alpine: 'spruce', ardennes: 'broad', dutch: 'broad', texas: 'oak', spain: 'umbrella', italy: 'poplar', japan: 'pine', brazil: 'broad', mexico: 'broad' };
  function houses(spec) {
    const st = HOUSE[spec.style] || HOUSE.uk, list = (houseLists[spec.style] = houseLists[spec.style] || []), a0 = rnd(0, Math.PI / 2), smp = zone(spec.zone);
    const size = () => [rnd(st.w[0], st.w[1]), rnd(st.d[0], st.d[1]), rnd(st.h[0], st.h[1])];
    if (spec.scatter) {   // lone farms
      for (let t = 0, n = 0; t < spec.n * 14 && n < spec.n; t++) {
        const p = smp(); if (!p) continue; const [x, z] = p, [w, d, h] = size(), r = Math.max(w, d) * .6;
        if (df(x, z) < G.wallOff + r + 14 || isWater(x, z, r + 3) || reserved(x, z, r + 1.5)) continue;
        const y = hAt(x, z); if (y > 260) continue; reserve(x, z, r); list.push([x, y, z, w, d, h, rnd(0, 3.1)]); n++;
      }
      return;
    }
    const dense = !st.roof, step = st.w[1] + (dense ? 1 : 4), depth = st.d[1] + (dense ? 2 : 7), P = 2 * depth + 9;   // two rows of houses, back to back, between streets
    const ca = Math.cos(a0), sa = Math.sin(a0), E = zoneReach(spec.zone), nU = Math.ceil(E / step), nV = Math.ceil(E / P), cand = [], centres = [];
    if (!spec.even) for (let k = 0, want = Math.max(2, Math.round(spec.n / 90)); k < want * 20 && centres.length < want; k++) { const c = smp(); if (c && df(c[0], c[1]) > G.wallOff + 40 && !isWater(c[0], c[1], 20)) centres.push(c); }
    const at = (u, v) => [cx + u * ca - v * sa, cz + u * sa + v * ca];
    for (let j = -nV; j <= nV; j++) for (let i = -nU; i <= nU; i++) {
      if (((i % 9) + 9) % 9 === 0) continue;   // a side street every nine plots
      for (const sd of [-1, 1]) {
        const [x, z] = at(i * step, j * P + sd * (4.5 + 2 + st.d[1] / 2));
        if (!inZone(spec.zone, x, z)) continue;
        const [w, d, h] = size(), r = Math.max(w, d) * .6;
        if (df(x, z) < G.wallOff + r + 12 || isWater(x, z, r + 3) || reserved(x, z, r + .5)) continue;
        const y = hAt(x, z); if (y > 260 || Math.random() < .05) continue;
        let sr = fbm(x / 210 + 2, z / 210) + rnd(0, .1);
        if (centres.length) { let m = 1e9; for (const c of centres) m = Math.min(m, Math.hypot(x - c[0], z - c[1])); sr = -m / 200 + sr * .8; }
        cand.push([sr, x, y, z, w, d, h, i, j, sd]);
      }
    }
    cand.sort((a, b) => b[0] - a[0]);
    const take = cand.slice(0, spec.n), done = new Set();
    const road = (u, v, along, L, key) => { if (done.has(key)) return; done.add(key); const [x, z] = at(u, v); if (df(x, z) < G.wallOff + 9 || isWater(x, z, 4) || reserved(x, z, 3)) return;
      slab(x, z, along ? ca : -sa, along ? sa : ca, L, 6.5, ROAD); if (night && Math.random() < .3) lamps.push([x - sa * 4, z + ca * 4]); };
    take.forEach(([, x, y, z, w, d, h, i, j, sd]) => {
      road(i * step, j * P, true, step + .1, `s${i},${j}`);
      const m = ((i % 9) + 9) % 9; if (m === 1 || m === 8) { const c = m === 1 ? i - 1 : i + 1; road(c * step, j * P, true, step + .1, `s${c},${j}`); road(c * step, j * P + sd * P / 4, false, P / 2, `c${c},${j},${sd}`); }
      slab(x, z, ca, sa, step - (dense ? 0 : 1.2), depth - (dense ? 0 : 1.5), PLOT[spec.style] || 0x6a9143, .015);
      if (!dense) { const [dx, dz] = at(i * step + w / 2 + 1, j * P + sd * 6); slab(dx, dz, -sa, ca, 7, 2.4, 0x8d8d8a, .03); }   // driveway
    });
    take.forEach(([, x, y, z, w, d, h, i, j, sd]) => { reserve(x, z, Math.max(w, d) * .6); list.push([x, y, z, w, d, h, -a0 + (sd > 0 ? 0 : Math.PI)]);
      if (Math.random() < (dense ? .07 : .3) && GARDEN[spec.style]) { const [gx, gz] = at(i * step + rnd(-3, 3), j * P + sd * (8 + st.d[1])); if (treeOK(gx, gz, G.wallOff + 6, 1)) addTree(GARDEN[spec.style], gx, gz, rnd(.5, .8)); } });
  }
  function renderHouses() {
    Object.entries(houseLists).forEach(([style, list]) => {
      if (!list.length) return;
      const st = HOUSE[style], n = list.length;
      const bg = new T.BoxGeometry(1, 1, 1); bg.translate(0, .5, 0);
      const walls = new T.InstancedMesh(bg, new T.MeshStandardMaterial({ map: houseTex, roughness: .85, emissive: night ? 0xffd27a : 0, emissiveMap: night ? houseEm : null, emissiveIntensity: night ? 1 : 0 }), n);
      const roofs = st.roof ? new T.InstancedMesh(prismG, std(0xffffff, { roughness: .85, flatShading: true }), n) : null;
      const col = new T.Color();
      list.forEach(([x, y, z, w, d, h, ry], k) => {
        q.setFromAxisAngle(up, ry);
        m4.compose(v3.set(x, y - 1.5, z), q, s3.set(w, h + 1.5, d)); walls.setMatrixAt(k, m4);
        walls.setColorAt(k, col.setHex(pick(st.walls)));
        if (roofs) { m4.compose(v3.set(x, y + h, z), q, s3.set(w * 1.1, Math.min(w, d) * st.roof, d * 1.06)); roofs.setMatrixAt(k, m4); roofs.setColorAt(k, col.setHex(pick(st.roofs)).offsetHSL(0, 0, rnd(-.04, .04))); }
      });
      walls.castShadow = n < 600; walls.receiveShadow = true; sc.add(walls);
      if (roofs) { roofs.castShadow = n < 600; sc.add(roofs); }
    });
  }

  /* --- car parks --- */
  const lotTex = tex(256, 256, (c, w, h) => {   // one tile = 26 m: two double rows of 2.6 m bays
    c.fillStyle = '#4a4c52'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { c.fillStyle = Math.random() < .5 ? '#44464b' : '#505257'; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    c.strokeStyle = 'rgba(235,235,235,.8)'; c.lineWidth = 2;
    const u = w / 26;
    [[0, 10], [16, 26]].forEach(([a, b]) => { for (let k = 0; k <= 10; k++) { c.beginPath(); c.moveTo(k * 2.6 * u, a * u); c.lineTo(k * 2.6 * u, b * u); c.stroke(); } c.beginPath(); c.moveTo(0, (a + 5) * u); c.lineTo(w, (a + 5) * u); c.stroke(); });
  });
  const carList = [];
  function lot(spec) {
    const p = where(spec.at), ang = p.h != null ? p.h : (spec.rot || 0), w = spec.w, d = spec.d, r = Math.hypot(w, d) / 2;
    // shrink until it fits clear of the track and water
    let k = 1;
    const fits = s => { for (const [a, b] of [[0, 0], [.5, .5], [-.5, .5], [.5, -.5], [-.5, -.5], [0, .5], [0, -.5], [.5, 0], [-.5, 0]]) {
      const lx = a * w * s, lz = b * d * s, x = p.x + lx * Math.cos(ang) + lz * Math.sin(ang), z = p.z - lx * Math.sin(ang) + lz * Math.cos(ang);
      if (distTrack(x, z, G.wallOff + 12) < G.wallOff + 8 || isWater(x, z, 4)) return false; } return !reserved(p.x, p.z, r * s * .7); };
    while (k > .45 && !fits(k)) k -= .1;
    if (k <= .45) return;
    const W = w * k, D = d * k;
    const t = lotTex.clone(); t.needsUpdate = true; t.repeat.set(W / 26, D / 26);
    const m = new T.Mesh(new T.BoxGeometry(W, .06, D), new T.MeshStandardMaterial({ map: t, roughness: .95 }));
    m.position.set(p.x, .0, p.z); m.rotation.y = ang; m.receiveShadow = true; sc.add(m);
    reserve(p.x, p.z, Math.max(W, D) * .55);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let vz = -D / 2; vz < D / 2 - 26; vz += 26) for (const row of [2.5, 7.5, 18.5, 23.5]) for (let ux = -W / 2 + 1.3; ux < W / 2; ux += 2.6) {
      if (Math.random() > (spec.full || .72)) continue;
      const lz = vz + row, x = p.x + ux * ca + lz * sa, z = p.z - ux * sa + lz * ca;
      carList.push([x, z, ang]);
    }
  }
  function renderCars() {
    if (!carList.length) return;
    const body = new T.BoxGeometry(1.8, 1.0, 4.4); body.translate(0, .75, 0);
    const cabin = new T.BoxGeometry(1.6, .55, 2.2); cabin.translate(0, 1.5, -.2);
    const cols = [0xf2f2f2, 0x1a1a1e, 0x8a8f96, 0xb8bcc2, 0x7a1418, 0x1d3a6b, 0x2c2f35, 0xd8d2c4, 0x37524a];
    const bm = new T.InstancedMesh(body, std(0xffffff, { roughness: .35, metalness: .4 }), carList.length);
    const cm = new T.InstancedMesh(cabin, std(0x1b2228, { roughness: .1, metalness: .7 }), carList.length);
    const col = new T.Color();
    carList.forEach(([x, z, a], k) => { q.setFromAxisAngle(up, a); m4.compose(v3.set(x, 0, z), q, s3.set(1, 1, 1)); bm.setMatrixAt(k, m4); cm.setMatrixAt(k, m4); bm.setColorAt(k, col.setHex(pick(cols))); });
    sc.add(bm, cm);
  }

  /* --- sports pitches --- */
  function sports(spec) {
    const smp = zone(spec.zone), pitchTex = tex(256, 160, (c, w, h) => {
      c.fillStyle = '#4f8a36'; c.fillRect(0, 0, w, h);
      for (let k = 0; k < 10; k++) { c.fillStyle = k % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.04)'; c.fillRect(k * w / 10, 0, w / 10, h); }
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2; c.strokeRect(8, 8, w - 16, h - 16);
      c.beginPath(); c.moveTo(w / 2, 8); c.lineTo(w / 2, h - 8); c.stroke(); c.beginPath(); c.arc(w / 2, h / 2, 18, 0, 7); c.stroke();
      c.strokeRect(8, h / 2 - 30, 30, 60); c.strokeRect(w - 38, h / 2 - 30, 30, 60);
    });
    const mat = new T.MeshStandardMaterial({ map: pitchTex, roughness: 1 });
    let n = 0;
    for (let tries = 0; tries < 400 && n < spec.n; tries++) {
      const p = smp(); if (!p) continue;
      const [x, z] = p; if (df(x, z) < G.wallOff + 60 || isWater(x, z, 60) || reserved(x, z, 58) || hAt(x, z) > .5) continue;
      reserve(x, z, 55);
      const m = new T.Mesh(new T.BoxGeometry(100, .06, 64), mat); m.position.set(x, -.02, z); m.rotation.y = rnd(0, Math.PI); m.receiveShadow = true; sc.add(m);
      n++;
    }
  }

  /* --- farmland parcels with hedgerows --- */
  function fields(F) {
    const pal = FIELD_PAL[F.palette] || FIELD_PAL.uk, [cw, cd] = F.cell || [80, 60], ang = rnd(0, Math.PI / 2), ca = Math.cos(ang), sa = Math.sin(ang);
    const [a, b] = (F.zone && F.zone.ring) || [40, 1400];
    const ext = R + b + 100, list = [], hedges = [];
    for (let u = -ext; u < ext; u += cw) for (let v = -ext; v < ext; v += cd) {
      const w = cw * rnd(.82, 1), d = cd * rnd(.82, 1);
      const x = cx + (u + cw / 2) * ca - (v + cd / 2) * sa, z = cz + (u + cw / 2) * sa + (v + cd / 2) * ca;
      const dd = df(x, z); if (dd < a || dd > a + (b - a) * (.45 + .55 * fbm(x / 260 + 3, z / 260))) continue;
      if (F.zone && !F.zone.ring && !inZone(F.zone, x, z)) continue;
      let ok = true;
      for (const [s, t] of [[.5, .5], [-.5, .5], [.5, -.5], [-.5, -.5]]) {
        const X = x + s * w * ca - t * d * sa, Z = z + s * w * sa + t * d * ca;
        if (df(X, Z) < G.wallOff + 10 || isWater(X, Z, 4) || hAt(X, Z) > 2 + 16 * fbm(x / 130, z / 130)) { ok = false; break; }
      }
      if (!ok || reserved(x, z, Math.min(w, d) * .45)) continue;
      reserve(x, z, Math.min(w, d) * .42);
      list.push([x, z, w, d]);
      if (F.hedge !== false) {
        if (Math.random() < .85) hedges.push([x + (w / 2 + 2) * ca, z + (w / 2 + 2) * sa, 2, d + 4]);
        if (Math.random() < .85) hedges.push([x - (d / 2 + 2) * -sa, z - (d / 2 + 2) * ca, w + 4, 2]);
      }
    }
    if (!list.length) return;
    const stripes = tex(128, 128, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.09)'; for (let k = 0; k < 16; k++) c.fillRect(k * 8, 0, 3, h); });
    const pos = [], uv = [], cl = [], nr = [], c = new T.Color();
    list.forEach(([x, z, w, d]) => {   // each parcel is a small sheet that follows the ground
      c.set(pick(pal)).offsetHSL(0, 0, rnd(-.03, .03));
      const nU = rough ? Math.ceil(w / 9) : 1, nV = rough ? Math.ceil(d / 9) : 1;
      const P = (i, j) => { const s = (i / nU - .5) * w, t = (j / nV - .5) * d, X = x + s * ca - t * sa, Z = z + s * sa + t * ca; return [X, hAt(X, Z) + (rough ? .18 : .035), Z]; };
      for (let i = 0; i < nU; i++) for (let j = 0; j < nV; j++) {
        pos.push(...P(i, j), ...P(i, j + 1), ...P(i + 1, j), ...P(i + 1, j), ...P(i, j + 1), ...P(i + 1, j + 1));
        for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { uv.push((i + a) / nU, (j + b) / nV); cl.push(c.r, c.g, c.b); nr.push(0, 1, 0); }
      }
    });
    const fg = new T.BufferGeometry(); [['position', pos, 3], ['uv', uv, 2], ['color', cl, 3], ['normal', nr, 3]].forEach(([k, a, n]) => fg.setAttribute(k, new T.Float32BufferAttribute(a, n)));
    const pm = new T.Mesh(fg, new T.MeshStandardMaterial({ map: stripes, vertexColors: true, roughness: 1, color: nightTint, side: T.DoubleSide })); pm.receiveShadow = true; sc.add(pm);
    if (hedges.length) {
      const H = [];   // on slopes a hedge is planted in short steps
      hedges.forEach(([x, z, w, d]) => { const L = Math.max(w, d), n = rough ? Math.ceil(L / 7) : 1; for (let k = 0; k < n; k++) { const t = ((k + .5) / n - .5) * L, ox = w > d ? t : 0, oz = w > d ? 0 : t, X = x + ox * ca - oz * sa, Z = z + ox * sa + oz * ca; if (df(X, Z) < G.wallOff + 8 || isWater(X, Z, 2)) continue; H.push([X, Z, w > d ? L / n + .4 : w, w > d ? d : L / n + .4]); } });
      const hm = new T.InstancedMesh(new T.BoxGeometry(1, 3, 1), std(0x3d6230, { roughness: 1, flatShading: true }), H.length);
      H.forEach(([x, z, w, d], k) => { q.setFromAxisAngle(up, -ang); m4.compose(v3.set(x, hAt(x, z) + .9, z), q, s3.set(w, 1, d)); hm.setMatrixAt(k, m4); });
      hm.castShadow = true; sc.add(hm);
      if (F.hedgeTrees) hedges.forEach(([x, z, w, d]) => { if (Math.random() < .35) { const t = rnd(-.45, .45), L = Math.max(w, d); const ox = w > d ? t * L : 0, oz = w > d ? 0 : t * L; const X = x + ox * ca - oz * sa, Z = z + ox * sa + oz * ca; if (treeOK(X, Z, G.wallOff + 8, 0) || df(X, Z) > G.wallOff + 12) addTree(F.hedgeTrees, X, Z); } });
    }
  }

  /* =================== TREES (collected, then instanced per kind) =================== */
  const TREE = {
    pine:       { leaf: () => new T.ConeGeometry(3.2, 10, 7), col: 0x1f4219, trunkH: 4, leafY: 8, k: [.7, 1.6] },
    spruce:     { leaf: () => { const a = new T.ConeGeometry(4, 11, 7); a.translate(0, -2, 0); const b = new T.ConeGeometry(2.8, 8, 7); b.translate(0, 4.5, 0); return mergeG([a, b]); }, col: 0x1f4a1d, trunkH: 3, leafY: 8, k: [.9, 1.8] },
    broad:      { leaf: () => new T.IcosahedronGeometry(4, 0), col: 0x335e24, trunkH: 4, leafY: 6.5, k: [.7, 1.4] },
    oak:        { leaf: () => { const g = new T.IcosahedronGeometry(5, 1); g.scale(1, .8, 1); return g; }, col: 0x2f5a22, trunkH: 4, leafY: 7, k: [.8, 1.5] },
    eucalyptus: { leaf: () => new T.IcosahedronGeometry(4.2, 0), col: 0x5d7a45, trunkH: 6, leafY: 8.5, k: [.8, 1.5] },
    umbrella:   { leaf: () => { const g = new T.SphereGeometry(4.5, 8, 5); g.scale(1, .45, 1); return g; }, col: 0x3f5f2a, trunkH: 6, leafY: 7.5, k: [.7, 1.3] },
    poplar:     { leaf: () => { const g = new T.SphereGeometry(2.2, 7, 6); g.scale(1, 3.2, 1); return g; }, col: 0x3c6a2c, trunkH: 3, leafY: 8, k: [.8, 1.3] },
    shrub:      { leaf: () => { const g = new T.IcosahedronGeometry(1.4, 0); g.scale(1, .6, 1); return g; }, col: 0x7d7a4a, trunkH: .01, leafY: .5, k: [.6, 1.5] },
    marram:     { leaf: () => { const g = new T.ConeGeometry(1.2, 1.4, 5); return g; }, col: 0x9aa36a, trunkH: .01, leafY: .6, k: [.6, 1.4] },
    palm:       { leaf: null, col: 0x4f7a2a, trunkH: 9, leafY: 9, k: [.8, 1.3] },
  };
  function mergeG(list) {
    let n = 0; list.forEach(g => { if (g.index) g = g.toNonIndexed(); n += g.attributes.position.count; });
    const pos = new Float32Array(n * 3); let o = 0;
    list.forEach(g => { const ng = g.index ? g.toNonIndexed() : g; pos.set(ng.attributes.position.array, o * 3); o += ng.attributes.position.count; });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  }
  const treeBuckets = {};
  const addTree = (kind, x, z, k) => { (treeBuckets[kind] = treeBuckets[kind] || []).push([x, hAt(x, z), z, k || rnd(TREE[kind].k[0], TREE[kind].k[1])]); };
  const treeOK = (x, z, minD, r = 2.5) => df(x, z) > minD && !isWater(x, z, 3) && !reserved(x, z, r);
  function renderTrees() {
    Object.entries(treeBuckets).forEach(([kind, list]) => {
      const sh = TREE[kind] || TREE.broad, count = list.length; if (!count) return;
      const trunkG = new T.CylinderGeometry(kind === 'palm' ? .22 : .25, kind === 'palm' ? .32 : .42, sh.trunkH, 6); trunkG.translate(0, sh.trunkH / 2, 0);
      let leafG;
      if (kind === 'palm') {
        const fr = []; for (let f = 0; f < 7; f++) { const g = new T.BoxGeometry(5, .08, 1); g.translate(2.5, 0, 0); g.rotateZ(-.35); g.rotateY(f / 7 * Math.PI * 2); fr.push(g); }
        leafG = mergeG(fr);
      } else leafG = sh.leaf();
      const farG = kind === 'spruce' ? new T.ConeGeometry(4, 15, 5) : kind === 'oak' ? (() => { const g = new T.IcosahedronGeometry(5, 0); g.scale(1, .8, 1); return g; })() : leafG;
      const near = [], far = []; list.forEach(t => (df(t[0], t[2]) < 170 ? near : far).push(t));
      const trunkM = std(kind === 'palm' ? 0x8a6d4a : 0x5a3d22, { roughness: 1 }), col = new T.Color(), H = {}, base = new T.Color(sh.col); base.getHSL(H);
      const leafM = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, side: T.DoubleSide, emissive: base.clone().offsetHSL(0, 0, .04), emissiveIntensity: night ? .1 : .38 });   // light through the leaves: no black sides
      [[near, leafG, true], [far, farG, false]].forEach(([L, geo, cast]) => {
        if (!L.length) return;
        const trunks = new T.InstancedMesh(trunkG, trunkM, L.length), leaves = new T.InstancedMesh(geo, leafM, L.length);
        L.forEach(([x, y, z, k], n) => {
          q.setFromAxisAngle(up, rnd(0, 6.28));
          m4.compose(v3.set(x, y - .3, z), q, s3.set(k, k, k)); trunks.setMatrixAt(n, m4);
          const f = rnd(.88, 1.14); m4.compose(v3.set(x, y - .3 + sh.leafY * k, z), q, s3.set(k, k * f, k)); leaves.setMatrixAt(n, m4);
          leaves.setColorAt(n, col.setHex(sh.col).offsetHSL(rnd(-.025, .025), 0, rnd(-.01, .09)));
        });
        leaves.castShadow = cast; trunks.castShadow = cast && kind === 'palm'; leaves.receiveShadow = false;
        if (sh.trunkH > .1 && cast) sc.add(trunks);
        else if (sh.trunkH > 3.5) sc.add(trunks);
        sc.add(leaves);
      });
    });
  }
  function forest(F) {
    const smp = zone(F.zone), [hb0, hb1] = F.band || [-1, 1e9];
    let clumpC = null, n = 0;
    for (let tries = 0; tries < F.n * 16 && n < F.n; tries++) {
      let p;
      if (F.clumps && clumpC && Math.random() < .75) p = [clumpC[0] + rnd(-28, 28), clumpC[1] + rnd(-28, 28)];
      else { p = smp(); if (p && F.clumps) clumpC = p; }
      if (!p) continue;
      const [x, z] = p;
      if (F.cover != null && fbm(x / 160, z / 160) < 1 - F.cover) continue;
      if (env.clearings && fbm(x / 120 + 7, z / 120) > .68) continue;
      if (!treeOK(x, z, G.wallOff + 9)) continue;
      if (F.zone && F.zone.ring) { const [a, b] = F.zone.ring, t = (df(x, z) - a) / (b - a); if (t > .5 && Math.random() < (t - .5) * 1.8 * (.4 + 1.2 * fbm(x / 110, z / 110))) continue; }
      const y = hAt(x, z); if (y < hb0 || y > hb1) continue;
      if (F.onHills === false && y > 1) continue;
      addTree(F.kind, x, z); n++;
    }
  }

  /** woods: patches of dense forest with a dark floor, broken by clearings (noise mask) */
  function woods(W) {
    const [a, b] = W.ring, cover = W.cover == null ? .6 : W.cover, sc0 = W.scale || 220;
    const mask = (x, z) => fbm(x / sc0 + 17, z / sc0 - 5) - (1 - cover) * .9 - .05;   // > 0 = wooded
    const lim = (x, z) => a + (b - a) * (.42 + .75 * fbm(x / 190 + 31, z / 190));     // ragged outer edge
    const floorF = (x, z) => { const d = df(x, z); return Math.min(mask(x, z) * 160, d - Math.max(a, G.wallOff + 6), lim(x, z) - d); };
    const box = [minX - b, minZ - b, maxX + b, maxZ + b], floorB = bake(floorF, box, 10), g = isoGeo(floorB, box, 10, rough ? .13 : .02, 0);
    if (g) {   // the forest floor fades into the grass instead of ending in a line
      const p = g.attributes.position, c = new T.Color(W.floor || 0x3c5c2c), rgba = new Float32Array(p.count * 4);
      for (let i = 0; i < p.count; i++) rgba.set([c.r, c.g, c.b, .85 * smooth(clamp(floorB(p.getX(i), p.getZ(i)) / 26, 0, 1))], i * 4);
      if (layers.length) for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + hAt(p.getX(i), p.getZ(i)));
      g.setAttribute('color', new T.BufferAttribute(rgba, 4));
      const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, color: nightTint })); m.receiveShadow = true; m.renderOrder = -1; sc.add(m);
    }
    let n = 0;
    for (let tries = 0; tries < W.n * 14 && n < W.n; tries++) {
      const x = rnd(box[0], box[2]), z = rnd(box[1], box[3]), v = floorB(x, z);
      if (v < 0 || (v < 24 && Math.random() > v / 24 + .12) || !treeOK(x, z, G.wallOff + 8)) continue;
      addTree(pick(W.kinds || [W.kind]), x, z); n++;
    }
  }

  /* =================== LANDMARKS =================== */
  const faceTrack = (g, p) => { g.rotation.y = Math.atan2(cx - p.x, cz - p.z); };
  const LM = {
    ferrisWheel(p, o = {}) {
      const g = new T.Group(), Rw = o.r || 32, wheel = new T.Group();
      const steel = std(0xf2f2f2, { metalness: .5, roughness: .4 });
      wheel.add(new T.Mesh(new T.TorusGeometry(Rw, Rw * .022, 6, 64), steel));
      wheel.add(new T.Mesh(new T.TorusGeometry(Rw * .92, Rw * .011, 6, 64), steel));
      for (let k = 0; k < 16; k++) { const sp = new T.Mesh(new T.BoxGeometry(.3, Rw * 2, .3), steel); sp.rotation.z = k / 16 * Math.PI; wheel.add(sp); }
      const cabs = []; const cabM = night ? glow(0xffc46b, 1.2) : std(o.cab || 0xe33a3a);
      const nc = Rw > 40 ? 28 : 24, cs = Rw > 40 ? 4.5 : 2.8;
      for (let k = 0; k < nc; k++) { const a = k / nc * Math.PI * 2, c = new T.Mesh(Rw > 40 ? new T.CapsuleGeometry(cs * .45, cs, 4, 8) : new T.BoxGeometry(cs, cs * 1.1, cs), cabM); if (Rw > 40) c.rotation.z = Math.PI / 2; c.position.set(Math.cos(a) * Rw, Math.sin(a) * Rw, 0); wheel.add(c); cabs.push(c); }
      if (night) wheel.add(new T.Mesh(new T.TorusGeometry(Rw + .6, .25, 4, 64), glow(0x9fd8ff, 2)));
      wheel.position.y = Rw + 6; g.add(wheel);
      [-1, 1].forEach(s => { const leg = new T.Mesh(new T.BoxGeometry(1.2, Rw + 8, 1.2), steel); leg.position.set(s * Rw * .28, (Rw + 8) / 2, 0); leg.rotation.z = s * .26; g.add(leg); });
      if (Rw > 40) { const base = new T.Mesh(new T.BoxGeometry(Rw * 1.6, 9, 26), std(0xd8dcdf, { metalness: .3 })); base.position.y = 4.5; g.add(base); }
      g.position.set(p.x, hAt(p.x, p.z), p.z); faceTrack(g, p); sc.add(g); reserve(p.x, p.z, Rw * .7);
      ticks.push(dt => { wheel.rotation.z += dt * (Rw > 40 ? .02 : .05); cabs.forEach(c => c.rotation.z = (Rw > 40 ? Math.PI / 2 : 0) - wheel.rotation.z); });
    },
    /* Suzuka: amusement park beside the paddock — Ferris wheel, a coaster, rides */
    amusement(p0) {   // the whole park sits behind the barriers
      const c0 = clearSpot(p0, 98); if (!c0) return;
      const p = { x: c0.x - 24, z: c0.z - 5 };
      LM.ferrisWheel({ x: p.x - 28, z: p.z }, { r: 30 });
      const g = new T.Group(), pts = [];
      for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2, r = 55 + Math.sin(a * 3) * 14; pts.push(new T.Vector3(Math.cos(a) * r, 6 + Math.abs(Math.sin(a * 2.5)) * 22 + (k === 3 ? 12 : 0), Math.sin(a) * r * .6)); }
      const curve = new T.CatmullRomCurve3(pts, true);
      g.add(new T.Mesh(new T.TubeGeometry(curve, 220, .9, 6, true), std(0xd8262e, { metalness: .4 })));
      const sup = []; for (let k = 0; k < 60; k++) { const c = curve.getPointAt(k / 60); sup.push(c); }
      const sm = new T.InstancedMesh(new T.CylinderGeometry(.3, .3, 1, 5), std(0xf2f2f2), sup.length);
      sup.forEach((c, k) => { m4.compose(v3.set(c.x, c.y / 2, c.z), q.identity(), s3.set(1, c.y, 1)); sm.setMatrixAt(k, m4); }); g.add(sm);
      [[-30, 30, 0x2f7de1], [30, 34, 0xf5c518], [0, 50, 0x3bb273]].forEach(([ox, oz, c]) => { const r = new T.Mesh(new T.CylinderGeometry(9, 9, 3, 16), std(c)); r.position.set(ox, 3, oz); g.add(r); const t = new T.Mesh(new T.ConeGeometry(10, 6, 16), std(0xffffff)); t.position.set(ox, 8, oz); g.add(t); });
      g.position.set(p.x + 40, 0, p.z + 10); g.rotation.y = .4; sc.add(g); reserve(c0.x, c0.z, 98);
    },
    giantSphere(p) {
      const Sz = 512, c = document.createElement('canvas'); c.width = Sz; c.height = Sz / 2; const x = c.getContext('2d');
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
      const mat = new T.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.6, roughness: .5 });
      const sph = new T.Mesh(new T.SphereGeometry(55, 48, 32), mat); sph.position.set(p.x, 50, p.z); sc.add(sph); reserve(p.x, p.z, 60);
      let time = 0, acc = 0;
      const paint = () => {
        const hue = (time * 25) % 360;
        const g = x.createLinearGradient(0, 0, Sz, Sz / 2);
        g.addColorStop(0, `hsl(${hue},90%,55%)`); g.addColorStop(.5, `hsl(${(hue + 120) % 360},90%,50%)`); g.addColorStop(1, `hsl(${(hue + 240) % 360},90%,55%)`);
        x.fillStyle = g; x.fillRect(0, 0, Sz, Sz / 2);
        x.fillStyle = 'rgba(255,255,255,.85)';
        for (let k = 0; k < 7; k++) { const yy = (k * 40 + time * 30) % (Sz / 2); x.fillRect(0, yy, Sz, 4); }
        t.needsUpdate = true;
      };
      paint();
      ticks.push(dt => { time += dt; acc += dt; if (acc > .1) { acc = 0; paint(); } });
    },
    bayTowers(p) {   // Marina Bay Sands: three slim towers joined by a long sky deck
      const g = new T.Group(), st = STYLES.mbs, tm = litMat(st, { roughness: .3, metalness: .3, emissiveIntensity: 1.5 });
      [-38, 0, 38].forEach(o => { const t = new T.Mesh(towerBox(18, 190, 26, st), tm); t.position.set(o, 95, 0); t.castShadow = true; g.add(t); });
      const deck = new T.Mesh(new T.BoxGeometry(150, 6, 34), std(0xdfe3e6, { metalness: .4 })); deck.position.set(14, 194, 0); g.add(deck);
      if (night) { const rim = new T.Mesh(new T.BoxGeometry(151, .8, 35), glow(0xb0e6ff, 2.5)); rim.position.set(14, 191, 0); g.add(rim); }
      const podium = new T.Mesh(new T.BoxGeometry(150, 14, 60), std(0xcfd6dc, { metalness: .3 })); podium.position.set(0, 7, 40); g.add(podium);
      [[-30, 90], [30, 90]].forEach(([ox, oz]) => { const lotus = new T.Mesh(new T.SphereGeometry(14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xf2f2f0)); lotus.position.set(ox, 0, oz); g.add(lotus); });
      g.position.set(p.x, 0, p.z); faceTrack(g, p); sc.add(g); reserve(p.x, p.z, 90);
    },
    /* Gardens by the Bay: grove of supertrees and two glass conservatories */
    supertrees(p) {
      const prof = []; for (let k = 0; k <= 12; k++) { const t = k / 12; prof.push(new T.Vector2(1.2 + Math.pow(t, 4) * 11, t * 38)); }
      const lg = new T.LatheGeometry(prof, 12);
      const tm = new T.MeshStandardMaterial({ color: 0x6a3f74, roughness: .8, emissive: night ? 0x9a3fd0 : 0, emissiveIntensity: night ? .9 : 0, side: T.DoubleSide, wireframe: false });
      const cap = new T.MeshStandardMaterial({ color: 0x8e5aa0, emissive: night ? 0xff6ad5 : 0, emissiveIntensity: night ? 1.5 : 0 });
      for (let k = 0; k < 14; k++) {
        const a = rnd(0, 6.28), r = rnd(0, 55), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, s = rnd(.7, 1.25);
        const t = new T.Mesh(lg, tm); t.position.set(x, 0, z); t.scale.set(s, s, s); sc.add(t);
        const ring = new T.Mesh(new T.TorusGeometry(12.2, .5, 4, 24), cap); ring.rotation.x = Math.PI / 2; ring.position.set(x, 38 * s, z); ring.scale.setScalar(s); sc.add(ring);
      }
      const gl = new T.MeshStandardMaterial({ color: 0xbfd8e6, roughness: .05, metalness: .6, envMap: envTex, transparent: true, opacity: .8 });
      [[95, 20, 1], [90, -60, .85]].forEach(([ox, oz, s]) => { const d = new T.Mesh(new T.SphereGeometry(40, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), gl); d.scale.set(1.5 * s, .6 * s, 1 * s); d.position.set(p.x + ox, 0, p.z + oz); sc.add(d); });
      reserve(p.x + 40, p.z, 140);
    },
    /* Esplanade: the two spiky "durian" domes on the bay */
    esplanade(p) {
      const g = new T.Group(), dm = std(0xa8a49a, { metalness: .5, roughness: .4, flatShading: true });
      [[0, 0], [52, 18]].forEach(([ox, oz]) => {
        const d = new T.Mesh(new T.SphereGeometry(22, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), dm); d.scale.set(1.25, .8, 1); d.position.set(ox, 0, oz); g.add(d);
        const spikes = new T.InstancedMesh(new T.ConeGeometry(1.2, 3.5, 4), dm, 90);
        for (let k = 0; k < 90; k++) { const th = rnd(0, 6.28), ph = rnd(.1, 1.45); const nv = new T.Vector3(Math.cos(th) * Math.sin(ph) * 1.25, Math.cos(ph) * .8, Math.sin(th) * Math.sin(ph)).normalize(); q.setFromUnitVectors(up, nv); m4.compose(v3.set(ox + Math.cos(th) * Math.sin(ph) * 27.5, Math.cos(ph) * 17.6, oz + Math.sin(th) * Math.sin(ph) * 22), q, s3.set(1, 1, 1)); spikes.setMatrixAt(k, m4); }
        g.add(spikes);
      });
      g.position.set(p.x, 0, p.z); faceTrack(g, p); sc.add(g); reserve(p.x + 26, p.z + 9, 55);
    },
    flameTowers(p) {
      const prof = []; for (let k = 0; k <= 20; k++) { const t = k / 20; prof.push(new T.Vector2(16 * Math.sin(Math.PI * Math.pow(t, .6)) * (1 - t * .8) + .5, t * 170)); }
      const lg = new T.LatheGeometry(prof, 24);
      const fm = night ? new T.MeshStandardMaterial({ color: 0x331100, emissive: 0xff5a1a, emissiveIntensity: 1.8 }) : new T.MeshStandardMaterial({ color: 0x5c7590, metalness: .7, roughness: .15, envMap: envTex });
      [[0, 0, 1], [-46, 30, .82], [46, 30, .9]].forEach(([ox, oz, k]) => { const x = p.x + ox, z = p.z + oz; const t = new T.Mesh(lg, fm); t.scale.set(k, k, k); t.position.set(x, hAt(x, z) - 2, z); t.castShadow = true; sc.add(t); reserve(x, z, 20); });
    },
    biosphere(p) {
      const y = hAt(p.x, p.z);
      const s = new T.Mesh(new T.IcosahedronGeometry(38, 3), new T.MeshStandardMaterial({ color: 0xd8dde2, wireframe: true, metalness: .6, roughness: .4 }));
      s.position.set(p.x, y + 28, p.z); sc.add(s);
      const core = new T.Mesh(new T.SphereGeometry(30, 20, 14), new T.MeshStandardMaterial({ color: 0x8fb4c8, transparent: true, opacity: .35, roughness: .1 })); core.position.copy(s.position); sc.add(core);
      reserve(p.x, p.z, 42);
    },
    obsTower(p) {   // COTA: a veil of red tubes sweeping off the tower and down over the amphitheatre stage
      const g = new T.Group(), red = std(0xc8102e, { roughness: .4 }), steel = std(0xdedede, { metalness: .5 }), white = std(0xf2f2f2, { side: T.DoubleSide });
      const col = new T.Mesh(new T.CylinderGeometry(2.2, 3, 76, 12), steel); col.position.y = 38; g.add(col);
      const deck = new T.Mesh(new T.CylinderGeometry(9, 7, 6, 20), std(0x223040, { metalness: .6, roughness: .2 })); deck.position.y = 70; g.add(deck);
      const cap = new T.Mesh(new T.CylinderGeometry(9.6, 9.6, .8, 20), steel); cap.position.y = 73.5; g.add(cap);
      for (let k = 0; k < 18; k++) {
        const a = (k / 17 - .5) * 2.3, c = Math.cos(a), s = Math.sin(a), far = 44 + 10 * c;
        const pts = [[c * 5, 77, s * 5], [c * 9.6, 68, s * 9.6], [c * 10.5, 42, s * 10.5], [c * 16, 22, s * 16], [c * 30, 15, s * 30], [c * far, 12, s * far]].map(v => new T.Vector3(...v));
        g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 26, .32, 5), red));
        if (k % 4 === 1 || k === 0 || k === 17) { const p2 = new T.Mesh(new T.CylinderGeometry(.35, .45, 12, 6), steel); p2.position.set(c * far, 6, s * far); g.add(p2); }
      }
      // the stage roof hangs from the tubes, on its own columns
      const rf = new T.Mesh(new T.RingGeometry(20, 50, 24, 1, -1.15, 2.3), white); rf.rotation.x = -Math.PI / 2; rf.position.y = 11.6; g.add(rf);
      const stage = new T.Mesh(new T.BoxGeometry(14, 2, 30), std(0x3a3c42)); stage.position.set(24, 1, 0); g.add(stage);
      const lawn = new T.Mesh(new T.RingGeometry(34, 74, 32, 1, -1.0, 2), std(0x6d9a44, { side: T.DoubleSide })); lawn.rotation.x = -Math.PI / 2; lawn.position.y = .1; g.add(lawn);
      const s = clearSpot(p, 40) || p; g.position.set(s.x, 0, s.z); g.traverse(o => o.castShadow = true); lawn.castShadow = false; lawn.receiveShadow = true;
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; let free = true; for (const [r, w] of [[36, 8], [58, 16]]) if (distTrack(s.x + Math.cos(a) * r, s.z - Math.sin(a) * r, w + G.wallOff + 20) < w + G.wallOff + 14) free = false; if (free) { g.rotation.y = a; break; } }
      if (distTrack(s.x + Math.cos(g.rotation.y) * 60, s.z - Math.sin(g.rotation.y) * 60, 60) < G.wallOff + 24) g.remove(lawn);
      sc.add(g); reserve(s.x + Math.cos(g.rotation.y) * 26, s.z - Math.sin(g.rotation.y) * 26, 42);
    },
    pearlTower(p) {
      const g = new T.Group(), pink = std(0xd84b8a, { metalness: .5, roughness: .25, envMap: envTex }), steel = std(0xd9d9d9, { metalness: .5 });
      [0, 1, 2].forEach(k => { const a = k / 3 * Math.PI * 2, l = new T.Mesh(new T.CylinderGeometry(2.4, 2.4, 110, 8), steel); l.position.set(Math.cos(a) * 9, 55, Math.sin(a) * 9); g.add(l); });
      const core = new T.Mesh(new T.CylinderGeometry(3, 3.6, 300, 10), steel); core.position.y = 150; g.add(core);
      [[24, 100], [15, 250]].forEach(([r, y]) => { const b = new T.Mesh(new T.SphereGeometry(r, 24, 16), pink); b.position.y = y; g.add(b); });
      g.position.set(p.x, 0, p.z); sc.add(g);
    },
    fourTowers(p) {   // Madrid's Cuatro Torres, on the horizon
      const st = STYLES.glass, tm = litMat(st, { roughness: .25, metalness: .4, envMap: envTex });
      [[0, 0, 250], [70, 20, 236], [140, 0, 248], [210, 25, 224]].forEach(([ox, oz, h]) => { const t = new T.Mesh(towerBox(34, h, 34, st), tm); t.position.set(p.x + ox - 105, h / 2, p.z + oz); sc.add(t); });
    },
    desertTower(p) {   // Sakhir tower beside the paddock
      const g = new T.Group(), sand = std(0xd8c7a3), glass = std(0x1d2a33, { metalness: .7, roughness: .15 });
      const col = new T.Mesh(new T.CylinderGeometry(4, 6, 60, 12), sand); col.position.y = 30; g.add(col);
      const top = new T.Mesh(new T.CylinderGeometry(16, 10, 10, 16), glass); top.position.y = 64; g.add(top);
      const cap = new T.Mesh(new T.CylinderGeometry(17, 17, 2, 16), night ? glow(0xffd28a, 1.2) : sand); cap.position.y = 70; g.add(cap);
      [0, 1, 2, 3].forEach(k => { const b = new T.Mesh(new T.BoxGeometry(30, 10 + k * 2, 22), sand); b.position.set(-40 - k * 34, 5 + k, 0); g.add(b); });   // low paddock buildings
      g.position.set(p.x, 0, p.z); if (p.h != null) g.rotation.y = p.h + Math.PI / 2; g.traverse(o => o.castShadow = true); sc.add(g); reserve(p.x, p.z, 30);
    },
    stadium(p, o = {}) {   // Hard Rock Stadium: the biggest bowl that fits inside the lap, always at the same angle
      let O = 0, bx = p.x, bz = p.z, ba = 0; const AR = 1.22;
      for (let x = minX; x <= maxX; x += 14) for (let z = minZ; z <= maxZ; z += 14) {
        if (!inside(x, z) || df(x, z) < 50) continue;
        for (let k = 0; k < 6; k++) {
          const a = k / 6 * Math.PI, c = Math.cos(a), s = Math.sin(a); let m = 1e9;
          for (let i = 0; i < N && m > O; i += 2) { const dx = px[i] - x, dz = pz[i] - z; m = Math.min(m, Math.hypot((dx * c - dz * s) / AR, dx * s + dz * c) - G.wallOff - 14); }
          if (m > O) { O = m; bx = x; bz = z; ba = a; }
        }
      }
      O = Math.min(O, 92); if (O < 34) return;
      const g = new T.Group(), H = O * .42, aqua = std(0x0c8a9e, { roughness: .5 }), white = std(0xf1f3f5, { roughness: .45, side: T.DoubleSide }), steel = std(0xe4e7ea, { metalness: .4 });
      const oval = m => { m.scale.x = AR; g.add(m); return m; };
      const ct = crowdTex(['#0c8a9e', '#f28a2e', '#ffffff', '#0c6e86', '#f2f2f2']); ct.repeat.set(Math.round(O * 5 / 40), 9);
      const lower = oval(new T.Mesh(new T.CylinderGeometry(O * .74, O * .5, H * .42, 56, 1, true), new T.MeshStandardMaterial({ map: ct, side: T.DoubleSide, roughness: 1 }))); lower.position.y = H * .21 + .5;
      const upper = oval(new T.Mesh(new T.CylinderGeometry(O * .95, O * .76, H * .42, 56, 1, true), lower.material)); upper.position.y = H * .69;
      const club = oval(new T.Mesh(new T.CylinderGeometry(O * .765, O * .75, H * .08, 56, 1, true), std(0x25333e, { metalness: .6, roughness: .2, side: T.DoubleSide }))); club.position.y = H * .45;
      // outside: glazed concourse, white bands and ramp towers
      const wall = oval(new T.Mesh(new T.CylinderGeometry(O * .97, O * .93, H * .9, 56, 1, true), std(0x9fb4bf, { metalness: .3, roughness: .35, side: T.DoubleSide }))); wall.position.y = H * .45;
      [.18, .5, .86].forEach(k => { const b = oval(new T.Mesh(new T.CylinderGeometry(O * .985, O * .975, H * .09, 56, 1, true), white)); b.position.y = H * k; });
      for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2, f = new T.Mesh(new T.BoxGeometry(.9, H, 2.4), steel); f.position.set(Math.cos(a) * O * .98 * AR, H / 2, Math.sin(a) * O * .98); f.rotation.y = -a; g.add(f); }
      // the open-air canopy with a rectangular opening, hung from four corner masts
      const rw = O * .62, rd = O * .4, sh = new T.Shape(); for (let k = 0; k <= 56; k++) { const a = k / 56 * Math.PI * 2; sh[k ? 'lineTo' : 'moveTo'](Math.cos(a) * O * AR, Math.sin(a) * O); }
      const hole = new T.Path(); hole.moveTo(-rw, -rd); hole.lineTo(-rw, rd); hole.lineTo(rw, rd); hole.lineTo(rw, -rd); hole.lineTo(-rw, -rd); sh.holes.push(hole);
      const rg = new T.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: false }); rg.rotateX(-Math.PI / 2); const roof = new T.Mesh(rg, white); roof.position.y = H * 1.14; g.add(roof);
      const cable = (a, b) => { const d = new T.Vector3().subVectors(b, a), m = new T.Mesh(new T.CylinderGeometry(.16, .16, d.length(), 4), steel); m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(up, d.normalize()); g.add(m); };
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => {
        const x = a * O * AR * .76, z = b * O * .76, mast = new T.Mesh(new T.CylinderGeometry(.35, 1.5, H * 2.05, 8), steel); mast.position.set(x, H * 1.02, z); g.add(mast);
        const tip = new T.Vector3(x, H * 2, z); [[a * rw, b * rd], [a * rw * .3, b * rd], [a * rw, b * rd * .2], [a * O * AR * .96, b * O * .2], [a * O * AR * .3, b * O * .94]].forEach(([u, v]) => cable(tip, new T.Vector3(u, H * 1.16, v)));
        const scr = new T.Mesh(new T.BoxGeometry(O * .3, O * .11, 1), glow(0x2aa9c4, .5)); scr.position.set(a * O * .66, H * .98, b * O * .6); scr.rotation.y = Math.atan2(-a * O * .66, -b * O * .6); g.add(scr);
      });
      const pitch = new T.Mesh(new T.PlaneGeometry(O * .92, O * .5), new T.MeshStandardMaterial({ roughness: 1, map: tex(512, 256, (c, w, h) => { for (let k = 0; k < 12; k++) { c.fillStyle = k === 0 || k === 11 ? '#0c8a9e' : k % 2 ? '#3f8a34' : '#4a9a3e'; c.fillRect(k * w / 12, 0, w / 12 + 1, h); } c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(3, 3, w - 6, h - 6); for (let k = 1; k < 12; k++) { c.beginPath(); c.moveTo(k * w / 12, 0); c.lineTo(k * w / 12, h); c.stroke(); } }) }));
      pitch.rotation.x = -Math.PI / 2; pitch.position.y = .3; g.add(pitch); void aqua;
      const plaza = oval(new T.Mesh(new T.CylinderGeometry(O * 1.08, O * 1.08, .1, 56), std(0xb9b7b0))); plaza.position.y = .04;
      g.position.set(bx, 0, bz); g.rotation.y = ba; g.traverse(m => { m.castShadow = true; m.receiveShadow = true; }); sc.add(g); reserve(bx, bz, O * AR * 1.05);
    },
    palace(p) {
      const g = new T.Group(), stone = std(0xf1e7d2), roof = std(0x6f7f73, { metalness: .3 });
      const main = new T.Mesh(new T.BoxGeometry(70, 18, 36), stone); main.position.y = 9; g.add(main);
      [-30, 30].forEach(o => { const t = new T.Mesh(new T.BoxGeometry(12, 28, 12), stone); t.position.set(o, 14, 0); g.add(t); const c = new T.Mesh(new T.ConeGeometry(8, 10, 4), roof); c.position.set(o, 33, 0); c.rotation.y = Math.PI / 4; g.add(c); });
      const dome = new T.Mesh(new T.SphereGeometry(9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), roof); dome.position.y = 18; g.add(dome);
      g.position.set(p.x, p.y || 0, p.z); g.rotation.y = p.ry || 0; g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g);
    },
    /* Monaco: Casino de Monte-Carlo on Casino Square, with its gardens */
    casino(p) {
      const g = new T.Group(), stone = std(0xf2e6cc), copper = std(0x6f9e8c, { metalness: .3, roughness: .5 }), dark = std(0x4a4036);
      const main = new T.Mesh(new T.BoxGeometry(64, 20, 30), stone); main.position.y = 10; g.add(main);
      const front = new T.Mesh(new T.BoxGeometry(30, 14, 4), stone); front.position.set(0, 7, 17); g.add(front);
      for (let k = 0; k < 5; k++) { const w = new T.Mesh(new T.BoxGeometry(3.2, 7, .4), dark); w.position.set(-12 + k * 6, 6, 19.2); g.add(w); }
      [-27, 27].forEach(o => {
        const t = new T.Mesh(new T.BoxGeometry(10, 30, 10), stone); t.position.set(o, 15, 10); g.add(t);
        const c = new T.Mesh(new T.ConeGeometry(6.5, 10, 4), copper); c.position.set(o, 35, 10); c.rotation.y = Math.PI / 4; g.add(c);
      });
      const dome = new T.Mesh(new T.SphereGeometry(8, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), copper); dome.scale.y = 1.4; dome.position.set(0, 20, 0); g.add(dome);
      const garden = new T.Mesh(new T.CylinderGeometry(16, 16, .3, 24), std(0x4f8a3a)); garden.scale.set(1, 1, 1.6); garden.position.set(0, .1, 52); g.add(garden);
      const fount = new T.Mesh(new T.CylinderGeometry(5, 5, .8, 20), std(0x7fb6d0, { metalness: .3, roughness: .1 })); fount.position.set(0, .4, 52); g.add(fount);
      const y = hAt(p.x, p.z);
      g.position.set(p.x, y, p.z); faceTrack(g, p); g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g); reserve(p.x, p.z, 45);
    },
    /* Monaco-Ville: the Rock, a cliff-girt promontory with the palace and old town on top */
    rock(p) {
      const pts = []; for (let k = 0; k < 22; k++) { const a = k / 22 * Math.PI * 2; pts.push(new T.Vector2(Math.cos(a) * 150 * (1 + (hash(k, 3) - .5) * .25), Math.sin(a) * 70 * (1 + (hash(k, 7) - .5) * .3))); }
      const H = 46, geo = new T.ExtrudeGeometry(new T.Shape(pts), { depth: H, bevelEnabled: true, bevelThickness: 6, bevelSize: 8, bevelSegments: 2 });
      geo.rotateX(-Math.PI / 2);
      const rock = new T.Mesh(geo, std(0x9a8e78, { roughness: 1, flatShading: true }));
      const ry = -.5; rock.rotation.y = ry; rock.position.set(p.x, -4, p.z); rock.castShadow = rock.receiveShadow = true; sc.add(rock);
      const top = H + 2, list = [];
      for (let k = 0; k < 70; k++) {
        const a = rnd(0, 6.28), r = Math.sqrt(Math.random()), lx = Math.cos(a) * 120 * r, lz = Math.sin(a) * 52 * r;
        if (Math.hypot(lx + 40, lz) < 40) continue;
        const x = p.x + lx * Math.cos(ry) + lz * Math.sin(ry), z = p.z - lx * Math.sin(ry) + lz * Math.cos(ry);
        list.push([x, z, rnd(10, 18), rnd(10, 16), rnd(8, 16), ry + rnd(-.1, .1), top]);
      }
      blocks(list, 'old', false);
      const px0 = p.x + -40 * Math.cos(ry), pz0 = p.z - -40 * Math.sin(ry);
      LM.palace({ x: px0, z: pz0, y: top, ry });
      for (let k = 0; k < 30; k++) { const a = rnd(0, 6.28); addTree('palm', p.x + Math.cos(a) * rnd(60, 130), p.z + Math.sin(a) * rnd(20, 55)); treeBuckets.palm[treeBuckets.palm.length - 1][1] = top; }
      reserve(p.x, p.z, 160);
    },
    redRoof(p0) {   // Ferrari World: one vast red shell with three points, held up around a central glass funnel
      const p = clearSpot(p0, 105, true); if (!p) return;
      const pos = [], idx = [], A = 96, Q = 14;
      const rad = a => 62 + 42 * Math.pow(Math.abs(Math.cos(a * 1.5)), 2.6);
      for (let k = 0; k < Q; k++) for (let i = 0; i <= A; i++) { const t = k / (Q - 1), a = i / A * Math.PI * 2, r = lerp(9, rad(a), t); pos.push(Math.cos(a) * r, 4 + 26 * Math.pow(1 - t * t, .8) * (1 - .5 * Math.exp(-t * 9)) + 3 * t, Math.sin(a) * r); }
      for (let k = 0; k < Q - 1; k++) for (let i = 0; i < A; i++) { const o = k * (A + 1) + i; idx.push(o, o + 1, o + A + 1, o + 1, o + A + 2, o + A + 1); }
      const g = new T.Group(), sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals();
      g.add(new T.Mesh(sg, std(0xd0141c, { roughness: .35, metalness: .15, side: T.DoubleSide, emissive: 0x7a0a10, emissiveIntensity: .5 })));
      const rib = std(0xf0ece6); for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3, pts = []; for (let k = 0; k < Q; k++) { const o = (k * (A + 1) + Math.round(a / (Math.PI * 2) * A)) * 3; pts.push(new T.Vector3(pos[o], pos[o + 1] + .4, pos[o + 2])); } g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, .7, 5), rib)); }
      const fun = new T.Mesh(new T.CylinderGeometry(11, 3, 24, 24, 1, true), std(0xbfd8e6, { metalness: .5, roughness: .1, side: T.DoubleSide, envMap: envTex })); fun.position.y = 13; g.add(fun);
      const wall = new T.Mesh(new T.CylinderGeometry(54, 56, 8, 48, 1, true), litMat(STYLES.modern, { side: T.DoubleSide })); wall.position.y = 4; g.add(wall);
      g.position.set(p.x, 0, p.z); g.rotation.y = .5; g.traverse(o => { o.castShadow = true; }); sc.add(g); reserve(p.x, p.z, 108);
    },
    hotelBridge() {   // the W Abu Dhabi: two wings either side of the track, a link bridge and a glowing gridshell over the lot
      const side = G.wallOff + 24, hx = 15, hz = 25, st = STYLES.hotel;
      let best = -1, bk = Infinity;
      for (let i = Math.round(N * .5); i < N * .97; i += 2) {
        let c = 0; for (let d = -12; d <= 12; d++) c += Math.abs(G.k[(i + d) % N]);
        const h = Math.atan2(G.tx[i], G.tz[i]);
        for (const s of [-1, 1]) { const x = px[i] + nx[i] * s * side, z = pz[i] + nz[i] * s * side; if (!G.boxFree(x, z, h, hx, hz, halfW + 7)) c += 1e3; if (isWater(x, z, 20)) c += .05; }
        if (c < bk && !G.py[i]) { bk = c; best = i; }
      }
      if (best < 0 || bk > 900) return;
      const i = best, h = Math.atan2(G.tx[i], G.tz[i]), g = new T.Group(), m = litMat(st, { roughness: .5 }), white = std(0xeef0f2);
      [-1, 1].forEach(s => {   // each wing: three stepped slices make a gentle curve
        [-1, 0, 1].forEach(k => { const t = new T.Mesh(towerBox(24, 27, 17, st), m); t.position.set(s * (side + (k ? 2.5 : 0)), 13.5, k * 16); t.rotation.y = -s * k * .14; g.add(t); });
        const r = new T.Mesh(new T.BoxGeometry(22, 1.2, 46), white); r.position.set(s * (side + 1.5), 27.6, 0); g.add(r);
      });
      const bridge = new T.Mesh(towerBox(side * 2 - 22, 8, 16, st), m); bridge.position.y = 15; g.add(bridge);
      const grid = tex(128, 128, (c, w, h2) => { c.clearRect(0, 0, w, h2); c.strokeStyle = '#fff'; c.lineWidth = 9; for (let k = -1; k <= 4; k++) { c.beginPath(); c.moveTo(k * 32, 0); c.lineTo(k * 32 + 32, h2); c.moveTo(k * 32 + 32, 0); c.lineTo(k * 32, h2); c.stroke(); } });
      const canopyM = new T.MeshStandardMaterial({ map: grid, transparent: true, alphaTest: .35, side: T.DoubleSide, color: 0xffffff, emissive: night || env.sky === 'dusk' ? 0x7fd0ff : 0x000000, emissiveMap: grid, emissiveIntensity: 1.3 });
      // shell across the track (x), arching front to back (z); its lowest edge is well above the cars
      const pos = [], uv = [], idx = [], U = 48, V = 16, LX = side + 24;
      for (let u = 0; u <= U; u++) for (let v = 0; v <= V; v++) { const a = u / U * 2 - 1, b = v / V * 2 - 1, wd = 34 * Math.sqrt(1 - .55 * a * a), e = 1 - b * b; pos.push(a * LX, 17 + (13 + 9 * Math.cos(a * 2.6) * .5) * Math.pow(e, .6) + 4 * (1 - a * a), b * wd); uv.push(a * 14, b * 7); }
      for (let u = 0; u < U; u++) for (let v = 0; v < V; v++) { const o = u * (V + 1) + v; idx.push(o, o + 1, o + V + 1, o + 1, o + V + 2, o + V + 1); }
      const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); cg.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); cg.setIndex(idx); cg.computeVertexNormals();
      const canopy = new T.Mesh(cg, canopyM); g.add(canopy);
      g.position.set(px[i], 0, pz[i]); g.rotation.y = h;     // local x runs across the track
      g.traverse(o => { if (o.isMesh && o !== canopy) { o.castShadow = true; o.receiveShadow = true; } });
      sc.add(g); [-1, 1].forEach(s => reserve(px[i] + nx[i] * s * side, pz[i] + nz[i] * s * side, 32));
      ticks.push((dt, t) => { canopyM.emissive.setHSL((t * .03) % 1, .7, .55); });
    },
    /* Shanghai: the giant main grandstand with its two "wing" roofs, the twin towers linked over the
       straight, and the team pavilions standing in the paddock lake */
    shanghaiStands() {
      // the longest stand that fits beside the start straight without touching any part of the track
      const sg = 1, off = halfW + 30, order = []; for (let d = 0; d <= 110; d += 3) order.push(d, -d);
      let ci = -1, len = 0;
      for (const L of [240, 210, 180, 150, 120, 90]) { for (const d of order) { const i = wrap(d), o = off + 18; if (G.boxFree(px[i] + nx[i] * o, pz[i] + nz[i] * o, Math.atan2(G.tx[i], G.tz[i]), 31, L / 2 + 2, halfW + 7)) { ci = i; len = L; break; } } if (ci >= 0) break; }
      if (ci < 0) return;
      const crowd = crowdTex(['#e10600', '#ffffff', '#ffd400', '#3671c6', '#27f4d2', '#222']); crowd.repeat.set(len / 40, 1);
      const g = new T.Group(), conc = std(0xb8b8be, { roughness: .9 }), crowdM = new T.MeshStandardMaterial({ map: crowd, roughness: 1 });
      for (let t = 0; t < 12; t++) {   // tiers step back (+z) and face the track (-z)
        const hh = 2 + t * 2.1, tier = new T.Mesh(new T.BoxGeometry(len, hh, 3.4), conc);
        tier.position.set(0, hh / 2, t * 3.4); g.add(tier);
        const fans = new T.Mesh(new T.PlaneGeometry(len, 1.9), crowdM); fans.rotation.y = Math.PI; fans.position.set(0, hh - .35, t * 3.4 - 1.74); g.add(fans);
      }
      const back = new T.Mesh(new T.BoxGeometry(len, 30, 5), std(0xd8dade)); back.position.set(0, 15, 12 * 3.4 + 1); g.add(back);
      // the two leaf-shaped roofs, cantilevered over the seats
      const roofM = std(0xf4f4f4, { metalness: .3, roughness: .4, side: T.DoubleSide });
      [-1, 1].forEach(s2 => {
        const pos = [], idx = [], U = 24, V = 10, L = len * .5;
        for (let u = 0; u <= U; u++) for (let v = 0; v <= V; v++) {
          const tu = u / U, tv = v / V, wdt = Math.sin(Math.PI * tu) * .85 + .15;
          const z = 46 - tv * 58 * wdt, y = 30 + Math.sin(Math.PI * tv) * 9 * wdt + tv * 4;
          pos.push(s2 * (tu - .5) * L * .98 + s2 * L * .5, y, z);
        }
        for (let u = 0; u < U; u++) for (let v = 0; v < V; v++) { const i0 = u * (V + 1) + v; idx.push(i0, i0 + V + 1, i0 + 1, i0 + 1, i0 + V + 1, i0 + V + 2); }
        const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); lg.setIndex(idx); lg.computeVertexNormals();
        g.add(new T.Mesh(lg, roofM));
      });
      g.position.set(px[ci] + nx[ci] * sg * off, 0, pz[ci] + nz[ci] * sg * off); g.rotation.y = Math.atan2(sg * nx[ci], sg * nz[ci]);
      g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g);
      for (let d = -len / 2; d <= len / 2; d += 30) reserve(g.position.x + nx[ci] * 20 + G.tx[ci] * d, g.position.z + nz[ci] * 20 + G.tz[ci] * d, 32);
      // twin towers either side of the straight, linked by the wing bridge
      const span = halfW + 27; let bi = -1;
      for (let d = 0; d < 150 && bi < 0; d += 2) for (const e of [1, -1]) {
        const i = wrap(ci + e * (Math.round(len / 2 / G.ds) + 8 + d)), h = Math.atan2(G.tx[i], G.tz[i]);
        if ([-1, 1].every(s => { const x = px[i] + nx[i] * s * span, z = pz[i] + nz[i] * s * span; return G.boxFree(x, z, h, 9, 11, halfW + 13) && !reserved(x, z, 12); })) { bi = i; break; }
      }
      if (bi < 0) bi = ci;
      const bh = Math.atan2(G.tx[bi], G.tz[bi]), tg = new T.Group(), wm = std(0xe8eaec, { metalness: .4, roughness: .3 });
      [-1, 1].forEach(s => { const t = new T.Mesh(new T.BoxGeometry(16, 52, 20), std(0x9fb4c4, { metalness: .5, roughness: .2, envMap: envTex })); t.position.set(s * span, 26, 0); if (bi !== ci) tg.add(t); });
      const wing = new T.Mesh(new T.SphereGeometry(1, 32, 12), wm); wing.scale.set(span * 1.25, 5, 26); wing.position.set(0, 54, 0);
      const deck = new T.Mesh(new T.BoxGeometry(span * 2 + 16, 7, 24), wm); deck.position.y = 46; tg.add(deck, wing);
      tg.position.set(px[bi], 0, pz[bi]); tg.rotation.y = bh; tg.traverse(o => o.castShadow = true); if (bi !== ci) sc.add(tg);
      [-1, 1].forEach(s => reserve(px[bi] + nx[bi] * s * span, pz[bi] + nz[bi] * s * span, 16));
      // team pavilions standing in the paddock lake
      const lakeB = bodies.paddockLake;
      if (lakeB) {
        const pm = std(0xf0f0ee, { metalness: .2 }), gl = std(0x26343f, { metalness: .7, roughness: .15 });
        const ca = Math.cos(lakeB.ang), sa = Math.sin(lakeB.ang);
        for (let k = 0; k < 11; k++) {
          const t = (k / 10 - .5) * lakeB.len * .85, x = lakeB.p.x + sa * t, z = lakeB.p.z + ca * t;
          const pod = new T.Mesh(new T.CylinderGeometry(9, 9, 10, 16), gl); pod.position.set(x, 9, z); sc.add(pod);
          const lid = new T.Mesh(new T.CylinderGeometry(11, 10, 2, 16), pm); lid.position.set(x, 15, z); sc.add(lid);
          const stilt = new T.Mesh(new T.CylinderGeometry(1.4, 1.4, 4, 8), pm); stilt.position.set(x, 2, z); sc.add(stilt);
        }
      }
    },
    /* Silverstone: the old RAF runways still cross the infield */
    runways() {
      const inn = innerSpot(), L = Math.max(maxX - minX, maxZ - minZ) * 1.4, P = [], U = [], ID = [];
      const rt = tex(256, 256, (c, w, h) => { G.noise(c, w, h, '#a9a9a3', 9000, ['#9d9d97', '#b5b5af', '#a3a39c'], 3); c.fillStyle = 'rgba(0,0,0,.16)'; for (let k = 0; k < 4; k++) c.fillRect(0, k * h / 4, w, 2); c.fillRect(w / 3, 0, 1, h); c.fillRect(w * 2 / 3, 0, 1, h); c.fillStyle = 'rgba(245,245,240,.8)'; c.fillRect(w / 2 - 3, h * .1, 6, h * .5); });
      [0, Math.PI / 3, -Math.PI / 3].forEach((a, k) => {
        const ang = a + .35, ux = Math.cos(ang), uz = Math.sin(ang), ox = inn.x - uz * (k - 1) * 70, oz = inn.z + ux * (k - 1) * 70, y = .025 + k * .008, W = 15;
        let run = [];
        const flush = () => {   // only whole lengths of runway: no broken fragments
          if (run.length >= 12) for (let i = 0; i < run.length - 1; i++) {
            const [x0, z0, t0] = run[i], [x1, z1, t1] = run[i + 1], A = [x0 - uz * W, y, z0 + ux * W], B = [x0 + uz * W, y, z0 - ux * W], C = [x1 - uz * W, y, z1 + ux * W], D = [x1 + uz * W, y, z1 - ux * W];
            P.push(...A, ...C, ...B, ...B, ...C, ...D); U.push(0, t0 / 40, 0, t1 / 40, 1, t0 / 40, 1, t0 / 40, 0, t1 / 40, 1, t1 / 40); ID.push([x0, z0]);
          }
          run = [];
        };
        for (let t = -L / 2; t < L / 2; t += 10) {
          const x = ox + ux * t, z = oz + uz * t;
          if (distTrack(x, z, 60) < G.wallOff + 19 || isWater(x, z, 4) || (!inside(x, z) && df(x, z) > 90)) { flush(); continue; }   // the airfield is the circuit's own ground
          run.push([x, z, t]);
        }
        flush();
      });
      if (!P.length) return;
      ID.forEach(([x, z]) => reserve(x, z, 14));
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new T.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
      const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: rt, roughness: 1, side: T.DoubleSide })); m.receiveShadow = true; sc.add(m);
    },
    /* Monza: remains of the old high-speed banking, weathered concrete in the trees */
    banking() {
      const inn = innerSpot(), A = (maxX - minX) * .42, B = (maxZ - minZ) * .3, cxB = inn.x + (cx - inn.x) * .3, czB = inn.z, n = 420, runs = [];
      let run = [];
      for (let k = 0; k <= n; k++) {   // the old oval: only its two curves were banked
        const a = (k / n - .5) * Math.PI * 2 + Math.PI / 2, x = cxB + Math.cos(a) * A, z = czB + Math.sin(a) * B;
        if (Math.abs(Math.cos(a)) < .3 || distTrack(x, z, 80) < G.wallOff + 15) { if (run.length > 14) runs.push(run); run = []; continue; }
        run.push([x, z, a]);
      }
      if (run.length > 14) runs.push(run);
      if (!runs.length) return;
      const pos = [], uv = [], cols = [], V = 6, W = 14, H = 8.5;
      runs.forEach(rn => {
        let dist = 0;
        const ring = (k) => {
          const [x, z, a] = rn[k], tx = -Math.sin(a) * A, tz = Math.cos(a) * B, tl = Math.hypot(tx, tz), ox = tz / tl, oz = -tx / tl;   // outward normal
          const s = Math.sign(ox * (x - cxB) + oz * (z - czB)) || 1, e = smooth(clamp(Math.min(k, rn.length - 1 - k) / 12, 0, 1)), o = [];   // ends sink into the ground
          for (let v = 0; v <= V; v++) { const t = v / V; o.push([x + ox * s * (t - .5) * W, .06 + H * e * Math.pow(t, 1.9), z + oz * s * (t - .5) * W]); }
          o.push([x + ox * s * (W * .5 + .8), .06 + H * e, z + oz * s * (W * .5 + .8)], [x + ox * s * (W * .5 + .8), 0, z + oz * s * (W * .5 + .8)]); return o;
        };
        let prev = ring(0);
        for (let k = 1; k < rn.length; k++) {
          const cur = ring(k), d = Math.hypot(rn[k][0] - rn[k - 1][0], rn[k][1] - rn[k - 1][1]);
          for (let v = 0; v < cur.length - 1; v++) { pos.push(...prev[v], ...prev[v + 1], ...cur[v], ...cur[v], ...prev[v + 1], ...cur[v + 1]); const u0 = v / 4, u1 = (v + 1) / 4, a0 = dist / 24, a1 = (dist + d) / 24; uv.push(u0, a0, u1, a0, u0, a1, u0, a1, u1, a0, u1, a1); }
          dist += d; if (k % 3 === 0) { const [cx1, y1, cz1] = cur[V + 1]; if (y1 > 3) cols.push([cx1, y1, cz1]); }
          prev = cur; reserve(rn[k][0], rn[k][1], 9);
        }
      });
      const t = tex(256, 256, (c, w, h) => { G.noise(c, w, h, '#b0aca0', 12000, ['#a19d90', '#bcb8ad', '#969482', '#a8a996'], 3); for (let k = 0; k < 26; k++) { c.fillStyle = `rgba(104,118,72,${rnd(.1, .35)})`; c.beginPath(); c.arc(rnd(0, w), rnd(0, h), rnd(6, 26), 0, 7); c.fill(); } c.fillStyle = 'rgba(50,48,42,.4)'; for (let k = 0; k < 4; k++) c.fillRect(0, k * h / 4, w, 2); });
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: t, roughness: 1, side: T.DoubleSide })); m.castShadow = m.receiveShadow = true; sc.add(m);
      const cm = new T.InstancedMesh(new T.BoxGeometry(.7, 1, .7), std(0x9d998c, { roughness: 1 }), cols.length || 1); cols.forEach(([x, y, z], k) => { m4.compose(v3.set(x, y / 2, z), q.identity(), s3.set(1, y, 1)); cm.setMatrixAt(k, m4); }); if (cols.length) sc.add(cm);
    },
    /* Monza: Villa Reale, the neoclassical royal villa at the south end of the park */
    villa(p0) {
      const p = clearSpot(p0, 95) || p0, g = new T.Group(), wall = litMat(STYLES.villa), roof = std(0x8a8a84);
      const main = new T.Mesh(towerBox(110, 20, 22, STYLES.villa), wall); main.position.y = 10; g.add(main);
      [-1, 1].forEach(s => { const w = new T.Mesh(towerBox(22, 16, 70, STYLES.villa), wall); w.position.set(s * 44, 8, 35); g.add(w); const r = new T.Mesh(prismG, roof); r.scale.set(24, 5, 71); r.position.set(s * 44, 16, 35); g.add(r); });
      const r0 = new T.Mesh(prismG, roof); r0.scale.set(24, 6, 111); r0.rotation.y = Math.PI / 2; r0.position.y = 20; g.add(r0);
      const court = new T.Mesh(new T.BoxGeometry(66, .2, 70), std(0xcfc6b0)); court.position.set(0, .1, 35); g.add(court);
      const lawn = new T.Mesh(new T.BoxGeometry(120, .2, 90), std(0x4f8a3a)); lawn.position.set(0, .05, -70); g.add(lawn);
      g.position.set(p.x, 0, p.z); faceTrack(g, p); g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g); reserve(p.x, p.z, 90);
    },
    /* Madrid: IFEMA exhibition halls in two rows along a central boulevard */
    ifema(p0) {
      // slide the site outwards until every hall is clear of the track
      const [ox, oz] = unit([p0.x - cx, p0.z - cz]); let p = p0, ok = false;
      for (let d = 0; d < 500 && !ok; d += 8) { p = { x: p0.x + ox * d, z: p0.z + oz * d }; ok = G.boxFree(p.x, p.z, 0, 226, 96, G.wallOff + 14); }
      if (!ok) return;
      const g = new T.Group(), wall = std(0xd6d8da), roofM = std(0xeef0f2, { metalness: .4, roughness: .35 });
      for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
        const x = (k - 2.5) * 74, z = s * 52;
        const hall = new T.Mesh(new T.BoxGeometry(64, 14, 80), wall); hall.position.set(x, 7, z); g.add(hall);
        const vault = new T.Mesh(new T.CylinderGeometry(32, 32, 80, 16, 1, false, -Math.PI / 2, Math.PI), roofM); vault.rotation.x = -Math.PI / 2; vault.scale.set(1, 1, .3);   // barrel roof, curved side up
        const sky = new T.Mesh(new T.BoxGeometry(5, .6, 74), std(0x5f7f92, { metalness: .5, roughness: .2 })); sky.position.set(x, 23.7, z); g.add(sky);
        const door = new T.Mesh(new T.BoxGeometry(46, 9, .6), std(0x2f4654, { metalness: .6, roughness: .15 })); door.position.set(x, 5, z - s * 40.2); g.add(door);
        const band = new T.Mesh(new T.BoxGeometry(64.4, 2, 80.4), std([0xd8232a, 0x1f5fa8, 0xf0a51e][k % 3])); band.position.set(x, 12.6, z); g.add(band); vault.position.set(x, 14, z); g.add(vault);
      }
      const blvd = new T.Mesh(new T.BoxGeometry(460, .1, 22), std(0xbab3a6)); blvd.position.y = .05; g.add(blvd);
      g.position.set(p.x, 0, p.z); g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g);
      for (let k = -5; k <= 5; k++) for (const s of [-1, 1]) reserve(p.x + k * 42, p.z + s * 48, 48);
    },
    /* Baku: Old City walls along the castle section, the Maiden Tower, and the old town inside */
    oldCity(o) {
      const a = Math.round(o.from * N), b = Math.round(o.to * N), len = wrap(b - a), wallPts = [];
      const sgIn = -outSign(wrap(a + len / 2 | 0));
      for (let d = 0; d <= len; d += 2) { const i = wrap(a + d); const off = sgIn * (G.wallOffA[i] + 5), x = px[i] + nx[i] * off, z = pz[i] + nz[i] * off; if (distTrack(x, z, 40) > halfW + 6.5) wallPts.push([x, z, Math.atan2(G.tx[i], G.tz[i])]); }
      if (wallPts.length < 4) return;
      const stone = std(0xcdb48a, { roughness: 1 });
      const wm = new T.InstancedMesh(new T.BoxGeometry(2.2, 11, G.ds * 2 + .3), stone, wallPts.length);
      const mer = new T.InstancedMesh(new T.BoxGeometry(2.4, 1.6, 1.6), stone, wallPts.length * 2);
      wallPts.forEach(([x, z, h], k) => {
        q.setFromAxisAngle(up, h); m4.compose(v3.set(x, 5.5, z), q, s3.set(1, 1, 1)); wm.setMatrixAt(k, m4);
        [-.25, .25].forEach((t, j) => { m4.compose(v3.set(x + Math.sin(h) * t * G.ds * 2, 11.8, z + Math.cos(h) * t * G.ds * 2), q, s3.set(1, 1, 1)); mer.setMatrixAt(k * 2 + j, m4); });
        reserve(x, z, 3);
      });
      wm.castShadow = wm.receiveShadow = true; sc.add(wm, mer);
      // round towers along the wall
      for (let k = 0; k < wallPts.length; k += 18) { const [x, z] = wallPts[k]; if (distTrack(x, z, 40) < halfW + 9) continue; const t = new T.Mesh(new T.CylinderGeometry(4.5, 5, 15, 12), stone); t.position.set(x, 7.5, z); t.castShadow = true; sc.add(t); }
      // the old town behind the wall: low sandstone houses with flat roofs
      const mid = wallPts[wallPts.length >> 1], ci = wrap(a + (len >> 1)), inX = mid[0] + nx[ci] * sgIn * 90, inZ = mid[1] + nz[ci] * sgIn * 90, list = [];
      for (let k = 0; k < 260 && list.length < 120; k++) {
        const x = inX + rnd(-110, 110), z = inZ + rnd(-110, 110), w = rnd(9, 16), d = rnd(9, 16);
        if (distTrack(x, z, 60) < G.wallOffA[ci] + 12 + Math.max(w, d) * .6 || reserved(x, z, Math.max(w, d) * .55) || isWater(x, z, 6)) continue;
        const y = hAt(x, z), h = rnd(6, 12), ry = mid[2] + rnd(-.1, .1), co = Math.cos(ry), si = Math.sin(ry);   // the old town climbs a hill
        // on a slope the walls go down to the lowest corner, and the roof stays clear of the ground at the highest one
        const C = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => hAt(x + (i * w * co + j * d * si) / 2, z + (j * d * co - i * w * si) / 2)), hi = Math.max(y, ...C);
        const by = hi > 0 ? Math.min(y, ...C) - 2 : 0, top = Math.max(y - (y > 0 ? 2 : 0) + h, hi > 0 ? hi + 2.5 : 0);
        reserve(x, z, Math.max(w, d) * .55); list.push([x, z, w, d, top - by, ry, by]);
      }
      blocks(list, 'stone', false);
      // the Maiden Tower near the sea end of the old town
      const end = wallPts[wallPts.length - 1], mp = clearSpot({ x: end[0] + nx[b] * sgIn * 70, z: end[1] + nz[b] * sgIn * 70 }, 18, true) || { x: inX, z: inZ }, mx = mp.x, mz = mp.z;
      const mt = new T.Mesh(new T.CylinderGeometry(8, 9, 24, 20), std(0xbfa274, { roughness: 1 })); mt.position.set(mx, 12, mz); mt.castShadow = true; sc.add(mt);
      const bt = new T.Mesh(new T.BoxGeometry(6, 20, 10), std(0xbfa274, { roughness: 1 })); bt.position.set(mx + 9, 10, mz); sc.add(bt);
      reserve(mx, mz, 14);
    },
    /* Mexico City: the track runs through the Foro Sol stadium, between two banks of stands that each bend round a corner and look onto the ground between them.
       front: the lowest row of a bank as end, corner, end on the circuit map (0 to 100, like the outline), with the track on its left; after the footprints by the
       OpenStreetMap contributors. The bank inside the lap stands about 35 m (at full size) further in than the real one: the run-off is wider here, and a replay camera has to see past it.
       roof: the share of the bank that is covered, counted from its first end */
    foroSol(banks) {
      const crowd = crowdTex(['#e10600', '#ffffff', '#00843d', '#ffd400', '#3671c6', '#f28a2e', '#00a859']);
      const crowdM = new T.MeshStandardMaterial({ map: crowd, roughness: 1, side: T.DoubleSide }), conc = std(0xa8a8ae, { roughness: .95, side: T.DoubleSide });
      const green = std(0x3c7a5c, { roughness: .9, side: T.DoubleSide }), white = std(0xeceef0, { side: T.DoubleSide }), steel = std(0x8f9296);
      const ceil = std(0xd4d7dc, { roughness: .9, side: T.DoubleSide, emissive: 0xb9bec6, emissiveIntensity: .3 });   // underside of the roof: lit by the seats below, not green from the grass
      const frame = new T.MeshStandardMaterial({ roughness: .95, side: T.DoubleSide, map: tex(256, 64, (c, w, h) => {   // one floor of the outside, 16 x 4 m: concrete frames and open walkways with a parapet
        [['#b2b2b8', 0, 64], ['#4b4f57', 9, 34], ['#5f636b', 19, 24], ['#c4c6ca', 43, 3], ['#9b9ca2', 46, 18]].forEach(([col, y, d]) => { c.fillStyle = col; c.fillRect(0, y, w, d); });
        for (const x of [0, w / 2]) { c.fillStyle = '#b9b9bf'; c.fillRect(x, 0, 13, h); c.fillStyle = '#7f8087'; c.fillRect(x + 13, 0, 4, h); }
      }) });
      const parts = new Map(), ground = [], posts = [];
      const free = p => !G.nearTrack(p[0], p[2], G.wallOff + S * .55);                           // 5 m behind every barrier; 8 m at full size, where the app has fans standing on the grass
      const P = ([x, z, h], d, y = 0) => [x - Math.sin(h) * d, y, z + Math.cos(h) * d], dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);   // a point d metres up the bank, seen from column [x, z, heading]
      const face = (m, a, b, c, d, uv) => {                                                      // four corners: a to b along, a to c up
        if (!parts.has(m)) parts.set(m, { p: [], u: [] });
        const o = parts.get(m); o.p.push(...a, ...b, ...c, ...c, ...b, ...d); if (uv) { const [u0, u1, v0, v1] = uv; o.u.push(u0, v0, u1, v0, u0, v1, u0, v1, u1, v0, u1, v1); }
      };
      const strip = (m, a, b, d0, y0, d1, y1, uv) => face(m, P(b, d0, y0), P(a, d0, y0), P(b, d1, y1), P(a, d1, y1), uv);   // looks at the track or up; with a and b swapped outwards or down
      banks.forEach(({ front, roof = 0 }) => {
        const [A, B, C] = front.map(([x, y]) => [(x - 50) * S, (y - 50) * S]), h0 = Math.atan2(B[1] - A[1], B[0] - A[0]), h1 = Math.atan2(C[1] - B[1], C[0] - B[0]), bend = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0));
        // 12 rows as in the real stadium, or as many as there is room for in the corner, with 6 m of open ground behind it so that a replay camera there still sees the cars. A row is 3 m deep and 1.7 m high
        let rows = 12; const fits = c => { for (let d = 0; d <= rows * 3 + 3; d += 3) if (!free(P(c, d))) return false; return true; };
        const mid = [...B, h0 + bend / 2]; while (rows > 5 && !(fits(mid) && free(P(mid, rows * 3 + 6)))) rows--;
        const D = rows * 3, top = 1 + rows * 1.7, H = top + 1.1, floor = Math.round(H / 4) / H;
        // from the stairs in the corner to both ends, blocks of seats with stairs between them, as far as there is room. A step: its two columns, and whether it is stairs
        const arm = (e, end) => {
          const h = h0 + bend / 2, out = []; let at = [B[0] + Math.cos(h) * .75 * e, B[1] + Math.sin(h) * .75 * e, h], len = 0, k = 0; const first = at;
          const go = (l, turn, stairs) => {
            const a = at[2] + turn / 2, c = [at[0] + Math.cos(a) * l * e, at[1] + Math.sin(a) * l * e, a + turn / 2]; if (!fits(c)) return false;
            out.push(e > 0 ? [at, c, stairs] : [c, at, stairs]); at = c; len += l; return true;
          };
          while (k < 5 && go(.5, e * bend / 10)) k++;
          if (k === 5) for (const L = Math.hypot(end[0] - B[0], end[1] - B[1]); len < L && (k % 4 === 1 ? go(1.5, 0, true) : go(6, 0) || go(3, 0)); k++);
          if (out.length && out[out.length - 1][2]) out.pop();
          return [first, out];
        };
        const [m0, left] = arm(-1, A), [m1, right] = arm(1, C), steps = [...left.reverse(), [m0, m1, true], ...right], n = steps.length, run = new Array(rows + 1).fill(0);
        const roofed = Math.round(n * roof), r0 = D * .45, r1 = D + 3, yf = top + 7.5, yb = top + 4.5, back = [];
        steps.forEach(([a, b, stairs], k) => {
          strip(green, a, b, 0, 0, 0, 1);
          for (let t = 0; t < rows; t++) {
            const d0 = t * 3, d1 = d0 + 3, y0 = 1 + t * 1.7, y1 = y0 + 1.7, u = run[t] / 40 + t * .37; run[t] += dist(P(a, d0), P(b, d0));
            if (stairs) { strip(conc, a, b, d0, y0, d1, y1); parts.get(conc).p.push(...P(a, d0, y0), ...P(a, d0, y1), ...P(a, d1, y1), ...P(b, d0, y0), ...P(b, d1, y1), ...P(b, d0, y1)); continue; }
            if (t === rows >> 1) strip(conc, a, b, d0, y0, d0, y1); else strip(crowdM, a, b, d0, y0, d0, y1, [run[t] / 40 + t * .37, u, 0, 1]);   // halfway up a walkway in place of a row of fans
            strip(conc, a, b, d0, y1, d1, y1);
          }
          strip(green, a, b, D, top, D + 1.5, top); strip(green, a, b, D + 1.5, top, D + 1.5, H); strip(green, a, b, D + 1.5, H, D + 1.8, H);   // walkway along the top, then the outside wall
          const u = run[rows] / 16; back.push([a, run[rows]]); run[rows] += dist(P(a, D), P(b, D)); strip(frame, b, a, D + 1.8, 0, D + 1.8, H, [u, run[rows] / 16, 0, H * floor]);
          for (const [c, here, e] of [[a, k === 0, 0], [b, k === n - 1, 1]]) if (here) for (let t = 0; t <= rows; t++) {   // the two ends
            const d = [t * 3, t < rows ? t * 3 + 3 : D + 1.8], y = t < rows ? 2.7 + t * 1.7 : H; face(frame, P(c, d[e]), P(c, d[1 - e]), P(c, d[e], y), P(c, d[1 - e], y), [d[e] / 16, d[1 - e] / 16, 0, y * floor]);
          }
          if (k < roofed) {
            strip(white, a, b, r0, yf, r1, yb); strip(ceil, b, a, r0, yf - .6, r1, yb - .6); strip(white, a, b, r0, yf - .6, r0, yf); strip(white, b, a, r1, yb - .6, r1, yb);
            for (const [c, here, e] of [[a, k === 0, 0], [b, k === roofed - 1, 1]]) if (here) { const f = [[r0, yf], [r1, yb]], [p, q] = [f[e], f[1 - e]]; face(white, P(c, p[0], p[1] - .6), P(c, q[0], q[1] - .6), P(c, ...p), P(c, ...q)); }
            if (k % 2 === 0) posts.push([...P(a, D + 2.3), yb]);
          }
          for (const c of k < n - 1 ? [a] : [a, b]) for (let d = D + 6; d > -60 && (d >= 0 || free(P(c, d))); d -= 6) { const [x, , z] = P(c, d); ground.push([x, z]); reserve(x, z, 6); }   // no trees or houses here, nor between the bank and the track
        });
        // three light towers behind the back wall, their heads turned to the track
        [.06, .5, .94].forEach(f => {
          const [c] = back.filter(([c]) => free(P(c, D + 5))).sort((p, q) => Math.abs(p[1] - f * run[rows]) - Math.abs(q[1] - f * run[rows]))[0] || []; if (!c) return;
          const [x, , z] = P(c, D + 5), t = new T.Mesh(new T.CylinderGeometry(.8, 1.2, 48, 6), steel), hd = new T.Mesh(new T.BoxGeometry(8, 4, 1.5), glow(0xfff4dd, 1.5)); t.position.set(x, 24, z); hd.position.set(x, 49, z); hd.rotation.y = -c[2]; sc.add(t, hd);
        });
      });
      parts.forEach(({ p, u }, m) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); if (u.length) g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; sc.add(o); });
      if (posts.length) { const o = new T.InstancedMesh(new T.BoxGeometry(.6, 1, .6), steel, posts.length); posts.forEach(([x, , z, y], k) => { m4.compose(v3.set(x, y / 2, z), q.identity(), s3.set(1, y, 1)); o.setMatrixAt(k, m4); }); o.castShadow = true; sc.add(o); }
      // the site's own grandstands (radius 17 in G.built, the pits have 13) give way where they would stand inside the stadium
      (G.built || []).forEach(([x, z, r]) => { if (r === 17 && ground.some(p => Math.hypot(p[0] - x, p[1] - z) < r)) { const g = sc.children.find(o => o.isGroup && Math.hypot(o.position.x - x, o.position.z - z) < 7); if (g) sc.remove(g); } });
    },
    /* Mexico: a snow-capped volcano on the far horizon of the Valley of Mexico */
    peak(p) {
      const g = new T.Mesh(new T.ConeGeometry(900, 1100, 24, 4), new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
      const pa = g.geometry.attributes.position, col = [];
      for (let i = 0; i < pa.count; i++) { const y = pa.getY(i) + 550; const c = new T.Color(y > 800 ? 0xf2f4f6 : y > 500 ? 0x8a8070 : 0x7a7a5a); col.push(c.r, c.g, c.b); }
      g.geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      g.position.set(p.x, 420, p.z); sc.add(g);
    },
    /* Las Vegas: the fountain show on the resort's lake, and the curving resort behind it */
    bellagio(name) {
      const b = bodies[name]; if (!b) return;
      const p = b.p, jets = [], n = 34;
      const jm = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdff4ff, emissiveIntensity: night ? 1.4 : .2, transparent: true, opacity: .75 });
      const jg = new T.CylinderGeometry(.25, .9, 1, 6); jg.translate(0, .5, 0);
      const im = new T.InstancedMesh(jg, jm, n);
      for (let k = 0; k < n; k++) { const t = (k / (n - 1) - .5) * 2, x = p.x + t * 95, z = p.z + Math.sin(t * 2.2) * 12; jets.push([x, z, k]); }
      sc.add(im);
      ticks.push((dt, t) => { jets.forEach(([x, z, k]) => { const hh = 6 + 34 * Math.max(0, Math.sin(t * 1.6 + k * .45)) ** 2; m4.compose(v3.set(x, .1, z), q.identity(), s3.set(1, hh, 1)); im.setMatrixAt(k, m4); }); im.instanceMatrix.needsUpdate = true; });
      // the resort: a gently curved slab behind the lake
      const st = STYLES.strip, mat = litMat(st, { color: 0xf2e6d2 });
      const dz = cz - p.z, dx = cx - p.x, l = Math.hypot(dx, dz) || 1, ux = -dx / l, uz = -dz / l;
      for (let k = -3; k <= 3; k++) { const x = p.x + ux * 150 + uz * k * 30, z = p.z + uz * 150 - ux * k * 30 + Math.abs(k) * 6; const t = new T.Mesh(towerBox(32, 120 - Math.abs(k) * 9, 22, st), mat); t.position.set(x, (120 - Math.abs(k) * 9) / 2, z); t.rotation.y = Math.atan2(ux, uz) + k * .08; sc.add(t); reserve(x, z, 22); }
    },
    /* Las Vegas: resorts you can name at a glance, and the signs */
    stripIcons() {
      const put = (at, r, fn) => { const p = clearSpot(where(at), r, true); if (!p) return; const g = new T.Group(); fn(g); g.position.set(p.x, 0, p.z); faceTrack(g, p); sc.add(g); reserve(p.x, p.z, r); };
      const add = (g, geo, m, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
      put({ at: 9, off: 80 }, 46, g => {   // the black glass pyramid and its beam
        const py = add(g, new T.ConeGeometry(60, 66, 4), std(0x15171d, { metalness: .8, roughness: .15, envMap: envTex }), 0, 33, 0); py.rotation.y = Math.PI / 4;
        for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4, e = new T.Mesh(new T.CylinderGeometry(.35, .35, 88, 4), glow(0xffe2a0, 2)), A = new T.Vector3(Math.cos(a) * 60, 0, Math.sin(a) * 60), d = new T.Vector3(0, 66, 0).sub(A); e.position.copy(A).addScaledVector(d, .5); e.quaternion.setFromUnitVectors(up, d.clone().normalize()); e.scale.y = d.length() / 88; e.rotation; g.add(e); }
        add(g, new T.CylinderGeometry(7, 1.4, 700, 12, 1, true), new T.MeshBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: .16, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false }), 0, 416, 0);
      });
      put({ at: 5, off: 60 }, 34, g => {   // the half-size Eiffel Tower
        const m = glow(0xe0a24a, .8), leg = (r0, y0, r1, y1, w) => { for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const A = new T.Vector3(a * r0, y0, b * r0), B = new T.Vector3(a * r1, y1, b * r1), d = B.clone().sub(A), o = new T.Mesh(new T.BoxGeometry(w, d.length(), w), m); o.position.copy(A).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(up, d.normalize()); g.add(o); } };
        leg(24, 0, 14, 28, 5); leg(14, 28, 7.5, 58, 3.6); leg(7.5, 58, 2, 120, 2); leg(2, 120, .6, 150, 1);
        add(g, new T.BoxGeometry(34, 3, 34), m, 0, 28, 0); add(g, new T.BoxGeometry(19, 2.6, 19), m, 0, 58, 0); add(g, new T.BoxGeometry(6, 4, 6), glow(0xffe6b0, 2), 0, 121, 0);
        for (let y = 66; y < 118; y += 8) { const w = lerp(15, 4, (y - 58) / 62); add(g, new T.BoxGeometry(w, .6, w), m, 0, y, 0); }
      });
      put({ side: 'N', d: 90, lat: -260 }, 26, g => {   // the tall observation tower
        add(g, new T.CylinderGeometry(5, 12, 230, 12), std(0xd9d6d0, { emissive: 0x6a5a90, emissiveIntensity: .5 }), 0, 115, 0); add(g, new T.CylinderGeometry(22, 9, 18, 24), std(0x2a2f3a, { metalness: .6 }), 0, 236, 0);
        [229, 237, 245].forEach((y, k) => add(g, new T.TorusGeometry([14, 19, 22][k], .7, 5, 32).rotateX(Math.PI / 2), glow([0xff3a6a, 0xffc04a, 0x4ad8ff][k], 2.4), 0, y, 0)); add(g, new T.CylinderGeometry(.6, 2, 50, 6), glow(0xff4050, 1.4), 0, 270, 0);
      });
      put({ at: 4, off: 60, along: 260 }, 44, g => {   // a curved golden resort
        const st = STYLES.gold, m = litMat(st, { metalness: .5, roughness: .25 }); for (let k = -3; k <= 3; k++) { const b = add(g, towerBox(22, 118, 18, st), m, k * 19, 59, -Math.pow(Math.abs(k), 1.7) * 2.6); b.rotation.y = -k * .13; }
        add(g, new T.BoxGeometry(142, 3, 20), glow(0xffcf6a, 2), 0, 120, -6);
      });
      // roadside signs
      const words = [['CASINO', '#ff3a6a'], ['RESORT', '#ffc04a'], ['SHOWS', '#4ad8ff'], ['HOTEL', '#ff7ad9'], ['LUCKY 7', '#ffe06a'], ['POKER', '#7aff9a'], ['BUFFET', '#ff8a3a'], ['WELCOME', '#ffffff']];
      let n = 0;
      for (let i = 0; i < N && n < 16; i += Math.round(N / 26)) {
        const sg = outSign(i), o = sg * (G.wallOffA[i] + 9), x = px[i] + nx[i] * o, z = pz[i] + nz[i] * o;
        if (distTrack(x, z, 40) < halfW + 11 || reserved(x, z, 5) || (G.tunnel && G.tunnel[i])) continue;
        const [w, c1] = words[n++ % words.length], t = tex(512, 192, (c, W, H) => { c.fillStyle = '#0c0a14'; c.fillRect(0, 0, W, H); c.strokeStyle = c1; c.lineWidth = 8; c.strokeRect(12, 12, W - 24, H - 24); c.font = 'bold 104px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = c1; c.shadowColor = c1; c.shadowBlur = 22; c.fillText(w, W / 2, H / 2 + 6, W - 60); for (let k = 0; k < 26; k++) { c.fillStyle = '#fff6d0'; c.beginPath(); c.arc(20 + k * (W - 40) / 25, 8, 4, 0, 7); c.arc(20 + k * (W - 40) / 25, H - 8, 4, 0, 7); c.fill(); } });
        const g = new T.Group(), face = new T.MeshBasicMaterial({ map: t }), side2 = std(0x20222a), b = add(g, new T.BoxGeometry(13, 5, .8), [side2, side2, side2, side2, face, face], 0, 12.5, 0); void b;
        [-4, 4].forEach(a => add(g, new T.CylinderGeometry(.22, .28, 10, 6), side2, a, 5, 0));
        g.position.set(x, 0, z); g.rotation.y = Math.atan2(G.tx[i], G.tz[i]) + Math.PI + sg * .35; sc.add(g); reserve(x, z, 7);
      }
    },
    /* Montréal: bridges from the island to the shore */
    bridge(p, o = {}) {
      const [dx, dz] = unit(DIR[o.dir || 'N']);
      let x = p.x, z = p.z, s = 0, enter = null, exit = null;
      for (; s < 1500; s += 6) { const X = p.x + dx * s, Z = p.z + dz * s, w = isWater(X, Z, 0); if (w && !enter) enter = s; if (!w && enter) { exit = s; break; } }
      if (enter == null || exit == null) return;
      const a = enter - 30, bLen = exit - enter + 60, mx = p.x + dx * (a + bLen / 2), mz = p.z + dz * (a + bLen / 2), ang = Math.atan2(dx, dz);
      const g = new T.Group(), cm = std(0xc8c6c0), H = o.kind === 'truss' ? 22 : 10;
      const deck = new T.Mesh(new T.BoxGeometry(18, 2, bLen), cm); deck.position.y = H; g.add(deck);
      for (let t = -bLen / 2 + 30; t < bLen / 2 - 20; t += o.kind === 'truss' ? 80 : 45) { const pier = new T.Mesh(new T.BoxGeometry(14, H, 5), cm); pier.position.set(0, H / 2, t); g.add(pier); }
      if (o.kind === 'truss') {   // the Jacques-Cartier: green steel truss
        const tm = std(0x3f6e5a, { metalness: .5, roughness: .5 });
        [-9, 9].forEach(sx => { const top = new T.Mesh(new T.BoxGeometry(1.8, 1.8, bLen), tm); top.position.set(sx, H + 14, 0); g.add(top); for (let t = -bLen / 2; sx > 0 && t < bLen / 2; t += 24) { const x = new T.Mesh(new T.BoxGeometry(18, 1.1, 1.1), tm); x.position.set(0, H + 14, t); g.add(x); }
          for (let t = -bLen / 2; t < bLen / 2; t += 12) { const dgl = new T.Mesh(new T.BoxGeometry(1.2, 18.5, 1.2), tm); dgl.position.set(sx, H + 7, t + 6); dgl.rotation.x = ((t / 12) | 0) % 2 ? .7 : -.7; g.add(dgl); } });
      }
      // approach ramps bring both ends down to the ground, wherever the track leaves room
      for (const e of [-1, 1]) { const L = 90; let free = true; for (let t = 0; t <= L; t += 15) if (distTrack(mx + dx * e * (bLen / 2 + t), mz + dz * e * (bLen / 2 + t), 40) < G.wallOff + 14) free = false;
        const r = new T.Mesh(new T.BoxGeometry(18, 2, Math.hypot(L, H)), cm);
        if (free) { r.position.set(0, H / 2, e * (bLen / 2 + L / 2)); r.rotation.x = e * Math.atan2(H, L); g.add(r); reserve(mx + dx * e * (bLen / 2 + L / 2), mz + dz * e * (bLen / 2 + L / 2), L / 2); }
        else { const ab = new T.Mesh(new T.BoxGeometry(20, H + 1, 10), cm); ab.position.set(0, H / 2, e * bLen / 2); g.add(ab); } }
      g.position.set(mx, 0, mz); g.rotation.y = ang; g.traverse(m => m.castShadow = true); sc.add(g);
      void x; void z;
    },
  };

  /* =================== BUILD ORDER =================== */
  // 1. landmarks claim their ground first
  (env.landmarks || []).forEach(([name, at, opt]) => {
    try {
      if (!LM[name]) return;
      if (name === 'hotelBridge' || name === 'stripIcons' || name === 'shanghaiStands' || name === 'runways' || name === 'banking') LM[name]();
      else if (name === 'oldCity' || name === 'foroSol') LM[name](at);
      else if (name === 'bellagio') LM[name](at);
      else LM[name](where(at), opt);
    } catch (e) { console.warn('landmark', name, e); }
  });
  // 2. boats (now that piers and rocks are known)
  boatJobs.forEach(f => { try { f(); } catch (e) { console.warn('boats', e); } });
  // 3. infrastructure: car parks, pitches
  (env.lots || []).forEach(l => { try { lot(l); } catch (e) { console.warn('lot', e); } });
  if (env.sports) sports(env.sports);
  // 4. towns and cities
  [].concat(env.fill || []).forEach(F => cityGrid(F, F.style));
  if (env.sheds) scatterBlocks({ ...env.sheds, h: [8, 15] }, 'shed', [36, 90], [26, 60], 20);
  (env.houses || []).forEach(houses);
  [].concat(env.sky_line || []).forEach(Sl => scatterBlocks(Sl, Sl.style, [24, 55], [24, 55], 60));
  /** hillside city: rows of blocks on terraces, each with its own street, stepping up the slope */
  if (layers.some(l => l.slope)) {
    const list = [];
    for (let rr = R * .4; rr < R + 640 && list.length < 1000; rr += 33) {
      let a = rnd(0, .1), side = 0;
      while (a < 6.283) {
        const w = rnd(15, 25), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, y = hAt(x, z), da = (w + 3) / rr; a += da;
        if (y < 3 || y > 200) continue;
        if (++side % 9 === 0) continue;                                  // stairs and lanes between the blocks
        if (df(x, z) < G.wallOff + 24 || reserved(x, z, 8) || isWater(x, z, 10)) continue;
        list.push([x, z, w, rnd(13, 17), rnd(14, 34), Math.PI / 2 - a, y - 7]);
        const ux = -Math.sin(a), uz = Math.cos(a), X = cx + Math.cos(a) * (rr - 15), Z = cz + Math.sin(a) * (rr - 15);
        if (df(X, Z) > G.wallOff + 12) { slab(X, Z, ux, uz, w + 5, 6.5, 0x6b6c70, .25); slab(cx + Math.cos(a) * (rr - 10.5), cz + Math.sin(a) * (rr - 10.5), ux, uz, w + 5, 3, 0xcabfa8, .3); }
      }
    }
    list.forEach(b => reserve(b[0], b[1], 11));
    blocks(list, env.slopeStyle || 'mixed', false);
  }
  /** green squares in the paved cities */
  if (env.parks) {
    const F = (x, z) => Math.min((fbm(x / 130 + 40, z / 130) - .54) * 260, df(x, z) - G.wallOff - 7, env.parks - df(x, z)), box = [minX - env.parks, minZ - env.parks, maxX + env.parks, maxZ + env.parks], B = bake((x, z) => Math.min(F(x, z), isWater(x, z, 8) || hAt(x, z) > 2 ? -9 : 99), box, 8);
    isoMesh(B, box, 8, -.02, new T.MeshStandardMaterial({ color: new T.Color(0x5b8a3c).multiply(new T.Color(nightTint)), roughness: 1, side: T.DoubleSide }), 0);
    for (let t = 0, n = 0; t < 6000 && n < 420; t++) { const x = rnd(box[0], box[2]), z = rnd(box[1], box[3]); if (B(x, z) < 5 || !treeOK(x, z, G.wallOff + 9)) continue; addTree(env.trees && env.trees[0] === 'palm' && Math.random() < .5 ? 'palm' : 'broad', x, z); n++; }
  }
  // 5. farmland (fills what's left; parcels are reserved so trees end up along the hedges)
  if (env.fields) fields(env.fields);
  // 6. trees: forests and woods, palms along promenades, then the scatter near the track
  (env.woods || []).forEach(woods);
  (env.forest || []).forEach(forest);
  shoreFns.forEach(s => s.pts().forEach(([x, z]) => { if (treeOK(x, z, G.wallOff + 4, 1.5)) addTree(s.kind, x, z); }));
  if (env.trees) {
    const [kind, count] = env.trees, spread = env.line ? 260 : 420;
    let n = 0;
    for (let tries = 0; tries < count * 18 && n < count; tries++) {
      const x = rnd(minX - spread, maxX + spread), z = rnd(minZ - spread, maxZ + spread);
      if (distTrack(x, z, G.wallOff + 40) < G.wallOff + (env.line ? 9 : 26) || isWater(x, z, 6) || reserved(x, z, 2.5)) continue;
      if (env.line && distTrack(x, z, 60) > G.wallOff + 14 && Math.random() < .85) continue; // street circuits: trees mostly along boulevards
      addTree(kind, x, z); n++;
    }
  }
  renderHouses(); renderCars(); renderPave(); renderTrees();

  /* =================== CATCH FENCES (street circuits) =================== */
  if (env.fence) {
    const ft = tex(64, 64, (c, w, h) => {
      c.clearRect(0, 0, w, h); c.strokeStyle = 'rgba(200,205,210,.9)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(w, h); c.moveTo(w, 0); c.lineTo(0, h); c.stroke();
    });
    ft.repeat.set(1, 1);
    const fm = new T.MeshStandardMaterial({ map: ft, transparent: true, alphaTest: .3, side: T.DoubleSide, roughness: .6, metalness: .5, depthWrite: false });
    const posts = [];
    [1, -1].forEach((sg, si) => {
      const pos = [], uv = [];
      for (let i = 0; i < N; i++) {
        if (G.wallGap[si][i] || G.py[i] > .25 || (G.tunnel && G.tunnel[i])) continue;
        const j = (i + 1) % N, oi = sg * (G.wo ? G.wo(i, sg) : G.wallOffA[i]), oj = sg * (G.wo ? G.wo(j, sg) : G.wallOffA[j]);
        const A = [px[i] + nx[i] * oi, 1.15, pz[i] + nz[i] * oi], C = [px[j] + nx[j] * oj, 1.15, pz[j] + nz[j] * oj];
        const top = 4.6;
        pos.push(...A, ...C, A[0], top, A[2], A[0], top, A[2], ...C, C[0], top, C[2]);
        const u0 = i * G.ds / 2.4, u1 = (i + 1) * G.ds / 2.4, vt = (top - 1.15) / 2.4;
        uv.push(u0, 0, u1, 0, u0, vt, u0, vt, u1, 0, u1, vt);
        if (i % 3 === 0) posts.push(A);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      sc.add(new T.Mesh(g, fm));
    });
    const pm = new T.InstancedMesh(new T.CylinderGeometry(.06, .06, 3.6, 5), std(0x6a6e75, { metalness: .6, roughness: .4 }), posts.length);
    posts.forEach((p, k) => { m4.compose(v3.set(p[0], 2.9, p[2]), q.identity(), s3.set(1, 1, 1)); pm.setMatrixAt(k, m4); });
    sc.add(pm);
  }

  /* =================== FLOODLIGHT PYLONS (Bahrain, Lusail) =================== */
  if (env.floods) {
    const every = Math.max(4, Math.round(env.floods / G.ds)), spots = [];
    for (let i = 0, k = 0; i < N; i += every, k++) {
      const sg = k % 2 ? 1 : -1, o = sg * (G.wallOff + 16), x = px[i] + nx[i] * o, z = pz[i] + nz[i] * o;
      if (distTrack(x, z, 40) < G.wallOff + 10 || reserved(x, z, 4)) continue;
      spots.push([x, z, Math.atan2(-sg * nx[i], -sg * nz[i])]);
    }
    const H = 34, mast = new T.InstancedMesh(new T.CylinderGeometry(.35, .6, H, 6), std(0x8a8f96, { metalness: .6, roughness: .45 }), spots.length);
    const head = new T.InstancedMesh(new T.BoxGeometry(7, 3, .8), glow(0xfff6e0, night ? 2.2 : .4), spots.length);
    const pool = new T.InstancedMesh(new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: tex(128, 128, (c, w) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(.5, '#666'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, w, w); }), color: 0xffe9c0, transparent: true, opacity: night ? .3 : 0, depthWrite: false, blending: T.AdditiveBlending }), spots.length);
    spots.forEach(([x, z, a], k) => {
      q.setFromAxisAngle(v3.set(0, 1, 0), a);
      m4.compose(v3.set(x, H / 2, z), q, s3.set(1, 1, 1)); mast.setMatrixAt(k, m4);
      m4.compose(v3.set(x, H, z), q, s3.set(1, 1, 1)); head.setMatrixAt(k, m4);
      m4.compose(v3.set(x, .06, z), q, s3.set(62, 1, 62)); pool.setMatrixAt(k, m4);
    });
    sc.add(mast, head, pool);
  }

  /* =================== TUNNEL (Monaco) =================== */
  if (G.tunnel) {
    const inT = i => G.tunnel[i], H = 6.6, w = halfW + 2.5;
    const conc = new T.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: T.DoubleSide });
    [1, -1].forEach(sg => { const m = new T.Mesh(G.wallRibbon(sg * w, H, inT, () => new T.Color(0xcfcac0)), conc); m.castShadow = true; m.receiveShadow = true; sc.add(m); });
    const roof = new T.Mesh(G.flatRibbon(-w - .5, w + .5, H, inT, null), new T.MeshStandardMaterial({ color: 0x8d8a84, roughness: .95, side: T.DoubleSide }));
    roof.castShadow = true; roof.receiveShadow = true; sc.add(roof);
    const lamps = [];
    for (let i = 0; i < N; i += 3) if (inT(i)) for (const o of [-4.5, 4.5]) lamps.push([px[i] + nx[i] * o, pz[i] + nz[i] * o, Math.atan2(G.tx[i], G.tz[i])]);
    const lm = new T.InstancedMesh(new T.BoxGeometry(.5, .12, 2.2), new T.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffe6b0, emissiveIntensity: 3 }), lamps.length);
    lamps.forEach(([x, z, r], k) => { q.setFromAxisAngle(up, r); m4.compose(v3.set(x, H - .1, z), q, s3.set(1, 1, 1)); lm.setMatrixAt(k, m4); });
    sc.add(lm);
    // the hotel built on top of the tunnel
    const [s0, len] = G.tunnelRange, mid = (s0 + Math.floor(len / 2)) % N, list = [];
    for (let d = -len / 2 + 10; d < len / 2 - 10; d += 22) {
      const i = (mid + Math.round(d) + N) % N;
      list.push([px[i] + nx[i] * 6, pz[i] + nz[i] * 6, 24, 34, rnd(14, 22), Math.atan2(G.tx[i], G.tz[i]), H + .5]);
    }
    blocks(list, 'modern');
  }

  let t = 0;
  return { tick: dt => { t += dt; ticks.forEach(f => f(dt, t)); } };
}

window.PW_WORLD = {
  env: id => ENV[id] || {},
  sky: id => SKY[(ENV[id] || {}).sky] || null,
  build,
};
})();
