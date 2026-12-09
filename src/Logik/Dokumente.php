<?php

namespace MaschinensucherMarkt\Logik;

/**
 * Alte Inserate mit Dokumenten, die Maschinensucher beim Aendern nicht mehr
 * annimmt.
 *
 * Bei Inseraten von vor dem Plugin lehnt Maschinensucher jede Aenderung ab mit
 *   docs: Documents contain invalid filenames or file extensions.
 *         Allowed file extensions are "pdf".
 * obwohl das Plugin gar keine Dokumente schickt — geprueft werden die, die am
 * Inserat haengen. Preis, Bilder, Text kamen dadurch nie an.
 *
 * Ausweg: Das Inserat lesen (GET json/listing), dessen Dokumentnamen nehmen,
 * nur die gueltigen (PDF, sauberer Name, hoechstens 7) behalten und die
 * Aenderung mit genau diesen nochmal schicken.
 *
 * Reine Rechnerei, kein Plenty — damit pruefbar.
 */
class Dokumente
{
    const HOECHSTENS = 7;

    /** Hat Maschinensucher wegen der Dokumente abgelehnt? */
    public static function betrifft(array $antwort)
    {
        if (isset($antwort['felder']['docs'])) {
            return true;
        }
        $meldung = isset($antwort['meldung']) ? (string) $antwort['meldung'] : '';
        return stripos($meldung, 'docs:') !== false || stripos($meldung, 'Documents contain') !== false;
    }

    /**
     * Aus der Antwort von GET json/listing: welche Dokumente bleiben, welche
     * fallen weg.
     *
     * @return array ['behalten' => string[], 'weg' => string[]]
     */
    public static function aufteilen(array $daten)
    {
        $liste = array();
        if (isset($daten['listing']['docs']) && is_array($daten['listing']['docs'])) {
            $liste = $daten['listing']['docs'];
        }
        $behalten = array();
        $weg = array();
        foreach ($liste as $name) {
            $name = is_string($name) ? trim($name) : '';
            if ($name === '') {
                continue;
            }
            if (count($behalten) < self::HOECHSTENS && self::gueltig($name)) {
                $behalten[] = $name;
            } else {
                $weg[] = $name;
            }
        }
        return array('behalten' => $behalten, 'weg' => $weg);
    }

    /** Endet auf .pdf und enthaelt nur Zeichen, die Maschinensucher selbst vergibt. */
    public static function gueltig($name)
    {
        return preg_match('/^[A-Za-z0-9._-]+\.pdf$/', (string) $name) === 1;
    }
}
