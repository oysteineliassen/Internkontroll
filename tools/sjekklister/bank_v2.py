# Sjekkpunktbank v2: bygger på v1 (bank_v1.json) + Copilots andre gjennomgang, vurdert faglig.
# Hver endring logges (gammel ID → ny ID, hva og hvorfor). Gamle ID-er gjenbrukes aldri til et annet forhold.
import json, copy, csv
V1 = json.load(open('/tmp/claude-0/bank/bank_v1.json'))
items = copy.deepcopy(V1['items'])
FAGL = dict(V1['fag'])
LOG = []  # (gammel, ny, type, hva/hvorfor)

KILDE = {'C': 'Copilot-utkast «Sjekklistebank Avitell» (bearbeidet)', 'O': 'Kunderapport/serviceavtale via Copilot-utkast (omskrevet, original ikke kontrollert)',
         'A': 'Nytt forslag'}
for it in items:
    it['origin'] = 'N' if it['origin'] == 'A' else 'B'
    it['kilde'] = KILDE['A'] if it['origin'] == 'N' else KILDE['C']
    it['gjelder'] = None
    it['kriterium'] = None
    it['status'] = 'Kandidat til godkjenning'
for code in ['EL-08', 'UP-01', 'BA-01', 'BA-02', 'BS-02', 'AD-06', 'DA-04', 'KN-02', 'KN-03']:
    for it in items:
        if it['code'] == code: it['kilde'] = KILDE['O']

def find(code):
    for i, it in enumerate(items):
        if it['code'] == code: return i, it
    raise KeyError(code)

def upd(code, why, **kw):
    _, it = find(code)
    it.update(kw)
    LOG.append((code, code, 'Presisert', why))

def add(after, code, text, why, frm=None, kind='Ny', **kw):
    i, base = find(after)
    new = dict(fag=base['fag'], fag_label=base['fag_label'], modul=kw.pop('modul', base['modul']), code=code, text=text, ref=None, guidance=None,
               dev=None, action=None, sev=None, mt='none', unit=None, min=None, max=None, keywords='', origin=kw.pop('origin', 'N'),
               kilde=None, gjelder=None, kriterium=None, status='Kandidat til godkjenning')
    new.update(kw)
    if new['kilde'] is None: new['kilde'] = KILDE['A'] if new['origin'] == 'N' else KILDE['C']
    assert not any(x['code'] == code for x in items), code
    items.insert(i + 1, new)
    LOG.append((frm or '–', code, kind, why))

VERIFY = 'Må verifiseres'
GRUNNLAG = 'Anleggets dokumenterte grunnlag (prosjektering, FDV, produsent) – ikke nyeste standardutgave automatisk.'

# ====================================================================== FELLES
upd('FE-02', 'Gjelder nå bare mangler i selve dokumentasjonen; prøver som ikke kan bedømmes fordi grunnlaget mangler, er skilt ut i FE-11.')
add('FE-02', 'FE-11', 'Prøver som ikke kan bedømmes fordi grunnlaget mangler, er registrert med punkt og manglende grunnlag',
    'Skilt ut fra FE-02: dokumentasjonsavvik er noe annet enn en prøve som ikke kan vurderes.', frm='FE-02', kind='Delt ut',
    guidance='Sett det aktuelle punktet til «Ikke kontrollert» med årsak «mangler grunnlag». Knytt til samme avvik som FE-02 når årsaken er den samme.',
    mt='text', keywords='ikke vurderbart mangler grunnlag underlag', origin='B')
upd('FE-07', 'Skiller «utenfor oppdraget» (noteres her) fra «ikke kontrollert» (årsak på punktet).',
    guidance='Ved stikkprøve: noter utvalg, begrunnelse og plan for resten. Deler som er utenfor oppdraget noteres her – ikke som «Ikke aktuelt».')
upd('FE-08', 'Gjelder nå bare kontrollørens egne testmoduser og overstyringer; anleggets status ved avreise er skilt ut i FE-12.',
    text='Egne testmoduser, testutkoblinger og overstyringer er fjernet', dev='Testutkobling eller overstyring står igjen etter kontrollen',
    act='Fjern utkoblingen og varsle eier', guidance='Gjelder bare det kontrolløren selv har koblet ut. Opphev ikke eksisterende utkoblinger uten avtale med eier.',
    kw=None, keywords='testmodus utkobling overstyring tilbakestilling normal drift')
add('FE-08', 'FE-12', 'Anleggets status ved avreise er registrert: gjenværende feil, utkoblinger og begrensninger, hvem som er varslet og avtalte tiltak',
    'Skilt ut fra FE-08: anleggets faktiske tilstand ved avreise er noe annet enn at egne utkoblinger er fjernet.', frm='FE-08', kind='Delt ut',
    mt='text', dev='Anlegget er ikke i normal drift ved avreise', act='Varsle eier, avtal kompenserende tiltak og utbedring', sev=3,
    keywords='status avreise normal drift kompenserende tiltak varslet', origin='B')
add('FE-07', 'FE-13', 'Deler uten tilgang (låst rom, manglende nøkkel) er beholdt i omfanget og satt til «Ikke kontrollert» med årsak og oppfølging',
    'Ny: tilgangsproblemer skal ikke forsvinne fra omfanget eller settes til «Ikke aktuelt».', mt='text',
    guidance='Appen ber om årsak og viser punktet som «Ikke kontrollert sist» ved neste kontroll.',
    keywords='ingen tilgang låst rom nøkkel stengt ikke tilgang leilighet')
