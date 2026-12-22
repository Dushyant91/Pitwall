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
  desertNight: { top: 0x03040c, hor: 0x2a2433, sun: 0xeef0ff, sunI: 2.2, hemi: [0x9a96b4, 1.2], fog: [320, 1500], exp: 1.15, clouds: 0, cloudCol: '#000' },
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
    landmarks: [['shanghaiStands']],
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
    forest: [{ zone: { pos: { at: 0, along: 120, pit: 70 }, r: 150 }, n: 90, kind: 'palm' }, { zone: { ring: [60, 700] }, n: 380, kind: 'shrub' }],
    lots: [{ at: { at: 1, along: -60, pit: 170 }, w: 170, d: 90 }],
    landmarks: [['desertTower', { at: 0, along: 110, pit: 95 }]],
  },
  /* 05 Jeddah — Red Sea waterfront street circuit: corniche, palms, hotels and apartments */
  sau: { sky: 'night', ground: 'urban', fence: true,
    water: [{ type: 'sea', side: 'W', margin: 34, quay: true, promenade: 'palm', boats: 8 }],
    trees: ['palm', 140],
    line: { style: 'modern', h: [10, 30], gap: .45, sides: 'E' },
    fill: { style: 'modern', zone: { side: 'E', d: [60, 380], lat: 900 }, n: 160, h: [14, 60] },
    sky_line: { style: 'glass', zone: { side: 'E', d: [420, 800], lat: 900 }, n: 90, h: [60, 230] },
  },
  /* 06 Miami — stadium campus, parking, palms, and the ARTIFICIAL marina (painted, no real water) */
  mia: { sky: 'tropical', ground: 'grass', fence: true,
    water: [{ type: 'rect', look: 'vinyl', at: { at: 12, off: 70 }, w: 46, l: 160, edge: 'stone', boats: 9 }],
    trees: ['palm', 260],
    lots: [{ at: { at: 1, off: 110 }, w: 160, d: 110 }, { at: { at: 7, off: 110 }, w: 170, d: 110 }, { at: { at: 9, off: 120 }, w: 160, d: 100 },
           { at: { at: 3, off: -60 }, w: 90, d: 60 }, { at: { at: 13, off: 120 }, w: 120, d: 90 }],
    houses: [{ zone: { ring: [300, 760] }, n: 1300, style: 'florida', even: true }],
    landmarks: [['stadium', { inner: true }, { name: 'hardRock' }]],
  },
  /* 07 Montréal — island park in the Saint Lawrence, bridges, skyline across the water */
  can: { sky: 'clear', ground: 'park',
    water: [{ type: 'land', side: 'N', d: 300, wob: 60 }, { type: 'land', side: 'S', d: 720, wob: 80 },
            { type: 'land', blob: { at: { side: 'E', d: 80, lat: -260 }, r: 190, sx: 1.6, sz: .8, rot: -.4 } },
            { type: 'island', margin: 135, edge: 'bank' },
            { type: 'rect', name: 'basin', alongStraight: { from: 7, to: 12, out: 40 }, w: 52, edge: 'stone' }],    // Olympic rowing basin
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
    trees: ['umbrella', 150],
    forest: [{ zone: { ring: [200, 1400] }, n: 500, kind: 'umbrella', onHills: true }],
    fields: { palette: 'es', zone: { ring: [100, 620] }, cell: [80, 55] },
    sheds: { zone: { side: 'S', d: [100, 460], lat: 800 }, n: 40 },
    houses: [{ zone: { side: 'W', d: [140, 520], lat: 500 }, n: 340, style: 'spain' }, { zone: { side: 'E', d: [260, 620], lat: 500 }, n: 220, style: 'spain' }],
    lots: [{ at: { at: 0, along: 60, stand: 140 }, w: 180, d: 100 }, { at: { at: 7, off: 110 }, w: 140, d: 90 }],
  },
  /* 10 Red Bull Ring — Alpine foothill valley: green slopes, forest, farms, mountains on the horizon */
  aut: { sky: 'alpine', ground: 'grass',
    terrain: [{ type: 'alps', h: 950, gap: 180, biome: 'alpine' }],
    trees: ['spruce', 220],
    forest: [{ zone: { ring: [180, 2000] }, n: 2600, kind: 'spruce', onHills: true, band: [12, 520] }],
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
    woods: [{ ring: [40, 700], cover: .5, n: 2200, kind: 'broad', floor: 0x34552a }],
    forest: [{ zone: { ring: [150, 1500] }, n: 1500, kind: 'broad', onHills: true, cover: .55 }],
    fields: { palette: 'hu', zone: { ring: [60, 220] }, cell: [80, 60] },
    houses: [{ zone: { side: 'NE', d: [180, 520], lat: 400 }, n: 260, style: 'hungary' }],
    lots: [{ at: { at: 0, along: 30, stand: 130 }, w: 170, d: 100 }],
  },
  /* 14 Zandvoort — North Sea dunes, dune grass, coastal woodland, low-rise seaside town */
  ned: { sky: 'overcast', ground: 'dunes',
    terrain: [{ type: 'dunes', h: 32, gap: 60 }],
    water: [{ type: 'sea', side: 'W', margin: 140 }],
    trees: ['pine', 60],
    forest: [{ zone: { side: 'E', d: [60, 600], lat: 700 }, n: 900, kind: 'pine' }, { zone: { ring: [25, 520] }, n: 2600, kind: 'marram' }, { zone: { ring: [40, 500] }, n: 500, kind: 'shrub' }],
    houses: [{ zone: { side: 'N', d: [60, 380], lat: 380 }, n: 300, style: 'dutch' }],
    fill: { style: 'modern', zone: { side: 'NW', d: [40, 160], lat: 220 }, n: 24, h: [24, 48] },        // seafront apartment blocks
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
    fields: { palette: 'es', zone: { side: 'E', d: [60, 520], lat: 700 }, cell: [120, 80], hedge: false },
    fill: { style: 'modern', zone: { side: 'N', d: [80, 520], lat: 800 }, n: 170, h: [18, 50], grid: true },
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
    fill: [{ style: 'mixed', zone: { side: 'N', d: [40, 360], lat: 800 }, n: 140, h: [14, 50] }, { style: 'mixed', zone: { inner: true }, n: 120, h: [12, 36] }],
    sky_line: { style: 'glass', zone: { side: 'NE', d: [260, 600], lat: 500 }, n: 60, h: [60, 190] },
    landmarks: [['oldCity', { from: 3, to: 6 }], ['flameTowers', { side: 'NW', d: 220 }]],
  },
  /* 18 Singapore — Marina Bay: skyline, Marina Bay Sands, the Flyer, Gardens by the Bay, tropical planting */
  sgp: { sky: 'humidNight', ground: 'urban', fence: true,
    water: [{ type: 'blob', name: 'bay', at: { side: 'E', d: 260 }, r: 270, sx: .95, sz: 1.25, edge: 'quay', promenade: 'broad' },
            { type: 'channel', path: [{ side: 'W', d: 260, lat: 40 }, { at: 1, off: 30 }, { at: 3, off: -40 }, { at: 6, off: -10 }, { side: 'E', d: 220 }], w: 30, edge: 'quay' }],   // Singapore River into the bay
    trees: ['broad', 200],
    line: { style: 'glass', h: [30, 120], gap: .3, sides: 'both' },
    fill: { style: 'glass', zone: { ring: [30, 360] }, n: 130, h: [40, 170] },
    sky_line: { style: 'glass', zone: { side: 'W', d: [250, 600], lat: 700 }, n: 110, h: [100, 280] },
    landmarks: [['bayTowers', { side: 'E', d: 590 }], ['supertrees', { side: 'SE', d: 520 }], ['ferrisWheel', { side: 'NE', d: 130 }, { r: 56 }], ['esplanade', { at: 7, off: 60 }]],
  },
  /* 19 COTA — rolling semi-rural Texas: dry grass, scattered live oaks, the observation tower */
  usa: { sky: 'clear', ground: 'dry',
    terrain: [{ type: 'hills', h: 55, gap: 160, biome: 'dry' }],
    trees: ['oak', 120],
    forest: [{ zone: { ring: [80, 1400] }, n: 900, kind: 'oak', clumps: true, onHills: true }],
    lots: [{ at: { at: 0, along: 60, stand: 150 }, w: 200, d: 110 }, { at: { at: 12, off: 120 }, w: 200, d: 120 }, { at: { at: 4, off: 120 }, w: 160, d: 100 }, { at: { at: 9, off: 120 }, w: 150, d: 100 }],
    houses: [{ zone: { side: 'NW', d: [700, 1100], lat: 700 }, n: 260, style: 'texas' }],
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
    landmarks: [['foroSol', { from: 7, to: 9 }], ['peak', { side: 'SE', d: 2100 }]],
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
    fill: { style: 'modern', zone: { ring: [80, 520] }, n: 90, h: [12, 40] },
    sky_line: { style: 'strip', zone: { side: 'N', d: [200, 520], lat: 900 }, n: 70, h: [80, 230] },
    lots: [{ at: { at: 9, off: 110 }, w: 160, d: 110 }, { at: { at: 1, off: 110 }, w: 140, d: 100 }],
    landmarks: [['giantSphere', { inner: true }], ['bellagio', 'fountains']],
  },
  /* 23 Lusail — floodlit circuit in flat arid land; Lusail city (and its marina) only in the wider distance */
  qat: { sky: 'desertNight', ground: 'desert', floods: 95,
    terrain: [{ type: 'dunes', h: 14 }],
    lawns: [{ at: { at: 0, along: 100, pit: 60 }, r: 150 }],
    trees: ['palm', 50],
    forest: [{ zone: { ring: [60, 700] }, n: 300, kind: 'shrub' }],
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
  const tex = (w, h, draw, rx = 1, ry = 1) => G.tex(w, h, draw, rx, ry);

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
      sp.position.set(cx + Math.cos(a) * d, rnd(260, 620), cz + Math.sin(a) * d);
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
  const waterCol = night ? 0x14304f : env.sky === 'dusk' ? 0x2a5a80 : env.sky === 'overcast' ? 0x3d5867 : 0x1d5f86;
  const waterMat = new T.MeshStandardMaterial({
    color: waterCol, roughness: .1, metalness: .15, normalMap: waterNormal, normalScale: new T.Vector2(.45, .45),
    envMap: envTex, envMapIntensity: night ? 1.4 : 1.1, side: T.DoubleSide,
    emissive: night ? 0x0a1a33 : 0x000000, emissiveIntensity: night ? .8 : 0,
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
    let shore = cols.map(e => (e === -Infinity ? glob : e) + w.margin);
    for (let pass = 0; pass < 4; pass++) shore = shore.map((s, i) => Math.max(s, ((shore[i - 1] ?? s) + s + (shore[i + 1] ?? s)) / 3));
    shore = shore.map(s => Math.max(s, glob + w.margin - 140));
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
    else { strip(k => shore[k] - 40, k => shore[k], .01, sandMat); strip(k => shore[k] + 2, k => shore[k] + 40, -.01, new T.MeshStandardMaterial({ color: 0x5d8a8f, roughness: .3, transparent: true, opacity: .55 })); }
    waterTests.push((x, z, pad) => { const u = horiz ? z : x, o = (horiz ? x : z) * sgn; return o > near(u) - pad - (w.quay ? 4 : 40); });
    if (w.promenade) shoreFns.push({ kind: w.promenade, pts: () => { const out = []; for (let u = (horiz ? minZ : minX) - 600; u < (horiz ? maxZ : maxX) + 600; u += 15) out.push(P(u, near(u) - (w.quay ? 11 : 30))); return out; } });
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
      return w.w / 2 - best + (fbm(x / 40, z / 40) - .5) * w.w * .3;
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
  const nightTint = night ? (env.ground === 'urban' ? 0x3c4049 : 0x6a6a70) : 0xffffff;   // matches the ground plane's night shading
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
      if (dunes) h = H * (.5 + .5 * Math.sin(rr / 38 + fbm(ca * 6, sa * 6) * 6)) * fbm(ca * 5, sa * 5 + rr / 300) * rise;
      else if (ridge) h = H * sm * (.3 + .7 * Math.pow(fbm(ca * 9 + 5, sa * 9 + rr / 500), 1.6) * 1.4);
      else {
        h = H * (fbm(ca * 3 + 11, sa * 3 + rr / 900) * .9 + .1) * sm;
        if (alps) h *= .55 + .9 * Math.pow(fbm(ca * 7 + 3, sa * 7 + rr / 400), 2);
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
    const d = df(x, z); h *= .04 + .96 * smooth(clamp((d - G.wallOff - 22) / 70, 0, 1));
    if (h > .3 && waterTests.length) {   // shores slope gently down to the water instead of ending in a cliff
      if (isWater(x, z, 25)) return 0;
      if (isWater(x, z, 80)) h *= .25; else if (isWater(x, z, 160)) h *= .6;
    }
    return h;
  };
  let terrMesh = null;
  if (layers.length) {
    const R0 = Math.min(...layers.map(L => L.R0)), R1 = Math.max(...layers.map(L => L.R1));
    const AS = 260, RS = 52, pos = [], col = [], idx = [];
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
      idx.push(i0, i1, i2, i1, i3, i2);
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
    strip:  { tints: [0xf4e8d8, 0xd4af6a, 0x9fb8d0, 0xe8d0f0, 0xc8e0d8], win: ['#ffd98a', '#ff7ad9', '#7ae8ff', '#fff2a8'], frame: '#0b0b12', rows: 34, cols: 10, lit: .75, neon: true },
    shed:   { tints: [0xd8dadc, 0xbfc4c8, 0xa9b4be, 0xe6e2da, 0x8f9aa6], win: night ? ['#ffe2a0'] : ['#5f6b76'], frame: '#e4e4e4', rows: 3, cols: 5, lit: .3, shed: true },
    riviera:{ tints: [0xf2e6d0, 0xf0d9b5, 0xe8e2d8, 0xf6efe2, 0xdcd0bf, 0xf3dccf, 0xe9d2b4], win: night ? ['#ffcf7a', '#ffe3a8'] : ['#55606a', '#6a737b', '#3f4a54'], frame: '#f4ece0', rows: 12, cols: 6, lit: .6, balcony: true },
    stone:  { tints: [0xd8c49a, 0xcdb68a, 0xe2d2ac, 0xc4ab80], win: night ? ['#ffcf7a'] : ['#4a4236', '#5a4c3a'], frame: '#dccaa0', rows: 4, cols: 4, lit: .5 },
  };
  const facade = st => tex(128, 256, (c, w, h) => {
    c.fillStyle = st.frame; c.fillRect(0, 0, w, h);
    if (st.shed) { c.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 2); }
    const cw = w / st.cols, rh = h / st.rows;
    for (let r = 0; r < st.rows; r++) for (let k = 0; k < st.cols; k++) {
      if (st.shed && r !== 1) continue;
      const on = Math.random() < st.lit;
      c.fillStyle = night ? (on ? st.win[(Math.random() * st.win.length) | 0] : '#0c0f18') : st.win[(Math.random() * st.win.length) | 0];
      c.fillRect(k * cw + cw * .18, r * rh + rh * .22, cw * .64, rh * .56);
      if (st.balcony && !night) { c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(k * cw + cw * .08, r * rh + rh * .74, cw * .84, rh * .1); }
      if (st === STYLES.old && !night) { c.fillStyle = '#6b8a5e'; c.fillRect(k * cw + cw * .08, r * rh + rh * .22, cw * .1, rh * .56); c.fillRect(k * cw + cw * .82, r * rh + rh * .22, cw * .1, rh * .56); }
    }
    if (st.neon) { ['#ff2fd0', '#2fe8ff', '#ffd12f'].forEach((nc, k) => { c.fillStyle = nc; c.fillRect(0, h * (.1 + k * .32), w, 5); }); }
  });
  /** instanced box buildings: list of [x, z, w, d, h, rotY, baseY] */
  function blocks(list, styleName, shadows = true) {
    if (!list.length) return;
    const st = STYLES[styleName] || STYLES.modern, ft = facade(st);
    const mat = new T.MeshStandardMaterial({ map: ft, roughness: styleName === 'glass' ? .25 : .75, metalness: styleName === 'glass' ? .4 : 0,
      emissive: night ? 0xffffff : 0x000000, emissiveMap: night ? ft : null, emissiveIntensity: night ? (st.neon ? 1.4 : .85) : 0, envMap: styleName === 'glass' ? envTex : null });
    const bg = new T.BoxGeometry(1, 1, 1); bg.translate(0, .5, 0);
    const im = new T.InstancedMesh(bg, mat, list.length), col = new T.Color();
    const roofM = st.roof ? new T.InstancedMesh((() => { const g = new T.ConeGeometry(.75, 1, 4, 1); g.rotateY(Math.PI / 4); g.translate(0, .5, 0); return g; })(), std(st.roof, { roughness: .9 }), list.length) : null;
    list.forEach(([x, z, w, d, h, ry, by = 0], k) => {
      q.setFromAxisAngle(up, ry);
      m4.compose(v3.set(x, by, z), q, s3.set(w, h, d)); im.setMatrixAt(k, m4);
      im.setColorAt(k, col.setHex(st.tints[(Math.random() * st.tints.length) | 0]));
      if (roofM) { m4.compose(v3.set(x, by + h, z), q, s3.set(w * 1.02, Math.min(w, d) * .35, d * 1.02)); roofM.setMatrixAt(k, m4); }
    });
    im.castShadow = shadows; im.receiveShadow = true; sc.add(im);
    if (roofM) { roofM.castShadow = shadows; sc.add(roofM); }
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
  const houseLists = {};
  function houses(spec) {
    const st = HOUSE[spec.style] || HOUSE.uk, smp = zone(spec.zone), list = (houseLists[spec.style] = houseLists[spec.style] || []);
    const ga = rnd(0, Math.PI / 2);
    // towns: a few centres (more for big counts), houses gather round them; `scatter` = lone farms
    const centres = [];
    if (!spec.scatter && !spec.even) for (let k = 0, want = Math.max(2, Math.round(spec.n / 45)); k < want * 20 && centres.length < want; k++) {
      const c = smp(); if (!c || df(c[0], c[1]) < G.wallOff + 40 || isWater(c[0], c[1], 20)) continue; centres.push([c[0], c[1], rnd(.6, 1.4)]);
    }
    const spreadR = Math.sqrt(spec.n / Math.max(1, centres.length)) * (st.w[1] + 6) * .75;
    let placed = 0;
    for (let tries = 0; tries < spec.n * 14 && placed < spec.n; tries++) {
      let x, z;
      if (centres.length) { const c = pick(centres), a = rnd(0, 6.2832), d = spreadR * c[2] * Math.sqrt(-Math.log(1 - Math.random() * .98)) * .7; x = c[0] + Math.cos(a) * d; z = c[1] + Math.sin(a) * d; }
      else { const p = smp(); if (!p) continue; [x, z] = p; }
      const w = rnd(st.w[0], st.w[1]), d = rnd(st.d[0], st.d[1]), r = Math.max(w, d) * .6;
      if (df(x, z) < G.wallOff + r + 14 || isWater(x, z, r + 3) || reserved(x, z, r + 1.5)) continue;
      const y = hAt(x, z); if (y > 260) continue;
      reserve(x, z, r);
      list.push([x, y, z, w, d, rnd(st.h[0], st.h[1]), ga + fbm(x / 350, z / 350) * 1.6 + (Math.random() < .5 ? 0 : Math.PI / 2) + rnd(-.06, .06)]);
      placed++;
    }
  }
  function renderHouses() {
    Object.entries(houseLists).forEach(([style, list]) => {
      if (!list.length) return;
      const st = HOUSE[style], n = list.length;
      const bg = new T.BoxGeometry(1, 1, 1); bg.translate(0, .5, 0);
      const walls = new T.InstancedMesh(bg, new T.MeshStandardMaterial({ map: houseTex, roughness: .85, emissive: night ? 0xffffff : 0, emissiveMap: night ? houseTex : null, emissiveIntensity: night ? .3 : 0 }), n);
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
        if (df(X, Z) < G.wallOff + 10 || isWater(X, Z, 4) || hAt(X, Z) > .6) { ok = false; break; }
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
    const pm = new T.InstancedMesh(new T.BoxGeometry(1, .04, 1), new T.MeshStandardMaterial({ map: stripes, roughness: 1 }), list.length), col = new T.Color();
    list.forEach(([x, z, w, d], k) => { q.setFromAxisAngle(up, -ang + (Math.random() < .5 ? 0 : 0)); m4.compose(v3.set(x, .02, z), q, s3.set(w, 1, d)); pm.setMatrixAt(k, m4); pm.setColorAt(k, col.set(pick(pal)).offsetHSL(0, 0, rnd(-.03, .03))); });
    pm.receiveShadow = true; sc.add(pm);
    if (hedges.length) {
      const hm = new T.InstancedMesh(new T.BoxGeometry(1, 2.4, 1), std(0x2f4f24, { roughness: 1, flatShading: true }), hedges.length);
      hedges.forEach(([x, z, w, d], k) => { q.setFromAxisAngle(up, -ang); m4.compose(v3.set(x, 1.2, z), q, s3.set(w, 1, d)); hm.setMatrixAt(k, m4); });
      hm.castShadow = true; sc.add(hm);
      if (F.hedgeTrees) hedges.forEach(([x, z, w, d]) => { if (Math.random() < .35) { const t = rnd(-.45, .45), L = Math.max(w, d); const ox = w > d ? t * L : 0, oz = w > d ? 0 : t * L; addTree(F.hedgeTrees, x + ox * ca - oz * sa, z + ox * sa + oz * ca); } });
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
      const trunks = new T.InstancedMesh(trunkG, std(kind === 'palm' ? 0x8a6d4a : 0x5a3d22, { roughness: 1 }), count);
      const leaves = new T.InstancedMesh(leafG, new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, side: T.DoubleSide }), count);
      const col = new T.Color();
      list.forEach(([x, y, z, k], n) => {
        q.setFromAxisAngle(up, rnd(0, 6.28));
        m4.compose(v3.set(x, y - .3, z), q, s3.set(k, k, k)); trunks.setMatrixAt(n, m4);
        m4.compose(v3.set(x, y - .3 + sh.leafY * k, z), q, s3.set(k, k, k)); leaves.setMatrixAt(n, m4);
        leaves.setColorAt(n, col.setHex(sh.col).offsetHSL(rnd(-.02, .02), 0, rnd(-.06, .06)));
      });
      leaves.castShadow = count < 3000; trunks.castShadow = false;
      if (sh.trunkH > .1) sc.add(trunks);
      sc.add(leaves);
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
      const y = hAt(x, z); if (y < hb0 || y > hb1) continue;
      if (F.onHills === false && y > 1) continue;
      addTree(F.kind, x, z); n++;
    }
  }

  /** woods: patches of dense forest with a dark floor, broken by clearings (noise mask) */
  function woods(W) {
    const [a, b] = W.ring, cover = W.cover == null ? .6 : W.cover, sc0 = W.scale || 220;
    const mask = (x, z) => fbm(x / sc0 + 17, z / sc0 - 5) - (1 - cover) * .9 - .05;   // > 0 = wooded
    const floorF = (x, z) => { const d = df(x, z); return Math.min(mask(x, z) * 120, d - G.wallOff - 6, b - d); };
    const box = [minX - b, minZ - b, maxX + b, maxZ + b];
    const floorMat = new T.MeshStandardMaterial({ color: new T.Color(W.floor || 0x2c4a22).multiply(new T.Color(nightTint)), roughness: 1 });
    isoMesh(bake(floorF, box, 10), box, 10, .004, floorMat, 0);
    let n = 0;
    for (let tries = 0; tries < W.n * 10 && n < W.n; tries++) {
      const x = rnd(box[0], box[2]), z = rnd(box[1], box[3]), d = df(x, z);
      if (d < a || d > b || mask(x, z) < 0 || !treeOK(x, z, G.wallOff + 8)) continue;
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
    amusement(p) {
      LM.ferrisWheel({ x: p.x, z: p.z }, { r: 30 });
      const g = new T.Group(), pts = [];
      for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2, r = 55 + Math.sin(a * 3) * 14; pts.push(new T.Vector3(Math.cos(a) * r, 6 + Math.abs(Math.sin(a * 2.5)) * 22 + (k === 3 ? 12 : 0), Math.sin(a) * r * .6)); }
      const curve = new T.CatmullRomCurve3(pts, true);
      g.add(new T.Mesh(new T.TubeGeometry(curve, 220, .9, 6, true), std(0xd8262e, { metalness: .4 })));
      const sup = []; for (let k = 0; k < 60; k++) { const c = curve.getPointAt(k / 60); sup.push(c); }
      const sm = new T.InstancedMesh(new T.CylinderGeometry(.3, .3, 1, 5), std(0xf2f2f2), sup.length);
      sup.forEach((c, k) => { m4.compose(v3.set(c.x, c.y / 2, c.z), q.identity(), s3.set(1, c.y, 1)); sm.setMatrixAt(k, m4); }); g.add(sm);
      [[-30, 30, 0x2f7de1], [30, 34, 0xf5c518], [0, 50, 0x3bb273]].forEach(([ox, oz, c]) => { const r = new T.Mesh(new T.CylinderGeometry(9, 9, 3, 16), std(c)); r.position.set(ox, 3, oz); g.add(r); const t = new T.Mesh(new T.ConeGeometry(10, 6, 16), std(0xffffff)); t.position.set(ox, 8, oz); g.add(t); });
      g.position.set(p.x + 40, 0, p.z + 10); g.rotation.y = rnd(0, 3); sc.add(g); reserve(p.x + 40, p.z + 10, 70);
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
      const g = new T.Group(), st = STYLES.glass, ft = facade(st);
      const tm = new T.MeshStandardMaterial({ map: ft, emissive: night ? 0xffffff : 0, emissiveMap: night ? ft : null, emissiveIntensity: .9, roughness: .3, metalness: .4 });
      [-38, 0, 38].forEach(o => { const t = new T.Mesh(new T.BoxGeometry(18, 190, 26), tm); t.position.set(o, 95, 0); t.castShadow = true; g.add(t); });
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
    obsTower(p) {
      const g = new T.Group(), red = std(0xc8102e), steel = std(0xdedede, { metalness: .5 });
      const col = new T.Mesh(new T.CylinderGeometry(2.2, 3, 76, 10), steel); col.position.y = 38; g.add(col);
      const deck = new T.Mesh(new T.CylinderGeometry(9, 7, 6, 16), std(0x223040, { metalness: .6, roughness: .2 })); deck.position.y = 70; g.add(deck);
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, ln = new T.Mesh(new T.BoxGeometry(.35, 64, .35), red); ln.position.set(Math.cos(a) * 9, 38, Math.sin(a) * 9); ln.rotation.set(Math.sin(a) * .14, 0, -Math.cos(a) * .14); g.add(ln); }
      // amphitheatre canopy beside the tower
      const amph = new T.Mesh(new T.CylinderGeometry(30, 30, 1, 24, 1, false, 0, Math.PI), std(0xf2f2f2, { side: T.DoubleSide })); amph.position.set(46, 14, 0); amph.rotation.z = .2; g.add(amph);
      g.position.set(p.x, 0, p.z); g.traverse(o => o.castShadow = true); sc.add(g); reserve(p.x + 20, p.z, 50);
    },
    pearlTower(p) {
      const g = new T.Group(), pink = std(0xd84b8a, { metalness: .5, roughness: .25, envMap: envTex }), steel = std(0xd9d9d9, { metalness: .5 });
      [0, 1, 2].forEach(k => { const a = k / 3 * Math.PI * 2, l = new T.Mesh(new T.CylinderGeometry(2.4, 2.4, 110, 8), steel); l.position.set(Math.cos(a) * 9, 55, Math.sin(a) * 9); g.add(l); });
      const core = new T.Mesh(new T.CylinderGeometry(3, 3.6, 300, 10), steel); core.position.y = 150; g.add(core);
      [[24, 100], [15, 250]].forEach(([r, y]) => { const b = new T.Mesh(new T.SphereGeometry(r, 24, 16), pink); b.position.y = y; g.add(b); });
      g.position.set(p.x, 0, p.z); sc.add(g);
    },
    fourTowers(p) {   // Madrid's Cuatro Torres, on the horizon
      const st = STYLES.glass, ft = facade(st), tm = new T.MeshStandardMaterial({ map: ft, roughness: .25, metalness: .4, envMap: envTex });
      [[0, 0, 250], [70, 20, 236], [140, 0, 248], [210, 25, 224]].forEach(([ox, oz, h]) => { const t = new T.Mesh(new T.BoxGeometry(34, h, 34), tm); t.position.set(p.x + ox - 105, h / 2, p.z + oz); sc.add(t); });
    },
    desertTower(p) {   // Sakhir tower beside the paddock
      const g = new T.Group(), sand = std(0xd8c7a3), glass = std(0x1d2a33, { metalness: .7, roughness: .15 });
      const col = new T.Mesh(new T.CylinderGeometry(4, 6, 60, 12), sand); col.position.y = 30; g.add(col);
      const top = new T.Mesh(new T.CylinderGeometry(16, 10, 10, 16), glass); top.position.y = 64; g.add(top);
      const cap = new T.Mesh(new T.CylinderGeometry(17, 17, 2, 16), night ? glow(0xffd28a, 1.2) : sand); cap.position.y = 70; g.add(cap);
      [0, 1, 2, 3].forEach(k => { const b = new T.Mesh(new T.BoxGeometry(30, 10 + k * 2, 22), sand); b.position.set(-40 - k * 34, 5 + k, 0); g.add(b); });   // low paddock buildings
      g.position.set(p.x, 0, p.z); if (p.h != null) g.rotation.y = p.h + Math.PI / 2; g.traverse(o => o.castShadow = true); sc.add(g); reserve(p.x, p.z, 30);
    },
    stadium(p, o = {}) {
      const g = new T.Group(), Rs = Math.min(100, Math.max(62, (p.r || 90) - 30));
      const seats = tex(256, 64, (c, w, h) => { c.fillStyle = '#25262c'; c.fillRect(0, 0, w, h); const cols = o.name === 'hardRock' ? ['#0c6e86', '#f28a2e', '#e6e6e6', '#0c6e86'] : ['#e10600', '#ffffff', '#ffd400', '#2b6cff', '#111']; for (let i = 0; i < 1800; i++) { c.fillStyle = cols[(Math.random() * cols.length) | 0]; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, 8, 1);
      const bowl = new T.Mesh(new T.CylinderGeometry(Rs + 30, Rs, 30, 48, 1, true), new T.MeshStandardMaterial({ map: seats, side: T.DoubleSide, roughness: 1 }));
      bowl.scale.set(1.25, 1, 1); bowl.position.y = 15; g.add(bowl);
      const outer = new T.Mesh(new T.CylinderGeometry(Rs + 32, Rs + 32, 36, 48, 1, true), std(0xdedfe2)); outer.scale.set(1.25, 1, 1); outer.position.y = 18; g.add(outer);
      const roof = new T.Mesh(new T.RingGeometry(Rs + 2, Rs + 36, 48), std(0xf2f2f2, { side: T.DoubleSide })); roof.scale.set(1.25, 1, 1); roof.rotation.x = -Math.PI / 2; roof.position.y = 40; g.add(roof);
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, m = new T.Mesh(new T.CylinderGeometry(1, 1.4, 46, 6), std(0xcfd2d6)); m.position.set(Math.cos(a) * (Rs + 34) * 1.25, 23, Math.sin(a) * (Rs + 34)); g.add(m); }
      const pitch = new T.Mesh(new T.PlaneGeometry(Rs * 1.6, Rs * 1.0), std(0x3f7d34)); pitch.rotation.x = -Math.PI / 2; pitch.position.y = .05; g.add(pitch);
      g.position.set(p.x, 0, p.z); g.rotation.y = rnd(0, Math.PI); g.traverse(m => { m.castShadow = true; m.receiveShadow = true; }); sc.add(g); reserve(p.x, p.z, (Rs + 36) * 1.25);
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
    redRoof(p) {   // Ferrari World: a theme park under a vast swooping red roof
      const shape = new T.Shape(); shape.moveTo(-120, -60); shape.lineTo(120, -60); shape.lineTo(0, 110); shape.lineTo(-120, -60);
      const geo = new T.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }); geo.rotateX(-Math.PI / 2);
      const roof = new T.Mesh(geo, std(0xc4161c, { roughness: .4, metalness: .3 })); roof.position.set(p.x, 26, p.z); roof.castShadow = true; sc.add(roof);
      const base = new T.Mesh(new T.CylinderGeometry(70, 80, 25, 24), std(0xe6e1d8)); base.position.set(p.x, 12.5, p.z - 10); sc.add(base);
      reserve(p.x, p.z, 120);
    },
    hotelBridge() {   // the W Abu Dhabi: a hotel built across the track, with a glowing gridshell canopy
      let best = -1, bk = Infinity;
      for (let i = Math.round(N * .55); i < N * .95; i += 3) { let c = 0; for (let d = -12; d <= 12; d++) c += Math.abs(G.k[(i + d) % N]); if (c < bk && !G.py[i]) { bk = c; best = i; } }
      if (best < 0) return;
      const i = best, h = Math.atan2(G.tx[i], G.tz[i]), g = new T.Group(), side = G.wallOff + 22;
      const bm = std(0xeef0f2, { metalness: .2 });
      [-1, 1].forEach(s => { const t = new T.Mesh(new T.BoxGeometry(32, 34, 46), bm); t.position.set(s * side, 17, 0); g.add(t); });
      const bridge = new T.Mesh(new T.BoxGeometry(side * 2, 7, 22), bm); bridge.position.y = 20; g.add(bridge);
      const grid = tex(128, 128, (c, w, h2) => { c.clearRect(0, 0, w, h2); c.strokeStyle = '#fff'; c.lineWidth = 6; for (let k = 0; k <= 4; k++) { c.beginPath(); c.moveTo(k * 32, 0); c.lineTo(k * 32 - 16, h2); c.moveTo(k * 32 - 16, 0); c.lineTo(k * 32, h2); c.stroke(); } });
      grid.repeat.set(10, 4);
      const canopyM = new T.MeshStandardMaterial({ map: grid, transparent: true, alphaTest: .3, side: T.DoubleSide, color: 0xffffff, emissive: night || env.sky === 'dusk' ? 0x7fd0ff : 0x000000, emissiveMap: grid, emissiveIntensity: 1.6 });
      const canopy = new T.Mesh(new T.CylinderGeometry(side + 12, side + 12, 70, 32, 1, true, -Math.PI / 2.4, Math.PI / 1.2), canopyM);
      canopy.rotation.z = Math.PI / 2; canopy.position.y = 6; canopy.scale.set(1, 1, .5); g.add(canopy);
      g.position.set(px[i], 0, pz[i]); g.rotation.y = h + Math.PI / 2;
      g.traverse(o => { if (o.isMesh && o !== canopy) { o.castShadow = true; o.receiveShadow = true; } });
      sc.add(g); [-1, 1].forEach(s => reserve(px[i] + nx[i] * s * side, pz[i] + nz[i] * s * side, 34));
      ticks.push((dt, t) => { canopyM.emissive.setHSL((t * .03) % 1, .7, .55); });
    },
    /* Shanghai: the giant main grandstand with its two "wing" roofs, the twin towers linked over the
       straight, and the team pavilions standing in the paddock lake */
    shanghaiStands() {
      const i0 = 20, sg = 1, len = 240, h = Math.atan2(G.tx[i0 + 15], G.tz[i0 + 15]);
      const ci = wrap(i0 + Math.round(len / 2 / G.ds) - 20);
      const crowd = tex(512, 64, (c, w, hh) => { c.fillStyle = '#1a1a22'; c.fillRect(0, 0, w, hh); const cols = ['#e10600', '#ffffff', '#ffd400', '#3671c6', '#27f4d2', '#111']; for (let i = 0; i < 1600; i++) { c.fillStyle = pick(cols); c.fillRect(Math.random() * w, Math.random() * hh, 3, 3); } }, 6, 1);
      const g = new T.Group(), conc = std(0xb8b8be, { roughness: .9 }), crowdM = new T.MeshStandardMaterial({ map: crowd, roughness: 1 });
      for (let t = 0; t < 12; t++) {   // tiers step back (+z) and face the track (-z)
        const hh = 2 + t * 2.1, tier = new T.Mesh(new T.BoxGeometry(len, hh, 3.4), [conc, conc, conc, conc, conc, crowdM]);
        tier.position.set(0, hh / 2, t * 3.4); g.add(tier);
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
      const off = halfW + 58;
      g.position.set(px[ci] + nx[ci] * sg * off, 0, pz[ci] + nz[ci] * sg * off); g.rotation.y = Math.atan2(sg * nx[ci], sg * nz[ci]);
      g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g);
      for (let d = -len / 2; d <= len / 2; d += 30) { const j = wrap(ci + Math.round(d / G.ds)); reserve(px[j] + nx[j] * sg * (off + 20), pz[j] + nz[j] * sg * (off + 20), 32); }
      // twin towers either side of the straight, linked by the wing bridge
      const bi = wrap(i0 + Math.round(150 / G.ds)), bh = Math.atan2(G.tx[bi], G.tz[bi]), tg = new T.Group(), wm = std(0xe8eaec, { metalness: .4, roughness: .3 });
      const span = halfW + 40;
      [-1, 1].forEach(s => { const t = new T.Mesh(new T.BoxGeometry(16, 52, 20), std(0x9fb4c4, { metalness: .5, roughness: .2, envMap: envTex })); t.position.set(s * span, 26, 0); tg.add(t); });
      const wing = new T.Mesh(new T.SphereGeometry(1, 32, 12), wm); wing.scale.set(span * 1.25, 5, 26); wing.position.set(0, 54, 0);
      const deck = new T.Mesh(new T.BoxGeometry(span * 2 + 16, 7, 24), wm); deck.position.y = 46; tg.add(deck, wing);
      tg.position.set(px[bi], 0, pz[bi]); tg.rotation.y = bh + Math.PI / 2; tg.traverse(o => o.castShadow = true); sc.add(tg);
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
      const inn = innerSpot(), segs = [], L = Math.max(maxX - minX, maxZ - minZ) * 1.4;
      [0, Math.PI / 3, -Math.PI / 3].forEach((a, k) => {
        const ang = a + .35, ox = inn.x + Math.cos(ang + Math.PI / 2) * (k - 1) * 70, oz = inn.z + Math.sin(ang + Math.PI / 2) * (k - 1) * 70;
        for (let t = -L / 2; t < L / 2; t += 12) {
          const x = ox + Math.cos(ang) * t, z = oz + Math.sin(ang) * t;
          if (distTrack(x, z, 60) < G.wallOff + 18 || isWater(x, z, 4) || (!inside(x, z) && df(x, z) > 90)) continue;   // the airfield is the circuit's own ground
          segs.push([x, z, ang]);
        }
      });
      const rm = new T.InstancedMesh(new T.BoxGeometry(12.4, .05, 28), new T.MeshStandardMaterial({ color: 0xa8a8a2, roughness: 1, map: tex(64, 64, (c, w, h) => { G.noise(c, w, h, '#ffffff', 900, ['#e8e8e4', '#f4f4f0', '#dcdcd6']); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, 0, w, 1); }) }), segs.length);
      segs.forEach(([x, z, a], k) => { q.setFromAxisAngle(up, -a + Math.PI / 2); m4.compose(v3.set(x, .03, z), q, s3.set(1, 1, 1)); rm.setMatrixAt(k, m4); reserve(x, z, 12); });
      rm.receiveShadow = true; sc.add(rm);
    },
    /* Monza: remains of the old high-speed banking, weathered concrete in the trees */
    banking() {
      const inn = innerSpot(), A = (maxX - minX) * .42, B = (maxZ - minZ) * .3, segs = [];
      const cxB = inn.x + (cx - inn.x) * .3, czB = inn.z;
      for (let k = 0; k < 220; k++) {
        const a = k / 220 * Math.PI * 2, x = cxB + Math.cos(a) * A, z = czB + Math.sin(a) * B;
        // the old oval: only its curves were banked
        if (Math.abs(Math.cos(a)) < .55) continue;
        if (distTrack(x, z, 80) < G.wallOff + 14 || isWater(x, z, 8)) continue;
        segs.push([x, z, a]);
      }
      const geoP = [], col = [];
      const conc = new T.Color(0xb3aea2), moss = new T.Color(0x7f8a6a), tmp = new T.Color();
      segs.forEach(([x, z, a]) => {
        const tx = -Math.sin(a) * A, tz = Math.cos(a) * B, tl = Math.hypot(tx, tz), ux = tx / tl, uz = tz / tl, ox = uz, oz = -ux;   // outward normal
        const half = 6.2, w = 14;
        const p0 = [x - ux * half - ox * w / 2, .1, z - uz * half - oz * w / 2], p1 = [x + ux * half - ox * w / 2, .1, z + uz * half - oz * w / 2];
        const p2 = [x - ux * half + ox * w / 2, 9, z - uz * half + oz * w / 2], p3 = [x + ux * half + ox * w / 2, 9, z + uz * half + oz * w / 2];
        geoP.push(...p0, ...p2, ...p1, ...p1, ...p2, ...p3);
        tmp.copy(conc).lerp(moss, Math.random() * .4); for (let k = 0; k < 6; k++) col.push(tmp.r, tmp.g, tmp.b);
        reserve(x, z, 9);
      });
      if (!geoP.length) return;
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(geoP, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
      const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide })); m.castShadow = m.receiveShadow = true; sc.add(m);
    },
    /* Monza: Villa Reale, the neoclassical royal villa at the south end of the park */
    villa(p) {
      const g = new T.Group(), wall = std(0xe9d6b0), roof = std(0x8a8a84);
      const main = new T.Mesh(new T.BoxGeometry(110, 20, 22), wall); main.position.y = 10; g.add(main);
      [-1, 1].forEach(s => { const w = new T.Mesh(new T.BoxGeometry(22, 16, 70), wall); w.position.set(s * 44, 8, 35); g.add(w); const r = new T.Mesh(new T.BoxGeometry(23, 1, 71), roof); r.position.set(s * 44, 16.5, 35); g.add(r); });
      const r0 = new T.Mesh(new T.BoxGeometry(111, 1, 23), roof); r0.position.y = 20.5; g.add(r0);
      const court = new T.Mesh(new T.BoxGeometry(66, .2, 70), std(0xcfc6b0)); court.position.set(0, .1, 35); g.add(court);
      const lawn = new T.Mesh(new T.BoxGeometry(120, .2, 90), std(0x4f8a3a)); lawn.position.set(0, .05, -70); g.add(lawn);
      g.position.set(p.x, 0, p.z); faceTrack(g, p); g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g); reserve(p.x, p.z, 90);
    },
    /* Madrid: IFEMA exhibition halls in two rows along a central boulevard */
    ifema(p) {
      const g = new T.Group(), wall = std(0xd6d8da), roofM = std(0xeef0f2, { metalness: .4, roughness: .35 });
      for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
        const x = (k - 2.5) * 74, z = s * 52;
        const hall = new T.Mesh(new T.BoxGeometry(64, 14, 80), wall); hall.position.set(x, 7, z); g.add(hall);
        const vault = new T.Mesh(new T.CylinderGeometry(32, 32, 80, 16, 1, false, -Math.PI / 2, Math.PI), roofM); vault.rotation.x = Math.PI / 2; vault.scale.set(1, 1, .28); vault.position.set(x, 14, z); g.add(vault);
      }
      const blvd = new T.Mesh(new T.BoxGeometry(460, .1, 22), std(0xbab3a6)); blvd.position.y = .05; g.add(blvd);
      g.position.set(p.x, 0, p.z); g.rotation.y = rnd(-.2, .2); g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g);
      for (let k = -3; k <= 3; k++) reserve(p.x + k * 74, p.z, 60);
    },
    /* Baku: Old City walls along the castle section, the Maiden Tower, and the old town inside */
    oldCity(o) {
      const a = anchorIdx(o.from), b = anchorIdx(o.to), len = wrap(b - a), wallPts = [];
      const sgIn = -outSign(wrap(a + len / 2 | 0));
      for (let d = 0; d <= len; d += 2) { const i = wrap(a + d); const off = sgIn * (G.wallOffA[i] + 4); wallPts.push([px[i] + nx[i] * off, pz[i] + nz[i] * off, Math.atan2(G.tx[i], G.tz[i])]); }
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
      for (let k = 0; k < wallPts.length; k += 18) { const [x, z] = wallPts[k], t = new T.Mesh(new T.CylinderGeometry(4.5, 5, 15, 12), stone); t.position.set(x, 7.5, z); t.castShadow = true; sc.add(t); }
      // the old town behind the wall: low sandstone houses with flat roofs
      const mid = wallPts[wallPts.length >> 1], ci = wrap(a + (len >> 1)), inX = mid[0] + nx[ci] * sgIn * 90, inZ = mid[1] + nz[ci] * sgIn * 90, list = [];
      for (let k = 0; k < 260 && list.length < 120; k++) {
        const x = inX + rnd(-110, 110), z = inZ + rnd(-110, 110), w = rnd(9, 16), d = rnd(9, 16);
        if (distTrack(x, z, 60) < G.wallOffA[ci] + 12 + Math.max(w, d) * .6 || reserved(x, z, Math.max(w, d) * .55) || isWater(x, z, 6)) continue;
        reserve(x, z, Math.max(w, d) * .55); list.push([x, z, w, d, rnd(6, 12), mid[2] + rnd(-.1, .1), 0]);
      }
      blocks(list, 'stone', false);
      // the Maiden Tower near the sea end of the old town
      const end = wallPts[wallPts.length - 1], mx = end[0] + nx[b] * sgIn * 70, mz = end[1] + nz[b] * sgIn * 70;
      const mt = new T.Mesh(new T.CylinderGeometry(8, 9, 24, 20), std(0xbfa274, { roughness: 1 })); mt.position.set(mx, 12, mz); mt.castShadow = true; sc.add(mt);
      const bt = new T.Mesh(new T.BoxGeometry(6, 20, 10), std(0xbfa274, { roughness: 1 })); bt.position.set(mx + 9, 10, mz); sc.add(bt);
      reserve(mx, mz, 14);
    },
    /* Mexico City: the track runs through the Foro Sol baseball stadium — stands on both sides */
    foroSol(o) {
      const a = anchorIdx(o.from), b = anchorIdx(o.to), len = wrap(b - a);
      const crowd = tex(512, 64, (c, w, h) => { c.fillStyle = '#20222a'; c.fillRect(0, 0, w, h); const cols = ['#e10600', '#ffffff', '#00843d', '#ffd400', '#3671c6', '#111']; for (let i = 0; i < 2000; i++) { c.fillStyle = pick(cols); c.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }, 6, 1);
      const crowdM = new T.MeshStandardMaterial({ map: crowd, roughness: 1, side: T.DoubleSide }), conc = std(0xa8a8ae, { roughness: .95, side: T.DoubleSide });
      [1, -1].forEach(side => {
        const pos = [], uv = [], cpos = [];
        for (let d = 0; d < len; d += 2) {
          const i = wrap(a + d), j = wrap(a + d + 2), sgn = outSign(i) * side;
          for (let t = 0; t < 14; t++) {
            const o0 = G.wallOffA[i] + 4 + t * 3, o1 = o0 + 3, y0 = 1 + t * 1.7, y1 = y0 + 1.7;
            const P = (k, o, y) => [px[k] + nx[k] * sgn * o, y, pz[k] + nz[k] * sgn * o];
            const okI = !G.nearTrack(...[px[i] + nx[i] * sgn * o1, pz[i] + nz[i] * sgn * o1], G.wallOffA[i] - 2, i, 40);
            if (!okI) break;
            const A = P(i, o0, y0), B = P(j, o0, y0), C = P(i, o0, y1), D = P(j, o0, y1), E = P(i, o1, y1), F = P(j, o1, y1);
            cpos.push(...A, ...B, ...C, ...C, ...B, ...D);   // riser: fans
            pos.push(...C, ...D, ...E, ...E, ...D, ...F);    // tread
            uv.push(0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1);
            if (t === 0) reserve((A[0] + B[0]) / 2, (A[2] + B[2]) / 2, 3);
          }
        }
        const mk = (p, m, withUv) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); if (withUv) { const u = []; for (let k = 0; k < p.length / 18; k++) u.push(0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); } g.computeVertexNormals(); const me = new T.Mesh(g, m); me.castShadow = me.receiveShadow = true; sc.add(me); };
        mk(cpos, crowdM, true); mk(pos, conc, false);
        for (let d = 0; d < len; d += 4) { const i = wrap(a + d), sgn = outSign(i) * side; reserve(px[i] + nx[i] * sgn * (G.wallOffA[i] + 25), pz[i] + nz[i] * sgn * (G.wallOffA[i] + 25), 22); }
      });
      // light towers around the bowl
      const mid = wrap(a + (len >> 1));
      for (let k = 0; k < 6; k++) { const i = wrap(a + Math.round(k / 5 * len)), sgn = outSign(i) * (k % 2 ? 1 : -1), o = G.wallOffA[i] + 50; const t = new T.Mesh(new T.CylinderGeometry(.8, 1.2, 48, 6), std(0x8f9296)); t.position.set(px[i] + nx[i] * sgn * o, 24, pz[i] + nz[i] * sgn * o); sc.add(t); const hd = new T.Mesh(new T.BoxGeometry(8, 4, 1.5), glow(0xfff4dd, 1.5)); hd.position.set(t.position.x, 49, t.position.z); sc.add(hd); }
      void mid;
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
      const st = STYLES.strip, ft = facade(st), mat = new T.MeshStandardMaterial({ map: ft, color: 0xf2e6d2, emissive: 0xffffff, emissiveMap: ft, emissiveIntensity: night ? .9 : 0 });
      const dz = cz - p.z, dx = cx - p.x, l = Math.hypot(dx, dz) || 1, ux = -dx / l, uz = -dz / l;
      for (let k = -3; k <= 3; k++) { const x = p.x + ux * 150 + uz * k * 30, z = p.z + uz * 150 - ux * k * 30 + Math.abs(k) * 6; const t = new T.Mesh(new T.BoxGeometry(32, 120 - Math.abs(k) * 9, 22), mat); t.position.set(x, (120 - Math.abs(k) * 9) / 2, z); t.rotation.y = Math.atan2(ux, uz) + k * .08; sc.add(t); reserve(x, z, 22); }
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
        [-9, 9].forEach(sx => { const top = new T.Mesh(new T.BoxGeometry(1, 1, bLen), tm); top.position.set(sx, H + 14, 0); g.add(top);
          for (let t = -bLen / 2; t < bLen / 2; t += 12) { const dgl = new T.Mesh(new T.BoxGeometry(.6, 18.5, .6), tm); dgl.position.set(sx, H + 7, t + 6); dgl.rotation.x = ((t / 12) | 0) % 2 ? .7 : -.7; g.add(dgl); } });
      }
      g.position.set(mx, 0, mz); g.rotation.y = ang; g.traverse(m => m.castShadow = true); sc.add(g);
      void x; void z;
    },
  };

  /* =================== BUILD ORDER =================== */
  // 1. landmarks claim their ground first
  (env.landmarks || []).forEach(([name, at, opt]) => {
    try {
      if (!LM[name]) return;
      if (name === 'hotelBridge' || name === 'shanghaiStands' || name === 'runways' || name === 'banking') LM[name]();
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
  [].concat(env.fill || []).forEach(F => scatterBlocks(F, F.style, F.w || [16, 32], F.w || [16, 30], F.minGap || 10));
  if (env.sheds) scatterBlocks({ ...env.sheds, h: [8, 15] }, 'shed', [36, 90], [26, 60], 20);
  (env.houses || []).forEach(houses);
  [].concat(env.sky_line || []).forEach(Sl => scatterBlocks(Sl, Sl.style, [24, 55], [24, 55], 60));
  /** Monaco hillside: terraces of apartment blocks climbing the slope */
  if (layers.some(l => l.slope)) {
    const list = [];
    for (let k = 0; k < 3000 && list.length < 700; k++) {
      const a = rnd(0, 6.28), rr = rnd(R * .4, R + 700), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, y = hAt(x, z);
      if (y < 3 || y > 190 || Math.random() < .1) continue;
      const w = rnd(14, 26);
      if (df(x, z) < G.wallOff + 22 || reserved(x, z, w * .55) || isWater(x, z, 10)) continue;
      reserve(x, z, w * .55);
      list.push([x, z, w, w * rnd(.8, 1.2), rnd(14, 42), Math.atan2(x - cx, z - cz) + rnd(-.2, .2), y - 6]);
    }
    blocks(list, env.slopeStyle || 'mixed', false);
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
  renderHouses(); renderCars(); renderTrees();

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
    const pool = new T.InstancedMesh(new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: night ? .045 : 0, depthWrite: false, blending: T.AdditiveBlending }), spots.length);
    spots.forEach(([x, z, a], k) => {
      q.setFromAxisAngle(v3.set(0, 1, 0), a);
      m4.compose(v3.set(x, H / 2, z), q, s3.set(1, 1, 1)); mast.setMatrixAt(k, m4);
      m4.compose(v3.set(x, H, z), q, s3.set(1, 1, 1)); head.setMatrixAt(k, m4);
      m4.compose(v3.set(x, .05, z), q, s3.set(42, 1, 42)); pool.setMatrixAt(k, m4);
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
