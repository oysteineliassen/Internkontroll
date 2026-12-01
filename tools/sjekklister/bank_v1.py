# Sjekkpunktbank (egne formuleringer). Kilde: Copilot-utkast «Sjekklistebank Avitell», omskrevet til
# samme form som FG-790-listene: én påstand per punkt som kan besvares OK / Avvik / Ikke aktuelt / Ikke kontrollert.
# Felt: (kode, tekst, referanse, veiledning, avvikstittel, tiltak, grad, måletype, enhet, min, maks, søkeord, opphav)
# opphav: C = bygger på Copilot-punkt · O = omskrevet fra ordrett utdrag (Norik/kunderapport) · A = lagt til av meg
import json
N = None
FAG = {}  # fag -> [(modul, [punkter])]

def fag(key, label):
    FAG[key] = {'label': label, 'moduler': []}
    return key

def modul(f, navn, punkter):
    FAG[f]['moduler'].append((navn, punkter))

def p(code, text, ref=N, guid=N, dev=N, act=N, sev=N, mt='none', unit=N, mn=N, mx=N, kw='', o='C'):
    return dict(code=code, text=text, ref=ref, guidance=guid, dev=dev, action=act, sev=sev, mt=mt, unit=unit, min=mn, max=mx, keywords=kw, origin=o)

# ------------------------------------------------------------------ felles
f = fag('felles', 'Felles (alle fag)')
modul(f, 'Oppstart', [
    p('FE-01', 'Oppdraget er avklart: anlegg, kontrolltype, omfang, grensesnitt og kontaktperson',
      guid='Noter hva som er utenfor oppdraget og hvem som har ansvaret for det.', kw='omfang avgrensning kontaktperson grensesnitt'),
    p('FE-02', 'Kontrollgrunnlaget er tilgjengelig: tegninger, FDV, prosjektert funksjon, forrige rapport og regelverk/standard med utgave',
      guid='Noter hva som mangler og hvilken vurdering det hindrer.', dev='Kontrollgrunnlag mangler', act='Fremskaff manglende dokumentasjon', sev=1,
      kw='dokumentasjon fdv tegninger standard utgave underlag'),
    p('FE-03', 'Avvik fra forrige kontroll er fulgt opp, og meldte utbedringer er verifisert med ny test eller måling',
      guid='Noter avviksnummer, hva som er verifisert og hva som fortsatt er åpent.', dev='Avvik fra forrige kontroll er ikke utbedret',
      act='Utbedre gjenstående avvik', sev=2, kw='forrige rapport oppfølging gamle avvik retest'),
    p('FE-04', 'Endringer siden forrige kontroll er kartlagt (ombygging, bruksendring, nye leietakere, nytt utstyr, omprogrammering)',
      guid='Spør eier/drift. Gjentatte feil kan også tyde på endringer.', dev='Endringer er ikke ivaretatt i anlegget',
      act='Vurder anlegget mot endringene og oppdater', sev=2, kw='endring ombygging bruksendring leietaker'),
    p('FE-05', 'Gjennomføringen er avtalt: varsling av bruker og alarmmottaker, testmodus, driftsstans og midlertidige tiltak',
      guid='Noter hvem som er varslet og i hvilket tidsrom.', kw='varsling testmodus driftsstans sikkerhet'),
    p('FE-06', 'Status før test er registrert: aktive feil, utkoblinger og overstyringer',
      guid='Les av før du kvitterer eller endrer noe, så eksisterende feil skilles fra hendelser du selv utløser.', mt='text',
      kw='feil utkobling overstyring status før'),
])
modul(f, 'Avslutning', [
    p('FE-07', 'Kontrollert omfang er dokumentert: hva som er inspisert, funksjonstestet, målt og ikke kontrollert',
      guid='Ved stikkprøve: noter utvalg, begrunnelse og plan for resten.', mt='text', kw='stikkprøve utvalg omfang dekning'),
    p('FE-08', 'Anlegget er tilbake i normal drift: testmoduser, utkoblinger og overstyringer er fjernet, og kommunikasjon er verifisert',
      guid='Hvis ikke: noter hva som gjenstår, hvem som er varslet og hvilke kompenserende tiltak som er satt i verk.',
      dev='Anlegget er ikke i normal drift etter kontrollen', act='Varsle eier, sett i verk kompenserende tiltak og utbedre snarest', sev=3,
      kw='normal drift tilbakestilling utkobling gjenopprett'),
    p('FE-09', 'Funnene er gjennomgått med eier eller driftsansvarlig, og alvorlige funn er varslet straks',
      guid='Noter hvem funnene er gjennomgått med.', mt='text', kw='gjennomgang eier varsling alvorlig'),
    p('FE-10', 'Andre funn utenfor sjekklisten er registrert',
      guid='Bare for funn som ikke passer i noe annet punkt – let i banken først.', mt='text', kw='annet fritekst diverse'),
])