upd('FE-10', 'Fanger funn som ikke har treff i banken, så de ikke blir borte.',
    guidance='Let i banken først. Ingen treff: registrer funnet her (eller som observasjon) og bruk «Foreslå nytt punkt».')

# ====================================================================== ELEKTRO
upd('EL-05', 'Kapsling/berøringsvern holdt adskilt fra lukking og sikring (EL-30).', text='Kapslinger og berøringsvern i fordelinger er hele og på plass')
add('EL-05', 'EL-30', 'Fordelinger er lukket og sikret mot uvedkommende', 'Ny: lukking/sikring av fordeling manglet.', dev='Fordeling er ikke lukket/sikret',
    act='Lukk og lås fordelingen', sev=2, keywords='tavle lås låst skap lukket', modul='Fordelinger')
add('EL-30', 'EL-31', 'Overspenningsvern viser OK status', 'Ny: overspenningsvern manglet.', dev='Overspenningsvern er utløst eller defekt',
    act='Bytt overspenningsvern/modul', sev=2, keywords='overspenningsvern ovp lynvern spd', modul='Fordelinger',
    guidance='Les av indikator på vernet. Noter type og plassering.')
add('EL-31', 'EL-32', 'Jordfeilvarsler (IT-nett) varsler ved test', 'Ny: jordfeilvarsler manglet.', dev='Jordfeilvarsler varsler ikke',
    act='Feilsøk og utbedre jordfeilvarsling', sev=2, keywords='jordfeilvarsler it-nett isolasjonsovervåking', modul='Fordelinger',
    gjelder='IT-anlegg med jordfeilvarsling.')
add('EL-32', 'EL-34', 'Inntak: inntakskabel, innføring og hovedvern er i orden', 'Ny: inntak manglet.', dev='Mangel ved inntak', act='Utbedre inntak',
    sev=2, keywords='inntak hovedsikring stikkledning hovedvern', modul='Fordelinger')
upd('EL-09', 'Branntetting er skilt ut i EL-36.', text='Kabler er forsvarlig festet og beskyttet', dev='Kabel er dårlig festet eller ubeskyttet',
    act='Fest og beskytt kabelen', keywords='kabelføring feste kabelbru kabel')
add('EL-09', 'EL-36', 'Gjennomføringer i brannskiller er branntettet', 'Skilt ut fra EL-09 (eget ansvar og eget tiltak).', frm='EL-09', kind='Delt ut',
    dev='Gjennomføring i brannskille er ikke tettet', act='Brannteft gjennomføringen', sev=2, keywords='branntetting gjennomføring brannskille hull',
    origin='B')
add('EL-36', 'EL-33', 'Elektrisk utstyr er forsvarlig festet (armaturer, apparater, kanaler)', 'Ny: innfesting av utstyr manglet.',
    dev='Utstyr er dårlig festet', act='Fest utstyret', sev=2, keywords='innfesting løst utstyr armatur kanal')
add('EL-33', 'EL-35', 'Skjøteledninger og grenuttak brukes ikke som varig installasjon', 'Ny: varig bruk av skjøteledning manglet.',
    dev='Skjøteledning brukt som fast installasjon', act='Installer faste stikkontakter', sev=2, keywords='skjøteledning grenuttak skjøtekabel')
upd('EL-13', 'Resultat = vurdering mot kriterium; målt verdi dokumenterer.', crit=None,
    kriterium='Krav for aktuell spenning i NEK 400-6 eller anleggets dokumenterte grunnlag.',
    guidance='Noter kurs og prøvespenning. Svaret OK/Avvik er vurderingen; målingen er dokumentasjonen.')
upd('EL-14', 'Som EL-13.', kriterium='NEK 400-6 / anleggets grunnlag.', guidance='Noter kurs/objekt. Svaret OK/Avvik er vurderingen; målingen er dokumentasjonen.')
upd('EL-15', 'Bryteevne er skilt ut i EL-37.', text='Utkoblingsbetingelsene er oppfylt (sløyfeimpedans / kortslutningsstrøm mot vernets krav)',
    kriterium='Vernets utløsekarakteristikk og NEK 400-4-41.')
add('EL-15', 'EL-37', 'Vernets bryteevne er tilstrekkelig for maksimal kortslutningsstrøm', 'Skilt ut fra EL-15: bryteevne og utkoblingsbetingelser er ulike forhold.',
    frm='EL-15', kind='Delt ut', dev='For lav bryteevne', act='Bytt til vern med tilstrekkelig bryteevne', sev=3, mt='text',
    kriterium='Vernets merkede bryteevne mot beregnet/målt Ik maks.', keywords='bryteevne ik maks kortslutningsstrøm', origin='B')
upd('EL-16', 'Delt: testknapp her, instrumenttest i EL-38. 300 ms-grensen er fjernet (ikke universell).', text='Jordfeilvern løser ut med testknappen',
    mt='none', unit=None, max=None, guidance='Noter vern.', kriterium=None, status='Kandidat til godkjenning',
    dev='Jordfeilvern løser ikke ut på testknapp', act='Bytt jordfeilvern')
