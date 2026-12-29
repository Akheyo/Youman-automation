import type { Metadata } from 'next';
import konfig from '@/config/versand.json';
import { Bildschirm } from './Bildschirm';

export const metadata: Metadata = { title: 'Versand' };

export default function Seite() {
  return <Bildschirm intervallMs={konfig.aktualisierungSekunden * 1000} zeitzone={konfig.zeitzone} />;
}