# ------------------------------------------------------------------ elektro
f = fag('elektro', 'Elektro')
modul(f, 'Dokumentasjon', [
    p('EL-01', 'Tavleliste, kursfortegnelse og skjema stemmer med installert anlegg', ref='FEL · NEK 405',
      dev='Dokumentasjonen stemmer ikke med anlegget', act='Oppdater kursfortegnelse og skjema', sev=1, kw='kursfortegnelse kursliste skjema tavle'),
    p('EL-02', 'Endringer i anlegget er dokumentert med samsvarserklæring fra installatør', ref='FEL',
      dev='Endringer er ikke dokumentert', act='Fremskaff samsvarserklæring og oppdatert dokumentasjon', sev=1, kw='samsvarserklæring endring installatør'),
    p('EL-03', 'Referansenivå (forskrift/norm ved installasjon) er fastsatt for anleggsdeler der alder eller ombygging har betydning',
      ref='NEK 405', guid='Avgjør om en mangel er et avvik eller en senere skjerpelse.', kw='referansenivå forskrift alder normutgave'),
])
modul(f, 'Fordelinger', [
    p('EL-04', 'Fordelinger er merket og tilgjengelige, og kan betjenes sikkert (ikke hindret av lager e.l.)', ref='FEL · NEK 400',
      dev='Fordeling er utilgjengelig eller mangler merking', act='Fjern hindringer og merk fordelingen', sev=2, kw='tavle fordeling merking tilgjengelig'),
    p('EL-05', 'Kapslinger, dører og berøringsvern i fordelinger er hele og på plass', ref='FEL · NEK 400',
      dev='Mangelfullt berøringsvern i fordeling', act='Monter eller erstatt berøringsvern', sev=3, kw='berøringsvern kapsling dekselplate tavle'),
    p('EL-06', 'Ingen tegn til varmgang, misfarging, fukt eller støvansamling i fordelinger',
      dev='Tegn til varmgang eller fukt i fordeling', act='Feilsøk og utbedre; vurder termografering', sev=2, kw='varmgang misfarging fukt støv'),
    p('EL-07', 'Vern er riktig merket og tilpasset kabeltverrsnitt og last (stikkprøve)', ref='NEK 400',
      dev='Vern passer ikke til kabel eller last', act='Bytt vern eller kabel', sev=2, kw='sikring vern tverrsnitt overlast'),
])
modul(f, 'Installasjon', [
    p('EL-08', 'Jording og utjevningsforbindelser er synlig intakte', ref='NEK 400', o='O',
      dev='Mangelfull jording eller utjevning', act='Utbedre jordings-/utjevningsforbindelser', sev=2, kw='jording jordingsanlegg utjevning potensialutjevning'),
    p('EL-09', 'Kabler er forsvarlig festet og beskyttet, og gjennomføringer er tettet (også i brannskiller)', ref='NEK 400',
      dev='Kabel er dårlig festet eller gjennomføring ikke tettet', act='Fest kabel og tett gjennomføring', sev=2, kw='kabelføring feste gjennomføring branntetting'),
    p('EL-10', 'Stikkontakter, brytere og fast utstyr er hele og uten tegn til varmgang',
      dev='Skadet stikkontakt/bryter eller tegn til varmgang', act='Bytt skadet materiell', sev=2, kw='stikkontakt bryter skadet varmgang'),
    p('EL-11', 'Utstyret er egnet for miljøet (fukt, støv, mekanisk påkjenning, eksplosjonsfare)', ref='NEK 400',
      dev='Utstyr er ikke egnet for miljøet', act='Bytt til utstyr med riktig IP-grad/klassifisering', sev=2, kw='ip-grad fukt miljø ex eksplosjon'),
    p('EL-12', 'Belysning og stikkontakter i kontrollerte områder fungerer',
      dev='Belysning eller stikkontakt fungerer ikke', act='Feilsøk og utbedre', sev=1, kw='lys belysning lampe'),
])
modul(f, 'Måling og vern', [
    p('EL-13', 'Isolasjonsresistans er målt (stikkprøve)', ref='NEK 400-6', guid='Noter kurs og prøvespenning. Sammenlign med krav for aktuell spenning.',
      dev='For lav isolasjonsresistans', act='Feilsøk og utbedre kurs', sev=2, mt='number', unit='MΩ', kw='isolasjon megger isolasjonsmåling'),
    p('EL-14', 'Kontinuitet i beskyttelsesleder er målt', ref='NEK 400-6', dev='Brudd eller høy resistans i beskyttelsesleder',
      act='Utbedre beskyttelsesleder', sev=3, mt='number', unit='Ω', kw='kontinuitet jordleder pe'),
    p('EL-15', 'Utkoblingsbetingelsene er verifisert (kortslutningsstrøm / sløyfeimpedans)', ref='NEK 400-4-41',
      guid='Noter kurs, målt verdi og vernets krav.', dev='Utkoblingsbetingelser er ikke oppfylt', act='Bytt vern eller kabel slik at kravet oppfylles',
      sev=3, mt='text', kw='kortslutning sløyfeimpedans ik utkobling'),
    p('EL-16', 'Jordfeilvern er testet med testknapp og måling av utløsetid', ref='NEK 400-6', guid='Noter vern og målt utløsetid ved merkestrøm.',
      dev='Jordfeilvern løser ikke ut som det skal', act='Bytt jordfeilvern', sev=3, mt='number', unit='ms', mx=300, kw='jordfeilbryter rcd jordfeilvern utløsetid'),
    p('EL-17', 'Planlagte målinger som ikke kunne utføres, er notert med årsak', mt='text', kw='måling ikke utført årsak'),
])
modul(f, 'Bolig og hotellrom', [
    p('EL-18', 'Rom-ID og tilgang er registrert', guid='Rom uten tilgang føres som «Ikke kontrollert», ikke «Ikke aktuelt».', mt='text',
      kw='rom leilighet hotellrom tilgang'),
    p('EL-19', 'Stikkontakter og fast utstyr i rommet er hele og uten varmgang', dev='Skadet elektrisk utstyr i rom', act='Bytt skadet materiell', sev=2,
      kw='hotellrom leilighet stikkontakt'),
    p('EL-20', 'Våtrom: elektrisk utstyr er egnet og jordfeilvernet fungerer', ref='NEK 400-7-701', dev='Mangel ved elektrisk utstyr i våtrom',
      act='Utbedre utstyr/vern i våtrom', sev=2, kw='bad våtrom dusj jordfeil'),
    p('EL-21', 'Varme og styring i rommet fungerer', dev='Varme eller styring fungerer ikke', act='Feilsøk og utbedre', sev=1, kw='varmekabel termostat panelovn'),
])
modul(f, 'Elektrokjele', [
    p('EL-22', 'Elektrokjele: merking, skap og forsyning er i orden', dev='Mangel ved merking/skap/forsyning til elektrokjele', act='Utbedre', sev=2,
      kw='elkjele elektrokjele kjele', o='A'),
    p('EL-23', 'Elektrokjele: trinnstyring og alarmer fungerer', dev='Trinnstyring eller alarm på elektrokjele fungerer ikke', act='Feilsøk og utbedre styring',
      sev=2, kw='elkjele trinn styring alarm'),
    p('EL-24', 'Elektrokjele: temperaturvisning og overtemperaturvern er testet etter produsentens metode',
      guid='Avklar ansvar for sirkulasjon, trykk og sikkerhetsventil med VVS før testen.', dev='Sikkerhetsfunksjon på elektrokjele virker ikke',
      act='Utbedre overtemperaturvern/sikkerhetsfunksjon', sev=3, kw='elkjele overtemperatur termostat sikkerhet'),
])
modul(f, 'Snøsmelting', [
    p('EL-25', 'Snøsmelteanlegg: soner, temperatur- og fuktfølere er riktige og uskadde', dev='Feil eller skadet føler i snøsmelteanlegg', act='Bytt/juster føler',
      sev=1, kw='snøsmelting varmekabel føler utendørs'),
    p('EL-26', 'Snøsmelteanlegg: styresignal gir pådrag i riktig sone', guid='Mål strøm per sone. Noter om testen er simulert eller reell oppvarming.',
      dev='Sone får ikke pådrag', act='Feilsøk styring og varmekabel', sev=2, mt='number', unit='A', kw='snøsmelting sone pådrag strøm'),
    p('EL-27', 'Snøsmelteanlegg: jordfeilvern for varmekablene fungerer', ref='NEK 400-7-753', dev='Jordfeilvern for varmekabler virker ikke', act='Bytt jordfeilvern',
      sev=3, kw='snøsmelting varmekabel jordfeil', o='A'),
])
modul(f, 'Nødstopp', [
    p('EL-28', 'Nødstopp («killswitch»): det er dokumentert hvilken last eller funksjon bryteren skal stoppe',
      guid='Betegnelsen brukes ulikt fra anlegg til anlegg – avklar før test.', dev='Funksjonen til nødstopp er ikke dokumentert', act='Dokumenter funksjonen', sev=1,
      kw='killswitch nødstopp nødbryter'),
    p('EL-29', 'Nødstopp stopper riktig last, gir statusindikering og kan tilbakestilles etter prosedyre', dev='Nødstopp virker ikke som forutsatt',
      act='Feilsøk og utbedre nødstopp', sev=3, kw='killswitch nødstopp test'),
])

