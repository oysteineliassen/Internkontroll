# Genererer migrasjon med FG-790-sjekklister (egne formuleringer). F = 1.gangskontroll, R = rutinekontroll.
# (seksjon, tekst, referanse, veiledning, avvikstittel, tiltak, grad, mtype, enhet, min, maks, gjelder)
S1='Dokumentasjon'
S2a='Visuell kontroll – deteksjon'
S2b='Visuell kontroll – meldere, varsling og installasjon'
S3='Funksjonsprøving'
S0='Oppfølging siden forrige kontroll'
N=None
I=[
# ---------------- oppfølging (rutine)
(S0,'Avvik fra forrige kontroll er gjennomgått, og status på hvert avvik er registrert','FG-790 4.1.3','Gå gjennom forrige rapport: lukket, utbedret eller fortsatt åpent? Åpne avvik følges opp med ny vurdering.','Avvik fra forrige kontroll er ikke utbedret','Utbedre gjenstående avvik fra forrige kontroll',2,'none',N,N,N,'R'),
(S0,'Endringer i bygg, bruk, rominndeling eller anlegg siden forrige kontroll er kartlagt','FG-790 4.1.3','Spør eier/driftsansvarlig. Vesentlige endringer kan kreve kontroll av punkter som normalt bare kontrolleres ved 1.gangskontroll.','Endringer i bygg/bruk er ikke ivaretatt i brannalarmanlegget','Vurder dekning og prosjekteringsgrunnlag på nytt og oppdater anlegget',2,'none',N,N,N,'R'),
(S0,'Rom, punkter og funksjoner som ikke ble kontrollert ved forrige kontroll er kontrollert nå','FG-790 4.1.3','Se «Ikke kontrollert» i forrige rapport. Det som fortsatt ikke kan kontrolleres, registreres som «Ikke kontrollert» igjen med sted og årsak.','Deler av anlegget er ikke kontrollert over flere kontroller','Gi tilgang slik at gjenstående deler kan kontrolleres',2,'none',N,N,N,'R'),
(S0,'Forrige kontrollrapport og dokumentasjon på utført vedlikehold, service og reparasjoner foreligger','FG-790 1-7 · 4.1.3','Ettersynsrutine og serviceavtale alene viser ikke at vedlikehold er utført.','Utført vedlikehold er ikke dokumentert','Før utført vedlikehold, service og reparasjoner i kontrolljournalen',1,'none',N,N,N,'R'),
(S0,'Nye eiere, brukere eller driftsansvarlige har fått opplæring','FG-790 1-5','Gjelder når ansvarlige personer er byttet siden forrige kontroll.','Nye ansvarlige mangler opplæring i anlegget','Gjennomfør og dokumenter opplæring av nye ansvarlige',1,'none',N,N,N,'R'),
# ---------------- 01 dokumentasjon
(S1,'Brannkonsept er tilgjengelig og beskriver objektet, brannklasse og risikoklasse','FG-790 1-1 · NS 3960 5.1 · TEK','Generell beskrivelse med begrensninger, betingelser og fravik.','Brannkonsept mangler eller er mangelfullt','Fremskaff brannkonsept fra ansvarlig rådgiver (RIBr)',2,'none',N,N,N,'F'),
(S1,'Brannalarmkategori og overvåket område er beskrevet, og anlegget dekker det som er prosjektert','FG-790 1-1 · 2-24 · NS 3960 6.1 · TEK § 11-12','Kategori 1: røykdeteksjon i rømningsveier og fellesarealer. Kategori 2: heldekkende anlegg. Avgrensninger og unntak må fremgå av dokumentasjonen.','Brannalarmkategori/overvåket område er ikke beskrevet eller samsvarer ikke med anlegget','Dokumenter brannalarmkategori og overvåket areal, eller utvid anlegget til prosjektert dekning',2,'none',N,N,N,'F'),
(S1,'Prosjekteringsgrunnlaget er oppgitt: standard og utgave ved oppføring, og senere endringer','FG-790 1-1 · NS 3960 5.1','Grunnlaget avgjør om en mangel er et avvik eller en senere skjerpelse (FG-790 kap. 3.3).','Prosjekteringsgrunnlag er ikke oppgitt','Dokumenter hvilken standard/utgave anlegget og senere endringer er prosjektert etter',1,'none',N,N,N,'F'),
(S1,'Fravik fra standarden er dokumentert som likeverdige, og forutsetningene er ivaretatt','FG-790 1-1 · NS 3960 5.1','F.eks. røykprøving, utvidet dekningsflate, produkter utenfor NS 3960/EN 54 (kontroller krav i datablad).','Fravik er ikke dokumentert eller forutsetningene er ikke ivaretatt','Dokumenter fraviket med analyse/røykprøving, eller utbedre til standardløsning',2,'none',N,N,N,'F'),
(S1,'Spesielle områder (høye rom, atrier, kald sone o.l.) er vurdert og dokumentert','FG-790 1-1 · NS 3960 8.5 tab. 2',N,'Spesielle områder mangler dokumentert vurdering','Dokumenter valgt løsning for de spesielle områdene',1,'none',N,N,N,'F'),
(S1,'Tegninger «som bygget» finnes med systemoppbygning (stigeskjema, sløyfer/kurser, adresser)','FG-790 1-2 · NS 3960 8.5 tab. 2',N,'Tegninger «som bygget» mangler eller er mangelfulle','Utarbeid oppdaterte tegninger som bygget',1,'none',N,N,N,'F'),
(S1,'Tegningene viser plassering av sentral, paneler, detektorer, meldere, alarmorganer, optisk varsling, koblingsbokser og spesialkomponenter','FG-790 1-2 · NS 3960 8.5 tab. 2','Stikkprøv at tegning stemmer med det som er montert.','Tegningene stemmer ikke med installert anlegg','Oppdater tegningene slik at de stemmer med anlegget',1,'none',N,N,N,'F'),
(S1,'Valg av deteksjonstype er begrunnet der annet enn optisk røykdeteksjon er brukt','FG-790 1-3 · NS 3960 5.3.1',N,'Valg av deteksjonstype er ikke begrunnet','Dokumenter begrunnelse for valgt deteksjonstype',1,'none',N,N,N,'F'),
(S1,'Datablad og godkjenning (CPR/EN 54/FG) finnes for sentral og komponenter','FG-790 1-3 · NS 3960 5.3.2','Gjelder også leverandørens særkrav.','Datablad eller produktgodkjenning mangler','Fremskaff datablad og dokumentasjon på godkjenning',1,'none',N,N,N,'F'),
(S1,'Utstyret er egnet for miljøet det er montert i (fukt, støv, temperatur, eksplosjonsfare)','FG-790 1-3 · NS 3960 5.3.2','Sammenlign datablad med de faktiske forholdene, ikke bare at datablad finnes.','Utstyr er ikke egnet for bruksområdet','Bytt til utstyr som er egnet for miljøet',2,'none',N,N,N,'F'),
(S1,'Attest foreligger der røykprøve er lagt til grunn for løsningen','FG-790 1-3',N,'Attest for røykprøve mangler','Fremskaff attest eller gjennomfør ny røykprøve',2,'none',N,N,N,'F'),
(S1,'Avtale om service/vedlikehold og årlig kontroll er inngått','FG-790 1-3 · NS 3960 9.1',N,'Avtale om service/vedlikehold eller årlig kontroll mangler','Inngå avtale om vedlikehold og årlig kontroll med sertifisert foretak',1,'none',N,N,N,'F'),
(S1,'Idriftsettelsesrapport med kontrollskjema og målerapporter foreligger','FG-790 1-4 · NS 3960 8.5 tab. 2',N,'Idriftsettelsesrapport mangler eller er mangelfull','Fremskaff idriftsettelsesrapport fra installatør',1,'none',N,N,N,'F'),
(S1,'Programmeringsdata er dokumentert (utskrift, tabell eller lagret fil)','FG-790 1-4',N,'Programmeringsdata er ikke dokumentert','Ta ut og arkiver programmeringsdata sammen med FDV',1,'none',N,N,N,'F'),
(S1,'FDV-dokumentasjonen er på norsk eller annet skandinavisk språk','FG-790 1-1–1-6',N,'FDV-dokumentasjon er ikke på norsk/skandinavisk','Fremskaff FDV-dokumentasjon på norsk',1,'none',N,N,N,'F'),
(S1,'Opplæring av eier og driftsansvarlig er dokumentert, og brukermanual finnes','FG-790 1-5 · NS 3960 9.2',N,'Opplæring er ikke dokumentert eller brukermanual mangler','Gjennomfør og dokumenter opplæring; legg brukermanual ved sentral',1,'none',N,N,N,'FR'),
(S1,'Ansvarlig for ettersyn er utpekt, og ettersyn inngår i virksomhetens internkontroll','FG-790 1-5 · NS 3960 9.3.3 · Forskrift om brannforebygging','Plan og instruks for ettersyn og vedlikehold skal finnes.','Ettersyn er ikke organisert (ansvarlig/rutine/instruks mangler)','Utpek ansvarlig og etabler rutine og instruks for ettersyn',2,'none',N,N,N,'FR'),
(S1,'Gjennomført ettersyn er dokumentert siden forrige kontroll','FG-790 1-5 · NS 3960 9.3.3',N,'Ettersyn er ikke dokumentert','Gjennomfør ettersyn etter fastsatte intervaller og før det i kontrolljournal',1,'none',N,N,N,'FR'),
(S1,'Omfang og intervall for ettersyn er tilpasset anlegget','FG-790 1-5 · NS 3960 9.3.3',N,'Ettersyn er ikke tilpasset anlegget','Juster ettersynsrutinen etter anleggets omfang og leverandørens anvisning',1,'none',N,N,N,'FR'),
(S1,'Alarmorganisering er beskrevet – samspill mellom teknikk og organisasjon (verifisering, aksjonsplan, assistert rømning)','FG-790 1-6 · NS 3960 5.3.10 · 9.5',N,'Alarmorganisering er mangelfullt beskrevet','Utarbeid beskrivelse av alarmorganisering og intern aksjonsplan',2,'none',N,N,N,'FR'),
(S1,'Tiltak mot uønskede alarmer er beskrevet (forsinkelse, todetektoravhengighet, multikriterie)','FG-790 1-6',N,'Tiltak mot uønskede alarmer er ikke beskrevet','Beskriv valgte tiltak i alarmorganiseringen',1,'none',N,N,N,'FR'),
(S1,'Styringsmatrise finnes og stemmer med programmeringen','FG-790 1-6 · NS 3960 9.5',N,'Styringsmatrise mangler eller stemmer ikke med anlegget','Utarbeid/oppdater styringsmatrise',2,'none',N,N,N,'FR'),
(S1,'Alarmoverføring går til riktig mottaker, og overvåkingstid er i samsvar med risikoklasse','FG-790 1-6 · NS 3960 6.12','Kontroller mottaker (110/alarmstasjon/vakt) og polletid mot risikoklasse og brannkonsept.','Alarmoverføring til feil mottaker eller feil overvåkingstid','Endre alarmoverføring/abonnement i samsvar med risikoklasse',3,'none',N,N,N,'FR'),
(S1,'Det er avklart om anlegget er kompenserende tiltak (f.eks. for økt brannseksjonsareal)','FG-790 1-6 · TEK',N,'Anleggets rolle som kompenserende tiltak er ikke avklart','Avklar med RIBr og dokumenter i brannkonseptet',1,'none',N,N,N,'F'),
(S1,'Orienteringsplan finnes ved angrepspunkt, er oppdatert og kan tas med av brannvesenet','FG-790 1-7 · NS 3960 3.5.1','Skal vise dekningsområde og oppdeling i sløyfer/soner.','Orienteringsplan mangler, er utdatert eller kan ikke tas med','Utarbeid oppdatert og portabel orienteringsplan',2,'none',N,N,N,'FR'),
(S1,'Kontrolljournal ligger ved sentralen og er ført (ettersyn, service, feil, ut-/innkoblinger og alarmer med årsak)','FG-790 1-7 · NS 3960 6.7',N,'Kontrolljournal mangler eller er mangelfullt ført','Etabler kontrolljournal ved sentral og før alle hendelser',1,'none',N,N,N,'FR'),
(S1,'Batteriberegning viser 24 t drift (evt. 12 t) og deretter 30 min alarm, og lader klarer 90 % opplading på 24 t','FG-790 1-8 · NS 3960 6.8','Ta med ekstern strømforsyning (aspirasjon, undersentraler).','Batterikapasitet er ikke dokumentert eller ikke tilstrekkelig','Utfør batteriberegning og dimensjoner batteri/lader riktig',2,'none',N,N,N,'F'),
(S1,'Det er avklart om anlegget har garantert responstid ved feil (avgjør om 12 t batteridrift er nok)','FG-790 1-8 · NS 3960 6.8','Uten avtale om garantert responstid gjelder kravet om 24 t.','Garantert responstid ved feil er ikke avklart','Avklar serviceavtale med responstid, eller dimensjoner batteri for 24 t',1,'none',N,N,N,'F'),
# ---------------- 02 deteksjon
(S2a,'Dekning er ivaretatt i fellesarealer (dekningsflate AM og OM)','FG-790 2-1 · NS 3960 6.1 · 7.1','Ved selektiv overvåking: er forutsetningene fortsatt til stede?','Manglende deteksjon i fellesareal','Supplere med detektorer slik at hele arealet dekkes',2,'none',N,N,N,'FR'),
(S2a,'Selektiv overvåking: forutsetningene for valgt løsning er fortsatt til stede','FG-790 2-1 · NS 3960 6.1','Gjelder anlegg som bare overvåker deler av bygget. Kontroller mot regelverket som gjaldt.','Forutsetningene for selektiv overvåking er ikke lenger til stede','Utvid overvåket område eller oppdater brannkonseptet',2,'none',N,N,N,'FR'),
(S2a,'Dekning er ivaretatt i rømningsveier, og detektorer er tilgjengelige for inspeksjon','FG-790 2-2 · NS 3960 6.1 · 6.3',N,'Manglende eller utilgjengelig deteksjon i rømningsvei','Supplere/flytte detektorer i rømningsvei',3,'none',N,N,N,'FR'),
(S2a,'Leiligheter: deteksjon i hver etasje og dekning i samsvar med TEK','FG-790 2-3 · NS 3960 7 · TEK','Avstand til komfyr, ildsted og bad. Avstillingsbryter der det er brukt.','Mangelfull deteksjon i leilighet','Supplere/flytte detektorer i leiligheten',2,'none',N,N,N,'FR'),
(S2a,'Leiligheter: minst 60 dB(A) i oppholdsrom og soverom med lukkede dører','FG-790 2-3 · NS 3960 7','Mål lydnivå ved sengeplass med dører lukket.','For lavt lydnivå i leilighet','Supplere med alarmorgan / flytte alarmorgan',2,'number','dB(A)',60,N,'FR'),
(S2a,'Boligblokk: detektorer og alarmorganer i trapperom, fellesareal, kjeller og loft, og manuell melder ved hovedinngang','FG-790 2-3 · NS 3960 7',N,'Mangler deteksjon/varsling i fellesareal i boligblokk','Supplere deteksjon og varsling i fellesarealene',2,'none',N,N,N,'FR'),
(S2a,'Skjulte hulrom med brennbart materiale, sjakter og kabelføringer er detektert','FG-790 2-4 · NS 3960 6.4.2 · 6.5.2.6','Åpne gjennomgående føringssjakter: detektor i annenhver etasje ved mer enn 75 % lysåpning, ellers i hver etasje.','Manglende deteksjon i hulrom/sjakt','Etabler deteksjon i hulrommet med egen sone/adresse',2,'none',N,N,N,'FR'),
(S2a,'Detektorer i hulrom og sjakter har egen sone/adresse, enkel tilkomst (inspeksjonsluke e.l.) og parallellindikator (konvensjonelt)','FG-790 2-4 · 2-14 · NS 3960 6.4.2 · 6.5.2.6',N,'Hulromsdetektor mangler egen sone/tilkomst/parallellindikator','Etabler egen sone eller parallellindikator og sikre tilkomst',1,'none',N,N,N,'FR'),
(S2a,'Trapperom: detektor i toppen og minst i hver 3. etasje, ikke på vegg','FG-790 2-5 · NS 3960 6.4.2 · 7.1',N,'Mangelfull deteksjon i trapperom','Supplere/flytte detektorer i trapperommet',2,'none',N,N,N,'FR'),
(S2a,'Heissjakt: detektor på øverste mulige nivå, plassert slik at den kan vedlikeholdes uten tilgang til sjakten','FG-790 2-6 · NS 3960 6.5.2.6','Krever vedlikehold tilgang til sjakten, skal heisens ettersynsfirma kontaktes. (Kravet om hver 3. etasje gjelder trapperom, ikke heissjakt.)','Manglende eller utilgjengelig deteksjon i heissjakt','Etabler detektor på øverste nivå i heissjakten med tilgang for vedlikehold',2,'none',N,N,N,'FR'),
(S2a,'Tekniske rom og tavleskap over 1 m³ er detektert','FG-790 2-7 · NS 3960 6.3','Ved aspirasjon: følg leverandørens retningslinjer.','Manglende deteksjon i teknisk rom/tavleskap','Etabler deteksjon i rommet/skapet',2,'none',N,N,N,'FR'),
(S2a,'Over himling og under datagulv: deteksjon er i samsvar med himlingens lysåpning og valgt løsning','FG-790 2-8 · NS 3960 6.3 · 6.5.2.4',N,'Manglende deteksjon over himling/under datagulv','Etabler deteksjon over himling/under gulv',2,'none',N,N,N,'FR'),
(S2a,'Takfelt mellom bjelker: dekning i hvert felt og riktig plassering i forhold til bjelkehøyde','FG-790 2-9 · NS 3960 6.5.2.3',N,'Manglende dekning mellom bjelker','Supplere/flytte detektorer i takfeltene',2,'none',N,N,N,'FR'),
(S2a,'Varierende takhøyder og overlys/sjakter er vurdert (dekning i høyeste og laveste nivå)','FG-790 2-10 · NS 3960 6.5.2.5','Overlys under 8 m³ og under 20 % av rommets volum kan normalt unntas.','Manglende dekning ved varierende takhøyde','Supplere detektorer i høyeste/laveste taknivå',2,'none',N,N,N,'FR'),
(S2a,'Normalt låste rom er detektert, og det er gitt tilgang under kontrollen','FG-790 2-11 · NS 3960 6.4.2','Ingen tilgang: registrer punktet som «Ikke kontrollert» og angi rommet.','Normalt låst rom mangler deteksjon','Etabler deteksjon med egen adresse eller parallellindikator',2,'none',N,N,N,'FR'),
(S2a,'Sanitærrom som er unntatt deteksjon brukes ikke til lager eller annet, og særkrav ved risiko for ildspåsettelse er ivaretatt','FG-790 2-12 · NS 3960 6.3','I bygg med vesentlig risiko for ildspåsettelse (f.eks. skoler, institusjoner) kan sanitærrom kreve deteksjon.','Sanitærrom uten deteksjon brukes til lagring eller mangler påkrevd deteksjon','Fjern lagring, eller etabler deteksjon i rommet',1,'none',N,N,N,'FR'),
(S2a,'Øvrige rom er detektert i samsvar med kategori og prosjektering','FG-790 2-13',N,'Manglende deteksjon i rom','Supplere med detektor i rommet',2,'none',N,N,N,'FR'),
(S2a,'Konvensjonelt anlegg: parallellindikator for låste rom, himling, datagulv og kanaler','FG-790 2-14 · NS 3960 6.4.2',N,'Manglende parallellindikator','Monter parallellindikator synlig utenfor rommet/området',1,'none',N,N,N,'FR'),
(S2a,'Detektorer er minst 0,5 m fra vegg og ikke montert på vegg','FG-790 2-1–2-13 · NS 3960 6.5',N,'Detektor plassert for nær vegg','Flytt detektor minst 0,5 m fra vegg',1,'none',N,N,N,'FR'),
(S2a,'Detektorer er om mulig minst 1 m fra tilluft','FG-790 2-1–2-13 · NS 3960 6.5',N,'Detektor plassert nærmere tilluft enn 1 m','Flytt detektor bort fra tilluftsventil',1,'none',N,N,N,'FR'),
(S2a,'Avstand fra tak (a), takhelling over 1:5 / 11° og deteksjon i møne er i samsvar med standarden','FG-790 2-15 · NS 3960 6.5.1 · 6.5.2.2',N,'Feil avstand til tak eller manglende deteksjon i møne','Juster monteringshøyde / supplere detektor i møne',1,'none',N,N,N,'FR'),
(S2a,'Plassering er riktig i forhold til bjelker, kanaler og andre hindringer i tak','FG-790 2-1–2-15 · NS 3960 6.5',N,'Detektor feilplassert i forhold til hindringer','Flytt detektor slik at røyk når frem',1,'none',N,N,N,'FR'),
(S2a,'Detektorer er hele, ikke malt, ikke tildekket (beskyttelseshette, hanske o.l.) og montert etter produsentens anvisning','FG-790 2-1–2-13','Farge utover standard krever datablad som viser farge.','Detektor tildekket, malt eller skadet','Fjern tildekning / bytt skadet eller malt detektor',3,'none',N,N,N,'FR'),
(S2a,'Multisensordetektor med utkoblet røykdel er prosjektert med varmedetektorens dekningsflate','FG-790 2-1 · 2-13',N,'Multisensor med utkoblet røykdel uten varmedekning','Juster programmering eller supplere detektorer',2,'none',N,N,N,'FR'),
# ---------------- 02 meldere, varsling, installasjon
(S2b,'Manuelle meldere er forsvarlig montert, merket BRANN/symbol og ikke skadet eller tildekket','FG-790 2-16 · NS 3960 5.3.3 · 8.4',N,'Manuell melder skadet, tildekket eller umerket','Reparer/bytt og merk manuell melder',2,'none',N,N,N,'FR'),
(S2b,'Manuelle meldere er plassert ved rømningsveier/utganger med riktig avstand og antall','FG-790 2-16 · NS 3960 6.4.2 · 7.1',N,'Manglende eller feilplassert manuell melder','Supplere/flytte manuelle meldere ved utganger',2,'none',N,N,N,'FR'),
(S2b,'Manuelle meldere kan nås uten hindringer (ikke blokkert av varer, inventar eller maskiner)','FG-790 2-16 · 3-3',N,'Manuell melder er blokkert','Fjern hindringer foran manuell melder',2,'none',N,N,N,'FR'),
(S2b,'Endringer i rominndeling eller bruk (maskiner, lager, nye vegger) har ikke svekket dekningen av meldere og varsling','FG-790 2-16 · 2-18 · 2-20',N,'Endret bruk/rominndeling har svekket dekning','Supplere meldere/alarmorganer/optisk varsling etter endringen',2,'none',N,N,N,'FR'),
(S2b,'Enhet for utkobling er riktig plassert, uskadet og fungerer som beskrevet','FG-790 2-17 · NS 3960 9.1 · A.7',N,'Enhet for utkobling feilplassert eller skadet','Flytt/reparer enhet for utkobling',2,'none',N,N,N,'FR'),
(S2b,'Alarmorganer er forsvarlig montert, merket og ikke skadet eller tildekket','FG-790 2-18 · NS 3960 5.3.5 · 6.9',N,'Alarmorgan skadet, tildekket eller umerket','Reparer/bytt og merk alarmorgan',2,'none',N,N,N,'FR'),
(S2b,'Varsling når alle arealer (også etter ombygging), og varslingssonene gir entydig varsling','FG-790 2-18 · 2-19 · NS 3960 6.9','Særlig der talevarsling og annen varsling kombineres.','Manglende eller uklar varsling i areal','Supplere alarmorganer / rett inndeling i varslingssoner',2,'none',N,N,N,'FR'),
(S2b,'En enkelt feil på en sløyfe eller kurs setter ikke mer enn 20 alarmorganer ut av drift','FG-790 2-18 · 3-6 · NS 3960 6.9',N,'For mange alarmorganer påvirkes av én sløyfefeil','Del opp sløyfe/kurs eller etabler sløyfeisolatorer',2,'none',N,N,N,'FR'),
(S2b,'Talevarsling: kontrollrapport etter NS 3961 fra sertifisert foretak foreligger','FG-790 2-19 · NS 3961',N,'Talevarslingsanlegget er ikke kontrollert','Bestill kontroll av talevarsling etter NS 3961',2,'none',N,N,N,'FR'),
(S2b,'Talevarsling: avvik i rapporten etter NS 3961 er utbedret','FG-790 2-19 · NS 3961',N,'Avvik fra kontroll av talevarsling er ikke utbedret','Utbedre avvikene fra NS 3961-kontrollen',2,'none',N,N,N,'FR'),
(S2b,'Optisk varsling er prosjektert og montert der det kreves (publikumsarealer, fellesareal, UU-rom)','FG-790 2-20 · NS 3960 5.3.6 · 6.10 · TEK',N,'Manglende optisk varsling','Supplere med optisk varsling i samsvar med prosjektering/TEK',2,'none',N,N,N,'FR'),
(S2b,'Optisk varsling har riktig farge (hvit/rød), er uskadet og ikke tildekket','FG-790 2-20 · EN 54-23',N,'Optisk varsling har feil farge eller er skadet','Bytt til riktig/fungerende optisk varsling',1,'none',N,N,N,'FR'),
(S2b,'Optisk varsling: riktig lampetype (tak, vegg eller åpen klasse) og kontrollert i minst 1/10 av universelt utformede rom','FG-790 2-20 · 3-8 · EN 54-23',N,'Feil type optisk varsling eller mangler i UU-rom','Bytt til riktig lampetype / supplere i UU-rom',1,'none',N,N,N,'FR'),
(S2b,'Komponenter, kabler og koblingspunkter er merket i samsvar med standard/leverandør','FG-790 2-21 · NS 3960 8.4',N,'Manglende merking av utstyr','Merk utstyr i samsvar med standard',1,'none',N,N,N,'FR'),
(S2b,'Sikringskurs er merket «Brannalarm» i fordelingen og angitt ved sentralen','FG-790 2-21 · NS 3960 8.4',N,'Sikringskurs for brannalarm er ikke merket','Merk kurs i fordeling og angi kursnummer ved sentral',1,'none',N,N,N,'FR'),
(S2b,'Kabling: riktig tverrsnitt, funksjonssikker og støysikker kabel, tur-retur sløyfer og forsvarlig festet','FG-790 2-22 · NS 3960 8.1 · 8.3',N,'Mangelfull kabling','Utbedre kabling i samsvar med standard',2,'none',N,N,N,'FR'),
(S2b,'Ingen løse kabler eller dårlige koblinger i sokler, bokser og alarmorganer','FG-790 2-22',N,'Dårlig kobling eller løs kabel','Utbedre koblinger og fest kabler',2,'none',N,N,N,'FR'),
(S2b,'Trådløse enheter: antenner og radioutstyr er uskadet, og annet radioutstyr forstyrrer ikke','FG-790 2-23 · NS 3960 8.2',N,'Skadet antenne eller forstyrret radioforbindelse','Bytt antenne / fjern kilde til forstyrrelse',2,'none',N,N,N,'FR'),
(S2b,'Brannskiller mellom overvåket og ikke overvåket areal er tette (dører lukker, gjennomføringer tettet), og unntak fra overvåket areal er dokumentert','FG-790 2-24 · NS 3960 6.1 · 8.1',N,'Brannskille er ikke tett','Tett gjennomføringer / sørg for at branndører lukker',2,'none',N,N,N,'FR'),
# ---------------- 03 funksjonsprøving
(S3,'Anleggstype og tilgang er registrert (adresserbart med PC, adresserbart uten PC, konvensjonelt, trådløst)','FG-790 3-1','Avgjør hvilket testkrav som gjelder i punktene under. Svar «Ikke aktuelt» på de som ikke gjelder.',N,N,N,'text',N,N,N,'FR'),
(S3,'Adresserbart med PC-tilgang: minst 10 % av detektorene er testet med testgass','FG-790 3-1 · NS 3960 9.3.3','Selvtest i sentralen erstatter ikke fysisk test. Noter testede adresser.','For få detektorer funksjonstestet','Teste flere detektorer',2,'number','%',10,N,'FR'),
(S3,'Adresserbart uten PC-tilgang: minst 25 % er testet, slik at alle detektorer blir testet i løpet av 4 år','FG-790 3-1 · NS 3960 9.3.3','Noter testede adresser/soner, slik at neste kontroll tester andre detektorer.','For få detektorer funksjonstestet','Teste flere detektorer og legg testplan for 4 år',2,'number','%',25,N,'FR'),
(S3,'Konvensjonelt anlegg: testede soner og detektorer er notert, og utvalget varieres fra kontroll til kontroll','FG-790 3-1 · NS 3960 9.3.3','FG angir ingen fast andel for konvensjonelle anlegg. Kontrolløren vurderer utvalget.','Testutvalget er ikke dokumentert','Dokumenter testede soner og legg plan for resten',1,'text',N,N,N,'FR'),
(S3,'Alle detektorer er bekreftet å fungere på sikker måte','FG-790 3-1','Kreves ved 1.gangskontroll. Beskriv hvordan (fysisk test, dokumentert test fra idriftsettelse e.l.). Selvtest i sentralen alene er ikke nok.','Ikke bekreftet funksjon for alle detektorer','Funksjonsteste og dokumenter alle detektorer',2,'text',N,N,N,'F'),
(S3,'Testede detektorer gir alarm med riktig adresse, stedsangivelse, type og programmering (f.eks. dag/natt-følsomhet)','FG-790 3-1 · 3-13',N,'Detektor gir ikke alarm eller har feil adresse','Bytt/omprogrammer detektor',3,'none',N,N,N,'FR'),
(S3,'Støv-/forurensningsverdier er avlest og innenfor leverandørens grense','FG-790 3-1','Noter høyeste verdier eller vedlegg utskrift.','Detektor(er) med for høy støvverdi','Rengjør eller bytt detektorer med høy støvverdi',1,'text',N,N,N,'FR'),
(S3,'Spesialdetektorer (aspirasjon, varme, linje, flamme, kabel) er testet etter leverandørens metode','FG-790 3-1',N,'Spesialdetektor fungerer ikke som forutsatt','Utbedre/bytt spesialdetektor',3,'none',N,N,N,'FR'),
(S3,'Trådløse enheter: kontrolløren har PC-tilgang, RF-verdier er avlest og loggført, og batteristatus er i orden','FG-790 3-2 · NS 3960 8.2','Legg ved eller noter RF-verdier. Ved 1.gangskontroll skal alle radioforbindelser bekreftes.','Lavt RF-nivå, lav batteristatus eller radioforbindelse ikke bekreftet','Bytt batteri / juster antenne eller repeater',2,'none',N,N,N,'FR'),
(S3,'Alle manuelle meldere er testet og gir alarm','FG-790 3-3 · NS 3960 9.3.3',N,'Manuell melder gir ikke alarm','Reparer/bytt manuell melder',3,'none',N,N,N,'FR'),
(S3,'Enhet for utkobling er testet; utkobling varsles, og det er ingen permanente utkoblinger','FG-790 3-4 · NS 3960 9.1',N,'Permanent eller feil bruk av utkobling','Koble inn igjen og etabler kompenserende tiltak ved arbeid',3,'none',N,N,N,'FR'),
(S3,'Utkobling ved arbeid begrenses til et mindre antall detektorer, krever autorisasjon, og kompenserende tiltak er etablert','FG-790 3-4 · NS 3960 9.1',N,'Utkobling brukes for vidt eller uten kompenserende tiltak','Avgrens utkobling, innfør autorisasjon og kompenserende tiltak (f.eks. brannvakt)',2,'none',N,N,N,'FR'),
(S3,'Landbruk: enhet for utkobling har automatisk gjeninnkobling','FG-790 3-4','Gjelder landbruksbygg. Svar «Ikke aktuelt» for andre bygg.','Utkobling har ikke automatisk gjeninnkobling (landbruk)','Etabler automatisk gjeninnkobling',2,'none',N,N,N,'FR'),
(S3,'Slokkesystem: alle kontrollenheter (KFS) er kontrollert, har egen stedsangivelse og egen KFS per brannsone','FG-790 3-5 · NS 3960 6.11','Er det flere KFS, noter resultatet for hver.','KFS mangler, deles mellom brannsoner eller mangler stedsangivelse','Etabler KFS per brannsone med egen stedsangivelse',2,'none',N,N,N,'FR'),
(S3,'KFS: A-alarm (utløst slokkeanlegg) og B-alarm (stengt ventil/feil) gir riktig varsling på brannalarmsentralen','FG-790 3-5 · NS 3960 6.11',N,'A- eller B-alarm fra slokkesystem varsles ikke riktig','Feilsøk og utbedre utganger/innganger mellom KFS og brannalarmsentral',3,'none',N,N,N,'FR'),
(S3,'KFS: overvåkingen mot både brannalarmsentralen og slokkesystemet virker, og sentralen viser feil og utkobling','FG-790 3-5 · NS 3960 6.11',N,'Manglende overvåking mellom ABA, KFS og slokkesystem','Etabler overvåking og indikering av feil/utkobling',2,'none',N,N,N,'FR'),
(S3,'Alarmorganer er testet og gir hørbar varsling i alle arealer','FG-790 3-6 · NS 3960 6.9',N,'Alarmorgan virker ikke eller varsling er ikke hørbar','Reparer/supplere alarmorganer',3,'none',N,N,N,'FR'),
(S3,'Målt lydnivå på mest utsatte sted','FG-790 3-6 · NS 3960 6.9','Noter hvor det er målt. Kontroller kravet mot prosjekteringsgrunnlaget (normalt minst 65 dB(A)).','For lavt lydnivå','Supplere med alarmorganer',2,'number','dB(A)',65,N,'FR'),
(S3,'Akustisk varsling skiller seg tydelig ut fra lyden i omgivelsene, og klokkekurser er ikke overbelastet','FG-790 3-6 · NS 3960 6.9','Ingen lydkonflikt mellom ulike alarmorganer (piezo, klokke, tale).','Varsling skiller seg ikke ut / overbelastet klokkekurs','Bytt til egnet alarmorgan / del opp klokkekurs',2,'none',N,N,N,'FR'),
(S3,'Talevarsling er testet: forståelig, hørbar og uten konflikt med andre alarmorganer','FG-790 3-7 · NS 3961',N,'Talevarsling er ikke tilfredsstillende','Utbedre talevarslingsanlegget',2,'none',N,N,N,'FR'),
(S3,'Optisk varsling er testet og dekker i samsvar med datablad, TEK og EN 54-23','FG-790 3-8 · NS 3960 6.10',N,'Optisk varsling virker ikke eller dekker ikke','Reparer/supplere optisk varsling',2,'none',N,N,N,'FR'),
(S3,'Styringer (branndører, ventilasjon, heis, adgangskontroll, røykluker m.m.) virker som i styringsmatrisen','FG-790 3-9 · NS 3960 5.3.8 · 9.3.3','Test at døra faktisk åpner, heisen faktisk går ned osv. – ikke bare at signalet går ut fra sentralen. Noter resultat per styrt funksjon, og hvem som har ansvar der en annen leverandør eier utstyret.','Styring virker ikke som forutsatt','Feilsøk og utbedre styring i samarbeid med aktuell leverandør',3,'none',N,N,N,'FR'),
(S3,'Nettverk mellom sentraler/paneler er testet uten kommunikasjonsfeil','FG-790 3-10 · NS 3960 9.3.3',N,'Feil i nettverk mellom sentraler','Utbedre nettverksforbindelsen',3,'none',N,N,N,'FR'),
(S3,'Alarmoverføring er testet helt frem til mottaker (brannalarm og feilsignal)','FG-790 3-11 · NS 3960 6.12 · 10','Bekreft mottak hos alarmmottaker. Kontroller kontaktinfo og GSM-dekning.','Alarmoverføring virker ikke','Utbedre alarmsender/linje og test på nytt',3,'none',N,N,N,'FR'),
(S3,'Batteriene er datomerket og innenfor levetid','FG-790 3-12 · NS 3960 6.8','Noter produksjonsdato/byttedato.','Batterier er gamle eller ikke datomerket','Bytt batterier og datomerk',1,'text',N,N,N,'FR'),
(S3,'Omgivelsestemperatur ved sentral og batterier','FG-790 3-12 · NS 3960 6.8','Sammenlign med datablad. Høy temperatur gir kortere batterilevetid.','Omgivelsestemperatur utenfor det utstyret er beregnet for','Sørg for kjøling/ventilasjon eller flytt utstyret',1,'number','°C',N,N,'FR'),
(S3,'Nettspenning til sentral','FG-790 3-12 · NS 3960 6.8',N,'Feil på nettspenning','Utbedre tilførsel til sentralen',3,'number','V',207,253,'FR'),
(S3,'Ladespenning','FG-790 3-12 · NS 3960 6.8','Sammenlign med leverandørens verdi (typisk 27,0–27,6 V for 24 V-anlegg).','Feil ladespenning','Juster eller bytt lader',2,'number','V',N,N,'FR'),
(S3,'Batterispenning (nett tilkoblet)','FG-790 3-12 · NS 3960 6.8',N,'Feil batterispenning','Kontroller lader og batterier',2,'number','V',N,N,'FR'),
(S3,'Batterispenning ved belastning (nett frakoblet)','FG-790 3-12 · NS 3960 6.8','Mål spenningen over batteriene mens anlegget går på batteri.','For lav batterispenning ved belastning','Bytt batterier',2,'number','V',N,N,'FR'),
(S3,'Strømtrekk fra batteri (nett frakoblet)','FG-790 3-12 · NS 3960 6.8','Bruk verdien til å kontrollere batteriberegningen.','Strømtrekket er høyere enn batteriberegningen tillater','Kontroller belastning og dimensjoner batteri på nytt',2,'number','mA',N,N,'FR'),
(S3,'Ekstern strømforsyning (aspirasjon, undersentraler o.l.) er kontrollert: nett, lading og batterier','FG-790 3-12 · NS 3960 6.8','Registrer målinger for hver strømforsyning.','Feil på ekstern strømforsyning','Utbedre/bytt batterier eller lader i ekstern strømforsyning',2,'none',N,N,N,'FR'),
(S3,'Sløyfespenninger er innenfor leverandørens grenser','FG-790 3-12',N,'Feil sløyfespenning','Feilsøk og utbedre sløyfe',2,'text',N,N,N,'FR'),
(S3,'Tilkoblinger, klemmer og sikringer er i orden; ingen uvedkommende enheter forsynes av anlegget','FG-790 3-12',N,'Feil på tilkoblinger eller uvedkommende last på anlegget','Utbedre tilkoblinger og fjern uvedkommende last',2,'none',N,N,N,'FR'),
(S3,'Anlegget har ikke flere enheter enn det er dimensjonert for','FG-790 3-12',N,'Flere enheter tilkoblet enn anlegget er dimensjonert for','Dimensjoner kraftforsyning/sløyfer på nytt eller fordel lasten',2,'none',N,N,N,'FR'),
(S3,'Sentralen: analoge verdier og elektronisk logg er avlest og vurdert','FG-790 3-13 · NS 3960 5.3.4 · 9.3.3',N,'Avvikende verdier eller hendelser i logg','Følg opp feil og hendelser fra loggen',1,'none',N,N,N,'FR'),
(S3,'Sentralen: programvare er oppdatert, og summer og lysindikatorer virker','FG-790 3-13',N,'Gammel programvare eller defekt summer/indikator','Oppdater programvare / reparer betjeningspanel',1,'none',N,N,N,'FR'),
(S3,'Stedsangivelser (stikkprøver) stemmer med orienteringsplan og brukernes forståelse','FG-790 3-13 · NS 3960 6.7',N,'Stedsangivelse stemmer ikke','Oppdater tekster i sentral og orienteringsplan',2,'none',N,N,N,'FR'),
(S3,'Sentralen står i overvåket rom og er beskyttet mot uautorisert betjening (nøkkel/kode)','FG-790 3-13 · NS 3960 5.3.4',N,'Sentral ikke overvåket eller ikke sikret mot uautorisert betjening','Sikre betjening med nøkkel/kode; ikke la nøkkel stå i',2,'none',N,N,N,'FR'),
(S3,'Tidsforsinkelse virker som beskrevet i alarmorganiseringen (normalt 2–5 minutter)','FG-790 3-14 · NS 3960 7.1','Avvik fra 2–5 min er bare et avvik hvis det ikke er begrunnet i alarmorganiseringen.','Tidsforsinkelse virker ikke som beskrevet','Juster forsinkelse og avklar organisatoriske tiltak',2,'number','min',2,5,'FR'),
(S3,'Todetektoravhengighet og eventuelt forvarsel virker som beskrevet (dekningsflate halvert der det kreves)','FG-790 3-15 · NS 3960 tillegg A','Konvensjonelt anlegg: alarm skal gis først ved alarm fra to sløyfer.','Todetektoravhengighet virker ikke som beskrevet','Rett programmering/dekning for todetektoravhengighet',2,'none',N,N,N,'FR'),
('Avslutning','Alle avvik som er funnet under kontrollen er registrert, med grad, plassering og tiltak','FG-790 4.5',N,N,N,N,'none',N,N,N,'FR'),
('Avslutning','Anlegget er tilbake i normal drift, inkludert styringer og alarmoverføring som ble berørt av testen','FG-790 4.4','Hvis ikke: noter hva som gjenstår, hvem hos eier/drift som er varslet, og hvilke kompenserende tiltak som er satt i verk.','Anlegget er ikke i normal drift etter kontrollen','Varsle eier/drift, sett i verk kompenserende tiltak og utbedre snarest',3,'none',N,N,N,'FR'),
('Avslutning','Funnene er gjennomgått med eier eller ansvarlig person, også tidligere avvik som ikke er utbedret','FG-790 4.4','Noter hvem funnene er gjennomgått med.',N,N,N,'text',N,N,N,'FR'),
]

