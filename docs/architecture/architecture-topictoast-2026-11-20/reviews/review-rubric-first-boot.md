# Revisione a rubrica: Update del primo avvio (voci 225-232 del memlog)

Branch `docs/first-boot`. Esaminati: spine (AD-5, tabella C-11, C-14, C-15, righe Open Questions), `conventions.md` (C-11, C-14, C-15), PRD FR-45, epiche 1.2, 1.3, 3.3, 4.2, 4.8, 4.9, 10.1 e righe AR-96.

**Verdetto: le sette decisioni di Marco sono tutte entrate e la spine concorda con `conventions.md`, ma restano due contraddizioni di ordine nelle epiche (storie 1.2 e 1.3 contro la CLI) e un buco su dove vive la chiave privata dopo la visualizzazione: da correggere prima di passare alle spec.**

## Copertura delle decisioni

| Voce | Atterrata in | Esito |
|---|---|---|
| 225 chiave Ed25519 generata, solo `sdk`, sostituibile | C-15 (entrambi i file), tabella spine | ok; vedi 3 e 7 |
| 226 prima credenziale di worker dalla CLI | C-11 (entrambi), 1.3, 4.9 | ok nel testo; vedi 1 |
| 227 token `sdk` del tenant per il nodo (FR-15) | C-15, 10.1 | ok; vedi 8 (FR-27 del PRD) |
| 228 riuso del nome del tenant eliminato | AD-5, 4.8 | ok; vedi 6 |
| 229 pagina d'installazione locale | C-14, FR-45, 1.2, 3.3 | ok; vedi 2, 3, 5 |
| 230 primo che apre, senza codice, rischio accettato | C-14, FR-45, 1.2 | ok; vedi 2, 5 |
| 231 autorità locale 10 anni / certificati 90 giorni | C-14, 1.2 | ok; vedi 4 |
| 232 Update (solo `sdk`, `iss` per chiave, file 0600 per le macchine, riga OQ chiusa e nuova) | C-14, C-15, OQ | ok |

La riga Open Questions «Primo avvio» è stata tolta e nessun file la cita più per nome. `AR-96` è marcata chiusa nelle tre posizioni delle epiche (elenco AR, mappa a riga 990, tabella delle scadenze a riga 1143).

Cose aggiunte che le decisioni non dicono alla lettera, tutte derivate in modo ragionevole e dichiarate come Update nel memlog: «la pagina è spenta per sempre, anche dopo un riavvio» (1.2), «il log dice l'indirizzo della pagina» (1.2), «un token `aud = kit` firmato dalla chiave generata è rifiutato» (1.2; discende da «firma solo `sdk`»). Nessuna invenzione di sostanza. Il punto 2 sotto riguarda invece una frase di 1.2 che rende esplicito un meccanismo che le decisioni lasciano indeterminato.

## Rilievi

### 1. [alta] Ordine delle storie: 1.2 e 1.3 usano la CLI, che arriva dopo

Citazioni:
- epiche 1.3, prova: «avviare il worker di esempio del repository con una credenziale di worker creata con la CLI (C-11)».
- epiche 1.2: «Quando l'integratore crea con la CLI un token `sdk` breve e chiama l'API».
- epiche 4.9 (epica 4): la creazione di credenziali di worker e il loro limite per funzioni e tenant; epica 5: «SDK TypeScript, workflow come codice e CLI».

Perché conta: le storie sono numerate in ordine di implementazione. Prima la prova di 1.3 si faceva con «la credenziale di worker del primo avvio», che 1.2 produceva. Ora quella credenziale non esiste (C-11: «al primo avvio non ne nasce nessuna») e la CLI, il comando di creazione dei token e l'endpoint di creazione delle credenziali di worker sono in storie successive. 1.2 e 1.3 non sono provabili dall'utente (principio della pipeline: «ogni storia provabile»), e la spec di 1.3 dovrà inventare un ripiego.