# ------------------------------------------------------------------ termografi
f = fag('termografi', 'Termografering')
modul(f, 'Termografering', [
    p('TG-01', 'Last og driftsforhold er registrert for hver tavle', guid='Noter om lasten er representativ, eller om den begrenser vurderingen.', mt='text',
      kw='last driftsforhold belastning termografi'),
    p('TG-02', 'Termogram og vanlig foto er lagret med entydig objekt-ID for hver avvikende komponent',
      guid='Bruk termografivedlegget (IR-bilde + foto per punkt).', kw='termogram ir-bilde foto objekt'),
    p('TG-03', 'Komponenter og faser er sammenlignet under lik last, og temperaturforskjell er notert', dev='Unormal temperaturforskjell',
      act='Utbedre forbindelse/komponent og termografer på nytt', sev=2, mt='number', unit='°C', kw='temperaturforskjell delta t fase varmgang'),
    p('TG-04', 'Tavler uten tilgang eller med for lav last er ført som «Ikke kontrollert» med plan for ny kontroll',
      guid='Ikke før tavlen «uten funn» når den ikke kunne vurderes.', kw='restkontroll tilgang lav last'),
])

# ------------------------------------------------------------------ elbillading
f = fag('elbillading', 'Elbillading')
modul(f, 'Ladepunkt', [
    p('LA-01', 'Ladepunkt: kapsling, feste, kontakt, kabel og plugg er uten skade, korrosjon og varmgang', ref='DSB veileder lading av elbil',
      dev='Skadet ladepunkt', act='Reparer eller bytt ladepunkt', sev=2, kw='lader ladestasjon ladeboks kabel plugg'),
    p('LA-02', 'Ladepunktet starter og stopper lading med godkjent tilgang', dev='Lading starter eller stopper ikke', act='Feilsøk ladepunkt', sev=2,
      kw='lader start stopp lading'),
    p('LA-03', 'Jordfeilvern (inkl. beskyttelse mot DC-feilstrøm) er testet', ref='NEK 400-7-722', dev='Jordfeilvern for ladepunkt virker ikke',
      act='Bytt vern', sev=3, kw='lader jordfeil type b dc 6 ma'),
    p('LA-04', 'Laststyringen fungerer som prosjektert', dev='Laststyring virker ikke', act='Feilsøk og juster laststyring', sev=1,
      kw='laststyring lastbalansering effekt'),
    p('LA-05', 'Merking og punkt-ID stemmer med oversikten', dev='Ladepunkt mangler merking', act='Merk ladepunkt', sev=1, kw='merking id ladeplass'),
    p('LA-06', 'Allment tilgjengelige ladepunkter: rutine for jevnlig visuell sjekk er etablert', ref='DSB veileder lading av elbil',
      dev='Rutine for visuell sjekk mangler', act='Etabler rutine i internkontrollen', sev=1, kw='ukentlig visuell sjekk rutine borettslag'),
])

