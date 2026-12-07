<?php

namespace MaschinensucherMarkt\Services;

use Plenty\Plugin\ConfigRepository;

/**
 * Die Plugin-Konfiguration, einmal eingelesen.
 *
 * Alles, was der Betrieb einstellt, steht im Plenty-Backend unter
 * Plugins → Plugin-Set → Maschinensucher → Konfiguration. Diese Klasse macht
 * daraus ein einfaches Array, damit die Logik (Logik/Inserat.php) ohne
 * Plenty auskommt und geprüft werden kann.
 */
class Einstellungen
{
    const PLUGIN = 'MaschinensucherMarkt';

    /** @var ConfigRepository */
    private $config;

    public function __construct(ConfigRepository $config)
    {
        $this->config = $config;
    }

    private function wert($schluessel, $standard = '')
    {
        $wert = $this->config->get(self::PLUGIN . '.' . $schluessel, $standard);
        if ($wert === null) {
            return $standard;
        }
        if (is_string($wert)) {
            return trim($wert);
        }
        return $wert;
    }

    /**
     * Zahl aus der Konfiguration.
     *
     * Die Prüfung auf den leeren Text ist der Punkt: (float) '' ist 0 — eine
     * nicht ausgefüllte Mehrwertsteuer wäre stillschweigend 0 % geworden, und
     * jeder Preis ginge um den Steuersatz zu hoch raus.
     */
    private function zahl($schluessel, $standard)
    {
        $roh = $this->wert($schluessel, '');
        if ($roh === '' || !is_numeric(str_replace(',', '.', (string) $roh))) {
            return $standard;
        }
        return (float) str_replace(',', '.', (string) $roh);
    }

    /** Das Token in der Abholadresse. Ohne gültiges Token ist die Strecke aus. */
    /**
     * Der Token fuer die Maschinensucher-API. Vollzugriff auf alle Inserate.
     */
    public function apiToken()
    {
        return trim((string) $this->wert('apiToken', ''));
    }

    /**
     * Probelauf: lesen und entscheiden, aber nichts schreiben.
     *
     * Im Zweifel JA. Nur ein ausdrueckliches "nein" schaltet das Schreiben
     * frei — ein leerer oder unbekannter Wert, etwa nach einem Update, das
     * die gespeicherten Einstellungen zuruecksetzt, darf nie dazu fuehren,
     * dass ploetzlich geschrieben wird.
     *
     * Plenty zeigt das Feld teils als Textfeld; dann steht dort auch mal
     * "Nein, wirklich schreiben" statt "nein". Deshalb zaehlt jeder Wert,
     * der mit "nein" oder "no" beginnt.
     */
    public function probelauf()
    {
        $wert = strtolower(trim((string) $this->wert('probelauf', 'ja')));

        return substr($wert, 0, 4) !== 'nein' && substr($wert, 0, 2) !== 'no';
    }

    public function apiEingerichtet()
    {
        return strlen($this->apiToken()) >= 16;
    }

    /**
     * Vorsatz vor der Inseratsnummer. Leer, wenn die nackte Artikel-ID
     * verwendet wird — so steht es bei diesem Konto auf den bestehenden
     * Inseraten.
     */
    public function nummernPraefix()
    {
        return trim((string) $this->wert('nummernPraefix', ''));
    }



    /** ID der Plenty-Markierung, die einen Artikel auf den Marktplatz stellt. */
    public function markierungId()
    {
        return (int) $this->zahl('flagId', 27);
    }

    /** 'flagOne', 'flagTwo' oder 'beide'. */
    public function markierungFeld()
    {
        $feld = (string) $this->wert('flagFeld', 'flagOne');
        return in_array($feld, array('flagOne', 'flagTwo', 'beide'), true) ? $feld : 'flagOne';
    }


    public function preislisteId()
    {
        $id = (int) $this->zahl('preislisteId', 0);
        return $id > 0 ? $id : null;
    }

    /**
     * Die Liste, die einspringt, wenn die erste am Artikel leer ist.
     *
     * Ohne sie ginge am Anfang fast nichts raus: Die eigene Marktplatz-Liste
     * ist frisch angelegt meist leer, während im Webshop längst ein Preis
     * steht.
     */
    public function preislisteErsatzId()
    {
        $id = (int) $this->zahl('preislisteErsatzId', 0);
        return $id > 0 ? $id : null;
    }





