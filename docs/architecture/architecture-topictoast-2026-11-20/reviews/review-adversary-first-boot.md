# Revisione avversaria, lente sicurezza: Update del primo avvio

**Verdetto:** l'Update chiude bene le sette domande, ma la regola «solo da localhost» e la pagina che genera alla prima apertura non reggono senza tre frasi in più (listener separato, controllo di Host e Origin, genera con POST), e tre punti (chiave per `aud`, ambito delle credenziali di worker, nome del tenant riusato) lasciano a due storie la libertà di costruire cose incompatibili o pericolose.

Ambito: `git diff main` su `conventions.md` (C-11, C-14, C-15), `ARCHITECTURE-SPINE.md` (tabella delle convenzioni, AD-5, riga nuova di Open Questions), `epics.md` (storie 1.2, 3.3 e collegate), `prd.md` FR-45. Le decisioni 225-232 non si rimettono in discussione: dove serve, la conseguenza e il rischio accettato da Marco sono dichiarati in chiaro.

Sintesi per gravità: critica 1, alta 5, media 4, bassa 1.

---

## F-1 (critica) — «Raggiungibile solo da localhost» non è definito e la pagina genera con un GET

**Testo.** C-14: «si generano all'apertura della pagina d'installazione locale, raggiungibile solo da localhost». Storia 1.2: «una richiesta alla pagina da un indirizzo che non è localhost è rifiutata». La definizione di «localhost» è ancora aperta in AR-110, e la riga di Open Questions sul primo avvio non la tocca.

