import type { StyleSpecification, LayerSpecification } from 'maplibre-gl';
import type { Palette } from './sun';
import a4 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2?url';
import a6 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-600-normal.woff2?url';
import l4 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-latin-400-normal.woff2?url';
import l6 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-latin-600-normal.woff2?url';
const abs = (u: string) => new URL(u, location.href).href;
const AR = ['U+0600-06FF', 'U+0750-077F', 'U+0870-08FF', 'U+200C-200E', 'U+FB50-FDFF', 'U+FE70-FEFC'];
const W = (...s: number[]): any => ['interpolate', ['exponential', 1.6], ['zoom'], ...s];
const is = (...c: string[]): any => ['match', ['get', 'c'], c, true, false];
const link: any = ['has', 'l'], not = (e: any): any => ['!', e], all = (...e: any[]): any => ['all', ...e];
export const FONT = ['naskh'], BOLD = ['naskhb'];

export function makeStyle(p: Palette, sun: { alt: number; az: number }, o: { three: boolean; lite: boolean; dark: boolean; /** 0 day .. 1 night */ soft?: boolean; lamp?: number; /** size of names and icons */ k?: number; /** driving: only what a driver looks for */ nav?: boolean; data?: Record<string, any> }): StyleSpecification {
  const k = o.k ?? 1, T = (v: any): any => k === 1 ? v : typeof v === 'number' ? +(v * k).toFixed(2) : v[0] === 'interpolate' ? v.map((q: any, i: number) => i > 3 && i % 2 === 0 ? T(q) : q) : v[0] === 'match' ? v.map((q: any, i: number) => typeof q === 'number' && (i === v.length - 1 || i > 2 && i % 2 === 1) ? T(q) : q) : v;
  const geo = (n: string): any => ({ type: 'geojson', data: o.data?.[n] ?? { type: 'FeatureCollection', features: [] } });
  const road = (id: string, f: any, w: any, color: string, minzoom: number, casing?: [string, any]): LayerSpecification[] => {
    const base = { type: 'line' as const, source: 'v', 'source-layer': 'road', filter: all(f, not(['has', 'x']), not(['has', 't'])), minzoom, layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const } };
    return [...(casing ? [{ ...base, id: id + '-c', paint: { 'line-color': casing[0], 'line-width': casing[1] } }] : []), { ...base, id, paint: { 'line-color': color, 'line-width': w } }] as any;
  };
  const roads = [
    road('foot', is('ft'), W(14, .6, 18, 3), p.case, 15),
    road('track', is('tk'), W(13, .5, 18, 4), p.case, 13.5),
    road('svc', is('sv'), W(13, .4, 16, 2.6, 19, 14), p.road, 14, [p.case, W(14, .8, 16, 3.8, 19, 16)]),
    road('res', is('re'), W(12, .4, 14, 1.8, 16, 6, 19, 26), p.road, 12, [p.case, W(13.4, 1, 14, 2.6, 16, 7.4, 19, 29)]),
    road('un', is('un'), W(11, .4, 14, 2.4, 16, 7, 19, 28), p.road, 11, [p.case, W(12.5, 1, 14, 3.4, 16, 8.4, 19, 31)]),
    road('lnk', all(link, is('mw', 'tr', 'pr', 'se', 'te')), W(11, .6, 14, 2.6, 16, 7, 19, 24), p.main, 11, [p.case, W(12, 1.2, 14, 3.8, 16, 8.6, 19, 27)]),
    road('te', all(is('te'), not(link)), W(10, .5, 13, 2, 16, 9, 19, 32), p.main, 10, [p.case, W(11.5, 1.2, 13, 3, 16, 10.6, 19, 35)]),
    road('se', all(is('se'), not(link)), W(9, .5, 13, 2.8, 16, 11, 19, 38), p.main, 9, [p.case, W(10.5, 1.4, 13, 4, 16, 12.8, 19, 41)]),
    road('pr', all(is('pr'), not(link)), W(7, .5, 11, 2, 13, 3.6, 16, 13, 19, 44), p.main, 7, [p.case, W(8.5, 1.3, 11, 3.2, 13, 5, 16, 15, 19, 47)]),
    road('tr', all(is('mw', 'tr'), not(link)), W(5, .7, 9, 1.8, 12, 3.6, 16, 15, 19, 50), p.trunk, 5, [p.trunkCase, W(5, 1, 9, 2.7, 12, 5, 16, 17.4, 19, 54)]),
  ];
  const lamp = o.lamp ?? +o.dark;
  // all casings under all fills, so junctions stay clean
  const cas = roads.flatMap(r => r.length > 1 ? [r[0]] : []), fill = roads.map(r => r[r.length - 1]);
  const label = (id: string, kinds: string[], size: any, minzoom: number, maxzoom: number, font = FONT, extra: any = {}): any => ({ id, type: 'symbol', source: 'v', 'source-layer': 'label', minzoom, maxzoom, filter: ['match', ['get', 'k'], kinds, true, false], layout: { 'text-field': ['get', 'n'], 'text-font': font, 'text-size': T(size), 'text-max-width': 7, 'text-padding': 6, 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'p'], 0]], ...extra }, paint: { 'text-color': p.text, 'text-halo-color': p.halo, 'text-halo-width': 1.6, 'text-halo-blur': .4 } });
  return {
    version: 8,
    'font-faces': { naskh: [{ url: abs(a4), 'unicode-range': AR }, { url: abs(l4) }], naskhb: [{ url: abs(a6), 'unicode-range': AR }, { url: abs(l6) }] } as any,
    sources: {
      v: { type: 'vector', tiles: ['dk://v/{z}/{x}/{y}'], minzoom: 4, maxzoom: 14, attribution: '© OpenStreetMap contributors, Overture Maps Foundation' },
      b: { type: 'vector', tiles: ['dk://b/{z}/{x}/{y}'], minzoom: 13, maxzoom: 14 },
      dem: { type: 'raster-dem', tiles: ['dk://t/{z}/{x}/{y}'], encoding: 'terrarium', tileSize: 256, minzoom: 5, maxzoom: 9 },
      ...(o.three ? { dem3: { type: 'raster-dem', tiles: ['dk://t/{z}/{x}/{y}'], encoding: 'terrarium', tileSize: 256, minzoom: 5, maxzoom: 9 } as any } : {}),
      traffic: geo('traffic'),
      route: geo('route'),
      near: geo('near'), flow: geo('flow'), bend: geo('bend'),
      haz: geo('haz'), ppl: geo('ppl'), ads: geo('ads'),
      acc: geo('acc'),
    },
    sky: { 'sky-color': p.sky, 'horizon-color': p.horizon, 'fog-color': p.fog, 'fog-ground-blend': .55, 'horizon-fog-blend': .7, 'sky-horizon-blend': .8, 'atmosphere-blend': 0 },
    light: { anchor: 'map', position: [1.4, sun.az, Math.max(12, 90 - sun.alt)], color: p.light, intensity: o.dark ? .32 : .28 },
    transition: { duration: 1600, delay: 0 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': p.land } },
      { id: 'land', type: 'fill', source: 'v', 'source-layer': 'land', paint: { 'fill-antialias': false, 'fill-color': ['match', ['get', 'k'], 'farm', p.farm, 'green', p.farm, ['park', 'pitch', 'cem'], p.park, 'res', p.built, 'com', p.built, 'edu', p.edu, 'med', p.med, ['ind', 'mil'], p.ind, p.land] } },
      ...(o.lite ? [] : [{ id: 'hill', type: 'hillshade', source: 'dem', maxzoom: 14, paint: { 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 6, .55, 13, .25], 'hillshade-shadow-color': p.shade, 'hillshade-highlight-color': p.hi, 'hillshade-accent-color': p.shade, 'hillshade-illumination-direction': Math.round(sun.az) } } as any]),
      // tree tops seen from above: under the water and the roads, so that none ever stands in them
      ...(o.lite ? [] : [{ id: 'tufts', type: 'fill', source: 'v', 'source-layer': 'land', minzoom: 12.4, maxzoom: 16, filter: ['match', ['get', 'k'], ['park', 'cem'], true, false], paint: { 'fill-pattern': 'tuft', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12.4, 0, 13.4, .8, 14.9, .8, 15.6, 0] } } as any]),
      { id: 'water', type: 'fill', source: 'v', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': p.water } },
      { id: 'stream', type: 'line', source: 'v', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': p.water, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 6, ['match', ['get', 'k'], 'river', .8, .2], 12, ['match', ['get', 'k'], 'river', 2.4, 'canal', 1.4, .5], 17, ['match', ['get', 'k'], 'river', 12, 'canal', 8, 3]] } },
      { id: 'outside', type: 'fill', source: 'v', 'source-layer': 'outside', paint: { 'fill-color': p.outside, 'fill-opacity': .82 } },
      { id: 'tunnel', type: 'line', source: 'v', 'source-layer': 'road', filter: ['has', 't'], minzoom: 11, paint: { 'line-color': p.case, 'line-width': W(11, .8, 16, 9), 'line-dasharray': [2, 1.2] } },
      // street lamps seen from above: the main roads glow
      ...(lamp > 0 ? [{ id: 'glow', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 8, filter: all(is('mw', 'tr', 'pr', 'se', 'te'), not(['has', 't']), not(['has', 'x'])), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'c'], ['mw', 'tr', 'pr'], '#ffb463', '#f0a868'], 'line-width': W(8, 3, 12, 9, 14, 20, 16, 46, 19, 150), 'line-blur': W(8, 3, 12, 8, 14, 18, 16, 42, 19, 140), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 8, .10 * lamp, 12.5, .30 * lamp, 15, .26 * lamp, 17, .17 * lamp] } } as any] : []),
      ...cas, ...fill,
      // higher up the lamps themselves are strings of small lights along the main roads
      ...(lamp > 0 ? [{ id: 'string', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 11.5, maxzoom: 15.3, filter: all(is('mw', 'tr', 'pr', 'se', 'te'), not(['has', 't']), not(['has', 'x'])), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffdca6', 'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, .9, 13, 1.3, 15, 2.1], 'line-dasharray': [.01, 5.5], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, 0, 12.6, .85 * lamp, 14.6, .85 * lamp, 15.3, 0] } } as any] : []),
      { id: 'works', type: 'line', source: 'v', 'source-layer': 'road', filter: ['has', 'x'], minzoom: 13, paint: { 'line-color': p.trunkCase, 'line-width': W(13, .8, 17, 5), 'line-dasharray': [1.5, 1.5], 'line-opacity': .55 } },
      { id: 'border', type: 'line', source: 'v', 'source-layer': 'border', paint: { 'line-color': p.border, 'line-width': ['match', ['get', 'k'], 'country', 2, .9], 'line-dasharray': [4, 2], 'line-opacity': .7 } },
      { id: 'traffic', type: 'line', source: 'traffic', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'l'], 0, '#1fb56f', 1, '#ffb020', 2, '#f2503b', '#8f1230'], 'line-width': W(8, 1.4, 13, 3, 16, 5, 19, 10), 'line-offset': W(12, 0, 14, 1.4, 16, 4, 19, 13), 'line-opacity': .95 } },
      { id: 'oneway', type: 'symbol', source: 'v', 'source-layer': 'road', minzoom: 16, filter: ['has', 'o'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 160, 'icon-image': 'arrow', 'icon-size': .5, 'icon-rotation-alignment': 'map' }, paint: { 'icon-opacity': .45 } },
      { id: 'alt-c', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'alt'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': o.dark ? '#0b1626' : '#6c8790', 'line-width': W(6, 5, 14, 9, 18, 18) } },
      { id: 'alt', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'alt'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': o.dark ? '#56718a' : '#b4cad1', 'line-width': W(6, 3, 14, 6, 18, 13) } },
      { id: 'route-done', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'done'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': o.dark ? '#3a8f98' : '#3fa3ad', 'line-opacity': .5, 'line-width': W(6, 3, 14, 6, 18, 14) } },
      { id: 'near-done', type: 'line', source: 'near', filter: ['==', ['get', 'k'], 'done'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': o.dark ? '#3a8f98' : '#3fa3ad', 'line-opacity': .5, 'line-width': W(6, 3, 14, 6, 18, 14) } },
      // by night the road ahead gives light
      ...(o.dark && o.nav && !o.soft ? [{ id: 'near-g', type: 'line', source: 'near', filter: ['==', ['get', 'k'], 'main'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#12c2cc', 'line-width': W(12, 14, 16, 40, 18, 74), 'line-blur': W(12, 12, 16, 36, 18, 66), 'line-opacity': .34 } } as any] : []),
      { id: 'route-c', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'main'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': o.dark ? '#02323b' : '#045a66', 'line-width': W(6, 6, 14, 12, 18, 26) } },
      { id: 'near-c', type: 'line', source: 'near', filter: ['==', ['get', 'k'], 'main'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': o.dark ? '#02323b' : '#045a66', 'line-width': W(6, 6, 14, 12, 18, 26) } },
      { id: 'route', type: 'line', source: 'route', filter: ['match', ['get', 'k'], ['main', 'seg'], true, false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'l'], 1, '#ffb020', 2, '#f2503b', 3, '#8f1230', '#12c2cc'], 'line-width': W(6, 4, 14, 8, 18, 20) } },
      { id: 'near', type: 'line', source: 'near', filter: ['match', ['get', 'k'], ['main', 'seg'], true, false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'l'], 1, '#ffb020', 2, '#f2503b', 3, '#8f1230', '#12c2cc'], 'line-width': W(6, 4, 14, 8, 18, 20) } },
      { id: 'flow', type: 'line', source: 'flow', minzoom: 14, layout: { 'line-join': 'round' }, paint: { 'line-pattern': 'flow', 'line-width': W(14, 8, 18, 20), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, .9] } },
      { id: 'bend-c', type: 'line', source: 'bend', minzoom: 14, filter: ['==', ['get', 'k'], 'l'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b2b36', 'line-width': W(14, 8, 16, 13, 18, 24, 19, 36) } },
      { id: 'bend-hc', type: 'symbol', source: 'bend', minzoom: 14, filter: ['==', ['get', 'k'], 'h'], layout: { 'icon-image': 'tipc', 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': ['interpolate', ['exponential', 1.6], ['zoom'], 14, .42, 16, .68, 18, 1.25, 19, 1.9] } },
      { id: 'bend', type: 'line', source: 'bend', minzoom: 14, filter: ['==', ['get', 'k'], 'l'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': W(14, 4.5, 16, 8, 18, 15, 19, 24) } },
      { id: 'bend-h', type: 'symbol', source: 'bend', minzoom: 14, filter: ['==', ['get', 'k'], 'h'], layout: { 'icon-image': 'tip', 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': false, 'icon-padding': 12, 'icon-size': ['interpolate', ['exponential', 1.6], ['zoom'], 14, .42, 16, .68, 18, 1.25, 19, 1.9] } },
      { id: 'acc', type: 'fill', source: 'acc', paint: { 'fill-color': '#12c2cc', 'fill-opacity': .14 } },
      { id: 'ads-g', type: 'line', source: 'ads', minzoom: 15, layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': W(15, 6, 17, 22, 19, 60), 'line-blur': W(15, 5, 17, 18, 19, 50), 'line-opacity': .6 } },
      o.three
        ? { id: 'bld', type: 'fill-extrusion', source: 'b', 'source-layer': 'b', minzoom: o.soft ? 14.2 : 13, paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'h'], 0, p.bld, 14, p.bld, 60, p.roof], 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], ...(o.soft ? [14.2, 0] : [13, 0, 13.6, ['*', 3, ['get', 'h']]]), 14.6, ['*', 1.7, ['get', 'h']], 15.3, ['get', 'h']], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true, 'fill-extrusion-ambient-occlusion-wall-radius': o.lamp ?? +o.dark } }
        : { id: 'bld', type: 'fill', source: 'b', 'source-layer': 'b', minzoom: 14.2, paint: { 'fill-color': p.bld, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14.2, 0, 14.9, .8] } },
      o.three
        ? { id: 'ads', type: 'fill-extrusion', source: 'ads', minzoom: 14.5, paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.2, ['get', 'h']], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true, 'fill-extrusion-ambient-occlusion-wall-radius': 2 + (o.lamp ?? +o.dark) } }
        : { id: 'ads', type: 'fill', source: 'ads', minzoom: 15, paint: { 'fill-color': ['get', 'c'], 'fill-opacity': .9 } },
      { id: 'road-n', type: 'symbol', source: 'v', 'source-layer': 'road', minzoom: 11.5, filter: ['has', 'n'], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': T(['interpolate', ['linear'], ['zoom'], 12, ['match', ['get', 'c'], ['mw', 'tr', 'pr'], 11.5, 10.5], 18, 15]), 'symbol-spacing': 320 * k, 'text-padding': 8, 'symbol-sort-key': ['match', ['get', 'c'], 'mw', 0, 'tr', 1, 'pr', 2, 'se', 3, 'te', 4, 9] }, paint: { 'text-color': p.text, 'text-halo-color': p.halo, 'text-halo-width': 1.8 } },
      { id: 'water-n', type: 'symbol', source: 'v', 'source-layer': 'water', minzoom: 9, filter: ['all', ['has', 'n'], ['==', ['get', 'k'], 'river']], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': T(13), 'symbol-spacing': 500 * k }, paint: { 'text-color': p.waterText, 'text-halo-color': p.water, 'text-halo-width': 1 } },
      { id: 'ppl', type: 'symbol', source: 'ppl', minzoom: 14, layout: { 'icon-image': ['concat', 'c-', ['get', 'c']], 'icon-size': T(['interpolate', ['linear'], ['zoom'], 14, .7, 17, 1]), 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': T(12.5), 'text-max-width': 8, 'text-variable-anchor': ['top', 'left', 'right', 'bottom'], 'text-radial-offset': 1.15, 'text-optional': true }, paint: { 'text-color': p.poi, 'text-halo-color': p.halo, 'text-halo-width': 1.5 } } as any,
      { id: 'haz', type: 'symbol', source: 'haz', minzoom: 14, layout: { 'icon-image': ['concat', 'h-', ['get', 'k']], 'icon-size': T(['interpolate', ['linear'], ['zoom'], 14, .55, 17, .85]), 'icon-allow-overlap': ['step', ['zoom'], false, 16, true] } } as any,
      { id: 'poi', type: 'symbol', source: 'v', 'source-layer': 'poi', minzoom: 13, filter: o.nav ? ['match', ['get', 'c'], ['fuel', 'hospital', 'parking', 'airport', 'university', 'mall'], true, ['mosque', 'park', 'hotel', 'bank', 'gov', 'market'], ['>=', ['get', 'r'], 3], ['>=', ['get', 'r'], 5]] : ['step', ['zoom'], ['>=', ['get', 'r'], 5], 14, ['>=', ['get', 'r'], 4], 15, ['>=', ['get', 'r'], 3], 16, ['>=', ['get', 'r'], 2], 17, true], layout: { 'icon-image': ['concat', 'c-', ['get', 'c']], 'icon-size': T(['interpolate', ['linear'], ['zoom'], 13, .72, 17, 1]), 'text-field': ['step', ['zoom'], '', 14.5, ['get', 'n']], 'text-font': FONT, 'text-size': T(12), 'text-max-width': 8, 'text-variable-anchor': ['top', 'left', 'right', 'bottom'], 'text-radial-offset': 1.15, 'text-optional': true, 'symbol-sort-key': ['-', 0, ['get', 'r']], 'icon-padding': 5 }, paint: { 'text-color': p.poi, 'text-halo-color': p.halo, 'text-halo-width': 1.5 } } as any,
      label('hood', ['hood'], ['interpolate', ['linear'], ['zoom'], 12, 12, 16, 16], 12, 17, BOLD, {}),
      label('village', ['village'], 12, 11, 16),
      label('town', ['town', 'county'], ['interpolate', ['linear'], ['zoom'], 8, 12, 13, 16], 8, 14.5, BOLD),
      label('region', ['region'], 12, 5.8, 8, FONT, { 'text-optional': true }),
      label('city', ['city'], ['interpolate', ['linear'], ['zoom'], 5, 13, 12, 24], 4, 13.5, BOLD, { 'text-padding': 3 }),
    ] as any,
  };
}