add('EL-16', 'EL-38', 'Jordfeilvern er instrumenttestet (utløsetid og -strøm)', 'Skilt ut fra EL-16.', frm='EL-16', kind='Delt ut',
    mt='number', unit='ms', dev='Jordfeilvern løser ikke ut innen kravet', act='Bytt jordfeilvern', sev=3,
    kriterium='Krav for vernets type (NEK 400-6 / produsent) – ingen fast grense i banken.', keywords='jordfeilbryter rcd utløsetid instrument', status=VERIFY, origin='B')
upd('EL-24', 'Temperaturvisning holdt adskilt fra sikkerhetsfunksjon (EL-39).', text='Elektrokjele: temperaturvisningen er riktig',
    dev='Feil temperaturvisning', act='Kalibrer/bytt føler', sev=1, guidance=None)
add('EL-24', 'EL-39', 'Elektrokjele: overtemperaturvern er prøvd etter produsentens dokumenterte metode', 'Skilt ut fra EL-24.', frm='EL-24', kind='Delt ut',
    gjelder='Bare når produsentens metode finnes og ansvar er avklart med VVS (sirkulasjon, trykk, sikkerhetsventil).',
    dev='Overtemperaturvern virker ikke', act='Utbedre sikkerhetsfunksjon', sev=3, keywords='elkjele overtemperatur sikkerhet termostat', status=VERIFY, origin='B')
upd('EL-26', 'Simulert start holdt adskilt fra målt pådrag (EL-40).', text='Snøsmelteanlegg: styringen gir startsignal til riktig sone',
    mt='none', unit=None, guidance='Noter om testen er simulert (føler kortsluttet/overstyrt) eller reell.')
add('EL-26', 'EL-40', 'Snøsmelteanlegg: målt pådrag (strøm) i sonen er som forventet', 'Skilt ut fra EL-26.', frm='EL-26', kind='Delt ut',
    mt='number', unit='A', dev='Sonen trekker ikke forventet strøm', act='Feilsøk varmekabel og kontaktor', sev=2,
    kriterium='Prosjektert effekt for sonen.', keywords='snøsmelting strøm pådrag sone varmekabel', origin='B')
upd('EL-29', 'Stopp, indikering og tilbakestilling er skilt i EL-29, EL-41 og EL-42.', text='Nødstopp stopper riktig last eller funksjon')
add('EL-29', 'EL-41', 'Nødstopp gir riktig statusindikering', 'Skilt ut fra EL-29.', frm='EL-29', kind='Delt ut', dev='Statusindikering for nødstopp mangler',
    act='Utbedre indikering', sev=2, keywords='killswitch nødstopp indikering lampe', origin='B')
add('EL-41', 'EL-42', 'Nødstopp: tilbakestilling og eventuell gjenstart følger prosedyren', 'Skilt ut fra EL-29.', frm='EL-29', kind='Delt ut',
    guidance='Kontroller at lasten ikke starter av seg selv der det ikke er tillatt.', dev='Tilbakestilling/gjenstart følger ikke prosedyren',
    act='Rett styring/prosedyre', sev=3, keywords='killswitch tilbakestill reset gjenstart', origin='B')

# ====================================================================== TERMOGRAFI
upd('TG-01', 'Sammenligningsgrunnlag lagt til.', text='Objekt, last, driftsforhold og sammenligningsgrunnlag er registrert for hver tavle')
upd('TG-04', 'Gjelder nå bare manglende tilgang; for lav last er skilt ut i TG-06.', text='Tavler uten tilgang er ført som «Ikke kontrollert» med plan for ny kontroll')
add('TG-04', 'TG-06', 'Utilstrekkelig last til å konkludere er registrert (objekt og målt last)', 'Skilt ut fra TG-04.', frm='TG-04', kind='Delt ut',
    guidance='Ikke før tavlen «uten funn» når lasten var for lav.', mt='text', keywords='lav last belastning termografi konkludere', origin='B')
add('TG-06', 'TG-05', 'Synlige varmgangsspor (misfarging, smeltet isolasjon) er registrert, også uten termisk avvik under test',
    'Ny: skiller synlige spor fra termisk avvik.', dev='Synlige spor etter varmgang', act='Utbedre forbindelse/komponent', sev=2,
    keywords='misfarging smeltet brent varmgang spor')

# ====================================================================== ELBILLADING
upd('LA-03', 'Dokumentert løsning skilt fra funksjonsprøve (LA-07).', text='Vern-løsningen for ladepunktet (jordfeilvern og DC-feilstrømbeskyttelse) er dokumentert og stemmer med installasjonen',
    dev='Vern-løsningen er ikke dokumentert eller stemmer ikke', act='Dokumenter/utbedre vern', sev=2)
add('LA-03', 'LA-07', 'Jordfeilvernet for ladepunktet er funksjonsprøvd', 'Skilt ut fra LA-03.', frm='LA-03', kind='Delt ut', dev='Jordfeilvern for ladepunkt virker ikke',
    act='Bytt vern', sev=3, keywords='lader jordfeil test', origin='B')
add('LA-07', 'LA-08', 'Ladesignal (CP/PWM) og faktisk ladestrøm er kontrollert', 'Ny: kontroll av ladesignal og ladestrøm.', mt='number', unit='A',
    gjelder='Når ladesimulator/testutstyr er tilgjengelig.', dev='Ladesignal eller ladestrøm er feil', act='Feilsøk ladepunkt', sev=2,
    kriterium='Innstilt maks ladestrøm for punktet.', keywords='cp pwm ladestrøm ladesimulator')