**Scenari.**
1. *Proxy inverso sulla stessa macchina* (nginx, Caddy, il proxy dell'ospite di AD-19): il motore vede come peer `127.0.0.1` anche una richiesta che arriva da Internet. Il primo scanner o visitatore remoto prende la credenziale dell'operatore e la chiave privata dei token `sdk`. Questo è un rischio diverso da quello accettato da Marco (altro utente locale): qui l'attaccante è remoto.
2. *Contenitori* (il `docker compose` unico del repo): con la porta pubblicata il peer visto dal motore è il gateway del bridge, mai `127.0.0.1`; con `network_mode: host` o rete condivisa tra contenitori il peer è loopback per chiunque stia nel namespace. Nel primo caso la pagina è irraggiungibile dal browser dell'utente sull'host e l'integratore la «sistema» allargando il controllo (o mettendo un proxy, caso 1); nel secondo ogni contenitore vicino è «localhost».
3. *DNS rebinding.* Una pagina qualsiasi aperta nel browser dell'utente ricollega il proprio nome a `127.0.0.1` e legge la risposta della pagina d'installazione: ruba le credenziali. Si blocca solo controllando `Host`.
4. *CSRF e consumo a vuoto.* Se la generazione avviene a un GET («alla prima apertura»), un `<img src="http://localhost:PORTA/...">` in qualunque pagina, un prefetch del browser, un'anteprima di link o una sonda di salute la consumano. L'attaccante non legge la risposta, ma la pagina si spegne per sempre e le credenziali sono perse: l'installazione è inservibile fino al comando di recupero, che oggi è solo una proposta nelle Open Questions.
5. *IPv6.* `::1` e `127.0.0.1` sono due loopback; `localhost` può risolvere a uno solo dei due e un controllo scritto a stringa o a prefisso lascia fuori l'altro, o ammette `::ffff:127.0.0.1` e `0.0.0.0`.
6. *Cache.* La risposta con credenziali finisce nella cache del browser, nella cronologia, in un gestore di password, in un'estensione; «si mostra una volta» vale solo per il server.

**Divergenza.** La storia della pagina controlla l'indirizzo del peer; la storia del TLS/rete (AD-19) mette un proxy o un'interfaccia pubblica; la storia del compose pubblica la porta. Ognuna rispetta la lettera e insieme espongono la pagina.

**Correzione (regola in C-14, tre frasi).**
- La pagina d'installazione sta su un listener proprio, legato solo a `127.0.0.1` e `::1`, mai sulla porta pubblica dell'API; non si fa un controllo sull'indirizzo del peer su un listener che ascolta altrove.
- Rifiuta ogni richiesta con `Host` diverso da `localhost`, `127.0.0.1`, `[::1]` (con la porta) e ogni richiesta con `Forwarded`, `X-Forwarded-*`, `Origin` o `Sec-Fetch-Site` diversi da same-origin o assenti; la generazione avviene solo con un POST di un modulo servito dalla pagina stessa, mai con un GET.
- La risposta porta `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, una CSP senza risorse esterne; i segreti non finiscono mai in un URL.
Più una riga di Open Questions: «come si raggiunge la pagina quando il motore gira in un contenitore (rete, porta, peer visto)», proprietario architettura, scadenza spec della storia del primo avvio (1.2).

---

## F-2 (alta) — La chiave generata non è legata al solo `aud = sdk` nel verificatore

**Testo.** C-15: «quella generata al primo avvio (C-14), che firma solo token `sdk`»; «Ogni chiave registrata ha il suo `iss`». Storia 1.2: «un token con `aud = kit` firmato da quella chiave è rifiutato».

**Scenario.** Il verificatore (unità: autenticazione dell'API) controlla firma, `iss`, `exp` e che `aud` del token corrisponda alla risorsa: è esattamente quanto C-15 elenca. «Firma solo `sdk`» è una proprietà della chiave, ma nessuna regola dice che sta nella riga della chiave registrata (insieme di `aud` ammessi) e che il verificatore la applica. Una storia lo implementa a livello di CLI (che non emette `kit`), l'altra no: chi ha la chiave privata coniava un token `kit` e il motore lo accetta. L'unico scenario scritto (1.2) lo copre per una sola unità.

**Altri buchi.** Non è detto chi fissa l'`iss` della chiave generata né che sia riservato: se l'integratore registra la propria chiave con lo stesso `iss`, vince il caricamento per ordine; non c'è `kid`, quindi con due chiavi sotto lo stesso `iss` la verifica prova a caso. Quando l'integratore sostituisce la chiave generata, nulla dice che la riga vecchia sparisce: la chiave rubata (F-4) resterebbe valida. L'overlap è nella riga di Open Questions, ma «nessuna revoca nella v1» rende l'unica leva la cancellazione della riga.

**Correzione (regola in C-15).** «Ogni chiave registrata è una riga (`iss` unico, `kid`, insieme di `aud` ammessi, stato); il verificatore ammette il token solo se `aud` è nell'insieme della riga che ha firmato; la chiave generata ha `iss` riservato e fisso e insieme `{sdk}`; sostituirla cancella la riga e invalida subito i suoi token; una seconda riga con lo stesso `iss` è rifiutata; l'overlap è una scelta esplicita con una scadenza della riga vecchia.»

---

## F-3 (alta) — Chi può creare una credenziale di worker, e con quale ambito

**Testo.** C-11: «Le crea l'integratore con la CLI, con un token `aud = sdk`». C-15: lo sviluppatore di un tenant usa «un token `sdk` con `tenant` e `role`». C-11 resta «limitabile a funzioni e tenant».

**Scenario.** Esistono ora token `sdk` con `role = tenant` (decisione 3). La regola dice che la creazione richiede un token `sdk`, non un ruolo. La storia delle credenziali di worker implementa «un token `sdk` valido»; la storia di caricamento dei nodi implementa il controllo di ruolo solo sul suo percorso. Uno sviluppatore di tenant crea allora una credenziale di worker: se «limitabile» è facoltativo, il valore predefinito è senza limiti, quindi un worker che serve funzioni e task di tutti i tenant. Cross-tenant per costruzione. Anche con il limite, se il tenant del token e quello richiesto sono confrontati per nome (vedi F-5) o se il corpo può indicarne un altro, tocca un tenant altrui.

**Correzione (due frasi in C-11).** «Solo un token `sdk` con `role = integratore` crea, elenca e revoca credenziali di worker; un token con `role = tenant` non può, perché F-5 e FR-28 riservano all'integratore ogni operazione fuori dal proprio tenant. L'ambito è obbligatorio e non esiste il valore "tutti": un elenco esplicito di tenant (identificativi interni) e funzioni.» E in C-15: per `role = tenant`, il tenant del percorso o del corpo deve coincidere con il `tenant` del token, altrimenti risposta come «non trovato» (nessuna enumerazione); `selectedTenant` vale solo per `kit`.

---

## F-4 (alta) — Rischio accettato da Marco: conseguenze piene della pagina senza codice

Non si propone di cambiare la decisione. Il primo processo o utente locale che arriva prima ottiene due cose: la credenziale dell'operatore e la **chiave privata che firma token `sdk` per qualsiasi tenant e ruolo**. Cioè controllo totale e permanente: con la chiave si coniano token dell'integratore a volontà; senza revoca nella v1 e con le chiavi che si sostituiscono solo a mano, l'unico recupero è cancellare la riga (F-2). Peggio: il proprietario legittimo non è avvisato; trova la pagina spenta, mentre l'attaccante ha già tutto. La frase «la documentazione lo dice» non basta a farlo accorgere. Il motore non può nemmeno sapere chi era l'utente locale (TCP loopback senza uid).

**Correzione minima, che non cambia la decisione.** Il motore scrive nel log, una volta, la riga «pagina d'installazione consumata: istante, indirizzo e porta del peer, impronta della chiave pubblica» (nessun segreto), e la pagina d'accesso mostra l'istante del consumo. Una riga di Open Questions: il comando locale di recupero (già proposto) deve invalidare operatore e chiave generata e scrivere lo stesso log. Questo è il segnale con cui un proprietario scopre di essere arrivato secondo.

---

## F-5 (alta) — Riuso del nome del tenant: le credenziali legate al nome ereditano

**Testo.** AD-5: il nome torna libero a eliminazione completa e dopo «la durata massima dei token (C-15)», il tenant nuovo prende un identificativo interno nuovo. C-15: i token portano `tenant` = nome esterno.

**Scenari.**
1. *Credenziali di worker e nodi limitati «per tenant».* Se la storia le lega al nome (il campo che il token e la CLI usano), il tenant nuovo con lo stesso nome eredita il worker del vecchio, che può essere gestito da un'altra parte: riceve i task e i dati del cliente nuovo. Il ritardo della durata dei token non protegge, perché le credenziali di worker non scadono.
2. *Che cosa si aspetta.* «Durata massima imposta dal motore, configurabile»: se l'integratore la alza dopo l'eliminazione, il ritardo calcolato con il valore nuovo è più lungo, quello calcolato con il vecchio è troppo corto per i token emessi prima. Il ritardo è misurato da quando? Dall'«eliminazione completa» (FR-31), che per definizione può durare ore: vale `exp` del token, non `iat`, quindi un token emesso con `exp` lontano ma sotto il massimo di allora è ancora vivo.
3. *Sessione dell'operatore e cose di lunga durata.* La dashboard seleziona il tenant per nome; flussi SSE aperti, cursori `Last-Event-ID`, chiavi d'idempotenza, sessioni della dashboard che durano più del massimo dei token (la durata della sessione è ancora aperta nelle Open Questions) restano agganciati al nome: l'operatore con la vista aperta si ritrova a guardare il tenant nuovo senza accorgersene, e uno streaming aperto del vecchio tenant riceve eventi del nuovo se il filtro è per nome.
4. *Sviluppatori del vecchio tenant.* I loro token `sdk` (non revocabili) restano validi fino a `exp`; il ritardo li copre solo se la durata massima è quella con cui sono stati emessi.

**Correzione (regola in AD-5).** «Ogni legame di lunga durata (credenziali di worker, nodi, flussi SSE, sessioni, cursori, chiavi d'idempotenza) usa l'identificativo interno, mai il nome esterno; il nome si traduce in identificativo solo alla verifica del token. Il motore registra `reusableAfter = completamento dell'eliminazione + il massimo valore della durata dei token configurato nel periodo` e rifiuta il nome prima di quell'istante; alla cancellazione chiude le connessioni aperte di quel tenant.» E nella storia 3.3 uno scenario: tenant eliminato, nome riusato, credenziale di worker del vecchio tenant respinta.

---

## F-6 (alta) — Autorità locale: dove sta la chiave, cosa si fida, come si distribuisce

**Testo.** C-14: l'autorità, creata al primo avvio, 10 anni, firma certificati di 90 giorni «rinnovati da soli»; «SDK, CLI e worker si fidano dell'autorità, di cui il motore stampa l'impronta». Il 0600 vale per «chiave principale e credenziale del bus», non per la chiave dell'autorità.

**Scenari.**
1. *Dove sta la chiave privata dell'autorità.* Deve essere online, perché il motore rinnova da solo: vive nel processo, con gli stessi permessi del motore. Non è detto in quale file, con quali permessi, né se è fuori dalle directory dati (la chiave principale lo è). Una storia la mette nella directory dati e finisce nei backup e nelle copie del volume.
2. *Che cosa si fida.* «Si fidano dell'autorità»: se l'unità dell'SDK la aggiunge all'archivio di sistema, chiunque ha la chiave dell'autorità può firmare certificati per qualsiasi sito per 10 anni su quella macchina. Se la CLI la aggiunge al sistema e il worker no, due comportamenti.
3. *Come arriva il certificato dell'autorità ai client.* Il motore «stampa l'impronta» ma non il certificato. Una storia lo scarica dalla rete al primo contatto (fiducia al primo uso: l'«SDK verifica sempre il certificato» è vera solo di nome, l'intercettatore del primo contatto la vince); un'altra lo prende da un file.
4. *Rinnovo che fallisce.* Nessuna regola su cosa succede: il motore continua con un certificato in scadenza senza dirlo, e al novantesimo giorno cadono insieme SDK, CLI e worker. Il certificato dell'autorità, a dieci anni, scade senza un percorso di rinnovo né un avviso: tutti i client vanno ripinzati nello stesso giorno.
5. *Orologio.* Un client o un motore con l'orologio in ritardo rifiuta un certificato appena emesso (`notBefore`), uno in anticipo accetta un certificato scaduto; i nomi (SAN) sono fissi alla generazione, quindi un motore raggiunto con un altro nome o indirizzo fallisce.

**Correzione (regola in C-14).** «La chiave dell'autorità sta in un file 0600 creato in modo atomico, fuori dalle directory dati e dai backup consigliati, con il nome in configurazione; il certificato dell'autorità ha un vincolo sui nomi (solo i SAN dichiarati) ed è usato dai client come unica radice per la connessione al motore, mai aggiunto all'archivio di sistema; il client lo riceve fuori banda (file, copiato dall'installatore) e ne confronta l'impronta, mai scaricato dalla rete al primo contatto; `notBefore` arretrato di un'ora, rinnovo a un terzo della vita residua con ricarica a caldo, avviso nel log e metrica `topictoast_cert_expiry_seconds` a 30 giorni dalla scadenza e a un anno da quella dell'autorità.» Più una riga di Open Questions: sostituzione dell'autorità prima dei 10 anni, proprietario architettura, scadenza spec della storia TLS.

