# Contratto: il binario `topictoast`

Unico binario costruito da `crates/engine` (deciso da Marco il 2026-11-30). In questa storia fa una
sola cosa: dice la sua versione.

**Contratto stabile** (le storie successive non lo cambiano):

| Invocazione | stdout | stderr | Codice d'uscita |
| --- | --- | --- | --- |
| `topictoast --version` | `topictoast 0.1.0` e un a capo (la versione del workspace) | vuoto | 0 |

**Solo per questa storia** (la storia del primo avvio dà un senso all'avvio senza argomenti, e i
sottocomandi arrivano con le loro storie):

| Invocazione | stdout | stderr | Codice d'uscita |
| --- | --- | --- | --- |
| `topictoast` senza argomenti | vuoto | `uso: topictoast --version` | 2 |
| qualsiasi altro argomento, anche non UTF-8 | vuoto | `uso: topictoast --version` | 2 |

- La versione viene dal workspace, mai scritta a mano in un secondo posto.
- Un argomento non UTF-8 non fa andare in panic il binario.
- Il formato di `--version` è quello predefinito di `clap` (`<nome> <versione>`), così l'arrivo di
  `clap` con i sottocomandi non lo cambia.