Rimedio: o si anticipa in 1.2/1.3 una porzione minima esplicita (comando `topictoast token` e `topictoast worker-credential create` nella CLI su `crates/sdk`, con l'endpoint di creazione che 4.9 poi estende con limiti e revoca), oppure si sposta la prova di 1.3 dopo 4.9. Scegliere e scriverlo nelle due storie e in AR-96.

### 2. [alta] «Raggiungibile solo da localhost» non è una regola applicabile così com'è

Citazioni: C-14 «raggiungibile solo da localhost»; epiche 1.2 «una richiesta alla pagina da un indirizzo che non è localhost è rifiutata»; AD-1 «ascolta solo su localhost» ma AD-19 e C-14 prevedono un indirizzo d'ascolto configurato fuori da localhost.

Perché conta: controllare l'indirizzo del peer non basta. Un proxy inverso sulla stessa macchina (il caso del kit dietro l'ospite, AD-19) fa apparire locale ogni richiesta remota, e la pagina darebbe credenziale dell'operatore e chiave privata al primo visitatore di Internet. Con un indirizzo d'ascolto non locale, inoltre, non è detto dove stia la pagina. Due storie potrebbero implementarlo in modo diverso.

Rimedio: fissare in C-14 che la pagina è servita da un ascoltatore proprio, legato solo a loopback (anche con il motore in ascolto altrove), mai dall'ascoltatore pubblico; che la richiesta è rifiutata se porta intestazioni di inoltro (`Forwarded`, `X-Forwarded-For`) o un `Host` non locale; e aggiungere a 1.2 uno scenario con la configurazione fuori da localhost e uno con intestazioni di inoltro. Dichiararlo anche nel rischio accettato della documentazione.

### 3. [alta] Dopo la visualizzazione, da dove la CLI prende la chiave privata?

Citazioni: C-15 «La CLI crea token `sdk` brevi dalla chiave privata»; C-14 «la pagina le mostra una volta»; memlog 225 (versione iniziale): «la chiave privata va in un file leggibile solo dal proprietario … la CLI crea token brevi da quel file» sostituita dalla 229 (pagina, una volta).

Perché conta: la 225 e la 229 sono in tensione e la spine non le riconcilia. Con la pagina, la chiave privata la copia l'utente da una pagina web; nessun file la conserva. La CLI deve poi leggerla da qualcosa (file scelto dall'utente? variabile d'ambiente? argomento?) e i vincoli di sicurezza (0600, mai su stdout né nei log, mai nella cronologia della shell) cambiano. Le storie della CLI e 1.2 divergeranno, e la scenario di 1.2 «crea con la CLI un token» non dice come la CLI trova la chiave.

Rimedio: aggiungere a C-15 una riga: la CLI legge la chiave privata da un file indicato da `--key-file` o da una variabile d'ambiente con il percorso, mai dal valore passato come argomento; rifiuta un file con permessi più larghi di 0600; la pagina offre la chiave come testo da salvare in quel file. Se Marco preferisce che la pagina la scriva essa stessa in un file 0600, va detto, ma non è quello deciso (229).

### 4. [media] Autorità locale: come ottengono il certificato dell'autorità SDK, CLI e worker, e dove sta la sua chiave

Citazioni: C-14 «SDK, CLI e worker si fidano dell'autorità, di cui il motore stampa l'impronta»; epiche 1.2 «stampa l'impronta dell'autorità».

Perché conta: stampare l'impronta (hash) non distribuisce il certificato. Non è detto come un worker remoto lo ottenga né come verifichi l'impronta; senza una regola, SDK Rust, SDK TS, CLI e worker faranno ciascuno la propria scelta. Mancano anche: dove sta la chiave privata dell'autorità (serve online al motore per rinnovare; non è tra i file 0600 di AD-7), chi controlla i permessi all'avvio, i nomi (SAN) che i certificati di 90 giorni coprono quando l'indirizzo non è fisso, e che cosa succede a 10 anni (rinnovo dell'autorità). Il test dei client dopo il rinnovo (1.2) non può nemmeno scriversi senza queste regole.

Rimedio: in C-14 aggiungere (a) il certificato dell'autorità, pubblico, in un file noto più una rotta di scarico, e SDK e CLI accettano `--ca-cert` verificato contro l'impronta; (b) la chiave dell'autorità in file 0600, controllata all'avvio come la chiave principale (AD-7); (c) i SAN presi dalla configurazione dell'indirizzo d'ascolto; (d) la scadenza dell'autorità segnata come limite noto (`ponytail`) con un avviso nel log a 90 giorni prima. Se non si vuole decidere ora, una riga Open Questions con proprietario e scadenza «prima della storia dei worker remoti».