---

## F-7 (media) — C-14 vieta «mai su stdout» e C-11 impone di mostrare la credenziale: la CLI si contraddice

**Testo.** C-14: «Nessuna credenziale va mai su stdout né nei log»; C-11: la CLI crea la credenziale di worker che «si mostra una volta»; la CLI crea anche «token `sdk` brevi».

**Divergenza.** L'unità della CLI che legge C-14 alla lettera non stampa nulla su stdout e scrive su un file (o su stderr, o apre un editor); l'unità del worker se lo aspetta su stdout in uno script (`TOPICTOAST_WORKER_KEY=$(topictoast worker-key create ...)`). Negli script di CI lo stdout finisce nei log di build: il segreto è nei log.

**Correzione.** Una frase: «C-14 vincola il motore; la CLI scrive il segreto che l'utente le ha chiesto di creare solo su stdout con `--print` o su un file 0600 con `--out`, mai come argomento di riga di comando né in `argv` di un altro processo, e se stdout è un terminale lo dichiara una volta; il file della chiave privata dei token `sdk` si cerca in un percorso fisso (`$XDG_CONFIG_HOME/topictoast/key`) e la CLI lo rifiuta se i permessi sono più larghi di 0600 o il proprietario è diverso.» Così anche la risposta alla domanda «dove tiene la CLI la chiave privata» è una sola.

