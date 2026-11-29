# ADR: il kit valida i workflow tramite il motore

- Data: 2026-11-29
- Approvata: da Marco in chat il 2026-11-29 (memlog dell'architettura, voce 219)
- Stato: accettata
- Sostituisce: [2026-11-29-kit-browser.md](2026-11-29-kit-browser.md)
- Registra: la scelta di Marco dopo lo spike S-4; aggiorna AD-11, AD-12, AD-15, AD-16, AD-19, AD-8 e
  AD-20 della [spine](../architecture/architecture-topictoast-2026-11-20/ARCHITECTURE-SPINE.md)
  (Update a parte, id stabili)
- Fonti: l'ADR sostituita e le misure di S-4 in `spikes/kit/`; la UX
  (`_bmad-output/planning-artifacts/ux-designs/ux-topictoast-2026-11-19/EXPERIENCE.md`: «Salva»
  valida e crea una versione); [memlog](../architecture/architecture-topictoast-2026-11-20/.memlog.md),
  voci 216-220

## Contesto

L'ADR sostituita aveva confermato il validatore Rust compilato in `wasm32-wasip1` nel browser, con
un ripiego sull'API quando l'ospite vieta il wasm. Le misure di S-4 restano valide: su Chromium,
Firefox e WebKitGTK il validatore carica senza isolamento cross-origin e dà esiti identici al
nativo, ma costa 667.744 byte gzip da scaricare, 64,5 MB di memoria lineare per pagina, una CSP
aperta a `'wasm-unsafe-eval'`, una dipendenza in pre-release (emnapi 2.0.0-beta.3) e la misura
ancora da fare su Safari e sui telefoni.

Dopo l'accettazione Marco ha chiesto perché non validare sempre tramite l'API. Nella UX l'editor
valida al clic su «Salva», e l'invio al motore valida già e non salva nulla se il documento non è
valido (FR-4). La risorsa di validazione a secco dei documenti, decisa per il ripiego, copre la
funzione «valida» del nucleo JS (FR-39).

## Decisione

1. **Nel browser non gira nessun validatore nella v1.** Il nucleo JS valida tramite il motore:
   all'invio (FR-4) e con la risorsa di validazione a secco dei documenti dei workflow (AD-12), che
   valida senza salvare, nel ruolo «validazione» del tenant (AD-6), con lo stesso validatore e gli
   stessi esiti dell'invio. Gli esiti sono identici per costruzione: c'è una sola implementazione e
   gira solo nel motore.
2. **Il validatore nativo per Node resta.** `packages/validator` è l'output nativo di napi-rs per
   Node, usato dall'SDK TypeScript (workflow come codice, segnaposto dei segreti). Niente build
   `wasm32-wasip1`.
3. **Le funzioni del dominio che l'editor usa fuori dalla validazione** (riconoscere il gruppo
   `switch` di AD-8, leggere il nome di una chiamata di AD-20) arrivano annotate dal motore nella
   lettura del documento, mai riscritte in TypeScript.
4. **CSP dell'ospite:** basta `connect-src` verso il motore; niente `'wasm-unsafe-eval'`.
5. **Restano dalle decisioni precedenti:** i limiti di profondità controllati prima del parser su
   ogni costrutto jq, con una sola costante, il tetto dei corpi dell'API mai più basso e un test sul
   nativo con lo stack ridotto (a 10.000 livelli senza parentesi un prototipo senza questo controllo
   mandava in crash Node, S-4 fuori dalle regole); il nome dei pacchetti npm con «topictoast»
   ammesso e le mappe dei sorgenti fuori dal controllo di FR-44; il dialetto SQL in
   `crates/stream-sql`.
6. **Il wasm è rinviato**, con le misure di S-4 pronte: si riapre se serve la validazione senza
   connessione o se il giro di rete pesa sull'editor.
7. **Il dominio non deve più compilare per `wasm32-wasip1`** e il gate non lo controlla (Marco, 2026-11-29): una build in meno a ogni push e nessun vincolo sulle librerie di jq e cron; riaprire il wasm richiede di rimetterlo.

## Bilancio di funzionalità, costi e facilità di manutenzione

- **Funzionalità.** Esiti identici tra editor e motore per costruzione; nessun requisito CSP per il
  wasm né isolamento cross-origin per l'ospite; nessun rischio del wasm su Safari e sui telefoni
  (il codice JS del kit va comunque provato lì). Si perde la validazione senza connessione.
- **Costi.** Nessun download di 668 KB e nessuna memoria wasm di 64,5 MB per pagina (misurati in
  S-4). In cambio, un giro di rete per validazione (non misurato) e il ruolo «validazione» del
  tenant acceso mentre l'editor lavora: circa 39 MB per tenant attivo, stima presa dallo spike della
  sandbox, non misurata per questo ruolo.
- **Manutenzione.** Niente build wasm, niente emnapi in pre-release nel browser, niente regole sul
  caricamento, sul ripiego, sul peso e sull'istanza unica; il motore espone le annotazioni per
  l'editor.

## Alternative scartate

- **Wasm più ripiego sull'API (l'ADR sostituita):** 668 KB, 64,5 MB per pagina, CSP aperta al wasm
  e una misura su Safari e telefoni da fare prima della prima storia del kit, per una validazione
  che la UX chiede solo al salvataggio.
- **Funzioni dell'editor riscritte in TypeScript:** una seconda implementazione, contro AD-11.
- **Senza risorsa a secco, solo l'invio:** il nucleo JS non avrebbe una funzione «valida» distinta
  da «invia» (FR-39).

## Punti aperti e limiti

- Giro di rete della validazione e cadenza delle chiamate dall'editor: non misurati; nome, forma e
  limite di frequenza della risorsa nella spec della storia del nucleo JS che valida.
- Memoria e riavvio a freddo del ruolo «validazione» con l'editor aperto: stima dallo spike della
  sandbox, da misurare con il motore vero.
- Forma delle annotazioni del motore per l'editor: spec della prima storia dell'editor che legge un
  documento con `switch` o con chiamate.
- Browser supportati dal kit (Safari, telefoni): il codice JS del kit si prova nei flussi
  Playwright, senza più il rischio del wasm.

## Conseguenze

- L'ADR 2026-11-29-kit-browser passa a «sostituita da» questa; il suo testo non cambia. Le sue
  misure restano la base se il wasm si riapre.
- Update della spine: AD-11 (niente validatore nel browser, nativo per Node), AD-12 (risorsa a
  secco come via di validazione del nucleo JS, annotazioni per l'editor), AD-19 (CSP), AD-8 e AD-20
  (funzioni del dominio per l'editor tramite il motore), AD-15 e AD-16 (`packages/validator` solo
  nativo), S-4, Stack (`@napi-rs/wasm-runtime` ed emnapi escono), Deferred (wasm), Open Questions.
- PRD: FR-39 valida tramite il motore. Epiche: la storia del nucleo JS che valida, la storia del
  `dag` con `switch` e la riga di S-4.