### 5. [media] Riferimenti rimasti vecchi: «dove è stata scritta / stampata» e `(OQ L809)`

Citazioni, tutte da allineare alla pagina d'installazione:
- PRD UJ-5, riga 220-221: «la pagina d'accesso della dashboard dice dove trovarla (FR-45)».
- epiche, estratto FR-45 righe 336-337: «La pagina d'accesso dice dove trovare la credenziale del primo avvio, senza mostrarla. La credenziale … non compare mai nei log».
- epiche, storia 13.x riga 4370: «Dato la credenziale del primo avvio smarrita … la pagina d'accesso dice dove è stata scritta».
- epiche UX-DR-46 (riga 771) e UX `DESIGN.md:873`, `EXPERIENCE.md:276, 789`, `triage.md:177`: «frase su dove è stampata la credenziale».
- epiche, riga AR-96 (elenco): termina con `(OQ L809)`, che indicava la riga tolta; ora punta a un'altra riga.

Perché conta: FR-45 e 3.3 dicono ormai un'altra cosa; la storia 13.x e il testo UX contraddicono la regola, e la spec del login (3.3) potrebbe trarne il testo sbagliato. Il CLAUDE.md prevede già un `bmad-ux` Update per i testi UX; gli altri sono modifiche dirette.

Rimedio: correggere PRD 220-221, epiche 336-337, 4370 e la riga AR-96; per i file UX aggiungere una riga all'Update UX previsto («frase di accesso: dice che la credenziale si è vista nella pagina d'installazione»).

### 6. [media] Riuso del nome di un tenant eliminato: orologio, credenziali di worker, test

Citazioni: AD-5 «torna libero solo quando l'eliminazione è completa (FR-31) ed è passata la durata massima dei token (C-15)»; 4.8 «il nome esterno torna libero solo a eliminazione completa e dopo la durata massima dei token».

Perché conta:
- Non è scritto da quando decorre la durata né quale valore vale (configurabile: se l'integratore la allunga dopo l'eliminazione, il tenant viene ancora riusabile troppo presto). Rimedio: l'istante di eliminazione completa si salva insieme alla durata massima in vigore, e il nome si libera a `completamento + durata massima`, ricalcolata al massimo tra il valore salvato e quello corrente.
- Le credenziali di worker «limitabili a funzioni e tenant» (C-11) non sono dette revocate alla cancellazione né legate all'identificativo interno; con il nome riusabile una credenziale rimasta potrebbe valere per il tenant nuovo. Rimedio: C-13/AD-5 dicono che si legano all'identificativo interno e si cancellano nell'ordine di eliminazione.
- 4.8 non ha lo scenario del confine: nome rifiutato prima della scadenza, accettato dopo, con identificativo interno diverso e nessun dato del vecchio. Aggiungerlo, anche per la concorrenza (due creazioni insieme dello stesso nome).

### 7. [media] Chiavi registrate: manca la regola di legame chiave-`aud` e il dove si registrano

Citazioni: C-15 «chiave Ed25519 registrata nel motore»; «`iss` di ogni chiave configurato e verificato»; «quella generata … firma solo token `sdk`»; riga Open Questions nuova: «sostituzione della chiave generata … periodo in cui valgono tutte e due».

Perché conta: «firma solo `sdk`» è scritto come proprietà della chiave ma non come regola di verifica. Senza «ogni chiave registrata porta l'insieme di `aud` che può firmare, e il motore rifiuta un `aud` fuori dall'insieme», 4.2 e 1.2 possono implementarlo in due modi (uno solo nei token di prova). Non è detto nemmeno dove si registra la chiave dell'integratore (configurazione o API) né quale `iss` ha quella generata. La storia 4.2 non cita la chiave generata né il caso di più chiavi.

