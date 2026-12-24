import type { Metadata } from 'next';
import Link from 'next/link';
import VisitorStatistics from '@/components/visitors/VisitorStatistics';

export const metadata: Metadata = {
  title: 'Visitors',
  description: 'A glimpse of where visitors to Junyi Zhou’s website come from.',
  alternates: { canonical: '/visitors/' },
};

export default function VisitorsPage() {
  return <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <Link href="/" className="inline-block mb-6 text-sm font-medium text-accent hover:underline">&larr; Back to homepage</Link>
    <VisitorStatistics />
    <div className="mt-5 space-y-2 text-xs leading-relaxed text-neutral-500">
      <p>Locations are approximate. Each highlighted area has had at least one visit. The total matches the homepage footer.</p>
      <p>Statistics by <a href="https://www.goatcounter.com/" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">GoatCounter</a> · <a href="https://www.goatcounter.com/help/privacy" target="_blank" rel="noopener noreferrer" className="hover:underline">Privacy</a></p>
      <p>Map boundaries by <a href="https://www.naturalearthdata.com/" className="hover:underline">Natural Earth</a> · Location centres by <a href="https://github.com/mledoze/countries" className="hover:underline">mledoze/countries</a> (<a href="https://opendatacommons.org/licenses/odbl/1-0/" className="hover:underline">ODbL</a>) and <a href="https://datav.aliyun.com/portal/school/atlas/area_selector" className="hover:underline">DataV GeoAtlas</a></p>
    </div>
  </div>;
}