---

## F-8 (media) — Generazione alla prima apertura e risposta persa: due storie, due stati

**Testo.** Storia 1.2: «mostra una volta... da quel momento la pagina è spenta per sempre, anche dopo un riavvio». Open Questions: «cosa fa il motore prima che qualcuno apra la pagina... recupero delle credenziali perse» (proposta, non regola).

**Scenari.** La pagina scrive l'impronta e spegne **prima** di rispondere, per non mostrarle due volte: se la connessione cade, il browser si chiude o l'utente ricarica, le credenziali sono perse, e il comando di recupero non esiste ancora. Se spegne **dopo** la risposta: una seconda richiesta concorrente (due schede, un doppio clic) le mostra due volte, con segreti diversi o uguali. Una storia fa una scelta e l'altra no; senza lavoro in corso nessuno scenario di 1.2 le copre. Il test automatico (AD-14, testcontainers) deve fare lo stesso primo avvio senza browser: se non c'è un percorso non interattivo, la storia di prova aggiunge una variabile o un flag di prova nel motore: una porta di servizio che resta in produzione.

**Correzione (regola in C-14 e riga di Open Questions chiusa con scadenza).**
- Stato in due fasi nel database: `non aperta` → `consegnata` con una transazione che genera, salva le impronte e restituisce i segreti nella stessa risposta, con un'unica transazione serializzata (la seconda richiesta concorrente riceve «già consegnata»).
- Il comando locale di recupero (rigenera e invalida, richiede l'accesso al file dell'installazione) è parte della storia 1.2, non rinviato: senza di esso «risposta persa» = reinstallazione.
- Il primo avvio non interattivo (test, compose di prova) usa lo stesso comando di recupero con un'opzione di scrittura su file 0600, mai una variabile segreta in ambiente; nessuna porta di servizio.
Scadenza: prima di scrivere la spec della storia 1.2.