# ------------------------------------------------------------------ solceller
f = fag('solcelle', 'Solcelleanlegg')
modul(f, 'Solcelleanlegg', [
    p('PV-01', 'Sikker tilkomst til tak er bekreftet før kontroll', kw='tak tilkomst fallsikring'),
    p('PV-02', 'Moduler, feste og ballast er uten skade og forskyvning', dev='Skadet eller forskjøvet solcellemodul', act='Reparer/sikre moduler', sev=2,
      kw='panel modul feste ballast'),
    p('PV-03', 'Kabler og plugger er uskadde og ligger ikke ubeskyttet mot takflaten', ref='NEK 400-7-712', dev='Skadet eller ubeskyttet kabel/plugg',
      act='Fest og beskytt kabler, bytt skadde plugger', sev=2, kw='mc4 plugg kabel streng'),
    p('PV-04', 'Inverter: ventilasjon, merking og feilstatus er i orden', dev='Feil på inverter', act='Feilsøk inverter', sev=2, kw='inverter vekselretter feil'),
    p('PV-05', 'Frakoblingsbrytere og merking for brannvesen finnes og fungerer', ref='NEK 400-7-712', dev='Mangler frakobling eller merking',
      act='Monter/merk frakobling', sev=2, kw='brytere frakobling merking brannvesen', o='A'),
    p('PV-06', 'Produksjon eller strengverdier er sammenlignet under dokumenterte forhold', guid='Noter vær, tidspunkt og verdier.', mt='text',
      kw='produksjon strengspenning strøm'),
    p('PV-07', 'Ved rullerende kontroll: kontrollerte moduler/strenger er registrert', mt='text', kw='rullering utvalg strenger'),
])

# ------------------------------------------------------------------ reservekraft
f = fag('reservekraft', 'Reservekraft / UPS')
modul(f, 'UPS', [
    p('UP-01', 'Belastning, alarmer og batteristatus er avlest', mt='text', o='O', kw='ups belastning alarm batteri'),
    p('UP-02', 'Batteriene er innenfor levetid', guid='Noter produksjons- eller byttedato.', dev='Batteriene er gamle', act='Bytt batterier', sev=1, mt='text',
      kw='ups batteri alder levetid'),
    p('UP-03', 'Kjøling, ventilasjon og støvfilter er i orden', dev='Mangelfull kjøling eller tett filter', act='Rens filter / utbedre kjøling', sev=1,
      kw='ups kjøling filter støv'),
    p('UP-04', 'Overgang til batteri og tilbake fungerer, og tilkoblet utstyr fungerer under testen',
      guid='Bare når avtalt og forsvarlig. Noter hvilket utstyr som ble prøvd (f.eks. dørautomatikk).', dev='UPS overtar ikke last',
      act='Feilsøk UPS', sev=3, kw='ups omkobling strømbrudd test'),
    p('UP-05', 'Kapasitetstest er utført mot avtalt kriterium', guid='Noter last og driftstid.', dev='For kort driftstid på batteri',
      act='Bytt batterier eller reduser last', sev=2, mt='number', unit='min', kw='ups kapasitet driftstid'),
])

