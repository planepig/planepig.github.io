import { geoArea, geoContains, geoDistance, geoGraticule, geoOrthographic, geoPath } from 'd3-geo';
import type { MultiPolygon, Polygon } from 'geojson';
import type { VisitorLocation } from './VisitorGlobe';

export type Boundary = { code: string | null; geometry: Polygon | MultiPolygon };
export type View = { longitude: number; latitude: number; zoom: number };
export type Place = { country: VisitorLocation; region?: VisitorLocation };

const grid = geoGraticule().step([30, 30]).precision(5)();
const palettes = {
  light: { ocean: '#eff5fa', grid: '#dce6ef', land: '#c3d1dd', line: '#f9fbfd', visited: '#dfb676', focus: '#c07a2b', pin: '#965515' },
  dark: { ocean: '#142339', grid: '#233753', land: '#3b5069', line: '#18283e', visited: '#dcb072', focus: '#ffce80', pin: '#ffe1ac' },
};

export function createMap(ctx: CanvasRenderingContext2D, atlas: Boundary[], locations: VisitorLocation[]) {
  const projection = geoOrthographic().precision(0.45);
  const path = geoPath(projection, ctx);
  const byCode = new Map(locations.map(location => [location.code, location]));
  const visited = atlas.flatMap(({ code, geometry }) => {
    const country = code && byCode.get(code);
    return country ? [{ country, geometry }] : [];
  });
  const land = { type: 'GeometryCollection' as const, geometries: atlas.map(item => item.geometry) };
  // Small islands and places without a polygon still need a visible target at globe scale.
  const large = new Set(visited.filter(item => geoArea(item.geometry) >= 0.0005).map(item => item.country.code));
  const small = locations.filter(country => !large.has(country.code));
  const pins: { x: number; y: number; place: Place }[] = [];

  function draw(view: View, size: number, dark: boolean, selection: Place | null) {
    const colors = dark ? palettes.dark : palettes.light;
    const centre: [number, number] = [view.longitude, view.latitude];
    const half = size / 2;
    const radius = size * 0.465 * view.zoom;
    projection.translate([half, half]).scale(radius).rotate([-view.longitude, -view.latitude]);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, 2 * Math.PI);
    ctx.clip();
    ctx.fillStyle = colors.ocean;
    ctx.fillRect(0, 0, size, size);
    ctx.beginPath();
    path(grid);
    ctx.lineWidth = 0.65;
    ctx.strokeStyle = colors.grid;
    ctx.stroke();

    ctx.beginPath();
    path(land);
    ctx.fillStyle = colors.land;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = colors.line;
    ctx.stroke();
    for (const { country, geometry } of visited) {
      ctx.beginPath();
      path(geometry);
      ctx.fillStyle = selection?.country.code === country.code ? colors.focus : colors.visited;
      ctx.fill();
      ctx.stroke();
    }

    const shade = ctx.createRadialGradient(half, half, radius * 0.55, half, half, radius);
    shade.addColorStop(0, 'rgba(25,45,75,0)');
    shade.addColorStop(0.83, 'rgba(25,45,75,0.055)');
    shade.addColorStop(1, 'rgba(25,45,75,0.19)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, size, size);

    pins.length = 0;
    function pin(place: Place, selected: boolean) {
      const coordinates = (place.region ?? place.country).coordinates;
      if (!coordinates) return;
      const point: [number, number] = [coordinates[1], coordinates[0]];
      if (geoDistance(centre, point) >= Math.PI / 2) return;
      const position = projection(point);
      if (!position) return;
      const [x, y] = position;
      pins.push({ x, y, place });
      ctx.beginPath();
      ctx.arc(x, y, selected ? 5 : 3.7, 0, 2 * Math.PI);
      ctx.fillStyle = colors.pin;
      ctx.fill();
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    for (const country of small) pin({ country }, country.code === selection?.country.code);
    if (selection) {
      for (const region of selection.country.regions ?? []) {
        pin({ country: selection.country, region }, region.code === selection.region?.code);
      }
    }
    ctx.restore();
  }

  function pick(x: number, y: number): Place | null {
    let nearest: Place | null = null;
    let distance = 10;
    for (const pin of pins) {
      const delta = Math.hypot(x - pin.x, y - pin.y);
      if (delta < distance) {
        nearest = pin.place;
        distance = delta;
      }
    }
    if (nearest) return nearest;
    const [cx, cy] = projection.translate();
    if (Math.hypot(x - cx, y - cy) > projection.scale()) return null;
    const point = projection.invert?.([x, y]);
    if (!point) return null;
    const match = visited.find(({ geometry }) => geoContains(geometry, point));
    return match ? { country: match.country } : null;
  }

  return { draw, pick };
}