upd('LA-04', 'Lastdeling lagt til.', text='Laststyring og lastdeling fungerer som prosjektert')
upd('LA-06', 'Gjelder eierens egne ettersyn; fagkontroll er skilt ut i LA-09.', text='Rutine for eierens visuelle ettersyn av ladepunktene er etablert',
    guidance='Gjelder særlig allment tilgjengelige ladepunkter. Hyppighet etter DSBs veileder og anleggets risiko.')
add('LA-06', 'LA-09', 'Periodisk fagkontroll av ladeanlegget er gjennomført og dokumentert', 'Skilt ut fra LA-06: eierettersyn og fagkontroll er ulike leveranser.',
    frm='LA-06', kind='Delt ut', dev='Fagkontroll av ladeanlegg mangler', act='Avtal periodisk fagkontroll', sev=1, keywords='fagkontroll årlig kontroll lader', origin='B')

# ====================================================================== SOLCELLER
upd('PV-05', 'Delt: merking/oversikt her, frakoblingsfunksjon i PV-08.', text='Merking og anleggsoversikt for brannvesen finnes ved inntak og inverter',
    dev='Mangler merking/anleggsoversikt', act='Merk anlegget og heng opp oversikt', origin='N')
add('PV-05', 'PV-08', 'Frakoblingsfunksjonen (AC/DC-brytere) er prøvd etter dokumentert metode', 'Skilt ut fra PV-05.', frm='PV-05', kind='Delt ut',
    guidance='Moduler og kabler frem til DC-bryteren er fortsatt spenningsførende i dagslys.', dev='Frakobling virker ikke', act='Utbedre bryter',
    sev=2, keywords='dc-bryter ac-bryter frakobling isolator')

# ====================================================================== UPS
upd('UP-04', 'Delt: omkobling her, tilkoblet utstyr i UP-06, tilbakeføring i UP-07.', text='UPS kobler om til batteri ved nettutfall',
    guidance='Bare når avtalt og forsvarlig. UPS-testen gjelder ikke aggregat eller annen reservekraft.', dev='UPS overtar ikke last')
add('UP-04', 'UP-06', 'Tilkoblet utstyr fungerer under batteridrift', 'Skilt ut fra UP-04.', frm='UP-04', kind='Delt ut', guidance='Noter hvilket utstyr som ble prøvd (f.eks. dørautomatikk).',
    dev='Tilkoblet utstyr fungerer ikke på UPS', act='Feilsøk last/UPS', sev=3, keywords='ups last dørautomatikk drift', origin='B')
add('UP-06', 'UP-07', 'UPS går tilbake til nettdrift og lader etter testen', 'Skilt ut fra UP-04.', frm='UP-04', kind='Delt ut',
    dev='UPS går ikke tilbake til nettdrift', act='Feilsøk UPS', sev=2, keywords='ups tilbakeføring nettdrift lading', origin='B')
upd('UP-05', 'Kriteriet er avtalt per anlegg.', kriterium='Avtalt driftstid for anlegget (FDV/avtale).')

# ====================================================================== BRANNALARM
upd('BA-01', 'Delt: lokal feilindikering her; mottatt feilsignal (BA-04) og brannsignal (BA-05) skilt ut. Overlapper delvis FG-790 «Alarmoverføring er testet helt frem til mottaker».',
    text='Simulert feil (sløyfebrudd, nettfeil e.l.) gir lokal feilindikering på sentralen', dev='Lokal feilindikering virker ikke', act='Feilsøk sentral')
add('BA-01', 'BA-04', 'Feilsignal mottas hos mottaker av feilmeldinger (mottak bekreftet)', 'Skilt ut fra BA-01.', frm='BA-01', kind='Delt ut',
    ref='NS 3960 · FG-790 3-11', guidance='Bekreftelse fra mottaker – ikke bare at utgangen er aktivert.', dev='Feilsignal når ikke mottaker',
    act='Feilsøk overføring', sev=3, keywords='feilsignal feiloverføring mottak vaktselskap', origin='B')
add('BA-04', 'BA-05', 'Brannsignal mottas hos alarmmottaker (mottak bekreftet)', 'Ny, eget punkt for brannsignal (tilsvarer FG-790 3-11 for ikke-FG-kontroller).',
    frm='BA-01', kind='Delt ut', ref='NS 3960 · FG-790 3-11', guidance='Registrer tidspunkt og hvem som bekreftet. Aktivert utgang/relé er ikke bekreftet mottak.',
    dev='Brannsignal når ikke alarmmottaker', act='Feilsøk alarmoverføring straks', sev=3,
    keywords='alarmoverføring brannsignal 110 alarmmottak vaktselskap relé mottatt', origin='B')
upd('BA-02', 'Delt: avlesning her, vurdering mot produsentens kriterium i BA-06. Overlapper FG-790 «Støv-/forurensningsverdier».',
    text='Smussverdier er avlest for adresserbare detektorer (sløyfeskann)', dev=None, act=None, sev=None,
    keywords='smuss smussrapport støv forurensning sløyfeskann')
add('BA-02', 'BA-06', 'Smussverdiene er vurdert mot produsentens kriterium, og detektorer over grensen er listet', 'Skilt ut fra BA-02.', frm='BA-02', kind='Delt ut',
    kriterium='Produsentens grense for detektortypen.', dev='Detektorer med for høy smussverdi', act='Rens eller bytt detektorene', sev=1, mt='text',
    keywords='smuss grense detektor rens', origin='B')