def q(v):
    if v is None: return 'null'
    if isinstance(v,(int,float)): return str(v)
    return "'"+str(v).replace("'","''")+"'"

def items_sql(kind):
    rows=[]; n=0
    for it in I:
        sec,text,ref,guid,dt,da,sev,mt,unit,mn,mx,ap=it
        if kind not in ap: continue
        n+=10
        rows.append(f"      ({n}, {q(sec)}, {q(text)}, {q(ref)}, {q(guid)}, {q(dt)}, {q(da)}, {q(sev)}, {q(mt)}, {q(unit)}, {q(mn)}, {q(mx)})")
    return ',\n'.join(rows), n//10

f_rows,fn=items_sql('F'); r_rows,rn=items_sql('R')
sql=f"""-- =============================================================================
-- Sjekklister for kontroll av automatiske brannalarmanlegg etter FG-790:2 (01.01.24)
-- og NS 3960:2019: «FG-790 Uavhengig 1.gangskontroll» ({fn} punkter) og
-- «FG-790 Rutinekontroll» ({rn} punkter).
--
-- Egne formuleringer. Hvert punkt viser til FG-790-posisjon og NS 3960-kapittel.
-- Avviksgrad: 3 = AG3, 2 = AG2, 1 = AG1. AG0 (merknad) registreres som observasjon
-- eller anbefaling. AGIU (ikke undersøkt) = svaret «Ikke kontrollert».
-- Standard avviksgrad per punkt er et forslag – kontrolløren vurderer alltid selv.
-- MÅ KVALITETSSIKRES av fagansvarlig før bruk i reelle kontroller.
-- =============================================================================

create or replace function public.seed_fg790_templates(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_tpl uuid;
begin
  -- 1.gangskontroll
  if not exists (select 1 from public.checklist_templates where org_id = p_org and name = 'FG-790 Uavhengig 1.gangskontroll' and deleted_at is null) then
    insert into public.checklist_templates (org_id, discipline, name, description)
    values (p_org, 'brannalarm', 'FG-790 Uavhengig 1.gangskontroll',
      'Første kontroll av anlegg som ikke er registrert i FG-kontroll (FG-790:2 / NS 3960:2019). Kontrolløren skal være uavhengig av prosjektering, installasjon og tidligere rutinekontroller.')
    returning id into v_tpl;
    insert into public.checklist_items (org_id, template_id, sort_order, section, text, regulation_ref, guidance,
      default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max)
    select p_org, v_tpl, v.* from (values
{f_rows}
    ) as v(sort_order, section, text, regulation_ref, guidance, default_deviation_title, default_deviation_action,
           default_severity, measurement_type, measurement_unit, limit_min, limit_max);
  end if;

  -- Rutinekontroll
  if not exists (select 1 from public.checklist_templates where org_id = p_org and name = 'FG-790 Rutinekontroll' and deleted_at is null) then
    insert into public.checklist_templates (org_id, discipline, name, description)
    values (p_org, 'brannalarm', 'FG-790 Rutinekontroll',
      'Årlig kontroll etter NS 3960 med vekt på oppfølging av avvik fra forrige kontroll og endringer i bygg og bruk (FG-790:2).')
    returning id into v_tpl;
    insert into public.checklist_items (org_id, template_id, sort_order, section, text, regulation_ref, guidance,
      default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max)
    select p_org, v_tpl, v.* from (values
{r_rows}
    ) as v(sort_order, section, text, regulation_ref, guidance, default_deviation_title, default_deviation_action,
           default_severity, measurement_type, measurement_unit, limit_min, limit_max);
  end if;
end;
$$;
revoke execute on function public.seed_fg790_templates(uuid) from public, anon, authenticated;

select public.seed_fg790_templates(id) from public.organizations;

-- Nye organisasjoner får også FG-790-sjekklistene
create or replace function public.ik_seed_fg790_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_fg790_templates(new.id);
  return null;
end;
$$;
drop trigger if exists ik_41_seed_fg790 on public.organizations;
create trigger ik_41_seed_fg790 after insert on public.organizations
  for each row execute function public.ik_seed_fg790_new_org();
"""
open('/home/user/Internkontroll/supabase/migrations/20261206000015_fg790_checklists.sql','w').write(sql)
print(fn, rn)

import json
def as_json(kind):
    out=[]
    for it in I:
        sec,text,ref,guid,dt,da,sev,mt,unit,mn,mx,ap=it
        if kind in ap: out.append(dict(section=sec,text=text,ref=ref,guidance=guid,dev=dt,action=da,sev=sev,mt=mt,unit=unit,min=mn,max=mx))
    return out
json.dump({'F':as_json('F'),'R':as_json('R')}, open('/tmp/claude-0/fg/fg790.json','w'), ensure_ascii=False)
