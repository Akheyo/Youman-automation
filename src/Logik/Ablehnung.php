<?php

namespace MaschinensucherMarkt\Logik;

/**
 * Abgelehnte Aenderungen vorgefundener Inserate: nicht fuer immer aufgeben.
 *
 * Lehnt Maschinensucher die Aenderung eines vorgefundenen Inserats ab, merkt
 * sich das Plugin den Stand, damit nicht jeder 5-Minuten-Lauf wieder gegen
 * dieselbe Ablehnung laeuft. Frueher galt das fuer immer: Hat Maschinensucher
 * spaeter etwas geaendert (etwa die alten Inserate fuer die API
 * freigeschaltet), versuchte das Plugin es nie wieder. Ein Preis in Plenty
 * kam so nie an, und im Log stand nichts.
 *
 * Jetzt steht im Fingerabdruck, WANN abgelehnt wurde:
 *   abgelehnt:<Unix-Zeit>:<Fingerabdruck>
 * Nach WARTEZEIT gilt der Stand als unbekannt und es geht neu raus.
 *
 * Reine Rechnerei, kein Plenty — damit pruefbar.
 */
class Ablehnung
{
    const VORSATZ = 'abgelehnt:';
    const WARTEZEIT = 86400;

    /** Den abgelehnten Stand mit Zeitpunkt merken. */
    public static function merken($abdruck, $zeit)
    {
        return self::VORSATZ . (int) $zeit . ':' . (string) $abdruck;
    }

    /** Zeitpunkt der Ablehnung, 0 wenn der Stand keine Ablehnung ist. */
    public static function zeit($gespeichert)
    {
        $gespeichert = (string) $gespeichert;
        if (strpos($gespeichert, self::VORSATZ) !== 0) {
            return 0;
        }
        $rest = substr($gespeichert, strlen(self::VORSATZ));
        $teile = explode(':', $rest, 2);
        return (int) $teile[0];
    }

    /**
     * Der Fingerabdruck, mit dem der Abgleich vergleicht.
     *
     * - Ablehnung juenger als WARTEZEIT: der abgelehnte Stand (nichts tun,
     *   ausser der Artikel aendert sich wieder).
     * - Ablehnung aelter: '' — der Stand gilt als unbekannt, es geht neu raus.
     * - Alter Stand ohne Zeitpunkt bei einem vorgefundenen Inserat (perApi 0):
     *   Der kann nur aus einer Ablehnung von vor dieser Regel stammen, denn
     *   eine erfolgreiche Aenderung setzt perApi auf 1. Also: neu versuchen.
     * - Sonst unveraendert.
     */
    public static function wirksamerAbdruck($gespeichert, $perApi, $jetzt)
    {
        $gespeichert = (string) $gespeichert;
        $zeit = self::zeit($gespeichert);
        if ($zeit > 0) {
            if ((int) $jetzt - $zeit >= self::WARTEZEIT) {
                return '';
            }
            $teile = explode(':', substr($gespeichert, strlen(self::VORSATZ)), 2);
            return isset($teile[1]) ? (string) $teile[1] : '';
        }
        if ($gespeichert !== '' && (int) $perApi !== 1) {
            return '';
        }
        return $gespeichert;
    }
}