upd('BA-03', 'Delt: funksjonsprøve her; overvåking (BA-07) og vedlikehold (BA-08) skilt ut.',
    text='Aspirasjon: røyk/testgass i prøvehull gir alarm innen produsentens tid', guidance='Noter prøvehull og tid til alarm.',
    kriterium='Produsentens/prosjektets transporttid.', dev='Aspirasjonsdetektor gir ikke alarm som forventet', act='Feilsøk rør og detektor', sev=3, mt='number', unit='s')
add('BA-03', 'BA-07', 'Aspirasjon: luftstrømovervåking gir feil ved simulert blokkering eller brudd', 'Skilt ut fra BA-03.', frm='BA-03', kind='Delt ut',
    dev='Luftstrømovervåking virker ikke', act='Juster/utbedre overvåking', sev=2, keywords='aspirasjon luftstrøm blokkering feil', origin='B')
add('BA-07', 'BA-08', 'Aspirasjon: rens og filterbytte er utført (vedlikehold – ikke funksjonsprøve)', 'Skilt ut fra BA-03.', frm='BA-03', kind='Delt ut',
    mt='text', keywords='aspirasjon filter filterbytte rens vedlikehold', origin='B')
add('BA-08', 'BA-09', 'Linjedetektor (varmekabel/stråle): tilkomst for prøving finnes, og detektoren er prøvd etter produsentens metode',
    'Ny: linjedeteksjon og tilkomst.', dev='Linjedetektor kan ikke prøves eller virker ikke', act='Etabler tilkomst / utbedre', sev=2,
    keywords='linjedetektor varmekabel stråledetektor beam')
add('BA-09', 'BA-10', 'Sprinkler: brannsignal (A-alarm) mottas på brannalarmsentralen', 'Ny: sprinklerens brannsignal som eget resultat.', ref='NS 3960 · FG-790 3-5',
    dev='Brannsignal fra sprinkler mottas ikke', act='Feilsøk forbindelse sprinkler–sentral', sev=3, keywords='sprinkler a-alarm strømningsvakt kfs')
add('BA-10', 'BA-11', 'Sprinkler: feilsignal (B-alarm, stengt ventil) mottas på brannalarmsentralen', 'Ny: sprinklerens feilsignal som eget resultat.',
    ref='NS 3960 · FG-790 3-5', dev='Feilsignal fra sprinkler mottas ikke', act='Feilsøk forbindelse sprinkler–sentral', sev=2,
    keywords='sprinkler b-alarm stengt ventil feil kfs')
add('BA-11', 'BA-12', 'Ladespenningen til brannalarmsentralen er målt', 'Fra ordrett utdrag («Er ladespenning … normal?»), omskrevet. Overlapper FG-790 «Ladespenning».',
    mt='number', unit='V', kriterium='Produsentens verdi for sentralen.', dev='Feil ladespenning', act='Juster eller bytt lader', sev=2,
    keywords='ladespenning lader batteri sentral', origin='B', kilde=KILDE['O'])

# brannstyringer: signal / sluttfunksjon / tilbakemelding
add('BA-12', 'BS-13', 'Styresignal fra brannalarmsentralen aktiveres og mottas av styrt utstyr', 'Ny: signal registreres separat fra sluttfunksjon.',
    modul='Brannstyringer', ref='FG-790 3-9',
    guidance='Registrer utløsende scenario og objekt (dør, heis, vifte …). Bestått signal er IKKE bestått sluttfunksjon – vurder sluttfunksjonen i eget punkt.',
    dev='Styresignal mottas ikke av utstyret', act='Feilsøk utgang og kabling', sev=2, keywords='relé utgang styresignal trekker signal styring mottatt')
add('BS-13', 'BS-14', 'Tilbakemelding (posisjon/status) fra styrt utstyr vises riktig', 'Ny: tilbakemelding som eget resultat.', modul='Brannstyringer',
    dev='Tilbakemelding mangler eller er feil', act='Utbedre tilbakemelding', sev=1, keywords='tilbakemelding posisjon status endebryter')
upd('BS-01', 'Fysisk sluttfunksjon; utløsning av dørholder skilt ut i BS-15.', text='Branndør lukker helt og går i lås ved brannalarm',
    guidance='Noter dør-ID. Er bare signalet sett, sett dette punktet til «Ikke kontrollert» – ikke OK.')
add('BS-01', 'BS-15', 'Dørholdermagnet slipper døren ved brannalarm', 'Skilt ut fra BS-01: utløsning og fysisk sluttstilling er ulike resultater.',
    frm='BS-01', kind='Delt ut', dev='Dørholdermagnet slipper ikke', act='Utbedre magnet/styring', sev=3,
    keywords='dørmagnet holdermagnet dørholder branndør slipper', origin='B')
upd('BS-02', 'Prosjektert etasje og tilstand.', text='Heis går til prosjektert etasje og tilstand ved brannalarm',
    guidance='Kontroller mot styringsmatrisen (f.eks. dører åpne og heis ute av drift).')
upd('BS-05', 'Gjelder brannscenario; strømbrudd er i AD-07 og manuell nødåpning i BS-11.', text='Dører i rømningsvei låses opp ved brannalarm')
upd('TV-01', 'Gjelder samvirket med brannalarmen; selvstendig kontroll av talevarslingen er TV-05.',
    text='Brannalarm starter riktig talemelding, språk og sone (samvirke)')