Rimedio: una frase in C-15 con l'insieme di `aud` per chiave, l'`iss` della chiave generata (valore fisso documentato), e la registrazione tramite configurazione del motore; scenario in 4.2 con due chiavi e `aud` fuori insieme. La sostituzione con periodo di sovrapposizione resta nella riga OQ, che ha proprietario e scadenza.

### 8. [media] PRD FR-27, FR-28 e FR-15 non seguono C-15

Citazioni: FR-27 «La piattaforma ospite … garantisce l'identità del tenant con una credenziale firmata»; C-15 aggiornato «la CLI crea token `sdk` brevi»; «lo sviluppatore di un tenant … usa un token `sdk` con `tenant` e `role`, firmato dalla piattaforma o dalla CLI dell'integratore».

Perché conta: il PRD dice che solo la piattaforma ospite firma; ora anche la CLI dell'integratore firma token con `role = tenant` per i nodi (FR-15). Chi legge solo il PRD (FR-15 non nomina la credenziale per caricare un nodo) non lo sa. 4.2 conserva la frase «firmato dalla mia piattaforma».

Rimedio: una conseguenza in FR-27 («per SDK e CLI i token `sdk` li può firmare anche la chiave generata dal motore») e una riga in FR-15 («si carica con un token `sdk` del tenant»). Allineare lo «Come integratore» di 4.2.

### 9. [bassa] Atomicità e concorrenza della pagina d'installazione

Citazioni: «mostra una volta … al primo che la apre … poi si spegne» (C-14); OQ nuova «cosa fa il motore prima che qualcuno apra la pagina».

Perché conta: due aperture insieme (due schede, due processi locali) devono produrne una sola vincente; e se la risposta si perde dopo che le credenziali sono generate, la pagina è già spenta. La regola del progetto richiede nei casi limite le ripetizioni e la concorrenza. La riga OQ copre il recupero ma non la concorrenza né l'ordine.

Rimedio: una frase di C-14: la spegnimento si scrive in modo atomico prima di inviare la risposta (compare-and-set, una sola vincente); un secondo richiedente riceve un rifiuto fisso. 1.2 deve avere gli scenari «due aperture in parallelo» e «riavvio prima e dopo la prima apertura».

### 10. [bassa] Riga Open Questions nuova con tre temi e una scadenza vaga

Citazione: «… | architettura | spec della storia del primo avvio».

Perché conta: la scadenza è una storia (1.2), non un evento ordinabile; accorpa tre temi con consegne diverse (vita della pagina prima dell'apertura, recupero credenziali perse, sostituzione della chiave) e il recupero è richiesto anche da 3.3 e dalla storia 13.x («rimanda alle docs»). Il tema «sostituzione della chiave» riguarda 4.2, non 1.2.

Rimedio: spezzare in due righe: pagina e recupero (scadenza: spec di 1.2, prima di 3.3), sostituzione della chiave (scadenza: spec di 4.2).

## Altre regole toccate: ancora d'accordo

- AD-1 «ascolta solo su localhost»: coerente, con il caveat del rilievo 2.
- AD-7 chiave principale e permessi 0600 / 0700: C-14 dice «chiave principale e credenziale del bus in file 0600»; coerente. Manca la chiave dell'autorità locale (rilievo 4).
- AD-19: coerente (nessun testo del kit tocca la pagina); il proxy di AD-19 è la causa del rilievo 2.
- FR-28 (due ruoli): coerente, ma vedi 8.
- FR-31 / NFR-14 (eliminazione completa): AD-5 li cita; il rilievo 6 chiede il punto di partenza dell'orologio.
- C-9 (`/metrics` fuori da localhost segue C-14): coerente; chi legge le metriche dovrà fidarsi dell'autorità (rilievo 4).
- Storia 1.2: i tre blocchi nuovi (certificati, pagina, token) sono coerenti con C-14/C-15. Contraddizione solo con l'ordine (rilievo 1). La riga «fuori dalle directory dati di topictoast e del bus» dei file 0600 di 1.2 non è nella spine (preesistente, non toccata da questo Update).
- Spine e `conventions.md`: stessa sostanza in C-11, C-14, C-15 e AD-5; la tabella spine è una sintesi fedele (omette solo «senza codice» e «Marco, 2026-11-29», non decisivi).