    /** Alles, was an einem Inserat hängt, aber nicht am Artikel. */
    public function umgebung()
    {
        return array(
            'nummernPraefix' => (string) $this->wert('nummernPraefix', 'KK-'),
            'preisIst' => $this->wert('preisIst', 'brutto') === 'netto' ? 'netto' : 'brutto',
            'preisIstErsatz' => $this->wert('preisIstErsatz', 'brutto') === 'netto' ? 'netto' : 'brutto',
            'nummernQuelle' => $this->nummernQuelle(),
            'mwst' => $this->zahl('mwst', 19),
            'waehrung' => (string) $this->wert('waehrung', 'EUR'),
            'preisVerhandelbar' => $this->preisVerhandelbar(),
            'land' => (string) $this->wert('land', 'DE'),
            'plz' => (string) $this->wert('plz', ''),
            'ort' => (string) $this->wert('ort', ''),
            'ansprechpartner' => (string) $this->wert('ansprechpartner', ''),
            'telefon' => (string) $this->wert('telefon', ''),
            'email' => (string) $this->wert('email', ''),
            'kategorieStandard' => (string) $this->wert('kategorie', ''),
            'kategorieId' => (int) $this->wert('kategorie', 0),
            'kategorieZuordnung' => $this->zuordnung(),
            'shopBasisUrl' => (string) $this->wert('shopBasisUrl', ''),
        );
    }

    /**
     * Preis als Verhandlungsbasis (VB, Standard) oder als Festpreis?
     * "nein", "fest" oder "0" heisst Festpreis.
     */
    public function preisVerhandelbar()
    {
        $wert = strtolower(trim((string) $this->wert('preisVerhandelbar', 'ja')));
        if ($wert === '0' || substr($wert, 0, 1) === 'n' || substr($wert, 0, 4) === 'fest') {
            return false;
        }
        return true;
    }

    /**
     * Die Plenty-Eigenschaft, in der die Maschinensucher-Rubrik steht
     * (Auswahl: deutscher Name = Rubrikname, englischer Name = Rubrik-ID).
     * 0 = nicht eingerichtet.
     */
    public function rubrikEigenschaft()
    {
        $wert = trim((string) $this->wert('rubrikEigenschaft', ''));
        return preg_match('/^[0-9]+$/', $wert) === 1 ? (int) $wert : 0;
    }

    /**
     * Sollen die Maschinensucher-Rubriken als Auswahlwerte der
     * Rubrik-Eigenschaft angelegt werden? Im Zweifel ja — ohne eingetragene
     * Eigenschaft passiert ohnehin nichts.
     */
    public function rubrikenAnlegen()
    {
        $wert = strtolower(trim((string) $this->wert('rubrikenAnlegen', 'ja')));
        return substr($wert, 0, 4) !== 'nein' && substr($wert, 0, 2) !== 'no';
    }

    /**
     * Ab welcher Restlaufzeit (Tage) ein Inserat verlaengert wird. 0 = aus.
     */
    public function verlaengernTage()
    {
        return max(0, (int) $this->zahl('verlaengernTage', 7));
    }

    /**
     * Um wie viele Monate (ab heute) verlaengert wird, 1 bis 12.
     */
    public function verlaengernMonate()
    {
        return max(1, min(12, (int) $this->zahl('verlaengernMonate', 12)));
    }

    /**
     * Tag-ID: Artikel mit diesem Tag gehen ohne Preis raus ("Preis auf
     * Anfrage"). 0 = aus.
     */
    public function preisAufAnfrageTag()
    {
        return max(0, (int) $this->zahl('preisAufAnfrageTag', 0));
    }

    /**
     * Wie oft der Bericht "auf Maschinensucher, aber nicht markiert" kommt:
     * stuendlich (Standard), jedesmal (jeder Lauf) oder aus.
     */
    public function markierungsbericht()
    {
        $wert = strtolower(trim((string) $this->wert('markierungsbericht', 'stuendlich')));
        if (substr($wert, 0, 3) === 'aus') {
            return 'aus';
        }
        if (substr($wert, 0, 5) === 'jedes') {
            return 'jedesmal';
        }
        return 'stuendlich';
    }

    /**
     * Liste aller Inserate bei Maschinensucher ins Protokoll: aus (Standard),
     * stuendlich oder jedesmal (nach jedem vollstaendigen Lesen).
     */
    public function inseratliste()
    {
        $wert = strtolower(trim((string) $this->wert('inseratliste', 'aus')));
        if (substr($wert, 0, 5) === 'jedes') {
            return 'jedesmal';
        }
        if (substr($wert, 0, 6) === 'stuend') {
            return 'stuendlich';
        }
        return 'aus';
    }

    /**
     * Verschickte Artikel (Warenbestand 0) bei Maschinensucher loeschen?
     * Ja ist gewollt; "nein" laesst sie nur pausiert stehen.
     */
    public function versandLoeschen()
    {
        $wert = strtolower(trim((string) $this->wert('versandLoeschen', 'ja')));
        return substr($wert, 0, 4) !== 'nein' && substr($wert, 0, 2) !== 'no';
    }