add('TV-04', 'TV-05', 'Talevarslingsanlegget er kontrollert selvstendig (rapport etter NS 3961 foreligger)', 'Skilt fra samvirketesten. Tilsvarer FG-790 2-19.',
    ref='NS 3961 · FG-790 2-19', dev='Talevarsling er ikke kontrollert', act='Bestill kontroll av talevarsling', sev=2, keywords='talevarsling ns 3961 rapport')
upd('TV-04', 'Ingen fast STI-grense i banken.', kriterium='Prosjektert verdi / NS 3961 for anlegget.', status=VERIFY)

# ====================================================================== NØDLYS
upd('NL-03', 'Kriterium knyttet til grunnlag.', kriterium=GRUNNLAG)
upd('NL-14', 'Lux skilt fra luminans (NL-21).', kriterium=GRUNNLAG, keywords='lux belysningsstyrke måling rømningsvei')
upd('NL-12', 'Kriterium knyttet til grunnlag; omkobling er NL-09.', kriterium=GRUNNLAG + ' Ikke bruk 60 min som standard.')
upd('NL-15', 'Gjelder bare ladespenning; batterispenning i nøddrift er NL-23 og kapasitet NL-12.', text='Nødlyssentral: ladespenningen er målt',
    kriterium='Produsentens verdi.')
add('NL-01', 'NL-22', 'Nettforsyning til nødlyssentral og nødlyskurser er i orden og merket', 'Ny: nettforsyning skilt fra ladespenning og batteri.',
    modul='Funksjon', dev='Mangel ved nettforsyning til nødlys', act='Utbedre/merk kurs', sev=2, keywords='kurs nettforsyning sikring nødlys')
add('NL-15', 'NL-23', 'Batterispenningen i nøddrift er målt', 'Ny: skilt fra ladespenning og kapasitet.', mt='number', unit='V',
    kriterium='Produsentens verdi.', dev='For lav batterispenning i nøddrift', act='Bytt batteri', sev=2, keywords='batterispenning nøddrift')
add('NL-08', 'NL-16', 'Antipanikkbelysning i åpne områder er i samsvar med grunnlaget', 'Ny (søkbar).', modul='Visuell kontroll', kriterium=GRUNNLAG,
    dev='Mangelfull antipanikkbelysning', act='Supplere nødlys', sev=2, keywords='antipanikk åpent område hall')
add('NL-16', 'NL-17', 'Høyrisikoområder har nødbelysning som prosjektert', 'Ny (søkbar).', modul='Visuell kontroll', kriterium=GRUNNLAG,
    dev='Mangelfull nødbelysning i høyrisikoområde', act='Supplere nødlys', sev=2, keywords='høyrisiko maskin farlig arbeidsplass')
add('NL-17', 'NL-18', 'Utvendig nødbelysning frem til sikkert sted er i orden', 'Ny (søkbar).', modul='Visuell kontroll',
    dev='Mangelfull utvendig nødbelysning', act='Supplere utvendig nødlys', sev=2, keywords='utvendig utgang sikkert sted møteplass')
add('NL-18', 'NL-19', 'Sikkerhetsutstyr (slokkeutstyr, manuelle meldere, førstehjelp) er belyst som prosjektert', 'Ny (søkbar).', modul='Visuell kontroll',
    dev='Sikkerhetsutstyr er ikke belyst', act='Supplere nødlys', sev=1, keywords='brannslokker førstehjelp sikkerhetsutstyr')
add('NL-19', 'NL-20', 'Ledeskilt kan leses på avstanden de skal dekke', 'Ny (søkbar).', modul='Visuell kontroll', kriterium='Skiltets oppgitte leseavstand / grunnlag.',
    dev='For liten leseavstand', act='Bytt til større skilt eller supplere', sev=1, keywords='leseavstand skiltstørrelse')
add('NL-20', 'NL-24', 'Armaturer og skilt er forsvarlig festet', 'Ny: innfesting.', modul='Visuell kontroll', dev='Armatur/skilt er løst',
    act='Fest armatur/skilt', sev=2, keywords='feste løs armatur')
add('NL-24', 'NL-25', 'Nødlysdekningen er vurdert etter ombygging eller bruksendring (nye rom, flyttede vegger, endrede rømningsveier)',
    'Ny: endret dekning skilt fra defekt armatur.', modul='Visuell kontroll', kriterium=GRUNNLAG, dev='Nødlysdekning er ikke tilpasset endringene',
    act='Prosjekter og supplere nødlys', sev=2, keywords='ombygging bruksendring dekning utgått armatur flyttet vegg')
add('NL-14', 'NL-21', 'Skiltluminans er målt der det inngår', 'Ny: luminans (cd/m²) skilt fra belysningsstyrke (lux).', mt='number', unit='cd/m²',
    kriterium=GRUNNLAG, dev='For lav skiltluminans', act='Bytt skilt/armatur', sev=1, keywords='luminans cd/m2 skilt lysstyrke', status=VERIFY)

# ====================================================================== INNBRUDD
upd('IA-04', 'Delt: batterialder her, ladespenning IA-09, nettutfall IA-10.', text='Reservebatteriet er innenfor levetid', mt='text', unit=None,
    guidance='Noter dato.')