# ------------------------------------------------------------------ brannalarm (supplement til FG-790)
f = fag('brannalarm', 'Brannalarm')
modul(f, 'Sentral og deteksjon', [
    p('BA-01', 'Simulert feil (sløyfebrudd, nettfeil e.l.) gir feilvarsel på sentralen og feiloverføring til mottaker', ref='NS 3960',
      dev='Feilvarsling virker ikke', act='Feilsøk feilvarsling og overføring', sev=3, o='O', kw='feilalarm feilvarsling feilsignal summer'),
    p('BA-02', 'Smussverdier er avlest for alle adresserbare detektorer, og detektorer over grensen er listet', ref='FG-790 3-1',
      dev='Detektorer med for høy smussverdi', act='Rens eller bytt detektorene', sev=1, mt='text', o='O', kw='smuss støv forurensning sløyfeskanning'),
    p('BA-03', 'Aspirasjonsdetektor: luftstrøm, filter og feilstatus er kontrollert før og etter rens',
      guid='Rens og filterbytte er vedlikehold, ikke bestått funksjonstest – test funksjonen etterpå.', dev='Feil på aspirasjonsdetektor',
      act='Utbedre luftstrøm/filter', sev=2, kw='aspirasjon vesda filter luftstrøm'),
])
modul(f, 'Brannstyringer', [
    p('BS-01', 'Branndører på magnet lukker ved brannalarm og går helt i lås', ref='FG-790 3-9',
      guid='Noter dør-ID. Er bare utgangen fra sentralen sett, skriv «signal verifisert, dør ikke prøvd» og ikke sett OK.',
      dev='Branndør lukker ikke ved brannalarm', act='Utbedre dørlukker/magnet/styring', sev=3, kw='branndør magnet dørholder lukker'),
    p('BS-02', 'Heis går til evakueringsetasje ved brannalarm', ref='FG-790 3-9', dev='Heisstyring virker ikke ved brannalarm',
      act='Feilsøk heisstyring sammen med heisfirma', sev=2, o='O', kw='heis heisstyring evakuering brannheis'),
    p('BS-03', 'Ventilasjonen stopper eller går i brannmodus som i styringsmatrisen', ref='FG-790 3-9', dev='Ventilasjon reagerer ikke riktig på brannalarm',
      act='Feilsøk styring sammen med ventilasjonsfirma', sev=2, kw='ventilasjon vifte stopp brannmodus'),
    p('BS-04', 'Brannspjeld går til prosjektert stilling ved brannalarm og gir tilbakemelding', dev='Brannspjeld går ikke til riktig stilling',
      act='Utbedre spjeld/styring', sev=2, kw='spjeld brannspjeld røykspjeld'),
    p('BS-05', 'Adgangskontrollerte dører i rømningsvei låses opp ved brannalarm', dev='Dør i rømningsvei låses ikke opp ved brannalarm',
      act='Utbedre styring mot adgangskontroll', sev=3, kw='adgang rømningsvei opplåsing dør'),
    p('BS-06', 'Branngardin går til sluttstilling ved brannalarm og normaliseres etter tilbakestilling', dev='Branngardin virker ikke som forutsatt',
      act='Utbedre branngardin sammen med leverandør', sev=3, kw='branngardin brannport rullegardin'),
    p('BS-07', 'Røykluker åpner helt ved brannalarm og ved manuell utløser, og gir tilbakemelding', dev='Røykluke åpner ikke',
      act='Utbedre luke/aktuator/styring', sev=3, kw='røykluke brannventilasjon aktuator'),
    p('BS-08', 'Brannvifte/røykventilasjon starter i riktig sekvens, og spjeld går til riktig stilling', guid='En driftsindikasjon bekrefter ikke oppnådd ytelse.',
      dev='Røykventilasjon virker ikke som forutsatt', act='Feilsøk sammen med ventilasjonsfirma', sev=3, kw='brannvifte overtrykk røykventilasjon'),
    p('BS-09', 'Røykventilasjon: luftmengde eller trykk er målt mot kriteriet', dev='Røykventilasjon gir ikke prosjektert ytelse', act='Juster/utbedre anlegget',
      sev=2, mt='text', kw='trykk luftmengde trykksetting'),
    p('BS-10', 'Røykluker og branngardiner er uten skade og hindringer', dev='Hindring eller skade ved røykluke/branngardin', act='Fjern hindring / reparer',
      sev=2, kw='røykluke branngardin hindring'),
    p('BS-11', 'Nødåpner (KAC-bryter) er merket, tilgjengelig og åpner riktig dør', dev='Nødåpner virker ikke eller er umerket', act='Utbedre/merk nødåpner',
      sev=3, kw='kac nødåpner grønn bryter dør'),
    p('BS-12', 'Nødåpner er tilbakestilt, og døren fungerer normalt etter test', dev='Dør fungerer ikke normalt etter nødåpning', act='Tilbakestill og utbedre',
      sev=2, kw='kac nødåpner tilbakestill'),
])
modul(f, 'Talevarsling', [
    p('TV-01', 'Riktig melding, språk og sone avspilles ved brannalarm', ref='NS 3961', dev='Feil melding eller sone i talevarsling',
      act='Juster programmering av talevarsling', sev=3, kw='tale talevarsling melding sone'),
    p('TV-02', 'Prioritet og manuell overstyring (mikrofon) fungerer', ref='NS 3961', dev='Manuell overstyring virker ikke', act='Utbedre talevarsling', sev=2,
      kw='mikrofon overstyring prioritet'),
    p('TV-03', 'Feilindikering, forsyning og høyttalerkretser er kontrollert', ref='NS 3961', dev='Feil i høyttalerkrets eller forsyning',
      act='Feilsøk og utbedre', sev=2, kw='høyttaler krets forsyning feil'),
    p('TV-04', 'Taletydelighet (STI) er målt der det kreves', ref='NS 3961', guid='Skill lytteprøve fra måling.', dev='For lav taletydelighet',
      act='Juster eller supplere høyttalere', sev=2, mt='number', unit='STI', kw='sti taletydelighet'),
])

