import polygonClipping from 'polygon-clipping';
import {bounds, SpatialIndex} from '../src/geo.js';
import {polygonArea} from './city-footprints.mjs';

export const overtureCredit = 'Supplemental buildings: Overture Maps Foundation, ODbL 1.0 (docs.overturemaps.org/attribution/).';

export function inBounds(index, [x0, z0, x1, z1]) {
  const candidates = new Set();
  const {size} = index;
  for (let x = Math.floor(x0 / size); x <= Math.floor(x1 / size); x++) {
    for (let z = Math.floor(z0 / size); z <= Math.floor(z1 / size); z++) {
      for (const item of index.near(x * size, z * size)) candidates.add(item);
    }
  }
  return candidates;
}

function findOverlap(rings, bbox, index) {
  const [x0, z0, x1, z1] = bbox;
  const area = polygonArea(rings);
  let best = null;
  for (const building of inBounds(index, bbox)) {
    const [bx0, bz0, bx1, bz1] = building.bbox;
    if (bx0 >= x1 || bx1 <= x0 || bz0 >= z1 || bz1 <= z0) continue;
    const intersection = polygonClipping.intersection(rings, building.rings);
    const common = intersection.reduce((sum, part) => sum + polygonArea(part), 0);
    const existingArea = polygonArea(building.rings);
    const iou = common / (area + existingArea - common);
    const duplicate = iou >= .42 || (common / Math.min(area, existingArea) >= .82 && iou >= .2);
    if (duplicate && (!best || iou > best.iou)) best = {building, iou};
  }
  return best;
}

export function overtureFootprints(collection, {project, clip, existing}) {
  if (collection?.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw Error('Expected an Overture buildings GeoJSON FeatureCollection');
  }

  const index = new SpatialIndex(existing);
  const buildings = [];
  const datasets = new Set();
  let duplicates = 0;
  const features = [...collection.features].sort((a, b) => {
    const osm = f => Number(!!f.properties?.sources?.some(s => s.dataset === 'OpenStreetMap'));
    return osm(b) - osm(a) || String(a.id ?? a.properties?.id).localeCompare(String(b.id ?? b.properties?.id));
  });
  for (const {id, properties = {}, geometry} of features) {
    if (!['Polygon', 'MultiPolygon'].includes(geometry?.type) || properties.is_underground) continue;
    const key = id ?? properties.id;
    if (key == null) throw Error('Overture building is missing its feature ID');
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const local = polygons.map(poly => poly.map(ring => ring.map(([lon, lat]) => project(lon, lat))));
    const heightSource = properties.height > 0 ? 'overture-height' : properties.num_floors > 0 ? 'overture-levels' : 'estimated';
    const height = Math.min(120, properties.height > 0 ? properties.height : properties.num_floors > 0 ? properties.num_floors * 3.2 : 6.5);
    const sources = (properties.sources || []).map(({dataset, confidence}) => ({dataset, confidence}));
    const confidence = (properties.sources || []).find(source => !source.property)?.confidence;
    for (const [part, rings] of polygonClipping.intersection(local, clip).entries()) {
      if (polygonArea(rings) <= .05) continue;
      const bbox = bounds(rings);
      const overlap = findOverlap(rings, bbox, index);
      if (overlap) {
        duplicates++;
        if (overlap.iou >= .55) (overlap.building.overtureAliases ??= []).push(String(key));
        continue;
      }
      const building = {
        id: 'overture-' + key + '-' + part, name: properties.names?.primary || '', address: '',
        kind: properties.subtype || 'yes', material: properties.facade_material || '', height, heightSource,
        footprintSource: 'overture', overtureId: String(key), sources, confidence, rings, bbox,
        mapped: {levels: properties.num_floors, roof: properties.roof_shape, roofColor: properties.roof_color,
          wallColor: properties.facade_color, roofMaterial: properties.roof_material}
      };
      buildings.push(building);
      index.add([building]);
      for (const {dataset} of sources) if (dataset && dataset !== 'OpenStreetMap') datasets.add(dataset);
    }
  }
  const credit = datasets.size ? overtureCredit + ' Underlying sources: ' + [...datasets].sort().join(', ') + '.' : overtureCredit;
  return {buildings, duplicates, credit};
}
