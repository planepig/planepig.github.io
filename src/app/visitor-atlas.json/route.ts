import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countries from 'world-countries';
import world from 'world-atlas/countries-110m.json';
import detailed from 'world-atlas/countries-50m.json';

export const dynamic = 'force-static';

// Build once with the static site. The browser only needs boundaries and ISO codes.
function boundaries(source: unknown) {
  const atlas = source as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  return feature(atlas, atlas.objects.countries).features;
}

export function GET() {
  const codes = new Map(countries.filter(c => c.ccn3).map(c => [c.ccn3, c.cca2]));
  const shapes = boundaries(world);
  // The overview omits small areas including Singapore and Hong Kong.
  const included = new Set(shapes.map(shape => shape.id));
  shapes.push(...boundaries(detailed).filter(shape => shape.id && !included.has(shape.id)));

  const data = shapes.map(({ id, properties, geometry }) => ({
    code: properties?.name === 'Kosovo' ? 'XK' : codes.get(String(id)) ?? null,
    geometry,
  }));
  const json = JSON.stringify(data, (_, value) => typeof value === 'number' ? +value.toFixed(3) : value);
  return new Response(json, { headers: { 'Content-Type': 'application/json' } });
}