# ------------------------------------------------------------------ nødlys
f = fag('nodlys', 'Nødlys')
modul(f, 'Dokumentasjon', [
    p('NL-01', 'Armatur- og skiltliste stemmer med installerte armaturer (antall, plassering og type)', ref='NS-EN 50172',
      dev='Nødlysliste stemmer ikke med anlegget', act='Oppdater nødlysliste', sev=1, kw='nødlysliste armaturliste skiltliste'),
    p('NL-02', 'Loggbok er ført (jevnlig funksjonstest og årlig varighetstest)', ref='NS-EN 50172', dev='Loggbok mangler eller er ikke ført',
      act='Etabler og før loggbok', sev=1, kw='loggbok journal månedlig test'),
    p('NL-03', 'Prosjektert nøddriftstid er dokumentert', guid='Ikke anta 60 minutter – kontroller hva som gjelder for bygget.', dev='Nøddriftstid er ikke dokumentert',
      act='Dokumenter nøddriftstid', sev=1, kw='driftstid varighet 1 time 3 timer'),
    p('NL-04', 'Selvtesthistorikk og tidligere feil er gjennomgått', mt='text', kw='selvtest historikk sentral'),
])
modul(f, 'Visuell kontroll', [
    p('NL-05', 'Ledeskilt viser riktig retning og er synlige fra rømningsveien', ref='NS-EN 1838', dev='Feil retning eller dårlig synlig ledeskilt',
      act='Snu/flytt ledeskilt', sev=2, kw='skilt ledeskilt retning pil utgang'),
    p('NL-06', 'Armaturer og skilt er hele, rene og ikke tildekket', dev='Skadet eller tildekket nødlysarmatur', act='Reparer/rens armatur', sev=2,
      kw='armatur skadet tildekket'),
    p('NL-07', 'Rømningsveien er gått til sikkert sted: trapper, nivåforskjeller, retningsendringer og utganger er belyst og merket', ref='NS-EN 1838',
      dev='Mangelfull nødbelysning i rømningsvei', act='Supplere nødlys', sev=2, kw='rømningsvei trapp utgang dekning'),
    p('NL-08', 'Etterlysende ledesystem er synlig og uskadet', guid='Hold adskilt fra elektrisk nødlys.', dev='Mangel ved etterlysende ledesystem',
      act='Reparer/supplere ledesystem', sev=1, kw='etterlysende ledelinje gulvmerking'),
])
modul(f, 'Funksjon', [
    p('NL-09', 'Alle armaturer tenner ved strømbrudd', ref='NS-EN 50172', dev='Nødlysarmatur tenner ikke', act='Bytt batteri/armatur', sev=3,
      kw='omkobling strømbrudd tenner'),
    p('NL-10', 'Lokal svikt (kurs) gir tenning der anlegget er prosjektert for det', dev='Nødlys tenner ikke ved lokal svikt', act='Utbedre overvåking av kurs',
      sev=2, kw='lokal svikt kurs overvåking'),
    p('NL-11', 'Feil vises på sentral eller armatur med riktig armatur, kurs eller adresse', dev='Feilindikering virker ikke', act='Utbedre feilindikering',
      sev=2, kw='feil indikasjon adresse sentral'),
    p('NL-12', 'Varighetstest: armaturene holder hele prosjekterte nøddriftstid', ref='NS-EN 50172',
      guid='Noter start, slutt og armaturer som feilet. Avklar beredskap mens batteriene lades etter testen.', dev='Armaturer holder ikke nøddriftstiden',
      act='Bytt batterier/armaturer', sev=3, mt='number', unit='min', kw='varighetstest batteritest driftstid'),
    p('NL-13', 'Normal drift og lading er gjenopprettet etter test', dev='Nødlys lader ikke etter test', act='Feilsøk lading', sev=2, kw='lading normal drift'),
    p('NL-14', 'Belysningsstyrke er målt i rømningsvei', ref='NS-EN 1838', guid='Noter målepunkt og tidspunkt i testen. Avklar utgave og krav for bygget.',
      dev='For lav belysningsstyrke i rømningsvei', act='Supplere eller bytt armaturer', sev=2, mt='number', unit='lux', kw='lux belysningsstyrke måling'),
    p('NL-15', 'Nødlyssentral: ladespenning og batteristatus er i orden', dev='Feil ladespenning eller batteri i nødlyssentral', act='Juster lader / bytt batteri',
      sev=2, mt='number', unit='V', kw='sentralbatteri nødlyssentral lader', o='A'),
])

# ------------------------------------------------------------------ innbrudd
f = fag('innbrudd', 'Innbruddsalarm')
modul(f, 'Innbruddsalarm', [
    p('IA-01', 'Til- og frakobling fungerer fra alle betjeningspaneler', dev='Til-/frakobling virker ikke', act='Feilsøk betjeningspanel', sev=2,
      kw='tilkobling frakobling panel kode'),
    p('IA-02', 'Detektorer og dørkontakter gir alarm i riktig sone (gangtest)', dev='Detektor/dørkontakt gir ikke alarm', act='Bytt/juster detektor', sev=2,
      kw='gangtest bevegelsesdetektor pir dørkontakt'),
    p('IA-03', 'Sabotasjevarsling fungerer', dev='Sabotasjevarsling virker ikke', act='Utbedre sabotasjekrets', sev=2, kw='sabotasje tamper'),
    p('IA-04', 'Reserveforsyning (batteri) er i orden', dev='Feil på reservebatteri', act='Bytt batteri', sev=2, mt='number', unit='V', kw='batteri reserve'),
    p('IA-05', 'Alarm og feil mottas hos alarmmottaker (mottak bekreftet)', dev='Alarm når ikke alarmmottaker', act='Feilsøk overføring', sev=3,
      kw='alarmmottak vaktselskap overføring'),
    p('IA-06', 'Ingen soner står utkoblet etter test', dev='Sone står utkoblet', act='Koble inn sonen', sev=2, kw='utkobling sone bypass'),
])

# ------------------------------------------------------------------ adgang
f = fag('adgang', 'Adgangskontroll')
modul(f, 'Adgangskontroll', [
    p('AD-01', 'Gyldig kort/brikke gir adgang, og ugyldig avvises', dev='Feil ved adgang med kort/brikke', act='Feilsøk leser/rettigheter', sev=2,
      kw='kort brikke leser adgang'),
    p('AD-02', 'Leser, lås, dørkontakt og åpneknapp fungerer per dør', guid='Noter dør-ID.', dev='Komponent i adgangskontroll virker ikke',
      act='Bytt/juster komponent', sev=2, kw='lås dørkontakt åpneknapp leser'),
    p('AD-03', 'Dør stående åpen eller brutt dør gir varsel', dev='Dørvarsel virker ikke', act='Utbedre dørkontakt/varsel', sev=1, kw='dør åpen brutt varsel'),
    p('AD-04', 'Riktig dør og hendelse registreres i systemet', dev='Feil registrering av hendelser', act='Rett oppsett i systemet', sev=1, kw='logg hendelse dør'),
    p('AD-05', 'Reservebatteri og ladespenning er i orden', dev='Feil på reservebatteri', act='Bytt batteri / juster lader', sev=2, mt='number', unit='V',
      kw='batteri ladespenning'),
    p('AD-06', 'Programvaren er oppdatert, og sikkerhetskopi av databasen finnes', dev='Mangler sikkerhetskopi eller oppdatering', act='Ta sikkerhetskopi og oppdater',
      sev=1, o='O', kw='backup sikkerhetskopi database programvare'),
    p('AD-07', 'Dører i rømningsvei låses opp ved brannalarm og strømbrudd som prosjektert', dev='Dør i rømningsvei låses ikke opp',
      act='Utbedre styring/lås', sev=3, kw='rømningsvei brann strømbrudd opplåsing'),
])