---

## F-9 (media) — Impronta lenta sul percorso caldo delle connessioni dei worker

**Testo.** C-11: «il motore ne conserva solo un'impronta lenta»; le credenziali di worker si presentano a ogni connessione (tre collegamenti dei worker, S-1).

**Scenario.** L'unità del collegamento dei worker verifica la credenziale con l'impronta lenta a ogni connessione o richiesta, dentro il processo del motore. Con migliaia di worker che si riconnettono, o con un attaccante che manda credenziali sbagliate alla porta aperta, ogni tentativo costa decine di millisecondi di CPU: un attacco di esaurimento a costo quasi nullo, e la latenza dei task cresce. L'altra unità, per evitarlo, mette in cache la credenziale in chiaro in memoria. Per un segreto casuale ad alta entropia l'impronta lenta non serve; serve per la credenziale umana dell'operatore.

**Correzione.** «La credenziale di worker ha un identificativo in chiaro (ricerca, una sola verifica per tentativo), una parte segreta di almeno 256 bit; verifica con una funzione veloce con sale se casuale a 256 bit, lenta solo per le credenziali scelte da persone; limite di tentativi falliti per indirizzo di origine prima della verifica.»

---

## F-10 (media) — File 0600 e mondo dei contenitori

**Testo.** «chiave principale e credenziale del bus in file 0600» (C-14); storia 1.2 «le scrive in file con permessi 0600, fuori dalle directory dati».