add('IA-04', 'IA-09', 'Ladespenningen er målt', 'Skilt ut fra IA-04.', frm='IA-04', kind='Delt ut', mt='number', unit='V', kriterium='Produsentens verdi.',
    dev='Feil ladespenning', act='Juster lader', sev=2, keywords='ladespenning lader', origin='B')
add('IA-09', 'IA-10', 'Anlegget fungerer ved nettutfall', 'Skilt ut fra IA-04.', frm='IA-04', kind='Delt ut', dev='Anlegget faller ut ved nettutfall',
    act='Bytt batteri/feilsøk', sev=2, keywords='strømbrudd nettutfall batteri', origin='B')
add('IA-03', 'IA-07', 'Lokalt alarmorgan (sirene) fungerer', 'Ny.', dev='Sirene virker ikke', act='Bytt/feilsøk sirene', sev=2, keywords='sirene alarmorgan lokal')
add('IA-07', 'IA-08', 'Deteksjonsområdene er uhindret (ikke blokkert av hyller, varer eller ombygging)', 'Ny.', dev='Deteksjonsområde er blokkert',
    act='Fjern hindring / flytt detektor', sev=2, keywords='blokkert hindring dekning detektor')

# ====================================================================== ADGANG / DØR
upd('AD-02', 'Fysisk gjenlåsing (AD-10) og dør-ID (AD-11) skilt ut.', text='Leser, lås, dørkontakt og åpneknapp fungerer per dør')
add('AD-02', 'AD-10', 'Døren låses fysisk igjen etter passering', 'Skilt ut fra AD-02.', frm='AD-02', kind='Delt ut', dev='Døren låses ikke igjen',
    act='Juster dørlukker/lås', sev=2, keywords='gjenlåsing smekklås dørlukker', origin='B')
add('AD-10', 'AD-11', 'Dørene er merket med dør-ID som stemmer med systemet', 'Ny.', dev='Dør-ID mangler eller stemmer ikke', act='Merk dørene', sev=1,
    keywords='dør-id merking dørnummer')
upd('AD-06', 'Backup her; programvarestatus skilt ut i AD-12.', text='Sikkerhetskopi av databasen finnes og er oppdatert', dev='Sikkerhetskopi mangler',
    act='Ta sikkerhetskopi')
add('AD-06', 'AD-12', 'Programvarestatus er registrert, og oppdatering er avtalt', 'Skilt ut fra AD-06.', frm='AD-06', kind='Delt ut',
    dev='Utdatert programvare', act='Avtal oppdatering', sev=1, keywords='programvare versjon oppdatering', origin='B')
upd('AD-07', 'Gjelder nå strømbrudd; brannscenariet er BS-05 og manuell nødåpning BS-11.', text='Dører i rømningsvei låses opp ved strømbrudd som prosjektert')
upd('DA-05', 'Delt: brannsignal her, adgangskontroll i DA-06.', text='Dørautomatikken reagerer riktig på brannsignal (åpner eller stenger som prosjektert)')
add('DA-05', 'DA-06', 'Dørautomatikken samvirker riktig med adgangskontrollen', 'Skilt ut fra DA-05.', frm='DA-05', kind='Delt ut',
    dev='Samvirke med adgang virker ikke', act='Feilsøk styring', sev=2, keywords='adgang dørautomatikk åpning', origin='B')

# ====================================================================== AUTOMASJON
upd('KN-01', 'Arkivering her; faktisk svar fra feltkomponenter i KN-04.', text='KNX: ETS-prosjektet er arkivert i siste versjon')
add('KN-01', 'KN-04', 'KNX: forventede feltkomponenter svarer (diagnose mot ETS-prosjektet)', 'Skilt ut fra KN-01.', frm='KN-01', kind='Delt ut',
    dev='Komponenter svarer ikke', act='Feilsøk buss/komponent', sev=2, keywords='knx diagnose skanning komponent svarer', origin='B')
upd('KN-02', 'Fjernet 21–30 V (ikke universelt); dokumentert metode og anleggsspesifikt kriterium.', min=None, max=None,
    guidance='Noter linje, målepunkt og metode.', kriterium='Spenningsforsyningens og produsentens kriterium for linjen.', status=VERIFY)
upd('AU-01', 'Delt i mottatt kommando (AU-01), pådrag (AU-03) og fysisk respons (AU-04).', text='Settpunkt eller kommando mottas i lokal kontroller')
add('AU-01', 'AU-03', 'Pådrag gis (ventil, spjeld, relé eller dimmer aktiveres)', 'Skilt ut fra AU-01.', frm='AU-01', kind='Delt ut',
    dev='Pådrag gis ikke', act='Feilsøk utgang/aktuator', sev=1, keywords='pådrag ventil spjeld aktuator relé', origin='B')
add('AU-03', 'AU-04', 'Fysisk respons oppnås ved pådrag (varme/temperatur, luftmengde, lys)', 'Skilt ut fra AU-01: fullt pådrag betyr ikke at ytelsen er nådd.', frm='AU-01', kind='Delt ut',
    guidance='Avklar hvem som eier mekanisk sluttfunksjon (VVS/ventilasjon).', dev='Pådrag gir ikke forventet respons', act='Feilsøk sammen med ansvarlig fag',
    sev=1, keywords='lite varme ytelse respons temperatur luftmengde fullt pådrag', origin='B')