    /**
     * Soll das Plugin versuchen, ein vorgefundenes (nicht per API angelegtes)
     * Inserat dieses Artikels zu aendern? Leer = nein, "alle" = alle,
     * sonst eine kommagetrennte Liste von Artikel-IDs zum Ausprobieren.
     */
    public function altInserateAendern($artikelId)
    {
        $wert = strtolower(trim((string) $this->wert('altInserateAendern', '')));
        if ($wert === '') {
            return false;
        }
        if ($wert === 'alle') {
            return true;
        }
        foreach (explode(',', $wert) as $teil) {
            if (trim($teil) !== '' && (int) trim($teil) === (int) $artikelId) {
                return true;
            }
        }
        return false;
    }

    /**
     * Artikel, die das Plugin aus seiner Verwaltung entlaesst: Ohne
     * Markierung wird ihr Inserat nicht pausiert, sondern (bei Bestand)
     * einmal wieder aktiviert und danach nicht mehr angefasst.
     */
    public function freigeben($artikelId)
    {
        $wert = trim((string) $this->wert('freigeben', ''));
        if ($wert === '') {
            return false;
        }
        if (strtolower($wert) === 'alle') {
            return true;
        }
        return $this->freigegebenNamentlich($artikelId);
    }

    /**
     * Artikel-IDs aus dem Feld "Diagnose": Fuer diese schreibt der Abgleich
     * je Lauf ins Protokoll, was er sieht und warum er wie entscheidet.
     *
     * @return array artikelId => true
     */
    public function diagnoseIds()
    {
        $wert = str_replace(array(';', ' ', "\n", "\r", "\t"), ',', (string) $this->wert('diagnose', ''));
        $ids = array();
        foreach (explode(',', $wert) as $teil) {
            if ((int) trim($teil) > 0) {
                $ids[(int) trim($teil)] = true;
            }
        }
        return $ids;
    }

    /**
     * Steht die Artikel-ID ausdruecklich im Feld Freigeben (nicht ueber
     * "alle")? Dann wird ihr Inhalt bei Maschinensucher nie ueberschrieben,
     * auch wenn der Artikel markiert ist.
     */
    public function freigegebenNamentlich($artikelId)
    {
        $wert = trim((string) $this->wert('freigeben', ''));
        if ($wert === '' || strtolower($wert) === 'alle') {
            return false;
        }
        $wert = str_replace(array(';', ' ', "\n", "\r", "\t"), ',', $wert);
        foreach (explode(',', $wert) as $teil) {
            if (trim($teil) !== '' && (int) trim($teil) === (int) $artikelId) {
                return true;
            }
        }
        return false;
    }

    /** Woraus die Inseratsnummer gebildet wird — siehe Logik/Inserat.php. */
    public function nummernQuelle()
    {
        $quelle = (string) $this->wert('nummernQuelle', 'itemId');
        return in_array($quelle, array('itemId', 'variantennummer', 'variationId'), true) ? $quelle : 'itemId';
    }

    /** Zuordnung "wort=kategorie,wort=kategorie" aus einem Textfeld. */
    public function zuordnung()
    {
        $karte = array();
        foreach (explode(',', (string) $this->wert('kategorieZuordnung', '')) as $paar) {
            $teile = explode('=', $paar);
            if (count($teile) === 2 && trim($teile[0]) !== '' && trim($teile[1]) !== '') {
                $karte[trim($teile[0])] = trim($teile[1]);
            }
        }
        return $karte;
    }

    /** Was an der Einrichtung fehlt — für das Protokoll und die Fehlermeldung. */
    public function maengel()
    {
        $maengel = array();
        if (!$this->apiEingerichtet()) {
            $maengel[] = 'Der API-Token fehlt oder ist zu kurz (mindestens 16 Zeichen).';
        }
        if ($this->markierungId() <= 0) {
            $maengel[] = 'Keine Markierungs-ID eingestellt — ohne sie geht kein Artikel raus.';
        }
        // Die Auffangrubrik steht hier bewusst NICHT mehr: Die bestehenden
        // Inserate bringen ihre Rubrik aus der Bestandsaufnahme mit.
        // Gebraucht wird sie nur fuer Artikel, die drueben noch nicht
        // stehen — und dort faellt ihr Fehlen beim einzelnen Artikel auf,
        // nicht beim ganzen Lauf.
        $umgebung = $this->umgebung();
        if ($umgebung['plz'] === '' || $umgebung['ort'] === '') {
            $maengel[] = 'Kein Standort eingestellt (PLZ / Ort).';
        }
        if ($umgebung['email'] === '') {
            $maengel[] = 'Keine E-Mail eingestellt — Anfragen hätten keinen Empfänger.';
        }
        return $maengel;
    }
}