**Scenari.** 0600 protegge solo da altri utenti, non da un processo dello stesso utente (un'attività del tenant che esce dal confinamento di AD-6 gira come lo stesso utente) né dai backup e dalle copie di volume. Un file creato con `open` e poi `chmod` ha una finestra con la maschera predefinita; un file in un volume del compose è di un uid diverso da quello del motore nel contenitore: lo si «sistema» con 0644. Su un ripristino da backup i permessi si perdono. Le due storie (1.2 e quella del bus) lo fanno ciascuna a modo suo.

**Correzione (una frase).** «I file dei segreti delle macchine si creano atomicamente con modo 0600 (`O_CREAT|O_EXCL`), il motore all'avvio rifiuta di partire se il modo è più largo di 0600 o il proprietario non è quello del processo (come `ssh`), e il compose usa un solo uid per motore e bus.»

---

## F-11 (media) — Il cookie della sessione della dashboard non si isola per porta

**Testo.** Open Questions: «sessione dell'operatore (trasporto, scadenza, ruolo integratore) e protezione CSRF delle mutazioni» ancora aperte; proposta: il motore serve la dashboard sulla stessa origine dell'API.

**Scenario.** Dopo l'installazione, la credenziale dell'operatore resta incollata nel modulo; se la sessione sta in un cookie, i cookie su `localhost` sono condivisi tra tutte le porte: qualsiasi altro servizio locale (un server di sviluppo su `:3000`) legge o sovrascrive il cookie. L'unità della dashboard sceglie il cookie, l'unità dell'API una `Authorization`: due modi che non si parlano.

**Correzione.** Nella riga di Open Questions sulla sessione, scadenza «prima della storia della dashboard che ha l'accesso», con l'impegno: sessione in un cookie `HttpOnly`, `SameSite=Strict`, con prefisso `__Host-` dove ammesso, e un token anti-CSRF per le mutazioni; mai la credenziale dell'operatore in `localStorage`.

---

## F-12 (bassa) — «Si fidano dell'autorità» e il token del tenant per il nodo: l'ambito dell'utente

Lo sviluppatore del tenant ottiene il token breve «firmato dalla piattaforma dell'integratore o dalla sua CLI». Se lo firma la CLI con la chiave privata, quella è la chiave dell'integratore (F-4): consegnarla a più persone equivale a dare loro il controllo di tutti i tenant. Regola di una frase in C-15: «la chiave generata e la CLI sono dell'integratore: i token dei tenant si coniano con un servizio dell'integratore, mai consegnando la chiave a uno sviluppatore di un tenant»; da dire nelle docs insieme al rischio delle macchine condivise.

---

## Riepilogo delle correzioni minime

| # | Dove | Forma |
|---|---|---|
| F-1 | C-14 e Open Questions | listener loopback separato, controllo di `Host` e `Origin`, POST, no-store; riga: raggiungere la pagina da un contenitore (spec 1.2) |
| F-2 | C-15 | riga della chiave con insieme di `aud`, `iss` unico e riservato, `kid`, cancellazione alla sostituzione |
| F-3 | C-11, C-15 | solo `role = integratore` crea credenziali di worker, ambito obbligatorio senza «tutti», tenant del token uguale a quello della richiesta |
| F-4 | Open Questions | riga di log del consumo della pagina, istante nella pagina d'accesso, recupero che invalida |
| F-5 | AD-5, storia 3.3 | legami per identificativo interno, `reusableAfter`, chiusura delle connessioni, scenario del worker vecchio |
| F-6 | C-14, Open Questions | chiave dell'autorità 0600, vincolo sui nomi, radice unica, fuori banda, rinnovo e avvisi, sostituzione a dieci anni |
| F-7 | C-14, CLI | `--print` o `--out`, percorso fisso della chiave, rifiuto di permessi larghi |
| F-8 | C-14, storia 1.2 | stato in due fasi in una transazione, recupero dentro 1.2, primo avvio non interattivo senza porta di servizio |
| F-9 | C-11 | identificativo in chiaro, segreto a 256 bit, verifica veloce, limite di tentativi |
| F-10 | C-14 | creazione atomica 0600, rifiuto dell'avvio con modo largo |
| F-11 | Open Questions | cookie `HttpOnly`/`SameSite`/`__Host-`, token anti-CSRF |
| F-12 | C-15 | la chiave è dell'integratore, non si consegna agli sviluppatori dei tenant |