add('AU-04', 'AU-05', 'Riktig rommodus (komfort, økonomi, frost) er aktiv etter tidsprogram', 'Ny.', dev='Feil rommodus', act='Rett tidsprogram', sev=1,
    keywords='rommodus tidsprogram komfort natt')
upd('HV-01', 'Gjelder nå varme; kjøling og ventilasjon er egne valg (HV-03, HV-04).', text='Varme: settpunkt fra SD gir forventet temperaturrespons',
    keywords='varme settpunkt pådrag temperatur lite varme radiator')
add('HV-01', 'HV-03', 'Kjøling: settpunkt fra SD gir forventet respons', 'Skilt ut fra HV-01.', frm='HV-01', kind='Delt ut',
    guidance='Sesongavhengig – før som utsatt hvis reell drift ikke kan prøves.', dev='Kjøling følger ikke settpunkt', act='Feilsøk med kuldefirma', sev=1,
    keywords='kjøling kulde settpunkt', origin='B')
add('HV-03', 'HV-04', 'Ventilasjon: settpunkt/driftsmodus fra SD gir forventet respons', 'Skilt ut fra HV-01.', frm='HV-01', kind='Delt ut',
    dev='Ventilasjon følger ikke settpunkt', act='Feilsøk med ventilasjonsfirma', sev=1, keywords='ventilasjon aggregat luftmengde', origin='B')
add('SD-05', 'SD-06', 'Kommunikasjonsbortfall gir alarm hos riktig mottaker', 'Ny.', dev='Kommunikasjonsbortfall varsles ikke', act='Rett alarmoppsett', sev=2,
    keywords='kommunikasjonsfeil bortfall alarm offline')
add('EN-02', 'EN-03', 'Dataflyt til energioppfølging/skytjeneste fungerer der det er avtalt', 'Ny.', dev='Data når ikke skytjenesten', act='Feilsøk integrasjon', sev=1,
    keywords='eos sky api dataflyt')

# ====================================================================== SMALERE
upd('KA-02', 'Avspillbart opptak; diskstatus er KA-03.', text='Opptak kan spilles av fra valgt tidspunkt')
upd('KA-03', 'Diskstatus/lagringstid.', text='Diskstatus er i orden, og lagringstiden er som avtalt')
upd('NE-03', 'Lokal tjeneste; skytilgang i NE-05.', text='Tjenesten fungerer lokalt fra sluttpunkt (ikke bare at enheten svarer)')
add('NE-04', 'NE-05', 'Fjern- eller skytilgang fungerer der det er avtalt', 'Skilt ut fra NE-03.', frm='NE-03', kind='Delt ut',
    dev='Fjerntilgang virker ikke', act='Feilsøk tilgang', sev=1, keywords='sky fjerntilgang vpn portal', origin='B')
upd('PT-03', 'Vellykket dørfrigivelse adskilt fra lyd (PT-02).', text='Døråpning fra mottaker frigir riktig dør, og døren låses igjen')

# ====================================================================== resten av Copilot-utkastet (BA01–BA05)
add('BA-12', 'BA-13', 'Brannkonsept, orienteringsplan, sone-/adresseliste og styringsmatrise er tilgjengelig og stemmer med bygget',
    'Copilot BA01 (prosjektert funksjon) – for kontroller utenom FG-malene.', ref='NS 3960', dev='Grunnlag for brannalarmen mangler eller er utdatert',
    act='Fremskaff/oppdater dokumentasjonen', sev=1, keywords='brannkonsept orienteringsplan styringsmatrise adresseliste', origin='B')
add('BA-13', 'BA-14', 'Nye rom, bruksendringer og hindringer som påvirker deteksjon eller varsling er vurdert', 'Copilot BA02 (dekning).',
    dev='Dekning er ikke tilpasset endringer', act='Supplere deteksjon/varsling', sev=2, keywords='dekning ombygging nytt rom hindring', origin='B')
add('BA-14', 'BA-15', 'Hendelsesloggen er gjennomgått', 'Copilot BA03 (sentral).', guidance='Se etter gjentatte feil, utkoblinger og uønskede alarmer.',
    dev='Gjentatte hendelser uten oppfølging', act='Følg opp årsakene', sev=1, mt='text', keywords='logg hendelseslogg historikk', origin='B')
add('BA-15', 'BA-16', 'Prøvde enheter gir riktig adresse, stedstekst og sone på sentralen', 'Copilot BA04.',
    dev='Feil adresse eller stedstekst', act='Rett programmering/tekster', sev=2, keywords='adresse stedstekst romtekst sone', origin='B')

# ====================================================================== sammenstill
for it in items:
    it.pop('kw', None); it.pop('crit', None)
    if it['kriterium'] is None and it['mt'] == 'number':
        it['kriterium'] = 'Anleggets grunnlag / produsent.'
    if it['ref'] and any(x in (it['ref'] or '') for x in ['NEK', 'NS-EN', 'DSB']) and it['status'] != VERIFY:
        it['status'] = 'Kandidat til godkjenning'

codes = [i['code'] for i in items]
assert len(codes) == len(set(codes))
old = {i['code'] for i in V1['items']}
assert old <= set(codes), old - set(codes)  # ingen dekning fjernet i stillhet
json.dump({'fag': FAGL, 'items': items, 'log': LOG}, open('/tmp/claude-0/bank/bank_v2.json', 'w'), ensure_ascii=False, indent=1)
print(len(V1['items']), '→', len(items), 'punkter ·', len(LOG), 'endringer')