# ------------------------------------------------------------------ dørautomatikk
f = fag('dorautomatikk', 'Dørautomatikk')
modul(f, 'Dørautomatikk', [
    p('DA-01', 'Døren åpner, lukker og låser som beskrevet', dev='Dørautomatikk virker ikke som beskrevet', act='Juster/reparer dørautomatikk', sev=2,
      kw='automatisk dør skyvedør dørautomatikk'),
    p('DA-02', 'Sikkerhetssensorer stopper eller reverserer døren', dev='Sikkerhetssensor virker ikke', act='Juster/bytt sensor', sev=3, kw='sensor klemfare sikkerhet'),
    p('DA-03', 'Manuell åpning og nødåpning fungerer', dev='Nødåpning virker ikke', act='Utbedre nødåpning', sev=3, kw='nødåpning manuell'),
    p('DA-04', 'Døren fungerer på UPS-drift der det er prosjektert', dev='Døren fungerer ikke ved strømbrudd', act='Feilsøk UPS/dørautomatikk', sev=2,
      o='O', kw='ups strømbrudd batteri dør'),
    p('DA-05', 'Samspill med adgangskontroll og brannalarm fungerer', dev='Samspill med adgang/brannalarm virker ikke', act='Feilsøk styringene', sev=3,
      kw='brannalarm adgang styring'),
])

# ------------------------------------------------------------------ kamera / porttelefon
f = fag('kamera', 'Kamera (ITV)')
modul(f, 'Kamera', [
    p('KA-01', 'Bildeutsnitt og fokus er riktig, både dag og natt', dev='Feil bildeutsnitt eller uskarpt bilde', act='Juster kamera', sev=1, kw='kamera fokus utsnitt ir natt'),
    p('KA-02', 'Opptak og avspilling fra valgt tidspunkt fungerer', guid='Bruk testbevis uten unødvendige personopplysninger.', dev='Opptak/avspilling virker ikke',
      act='Feilsøk opptaker', sev=2, kw='opptak avspilling nvr'),
    p('KA-03', 'Lagringsstatus er i orden, og lagringstiden er som avtalt', dev='Feil på lagring', act='Utbedre lagring', sev=2, kw='lagring disk lagringstid'),
    p('KA-04', 'Tiden i systemet er synkronisert', dev='Feil tid i kamerasystemet', act='Rett tidssynkronisering', sev=1, kw='klokke tid ntp'),
])
f = fag('porttelefon', 'Porttelefon')
modul(f, 'Porttelefon', [
    p('PT-01', 'Anrop fra hver inngang når riktig mottaker', dev='Anrop når ikke riktig mottaker', act='Rett oppsett', sev=2, kw='porttelefon ringeklokke anrop'),
    p('PT-02', 'Toveis lyd (og bilde) er tydelig', dev='Dårlig lyd eller bilde', act='Utbedre porttelefon', sev=1, kw='lyd bilde porttelefon'),
    p('PT-03', 'Døråpning fra mottaker åpner riktig dør, og døren låses igjen', dev='Døråpning virker ikke', act='Utbedre døråpner', sev=2, kw='døråpner fjernåpning'),
])

# ------------------------------------------------------------------ automasjon
f = fag('automasjon', 'SD-anlegg og automasjon')
modul(f, 'SD-anlegg', [
    p('SD-01', 'Systembilder og alarmlister stemmer med anlegget', dev='SD-bilder stemmer ikke med anlegget', act='Oppdater systembilder', sev=1, kw='sd toppsystem skjermbilde'),
    p('SD-02', 'Klokke og kommunikasjon mot undersentraler er i orden', dev='Kommunikasjonsfeil i SD-anlegget', act='Feilsøk kommunikasjon', sev=1,
      kw='kommunikasjon undersentral klokke'),
    p('SD-03', 'Testalarm når riktig mottaker', dev='Alarm når ikke mottaker', act='Rett alarmruting', sev=2, kw='alarm sms mottaker'),
    p('SD-04', 'Gjentatte alarmer og hull i historikken er gjennomgått', guid='Kvittering lukker ikke årsaken.', dev='Gjentatte alarmer uten tiltak',
      act='Finn og utbedre årsaken', sev=1, kw='alarmhistorikk trend gjentatte'),
    p('SD-05', 'Sikkerhetskopi er tatt, og behov for oppdatering er vurdert', dev='Mangler sikkerhetskopi', act='Ta sikkerhetskopi', sev=1, kw='backup oppdatering'),
])
modul(f, 'Romstyring og KNX', [
    p('AU-01', 'Kommando gir fysisk respons og riktig tilbakemelding (føler, settpunkt, ventil/spjeld, lys, solskjerming)', dev='Styring gir ikke forventet respons',
      act='Feilsøk styring', sev=1, kw='romstyring settpunkt ventil spjeld lys solskjerming'),
    p('AU-02', 'Prøveoverstyringer er fjernet og innstillinger tilbakeført', dev='Overstyring står igjen', act='Fjern overstyring', sev=2, kw='overstyring manuell'),
    p('KN-01', 'KNX: ETS-prosjektet stemmer med installasjonen, og siste versjon er arkivert', dev='ETS-prosjekt er ikke oppdatert', act='Oppdater og arkiver ETS-prosjekt',
      sev=1, kw='knx ets prosjekt'),
    p('KN-02', 'KNX: busspenning er målt på alle linjer', guid='Noter linje og målt verdi.', dev='Feil busspenning', act='Feilsøk spenningsforsyning/linje',
      sev=2, mt='number', unit='V', mn=21, mx=30, o='O', kw='knx busspenning linje'),
    p('KN-03', 'KNX: busstrafikken er vurdert, og bussen er ikke overbelastet', dev='Høy busstrafikk', act='Rydd i telegrammer/linjeoppdeling', sev=1, o='O',
      kw='knx busstrafikk belastning telegram'),
])
modul(f, 'Varme, ventilasjon og energi', [
    p('HV-01', 'Settpunkt fra SD gir forventet respons i varme, ventilasjon og kjøling', guid='Sesongavhengige tester føres som utsatt hvis reell drift ikke kan prøves.',
      dev='VVS-anlegget følger ikke settpunkt', act='Feilsøk sammen med VVS-firma', sev=1, kw='varme ventilasjon kjøling settpunkt'),
    p('HV-02', 'Alarmer fra pumper, vifter og spjeld kommer frem til SD', dev='Alarm kommer ikke frem', act='Utbedre alarmsignal', sev=2, kw='pumpe vifte alarm'),
    p('EN-01', 'Måler-ID og verdier stemmer mellom måler, SD og energioppfølgingssystem', dev='Avvik mellom måler og system', act='Rett måleroppsett', sev=1,
      kw='energi måler eos energioppfølging'),
    p('EN-02', 'Data overføres uten hull, og hopp eller stillestående verdier er undersøkt', dev='Manglende eller feil energidata', act='Feilsøk dataoverføring', sev=1,
      kw='energi data api'),
])

