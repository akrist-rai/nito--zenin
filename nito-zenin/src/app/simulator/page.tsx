// Keep the old bookmark useful on a static host.
import {Doc} from '@/components/Doc';
import {getPage} from '@/lib/content';

const lab = getPage('route-lab')!;
export const metadata = {title: lab.title};

export default function SimulatorGuide() {
  return <Doc {...lab} />;
}