# ------------------------------------------------------------------ nettverk og AV
f = fag('nettverk', 'Nettverk og AV')
modul(f, 'Nettverk', [
    p('NE-01', 'Det er avklart hva nettverket betjener og hvem som har driftsansvaret', kw='nettverk ansvar omfang'),
    p('NE-02', 'Skap, patching, strøm/PoE og aksesspunkter er i orden', dev='Mangel i nettverksskap eller utstyr', act='Rydd/utbedre', sev=1, kw='switch patch poe wifi'),
    p('NE-03', 'Tjenesten fungerer fra sluttpunkt (ikke bare at enheten svarer)', dev='Tjenesten fungerer ikke fra sluttpunkt', act='Feilsøk nettverk', sev=2,
      kw='tjeneste sluttpunkt ping'),
    p('NE-04', 'Programvarestatus (firmware) er registrert, og oppdatering er avtalt', dev='Utdatert firmware', act='Avtal oppdatering', sev=1, kw='firmware oppdatering'),
])
modul(f, 'Møterom og infoskjerm', [
    p('AV-01', 'Møterom: kamera, mikrofon, høyttaler og skjermdeling fungerer i en prøvesamtale', dev='Feil på møteromsutstyr', act='Feilsøk utstyr', sev=1,
      kw='møterom teams video skjermdeling'),
    p('AV-02', 'Infoskjerm viser riktig innhold etter tidsplan og etter omstart', dev='Infoskjerm viser feil innhold', act='Rett publisering/oppsett', sev=1,
      kw='infoskjerm digital skilting'),
])

# ------------------------------------------------------------------ internkontroll
f = fag('internkontroll', 'Internkontroll (eier/drift)')
modul(f, 'Internkontroll', [
    p('IK-01', 'Oversikt over bygg, anlegg og ansvarsdeling (eier, bruker, drift og servicefirma) er oppdatert', ref='Internkontrollforskriften § 5',
      dev='Ansvarsdeling er ikke avklart', act='Oppdater oversikt og ansvar', sev=1, kw='ansvar eier bruker drift'),
    p('IK-02', 'Det er avklart hvem som mottar kritiske avvik og kan beslutte midlertidige tiltak', dev='Mottaker av kritiske avvik er ikke avklart',
      act='Avklar og dokumenter', sev=2, kw='kritisk avvik varsling ansvar'),
    p('IK-03', 'Årshjulet viser kontroll, ettersyn, service, opplæring og øvelse med frekvens', dev='Årshjul mangler eller er mangelfullt', act='Oppdater årshjulet',
      sev=1, kw='årshjul plan frekvens'),
    p('IK-04', 'Kompetanse og opplæring er dokumentert (inkl. årlig FSE-opplæring der det gjelder)', ref='FSE', dev='Opplæring er ikke dokumentert',
      act='Gjennomfør og dokumenter opplæring', sev=2, kw='fse opplæring kompetanse førstehjelp'),
    p('IK-05', 'Åpne og gjentatte avvik er gjennomgått, og avvik lukkes først når utbedringen er verifisert', dev='Avvik lukkes uten verifisering',
      act='Innfør verifisering før lukking', sev=2, kw='avvikslukking gjentatte avvik'),
    p('IK-06', 'Brannøvelse er gjennomført og evaluert, og tiltakene har eier og frist', ref='Forskrift om brannforebygging', dev='Brannøvelse ikke gjennomført eller evaluert',
      act='Gjennomfør og evaluer brannøvelse', sev=2, kw='brannøvelse rømningsøvelse evaluering'),
])

items = []
for key, v in FAG.items():
    for mi, (mod, pts) in enumerate(v['moduler']):
        for it in pts:
            items.append(dict(fag=key, fag_label=v['label'], modul=mod, **it))
json.dump({'fag': {k: v['label'] for k, v in FAG.items()}, 'items': items}, open('/tmp/claude-0/bank/bank.json', 'w'), ensure_ascii=False, indent=1)
codes = [i['code'] for i in items]
assert len(codes) == len(set(codes)), 'duplikat kode'
print(len(items), 'punkter i', len(FAG), 'fag')
